import os
import sys
import time
import html
import json
import traceback
import requests
import datetime
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.common.keys import Keys
from PIL import Image, ImageDraw, ImageFont

# Replace with your private Telegram Group ID, Admin User ID, and Bot Token
# (GROUP_CHAT_ID also auto-syncs dynamically from Google Apps Script /secrets!)
GROUP_CHAT_ID = "YOUR_PRIVATE_TELEGRAM_GROUP_ID"
ADMIN_CHAT_ID = "YOUR_ADMIN_TELEGRAM_USER_ID"
BOT_TOKEN = "YOUR_TELEGRAM_BOT_TOKEN"

# Send Target passed from workflow_dispatch ('personal', 'group', or 'all')
SEND_TARGET = os.environ.get("SEND_TARGET", "group").strip().lower()
if SEND_TARGET not in ("personal", "group", "all"):
    SEND_TARGET = "group"

# Replace with your deployed Google Apps Script Web App URL (/exec) and custom internal secret key
WEB_APP_URL = "YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL"
SECRET_KEY = "YOUR_CUSTOM_SECRET_KEY"

# Default Fallback Config (Live values from Apps Script PropertiesService automatically override these)
CONFIG = {
    "ERP_REPORT_URL": "YOUR_ERP_REPORT_URL",
    "USERNAME": "YOUR_ERP_USERNAME",
    "PASSWORD": "YOUR_ERP_PASSWORD",
    "USER_SEL": "//input[@type='text']",
    "PASS_SEL": "//input[@type='password']",
    "ALL_BTN_SEL": "//input[@ng-model='SearchCondition.reporttype' and @value='3']",
    "STOCK_LOC_SEL": "//td[normalize-space(text())='STOCK LOCATION']",
    "GRID_CONTAINER_ID": "gridResultContainer",
    "ROW_BASE_XPATH": '//*[@id="gridResultContainer"]/div/div[5]/div[3]/div',
    "CROP_BOTTOM_RIGHT_XPATH": '//*[@id="gridResultContainer"]/div/div[5]/div[3]/div/div[3]/div[5]',
    "PRIVATE_GROUP_ID": GROUP_CHAT_ID
}

# Compute Target Date (IST) up front
now_ist = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=5, minutes=30)))
# Smart Date Logic: Runs strictly BEFORE 08:00 AM IST (including Festival Eve 12:05 AM runs)
# are logged under the previous business date.
# From 08:00 AM IST onwards, runs log under the current date to protect morning opening hours.
if now_ist.hour < 8:
    report_date = now_ist - datetime.timedelta(days=1)
else:
    report_date = now_ist

today_str = report_date.strftime("%d-%m-%Y")
print(f"IST Time: {now_ist.strftime('%d-%m-%Y %H:%M:%S')} -> Target Date: {today_str} | Target: {SEND_TARGET}")

def format_indian_number(num, decimals=2):
    """Formats numbers in Indian numbering style (e.g., 9,86,496.67, 2,847.00)."""
    val = float(num or 0.0)
    neg = val < 0
    val = abs(val)
    s = f"{val:.{decimals}f}"
    parts = s.split(".")
    int_part = parts[0]
    dec_part = "." + parts[1] if len(parts) > 1 else ""
    if len(int_part) > 3:
        last3 = int_part[-3:]
        rest = int_part[:-3]
        groups = []
        while len(rest) > 2:
            groups.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.append(rest)
        groups.reverse()
        int_part = ",".join(groups) + "," + last3
    return ("-" if neg else "") + int_part + dec_part

def generate_stock_table_image(date_str, rows, output_path="synced_stock_report.png"):
    """
    Renders a clean stock table PNG directly from Google Sheet data using Pillow
    when Admin triggers /sync_now (Sheet -> Telegram Image). No browser/ERP needed.
    """
    font_reg = ImageFont.load_default()
    font_bold = ImageFont.load_default()
    font_title = ImageFont.load_default()

    for path in [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf"
    ]:
        if os.path.exists(path):
            font_reg = ImageFont.truetype(path, 18)
            break

    for path in [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"
    ]:
        if os.path.exists(path):
            font_bold = ImageFont.truetype(path, 18)
            font_title = ImageFont.truetype(path, 20)
            break

    headers = ["Description", "Qty", "Taxable", "Cost Price", "Sale Taxable", "Sale Price"]
    col_widths = [250, 145, 185, 185, 185, 185]
    aligns = ["left", "right", "right", "right", "right", "right"]
    pad_x = 14
    title_h = 50
    header_h = 44
    row_h = 42
    total_w = sum(col_widths)
    total_h = title_h + header_h + (len(rows) + 1) * row_h + 2

    img = Image.new("RGB", (total_w, total_h), "#FFFFFF")
    draw = ImageDraw.Draw(img)

    # Top Title Banner
    draw.rectangle([0, 0, total_w, title_h], fill="#1C4587")
    title_txt = f"Closing Stock Report  —  {date_str}"
    tb = draw.textbbox((0, 0), title_txt, font=font_title)
    draw.text(
        ((total_w - (tb[2] - tb[0])) // 2, (title_h - (tb[3] - tb[1])) // 2),
        title_txt,
        fill="#FFFFFF",
        font=font_title
    )

    # Column Headers
    y = title_h
    draw.rectangle([0, y, total_w, y + header_h], fill="#D9E1F2")
    x = 0
    for idx, h in enumerate(headers):
        w = col_widths[idx]
        draw.rectangle([x, y, x + w, y + header_h], outline="#B4C6E7", width=1)
        hb = draw.textbbox((0, 0), h, font=font_bold)
        tw, th = hb[2] - hb[0], hb[3] - hb[1]
        tx = x + pad_x if aligns[idx] == "left" else x + w - pad_x - tw
        draw.text((tx, y + (header_h - th) // 2), h, fill="#111827", font=font_bold)
        x += w

    # Location Data Rows (Dynamically handles 1 to N locations)
    y += header_h
    tot_qty = tot_cwo = tot_cw = tot_swo = tot_sw = 0.0
    for r_idx, r in enumerate(rows):
        bg = "#FFFFFF" if r_idx % 2 == 0 else "#F8FAFC"
        draw.rectangle([0, y, total_w, y + row_h], fill=bg)

        q = float(r.get("closing_qty", 0) or 0)
        cwo = float(r.get("cost_wo_tax", 0) or 0)
        cw = float(r.get("cost_w_tax", 0) or 0)
        swo = float(r.get("sale_wo_tax", 0) or 0)
        sw = float(r.get("sale_w_tax", 0) or 0)

        tot_qty += q
        tot_cwo += cwo
        tot_cw += cw
        tot_swo += swo
        tot_sw += sw

        vals = [
            str(r.get("location", "")).strip().upper(),
            format_indian_number(q),
            format_indian_number(cwo),
            format_indian_number(cw),
            format_indian_number(swo),
            format_indian_number(sw)
        ]
        x = 0
        for idx, v in enumerate(vals):
            w = col_widths[idx]
            draw.rectangle([x, y, x + w, y + row_h], outline="#D9D9D9", width=1)
            vb = draw.textbbox((0, 0), v, font=font_reg)
            tw, th = vb[2] - vb[0], vb[3] - vb[1]
            tx = x + pad_x if aligns[idx] == "left" else x + w - pad_x - tw
            draw.text((tx, y + (row_h - th) // 2), v, fill="#111827", font=font_reg)
            x += w
        y += row_h

    # Bold Total Row
    draw.rectangle([0, y, total_w, y + row_h], fill="#FFD966")
    tot_vals = [
        "TOTAL",
        format_indian_number(tot_qty),
        format_indian_number(tot_cwo),
        format_indian_number(tot_cw),
        format_indian_number(tot_swo),
        format_indian_number(tot_sw)
    ]
    x = 0
    for idx, v in enumerate(tot_vals):
        w = col_widths[idx]
        draw.rectangle([x, y, x + w, y + row_h], outline="#B4C6E7", width=1)
        vb = draw.textbbox((0, 0), v, font=font_bold)
        tw, th = vb[2] - vb[0], vb[3] - vb[1]
        tx = x + pad_x if aligns[idx] == "left" else x + w - pad_x - tw
        draw.text((tx, y + (row_h - th) // 2), v, fill="#000000", font=font_bold)
        x += w

    draw.rectangle([0, 0, total_w - 1, total_h - 1], outline="#1C4587", width=2)
    img.save(output_path, format="PNG")
    return output_path

def send_admin_debug_photo(photo_path, caption="Debug screenshot (Admin Only)"):
    """Sends debug screenshots strictly to Admin DM — NEVER to the Group."""
    if not photo_path or not os.path.exists(photo_path):
        return
    try:
        photo_url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendPhoto"
        with open(photo_path, "rb") as img_f:
            requests.post(
                photo_url,
                files={"photo": img_f},
                data={"chat_id": ADMIN_CHAT_ID, "caption": caption},
                timeout=20
            )
    except Exception as err:
        print("Failed to send debug photo:", err)

def send_smart_alert(code, title, admin_summary, group_summary, tech_log, photo_path=None, alert_date=None):
    """
    Sends a clean human-friendly intimation with a hidden Admin-only Technical Log button
    via Apps Script (which also respects the Group Alerts ON/OFF toggle).
    Falls back cleanly to direct Admin DM with an expandable collapsed log if Apps Script is down.
    """
    use_date = alert_date or today_str
    dispatched = False
    try:
        res = requests.post(
            WEB_APP_URL,
            json={
                "secret": SECRET_KEY,
                "action": "send_alert",
                "date": use_date,
                "target": SEND_TARGET,
                "code": code,
                "title": title,
                "admin_summary": admin_summary,
                "group_summary": group_summary,
                "tech_log": str(tech_log)[:2400]
            },
            timeout=25
        )
        if res.status_code == 200 and "OK" in res.text:
            dispatched = True
    except Exception as e:
        print("Apps Script smart alert dispatch failed, using direct fallback:", e)

    if not dispatched:
        try:
            fallback_html = (
                f"⚠️ <b>{html.escape(title)}</b>\n"
                f"📅 <b>Date:</b> <code>{use_date}</code>\n\n"
                f"{html.escape(admin_summary)}\n\n"
                f"<b>🔍 Technical Log (Tap to expand):</b>\n"
                f"<blockquote expandable><code>{html.escape(str(tech_log)[:2200])}</code></blockquote>"
            )
            requests.post(
                f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage",
                json={"chat_id": ADMIN_CHAT_ID, "text": fallback_html, "parse_mode": "HTML"},
                timeout=15
            )
        except Exception as notify_err:
            print("Failed to send direct fallback alert:", notify_err)

    if photo_path:
        send_admin_debug_photo(photo_path, f"Debug screenshot ({use_date}) — Admin Only")

def execute_sync_image_job(sync_job):
    """
    Handles /sync_now (Google Sheet -> Generated Stock Table Image -> Telegram).
    Skips Selenium/ERP completely and completes in seconds.
    """
    sync_date = sync_job.get("date", today_str)
    sync_target = str(sync_job.get("target", SEND_TARGET)).strip().lower()
    rows = sync_job.get("rows", [])

    print(f"Running /sync_now Image Job for {sync_date} ({len(rows)} rows) -> Target: {sync_target}")

    if not rows:
        send_smart_alert(
            code="sync_img_empty",
            title="Sync Now Image Failed (No Rows)",
            admin_summary=f"Could not generate table image for {sync_date} because no stock rows were received from Google Sheet.",
            group_summary="Stock image sync could not be completed.",
            tech_log=f"sync_job payload: {json.dumps(sync_job)}",
            alert_date=sync_date
        )
        sys.exit(1)

    try:
        img_path = generate_stock_table_image(sync_date, rows, "synced_stock_report.png")

        if sync_target == "personal":
            target_chat_ids = [ADMIN_CHAT_ID]
            target_label = "👤 Personal Only (Bot DM)"
        elif sync_target == "all":
            target_chat_ids = [ADMIN_CHAT_ID, GROUP_CHAT_ID]
            target_label = "📢 All (Personal + Group)"
        else:
            target_chat_ids = [GROUP_CHAT_ID]
            target_label = "👥 Group Only"

        sent_msgs = []
        best_file_id = ""
        failed_targets = []
        url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendPhoto"

        for target_id in target_chat_ids:
            try:
                with open(img_path, "rb") as image_file:
                    res = requests.post(
                        url,
                        files={"photo": image_file},
                        data={"chat_id": target_id, "caption": f"{sync_date}"},
                        timeout=25
                    )
                    res_json = res.json()
                    if res.status_code == 200 and res_json.get("ok") and "result" in res_json:
                        sent_msgs.append({
                            "chat_id": str(target_id),
                            "message_id": res_json["result"]["message_id"]
                        })
                        photos = res_json["result"].get("photo", [])
                        if photos and not best_file_id:
                            best_file_id = photos[-1].get("file_id", "")
                    else:
                        failed_targets.append(f"chat {target_id}: HTTP {res.status_code} {res.text[:150]}")
            except Exception as err:
                failed_targets.append(f"chat {target_id}: {err}")

        if sent_msgs:
            try:
                requests.post(
                    WEB_APP_URL,
                    json={
                        "secret": SECRET_KEY,
                        "action": "log_sent_messages",
                        "date": sync_date,
                        "target": sync_target,
                        "photo_file_id": best_file_id,
                        "messages": sent_msgs
                    },
                    timeout=20
                )
            except Exception as log_err:
                print("Could not log synced photo metadata:", log_err)

        if len(sent_msgs) == len(target_chat_ids):
            requests.post(
                f"https://api.telegram.org/bot{BOT_TOKEN}/sendMessage",
                json={
                    "chat_id": ADMIN_CHAT_ID,
                    "text": (
                        f"✅ <b>Sync Complete ({sync_date})!</b>\n\n"
                        f"• Generated stock table image from Google Sheet ({len(rows)} location(s))\n"
                        f"• <b>Sent To:</b> {target_label}"
                    ),
                    "parse_mode": "HTML"
                },
                timeout=15
            )
            print("Sync image job completed cleanly!")
            sys.exit(0)
        else:
            send_smart_alert(
                code="sync_img_send_failed",
                title="Sync Image Upload Failed",
                admin_summary=f"Generated the table image for {sync_date}, but Telegram photo upload failed.\n👉 Tap 'View Technical Log' for details.",
                group_summary="Could not post synced stock image to Telegram. Admin has been notified.",
                tech_log=" | ".join(failed_targets),
                alert_date=sync_date
            )
            sys.exit(1)

    except SystemExit:
        raise
    except Exception as e:
        send_smart_alert(
            code="sync_img_crash",
            title="Sync Image Generation Error",
            admin_summary=f"Failed to generate stock table image from Google Sheet for {sync_date}.",
            group_summary="Could not generate synced stock image. Admin has been notified.",
            tech_log=f"Error: {e}\n{traceback.format_exc()}",
            alert_date=sync_date
        )
        sys.exit(1)

# 0. FETCH LIVE CONFIG & CHECK FOR PENDING /sync_now IMAGE JOB (With Cold-Start Retry)
pending_sync_job = None
for cfg_attempt in range(1, 3):
    try:
        cfg_res = requests.get(f"{WEB_APP_URL}?secret={SECRET_KEY}", timeout=25)
        if cfg_res.status_code == 200:
            resp_payload = cfg_res.json()
            remote_cfg = resp_payload.get("config", {})
            CONFIG.update(remote_cfg)
            if remote_cfg.get("PRIVATE_GROUP_ID"):
                GROUP_CHAT_ID = str(remote_cfg["PRIVATE_GROUP_ID"]).strip()
            pending_sync_job = resp_payload.get("sync_job")
            print(f"Loaded live config from Google Sheet successfully (Attempt {cfg_attempt})!")
            break
    except Exception as e:
        print(f"Config fetch attempt {cfg_attempt} failed:", e)
        if cfg_attempt < 2:
            time.sleep(3)
        else:
            print("Using fallback config.")

# If triggered by Admin /sync_now (Sheet -> Image), execute directly without launching Chrome
if pending_sync_job and isinstance(pending_sync_job, dict):
    execute_sync_image_job(pending_sync_job)

def extract_location_name(driver, grid_id, qty_el):
    """
    Finds the Description text sitting on the SAME horizontal row directly
    to the LEFT of the Qty cell inside the grid. Works for 1 to N locations.
    """
    try:
        name = driver.execute_script("""
            var container = document.getElementById(arguments[0]);
            var qtyEl = arguments[1];
            if (!container || !qtyEl) return '';
            var qRect = qtyEl.getBoundingClientRect();
            var midY = (qRect.top + qRect.bottom) / 2;
            var candidates = [];
            var nodes = container.querySelectorAll('div, span, td, p, label, a');
            for (var i = 0; i < nodes.length; i++) {
                var el = nodes[i];
                if (el === qtyEl || el.contains(qtyEl)) continue;
                var r = el.getBoundingClientRect();
                if (r.width <= 0 || r.height <= 0) continue;
                if (r.right > qRect.left + 8) continue;
                if (midY < r.top - 4 || midY > r.bottom + 4) continue;

                var hasTextChild = false;
                for (var c = 0; c < el.children.length; c++) {
                    if ((el.children[c].innerText || el.children[c].textContent || '').trim().length > 0) {
                        hasTextChild = true;
                        break;
                    }
                }
                if (hasTextChild) continue;

                var txt = (el.innerText || el.textContent || '').trim();
                if (txt && /[A-Za-z]/.test(txt)) {
                    candidates.push({ text: txt, right: r.right, len: txt.length });
                }
            }
            if (candidates.length === 0) return '';
            candidates.sort(function(a, b) { return b.len - a.len || b.right - a.right; });
            return candidates[0].text;
        """, grid_id, qty_el)
        return name.strip() if name else ""
    except Exception:
        return ""

def by_type(selector):
    """Automatically detects whether a selector is XPath or CSS Selector"""
    s = selector.strip()
    if s.startswith("/") or s.startswith("("):
        return (By.XPATH, s)
    return (By.CSS_SELECTOR, s)

chrome_options = Options()
chrome_options.add_argument("--headless=new")
chrome_options.add_argument("--no-sandbox")
chrome_options.add_argument("--disable-dev-shm-usage")
chrome_options.add_argument("--disable-gpu")
chrome_options.add_argument("--force-device-scale-factor=1")
chrome_options.add_argument("--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")

driver = webdriver.Chrome(options=chrome_options)
driver.set_page_load_timeout(60)
driver.execute_cdp_cmd("Page.setDeviceMetricsOverride", {
    "width": 3500, "height": 2000, "deviceScaleFactor": 1, "mobile": False
})

wait = WebDriverWait(driver, 15)

try:
    # STEP A: LOAD WEB ERP PAGE
    try:
        driver.get(CONFIG["ERP_REPORT_URL"])
        time.sleep(3)
        wait.until(EC.presence_of_element_located(by_type(CONFIG["USER_SEL"]))).send_keys(CONFIG["USERNAME"])
    except Exception as load_err:
        err_shot = "error_load.png"
        try:
            driver.save_screenshot(err_shot)
        except Exception:
            err_shot = None
        send_smart_alert(
            code="erp_unreachable",
            title="ERP Website Did Not Load",
            admin_summary=(
                "Could not open the ERP login page today (server down, slow response, or URL/login selector changed).\n"
                "👉 Check if your ERP is opening normally, then retry via /run_now."
            ),
            group_summary=(
                "Today's closing stock report could not be fetched because the ERP website did not respond.\n"
                "Admin has been notified to check and re-run."
            ),
            tech_log=f"URL: {CONFIG['ERP_REPORT_URL']}\nUSER_SEL: {CONFIG['USER_SEL']}\nError: {load_err}\n{traceback.format_exc()}",
            photo_path=err_shot
        )
        sys.exit(1)

    password_field = driver.find_element(*by_type(CONFIG["PASS_SEL"]))
    password_field.send_keys(CONFIG["PASSWORD"])
    password_field.send_keys(Keys.RETURN)
    time.sleep(8)

    # STEP B: LOGIN CHECK
    pass_fields_after = driver.find_elements(*by_type(CONFIG["PASS_SEL"]))
    if any(el.is_displayed() for el in pass_fields_after):
        err_shot = "error_login.png"
        driver.save_screenshot(err_shot)
        send_smart_alert(
            code="login_failed",
            title="ERP Login Failed",
            admin_summary=(
                "Could not log in to the ERP — username or password may have changed.\n"
                "👉 Open /secrets to update Username/Password, then retry with /run_now."
            ),
            group_summary=(
                "Today's closing stock report could not be fetched due to an ERP login issue.\n"
                "Admin has been notified to update access and re-run."
            ),
            tech_log=(
                f"Login check failed: Password field still visible after RETURN.\n"
                f"Username used: {CONFIG['USERNAME']}\n"
                f"PASS_SEL: {CONFIG['PASS_SEL']}\n"
                f"Current URL: {driver.current_url}"
            ),
            photo_path=err_shot
        )
        sys.exit(1)

    try:
        all_btn = wait.until(EC.presence_of_element_located(by_type(CONFIG["ALL_BTN_SEL"])))
        driver.execute_script("arguments[0].click();", all_btn)
        time.sleep(3)
    except Exception:
        pass

    try:
        stock_loc_filter = wait.until(EC.presence_of_element_located(by_type(CONFIG["STOCK_LOC_SEL"])))
        driver.execute_script("arguments[0].click();", stock_loc_filter)
        time.sleep(5)
    except Exception:
        pass

    # 1. Expand UI for clean screenshot capture
    grid_id = CONFIG["GRID_CONTAINER_ID"].lstrip("#")
    try:
        driver.execute_script(f"""
            var style = document.createElement('style');
            style.innerHTML = '::-webkit-scrollbar {{ display: none !important; }} .wrapper, .main-container, section.content, #{grid_id}, .ui-grid, .ui-grid-viewport, .ui-grid-canvas {{ width: 3300px !important; min-width: 3300px !important; max-width: none !important; overflow: visible !important; }}';
            document.head.appendChild(style);
            window.dispatchEvent(new Event('resize'));
        """)
        time.sleep(4)
    except Exception:
        pass

    # 2. DYNAMIC HTML DATA EXTRACTION (Auto-adapts for 1 single location up to 10+ locations)
    base_xp = CONFIG["ROW_BASE_XPATH"].rstrip("/")
    all_row_divs = driver.find_elements(By.XPATH, f'{base_xp}/div')
    valid_row_indices = []

    for i in range(1, len(all_row_divs) + 1):
        try:
            qty_txt = driver.find_element(By.XPATH, f'{base_xp}/div[{i}]/div[1]').get_attribute("textContent").strip()
            driver.find_element(By.XPATH, f'{base_xp}/div[{i}]/div[5]')
            if qty_txt != "" and any(ch.isdigit() for ch in qty_txt):
                valid_row_indices.append(i)
        except Exception:
            continue

    scraped_stock_data = []

    def clean_num(text):
        cleaned = text.replace(',', '').strip()
        return float(cleaned) if cleaned else 0.0

    for pos, idx in enumerate(valid_row_indices):
        try:
            qty_el = driver.find_element(By.XPATH, f'{base_xp}/div[{idx}]/div[1]')
            raw_loc = extract_location_name(driver, grid_id, qty_el)
            loc = raw_loc.title() if raw_loc else f"Location {pos + 1}"

            qty = qty_el.get_attribute("textContent")
            taxable = driver.find_element(By.XPATH, f'{base_xp}/div[{idx}]/div[2]').get_attribute("textContent")
            cost = driver.find_element(By.XPATH, f'{base_xp}/div[{idx}]/div[3]').get_attribute("textContent")
            sale_tax = driver.find_element(By.XPATH, f'{base_xp}/div[{idx}]/div[4]').get_attribute("textContent")
            sale_price = driver.find_element(By.XPATH, f'{base_xp}/div[{idx}]/div[5]').get_attribute("textContent")

            print(f"Row {idx} -> Location: {loc} | Qty: {qty.strip()}")

            scraped_stock_data.append({
                "location": loc,
                "closing_qty": clean_num(qty),
                "cost_wo_tax": clean_num(taxable),
                "cost_w_tax": clean_num(cost),
                "sale_wo_tax": clean_num(sale_tax),
                "sale_w_tax": clean_num(sale_price)
            })
        except Exception as e:
            print(f"Data extract error for row {idx}:", e)

    print(f"Detected {len(scraped_stock_data)} location row(s) | Target: {SEND_TARGET}")

    # DATA CHECK: If 0 rows extracted -> Clean smart alert + debug screenshot to Admin DM
    if len(scraped_stock_data) == 0:
        err_shot = "error_nodata.png"
        driver.save_screenshot(err_shot)
        send_smart_alert(
            code="no_data",
            title="No Stock Data Found in ERP",
            admin_summary=(
                "Logged into ERP, but the closing stock table had 0 rows (slow load or website selector changed).\n"
                "👉 Check the debug screenshot below and retry with /run_now."
            ),
            group_summary=(
                "Today's closing stock table did not load from the ERP system, so the report was skipped.\n"
                "Admin has been notified to check."
            ),
            tech_log=(
                f"ROW_BASE_XPATH: {base_xp}\n"
                f"Total child divs found: {len(all_row_divs)}\n"
                f"Valid numeric rows: 0\n"
                f"Current URL: {driver.current_url}"
            ),
            photo_path=err_shot
        )
        sys.exit(1)

    # 3. POST DATA TO GOOGLE SHEET WEB APP (Extended 90s Timeout + 3 Automatic Retries + Read-Back Verification)
    payload = {
        "secret": SECRET_KEY,
        "date": today_str,
        "target": SEND_TARGET,
        "stock_data": scraped_stock_data
    }

    sheet_updated = False
    sheet_verification = None
    last_sheet_err = ""
    for attempt in range(1, 4):
        try:
            response = requests.post(WEB_APP_URL, json=payload, timeout=90)
            if response.status_code == 200:
                resp_text = response.text.strip()
                try:
                    resp_json = response.json()
                    if resp_json.get("ok") is True or resp_json.get("status") == "Success":
                        sheet_updated = True
                        sheet_verification = resp_json.get("verification")
                        print(f"Google Sheet updated & verified on attempt {attempt}!")
                        break
                    else:
                        last_sheet_err = f"Apps Script returned error: {resp_json.get('message', resp_text[:250])}"
                except ValueError:
                    if "Success" in resp_text:
                        sheet_updated = True
                        print(f"Google Sheet updated on attempt {attempt}! Response: {resp_text}")
                        break
                    last_sheet_err = f"Unexpected non-JSON response: {resp_text[:250]}"
            else:
                last_sheet_err = f"HTTP {response.status_code}: {response.text[:250]}"
                print(f"Google Sheet POST attempt {attempt} non-200:", last_sheet_err)
        except Exception as e:
            last_sheet_err = str(e)
            print(f"Google Sheet API Error (Attempt {attempt}/3):", last_sheet_err)

        if attempt < 3:
            time.sleep(5)

    # 4. FULL SCREENSHOT & DYNAMIC EXACT CROP (Works for 1 single location up to 10+ locations)
    screenshot_path = "stock_report.png"
    driver.save_screenshot(screenshot_path)
    crop_ok = False
    crop_err = ""
    crop_dims = (0, 0)

    try:
        grid_container = driver.find_element(By.ID, grid_id)
        last_row_idx = valid_row_indices[-1]
        bottom_right = driver.find_element(By.XPATH, f'{base_xp}/div[{last_row_idx}]/div[5]')

        img = Image.open(screenshot_path)
        left = int(grid_container.location['x'])
        top = int(grid_container.location['y'])
        right = int(bottom_right.location['x'] + bottom_right.size['width'] + 2)
        bottom = int(bottom_right.location['y'] + bottom_right.size['height'] + 1)

        if right > left and bottom > top:
            cropped_img = img.crop((left, top, right, bottom))
            cropped_img.save(screenshot_path)
            crop_dims = cropped_img.size
            crop_ok = True
            print(f"Cropped cleanly for {len(valid_row_indices)} row(s): ({left}, {top}, {right}, {bottom}) -> {crop_dims}")
        else:
            raise ValueError(f"Invalid crop box: ({left}, {top}, {right}, {bottom})")
    except Exception as e:
        crop_err = str(e)
        print("Crop error:", crop_err)

    # 5. SEND CROPPED IMAGE TO TELEGRAM & LOG MESSAGE IDs + PHOTO FILE_ID (Enables /revert_today & /sync_now)
    photo_sent = False
    photo_err = ""
    sent_photo_msgs = []
    best_photo_file_id = ""

    if crop_ok:
        if SEND_TARGET == "personal":
            target_chat_ids = [ADMIN_CHAT_ID]
        elif SEND_TARGET == "all":
            target_chat_ids = [ADMIN_CHAT_ID, GROUP_CHAT_ID]
        else:
            target_chat_ids = [GROUP_CHAT_ID]

        url = f"https://api.telegram.org/bot{BOT_TOKEN}/sendPhoto"
        failed_targets = []
        for target_id in target_chat_ids:
            try:
                with open(screenshot_path, "rb") as image_file:
                    files = {"photo": image_file}
                    data = {"chat_id": target_id, "caption": f"{today_str}"}
                    res = requests.post(url, files=files, data=data, timeout=25)
                    res_json = res.json()
                    if res.status_code == 200 and res_json.get("ok") and "result" in res_json:
                        sent_photo_msgs.append({
                            "chat_id": str(target_id),
                            "message_id": res_json["result"]["message_id"]
                        })
                        photos = res_json["result"].get("photo", [])
                        if photos and not best_photo_file_id:
                            best_photo_file_id = photos[-1].get("file_id", "")
                    else:
                        failed_targets.append(f"chat {target_id}: HTTP {res.status_code} {res.text[:150]}")
            except Exception as send_err:
                failed_targets.append(f"chat {target_id}: {send_err}")

        if len(sent_photo_msgs) == len(target_chat_ids) and len(target_chat_ids) > 0:
            photo_sent = True
        else:
            photo_err = " | ".join(failed_targets) or "sendPhoto returned empty result"

        # Save sent screenshot message IDs + photo file_id in Apps Script for /revert_today & /sync_now
        if sent_photo_msgs:
            try:
                requests.post(
                    WEB_APP_URL,
                    json={
                        "secret": SECRET_KEY,
                        "action": "log_sent_messages",
                        "date": today_str,
                        "target": SEND_TARGET,
                        "photo_file_id": best_photo_file_id,
                        "messages": sent_photo_msgs
                    },
                    timeout=20
                )
            except Exception as log_err:
                print("Could not log sent photo message IDs:", log_err)
    else:
        photo_err = f"Screenshot crop failed: {crop_err}"

    # 6. DATA MISMATCH & SANITY CHECKS (Compare Scraped/Screenshot Values vs Google Sheet Read-Back)
    mismatch_notes = []
    if sheet_updated and sheet_verification:
        scraped_qty = round(sum(x["closing_qty"] for x in scraped_stock_data), 2)
        scraped_cost = round(sum(x["cost_w_tax"] for x in scraped_stock_data), 2)
        scraped_sale = round(sum(x["sale_w_tax"] for x in scraped_stock_data), 2)
        scraped_locs = [x["location"].strip().lower() for x in scraped_stock_data]

        sheet_qty = round(float(sheet_verification.get("total_qty", 0)), 2)
        sheet_cost = round(float(sheet_verification.get("total_cost_w_tax", 0)), 2)
        sheet_sale = round(float(sheet_verification.get("total_sale_w_tax", 0)), 2)
        sheet_locs = [str(l).strip().lower() for l in sheet_verification.get("locations", [])]

        if len(scraped_locs) != len(sheet_locs) or scraped_locs != sheet_locs:
            mismatch_notes.append(f"Locations mismatch (Screenshot: {len(scraped_locs)} vs Sheet: {len(sheet_locs)})")
        if abs(scraped_qty - sheet_qty) > 0.05:
            mismatch_notes.append(f"Total Qty mismatch (Screenshot: {scraped_qty} vs Sheet: {sheet_qty})")
        if abs(scraped_cost - sheet_cost) > 1.0:
            mismatch_notes.append(f"Total Cost mismatch (Screenshot: {scraped_cost} vs Sheet: {sheet_cost})")
        if abs(scraped_sale - sheet_sale) > 1.0:
            mismatch_notes.append(f"Total Sale mismatch (Screenshot: {scraped_sale} vs Sheet: {sheet_sale})")

    seen_locs = set()
    for row in scraped_stock_data:
        loc_key = row["location"].strip().lower()
        if row["location"].startswith("Location "):
            mismatch_notes.append(f"Location name could not be read cleanly ('{row['location']}')")
        if loc_key in seen_locs:
            mismatch_notes.append(f"Duplicate location detected ('{row['location']}')")
        seen_locs.add(loc_key)
        if row["closing_qty"] <= 0 or row["sale_w_tax"] <= 0:
            mismatch_notes.append(f"Zero/invalid stock figure detected for '{row['location']}'")

    if crop_ok and (crop_dims[0] < 250 or crop_dims[1] < 40):
        mismatch_notes.append(f"Cropped screenshot size looks unusually small ({crop_dims[0]}x{crop_dims[1]}px)")

    # 7. FINAL SMART INTIMATION ROUTER (Fires ONLY if something failed or mismatched)
    if not sheet_updated and not photo_sent:
        send_smart_alert(
            code="both_failed",
            title="Both Google Sheet & Screenshot Failed",
            admin_summary=(
                f"Stock data ({len(scraped_stock_data)} location(s)) was read from ERP, "
                f"but BOTH Google Sheet update and Telegram screenshot failed.\n"
                f"👉 Check technical log below and retry via /run_now."
            ),
            group_summary=(
                "Today's closing stock report could not be saved to Google Sheets or posted to Telegram.\n"
                "Admin has been notified to check."
            ),
            tech_log=(
                f"Date: {today_str} | Target: {SEND_TARGET}\n"
                f"Sheet Error (after 3 retries): {last_sheet_err}\n"
                f"Photo/Crop Error: {photo_err}\n"
                f"Scraped Rows: {json.dumps(scraped_stock_data)}"
            ),
            photo_path=screenshot_path if not crop_ok else None
        )
    elif sheet_updated and not photo_sent:
        reason_hint = "screenshot crop failed" if not crop_ok else "Telegram photo upload failed"
        send_smart_alert(
            code="sheet_ok_photo_failed",
            title="Google Sheet Updated, Screenshot Missing",
            admin_summary=(
                f"✅ Google Sheet was updated cleanly ({len(scraped_stock_data)} location(s)).\n"
                f"❌ Telegram screenshot did not go through ({reason_hint}).\n"
                f"👉 Tap 'Sync Now' below to generate and send the table image directly from Google Sheet!"
            ),
            group_summary=(
                "✅ Today's closing stock data has been updated in Google Sheets, "
                "but the Telegram screenshot could not be posted.\n"
                "Admin has been notified."
            ),
            tech_log=(
                f"Date: {today_str} | Target: {SEND_TARGET}\n"
                f"Crop OK: {crop_ok} | Crop Dims: {crop_dims}\n"
                f"Photo/Crop Error: {photo_err}"
            ),
            photo_path=screenshot_path if not crop_ok else None
        )
    elif not sheet_updated and photo_sent:
        send_smart_alert(
            code="photo_ok_sheet_failed",
            title="Screenshot Sent, Google Sheet Not Updated",
            admin_summary=(
                f"✅ Telegram screenshot was sent cleanly.\n"
                f"❌ Google Sheet update failed after 3 attempts.\n"
                f"👉 Tap 'Sync Now' below to automatically OCR the screenshot into Google Sheet!"
            ),
            group_summary=(
                "✅ Today's closing stock screenshot has been posted, "
                "but the Google Sheet could not be updated automatically.\n"
                "Admin has been notified to sync it."
            ),
            tech_log=(
                f"Date: {today_str} | Target: {SEND_TARGET}\n"
                f"Sheet Error (after 3 retries): {last_sheet_err}\n"
                f"Scraped Rows: {json.dumps(scraped_stock_data)}"
            )
        )
    elif mismatch_notes:
        bullet_notes = "\n".join(f"• {n}" for n in mismatch_notes)
        send_smart_alert(
            code="data_mismatch",
            title="Data Mismatch / Verification Alert",
            admin_summary=(
                f"Both Google Sheet and Telegram screenshot finished, but a possible mismatch/anomaly was detected:\n"
                f"{bullet_notes}\n\n"
                f"👉 Please quickly compare today's screenshot with Google Sheet."
            ),
            group_summary=(
                "Today's closing stock report finished, but a minor mismatch was detected between the screenshot and Google Sheet.\n"
                "Admin has been notified to verify."
            ),
            tech_log=(
                f"Date: {today_str} | Target: {SEND_TARGET}\n"
                f"Detected Issues: {json.dumps(mismatch_notes)}\n"
                f"Scraped Data: {json.dumps(scraped_stock_data)}\n"
                f"Sheet Read-Back: {json.dumps(sheet_verification)}\n"
                f"Crop Dims: {crop_dims}"
            )
        )

except SystemExit:
    raise
except Exception as main_err:
    print("Unexpected script error:", main_err)
    err_shot = "error_crash.png"
    try:
        driver.save_screenshot(err_shot)
    except Exception:
        err_shot = None
    send_smart_alert(
        code="script_crash",
        title="Stock Automation Script Crashed",
        admin_summary=(
            "The stock automation stopped unexpectedly while running today.\n"
            "👉 Tap 'View Technical Log' below to see the exact error and retry with /run_now."
        ),
        group_summary=(
            "Today's closing stock automation stopped unexpectedly.\n"
            "Admin has been notified to check and re-run."
        ),
        tech_log=f"Date: {today_str} | Target: {SEND_TARGET}\nError: {main_err}\n\n{traceback.format_exc()}",
        photo_path=err_shot
    )
    sys.exit(1)
finally:
    driver.quit()
