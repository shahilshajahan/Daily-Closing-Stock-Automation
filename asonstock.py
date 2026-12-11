import os
import sys
import time
import html
import requests
import datetime
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.common.keys import Keys
from PIL import Image

# Replace with your private Telegram Group ID, Admin User ID, and Bot Token
GROUP_CHAT_ID = "YOUR_PRIVATE_TELEGRAM_GROUP_ID"
ADMIN_CHAT_ID = "YOUR_ADMIN_TELEGRAM_USER_ID"
BOT_TOKEN = "YOUR_TELEGRAM_BOT_TOKEN"

# Send Target passed from workflow_dispatch ('personal', 'group', or 'all')
SEND_TARGET = os.environ.get("SEND_TARGET", "group").strip().lower()
if SEND_TARGET not in ("personal", "group", "all"):
    SEND_TARGET = "group"

# Replace with your deployed Google Apps Script Web App URL and custom internal secret key
WEB_APP_URL = "YOUR_GOOGLE_APPS_SCRIPT_WEB_APP_URL"
SECRET_KEY = "YOUR_CUSTOM_SECRET_KEY"

# Default Fallback Config (Live values from Apps Script PropertiesService override these)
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
    "CROP_BOTTOM_RIGHT_XPATH": '//*[@id="gridResultContainer"]/div/div[5]/div[3]/div/div[3]/div[5]'
}

def send_admin_error(error_html, photo_path=None):
    """Sends errors & debug screenshots ONLY to Admin DM — NEVER to the Group."""
    try:
        msg_url = f"[https://api.telegram.org/bot](https://api.telegram.org/bot){BOT_TOKEN}/sendMessage"
        requests.post(
            msg_url,
            json={"chat_id": ADMIN_CHAT_ID, "text": error_html, "parse_mode": "HTML"},
            timeout=15
        )
        if photo_path and os.path.exists(photo_path):
            photo_url = f"[https://api.telegram.org/bot](https://api.telegram.org/bot){BOT_TOKEN}/sendPhoto"
            with open(photo_path, "rb") as img_f:
                requests.post(
                    photo_url,
                    files={"photo": img_f},
                    data={"chat_id": ADMIN_CHAT_ID, "caption": "Debug screenshot (Admin Only)"},
                    timeout=20
                )
    except Exception as notify_err:
        print("Failed to send admin error notification:", notify_err)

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

# Compute Target Date (IST) up front
now_ist = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=5, minutes=30)))
# Runs before 08:00 AM IST (including Festival Eve 12:05 AM runs) log under previous business date.
# From 08:00 AM IST onwards, runs log under current date to protect morning shop opening hours.
if now_ist.hour < 8:
    report_date = now_ist - datetime.timedelta(days=1)
else:
    report_date = now_ist

today_str = report_date.strftime("%d-%m-%Y")
print(f"IST Time: {now_ist.strftime('%d-%m-%Y %H:%M:%S')} -> Target Date: {today_str} | Target: {SEND_TARGET}")

# 0. FETCH LIVE CONFIG FROM GOOGLE SHEET WEB APP
try:
    cfg_res = requests.get(f"{WEB_APP_URL}?secret={SECRET_KEY}", timeout=15)
    if cfg_res.status_code == 200:
        remote_cfg = cfg_res.json().get("config", {})
        CONFIG.update(remote_cfg)
        print("Loaded live config from Google Sheet successfully!")
except Exception as e:
    print("Using fallback config. Could not fetch remote config:", e)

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
driver.execute_cdp_cmd("Page.setDeviceMetricsOverride", {
    "width": 3500, "height": 2000, "deviceScaleFactor": 1, "mobile": False
})

wait = WebDriverWait(driver, 15)

try:
    driver.get(CONFIG["ERP_REPORT_URL"])
    time.sleep(3)

    wait.until(EC.presence_of_element_located(by_type(CONFIG["USER_SEL"]))).send_keys(CONFIG["USERNAME"])
    password_field = driver.find_element(*by_type(CONFIG["PASS_SEL"]))
    password_field.send_keys(CONFIG["PASSWORD"])
    password_field.send_keys(Keys.RETURN)
    time.sleep(8)

    # LOGIN CHECK: Alert Admin ONLY if login did not advance past password input
    pass_fields_after = driver.find_elements(*by_type(CONFIG["PASS_SEL"]))
    if any(el.is_displayed() for el in pass_fields_after):
        err_shot = "error_login.png"
        driver.save_screenshot(err_shot)
        send_admin_error(
            f"❌ <b>Stock Report Failed: ERP Login Error!</b>\n"
            f"• <b>Date:</b> <code>{today_str}</code>\n"
            f"• <b>Username Used:</b> <code>{html.escape(str(CONFIG['USERNAME']))}</code>\n"
            f"• <b>Reason:</b> Still on login screen.\n\n"
            f"👉 Update privately via /username and /password, then test with /run_now.\n"
            f"<i>(Nothing was sent to the Group.)</i>",
            err_shot
        )
        sys.exit(1)

    try:
        all_btn = wait.until(EC.presence_of_element_located(by_type(CONFIG["ALL_BTN_SEL"])))
        driver.execute_script("arguments[0].click();", all_btn)
        time.sleep(3)
    except:
        pass

    try:
        stock_loc_filter = wait.until(EC.presence_of_element_located(by_type(CONFIG["STOCK_LOC_SEL"])))
        driver.execute_script("arguments[0].click();", stock_loc_filter)
        time.sleep(5)
    except:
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
    except:
        pass

    # 2. DYNAMIC HTML DATA EXTRACTION (1 to 10+ locations)
    base_xp = CONFIG["ROW_BASE_XPATH"].rstrip("/")
    all_row_divs = driver.find_elements(By.XPATH, f'{base_xp}/div')
    valid_row_indices = []

    for i in range(1, len(all_row_divs) + 1):
        try:
            qty_txt = driver.find_element(By.XPATH, f'{base_xp}/div[{i}]/div[1]').get_attribute("textContent").strip()
            driver.find_element(By.XPATH, f'{base_xp}/div[{i}]/div[5]')
            if qty_txt != "" and any(ch.isdigit() for ch in qty_txt):
                valid_row_indices.append(i)
        except:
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

    # DATA CHECK: If 0 rows extracted, alert Admin ONLY
    if len(scraped_stock_data) == 0:
        err_shot = "error_nodata.png"
        driver.save_screenshot(err_shot)
        send_admin_error(
            f"❌ <b>Stock Report Failed: No Stock Data Found!</b>\n"
            f"• <b>Date:</b> <code>{today_str}</code>\n"
            f"• <b>Reason:</b> Stock table did not load or selector changed.\n\n"
            f"👉 Check debug screenshot below. Update selectors or credentials if needed.\n"
            f"<i>(Nothing was sent to the Group.)</i>",
            err_shot
        )
        sys.exit(1)

    # 3. POST DATA TO GOOGLE SHEET WEB APP
    payload = {
        "secret": SECRET_KEY,
        "date": today_str,
        "target": SEND_TARGET,
        "stock_data": scraped_stock_data
    }

    try:
        response = requests.post(WEB_APP_URL, json=payload, timeout=30)
        print("Google Sheet updated! Response:", response.text)
    except Exception as e:
        print("Google Sheet API Error:", e)
        send_admin_error(
            f"⚠️ <b>Google Sheet API Error ({today_str}):</b>\n<code>{html.escape(str(e))}</code>"
        )

    # 4. FULL SCREENSHOT & DYNAMIC EXACT CROP
    screenshot_path = "stock_report.png"
    driver.save_screenshot(screenshot_path)
    crop_ok = False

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
            crop_ok = True
            print(f"Cropped cleanly for {len(valid_row_indices)} row(s): ({left}, {top}, {right}, {bottom})")
        else:
            raise ValueError(f"Invalid crop box: ({left}, {top}, {right}, {bottom})")
    except Exception as e:
        print("Crop error:", e)
        send_admin_error(
            f"⚠️ <b>Screenshot Crop Failed ({today_str})!</b>\n"
            f"• Google Sheet data was extracted ({len(scraped_stock_data)} locations), but screenshot crop failed.\n"
            f"• <b>Error:</b> <code>{html.escape(str(e))}</code>\n"
            f"<i>(Uncropped image sent ONLY to you, NOT to the Group.)</i>",
            screenshot_path
        )

    # 5. SEND CROPPED IMAGE TO TELEGRAM
    if crop_ok:
        if SEND_TARGET == "personal":
            target_chat_ids = [ADMIN_CHAT_ID]
        elif SEND_TARGET == "all":
            target_chat_ids = [ADMIN_CHAT_ID, GROUP_CHAT_ID]
        else:
            target_chat_ids = [GROUP_CHAT_ID]

        url = f"[https://api.telegram.org/bot](https://api.telegram.org/bot){BOT_TOKEN}/sendPhoto"
        for target_id in target_chat_ids:
            with open(screenshot_path, "rb") as image_file:
                files = {"photo": image_file}
                data = {"chat_id": target_id, "caption": f"{today_str}"}
                requests.post(url, files=files, data=data, timeout=20)

except SystemExit:
    raise
except Exception as main_err:
    print("Unexpected script error:", main_err)
    err_shot = "error_crash.png"
    try:
        driver.save_screenshot(err_shot)
    except:
        err_shot = None
    send_admin_error(
        f"❌ <b>Stock Report Script Crashed ({today_str})!</b>\n"
        f"• <b>Error:</b> <code>{html.escape(str(main_err))}</code>\n"
        f"<i>(Nothing was sent to the Group.)</i>",
        err_shot
    )
    sys.exit(1)
finally:
    driver.quit()
