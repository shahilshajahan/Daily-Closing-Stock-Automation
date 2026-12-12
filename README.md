# Automated Closing Stock Report Bot 
## (ERP, Google Sheets & Telegram)

An end-to-end daily closing stock automation system that logs into any web-based ERP stock report page, dynamically scrapes location-wise stock metrics (supporting **1 to 10+ locations**), captures a dynamically cropped table screenshot, updates a **Google Sheets** ledger and auto-formatted monthly dashboard, and posts reports to **Telegram** — with human-friendly smart alerts, one-tap sync recovery, safe undo controls, and private admin-only technical logs.

---

## Tech Stack

- **Automation & Scraping:** Python, Selenium WebDriver, Pillow (PIL), Requests
- **Workflow Runner:** GitHub Actions (YAML — `workflow_dispatch`)
- **Backend, Scheduler & Bot Webhook:** Google Apps Script (JavaScript)
- **Data Ledger & Monthly Dashboard:** Google Sheets
- **Notifications, Controls & OCR:** Telegram Bot API, Gemini API

---

## Key Features

- **Dynamic Multi-Location Scraping (1 to 10+ Locations):** Automatically detects active location rows and reads each row's location label geometrically to the left of the quantity cell — works whether you have 1 store, 2 branches, or 10+ warehouses.
- **Dynamic Table Screenshot Cropping:** Captures the full page and crops cleanly from the top-left of the data grid to the bottom-right cell of the last active location row.
- **Zero GitHub Cron Lag:** Uses **Google Apps Script** time-based triggers + the **GitHub Actions `workflow_dispatch` API** so scheduled reports execute within ~1–1.5 minutes instead of waiting in cron queues.
- **Smart Schedule, Festival Eve & 8:00 AM Cutoff Logic:**
  - Runs at a configurable daily time (default `11:45 PM` IST).
  - Automatically detects **Festival Eve** (the day before fixed annual holidays and major annual/lunar festivals from 2026–2035) and shifts the run past midnight (default `12:05 AM` IST) while logging under the previous business date.
  - Any run strictly before `08:00 AM` IST logs under yesterday's date; runs from `08:00 AM` IST onwards log under today's date to protect morning opening hours.
- **Two-Tab Google Sheets Automation:**
  - `Daily Data Entry`: Raw ledger that dynamically expands or shrinks rows for the target date to match incoming locations without touching historical dates, using fast batched border updates.
  - `Monthly Report`: Viewing dashboard (with cell `A2` formatted as a calendar month picker) that links populated rows via live formulas, adds bold `Total` rows, and **auto-hides unfilled/missed/future rows** without deleting them.
- **On-Open Missing-Dates Popup & Telegram `/missing` Audit:**
  - Opening the Google Sheet displays a popup summarizing missing dates in the current month up to yesterday.
  - Telegram `/missing` command (available to both group members and admin) provides an interactive Year & Month picker showing updated and missing dates.
- **Clean Organized Admin Menu (`/timings` & `/secrets`):**
  - Keeps the Admin DM slash menu clean with **7 regular commands** plus **2 organized folders** (`/timings` and `/secrets`), with **`✖️ Close`** buttons to prevent accidental clicks and **`⬅️ Back / Cancel`** buttons on input prompts.
- **Smart Human-Friendly Intimations, Watchdog & Hidden Technical Logs:**
  - Covers failure, partial-success, and mismatch cases (e.g., Sheet OK + Screenshot failed, Screenshot OK + Sheet failed, both failed, read-back data/location/quantity/crop mismatches, login issues, ERP load failures, empty tables, script crashes, and a 15-minute silent failure watchdog).
  - Raw logs, tracebacks, and mismatch details stay hidden behind a **`🔍 View Technical Log`** button (expandable in Admin DM; blocked for non-admins in Group and routed privately to Admin DM if tapped in Group by Admin).
  - Admin can toggle clean Group intimations **ON/OFF** via `/timings` -> `Group Alerts` (or `/group_alerts`).
- **One-Tap `/sync_now` Recovery (OCR & Table Image Generator):**
  - Interactive Year -> Month -> Date picker (+ quick `Check Today`) that inspects whether Google Sheet data or the Telegram screenshot is missing for a chosen date:
    - **Screenshot present, Sheet missing:** Auto-downloads the stored Telegram screenshot and runs Gemini OCR to fill Google Sheets without manual forwarding or typing dates.
    - **Sheet present, Screenshot missing:** Renders a clean stock table PNG image (with bold `Total` row) directly from Google Sheet numbers via Pillow and posts it to the chosen target (`Group`, `Personal`, or `All`).
- **Safe `/revert_today` Undo:**
  - 2-step confirmation for the current business date only — clears today's `Daily Data Entry` rows to one clean pending row, auto-hides today in `Monthly Report`, and deletes today's logged Telegram screenshots/messages without touching past dates.
- **Manual Gemini AI Photo Fallback:** Uploading or forwarding a closing stock screenshot photo in Telegram with a date caption extracts all location rows via Gemini OCR and updates the sheet automatically.

---

## Repository Files Overview

| File Path in GitHub Repo | Purpose | Values to Customize Before Use |
| :--- | :--- | :--- |
| `Closing_Stock_Report_Template.xlsx` | Blank Google Sheets template (`Monthly Report` & `Daily Data Entry`) | Import into Google Sheets first |
| `Code.gs` | Google Apps Script backend, scheduler, Telegram webhook, `/sync_now`, `/revert_today`, `/timings`, `/secrets` & sheet builder | Bot Token, Gemini Key, Secret Key, Chat/User IDs, ERP & GitHub details |
| `asonstock.py` | Python Selenium scraper, Pillow table renderer, dynamic cropper, smart alerts & Telegram reporter | Bot Token, Chat/User IDs, Web App URL, Secret Key, fallback ERP details |
| `.github/workflows/main.yml` | GitHub Actions workflow (`workflow_dispatch` runner) | None (unless changing branch or script name) |
| `requirements.txt` | Python dependencies (`selenium`, `requests`, `pillow`) | None |
| `LICENSE` | CC BY-NC 4.0 License | None |

---

## Step 1: Create Telegram Bot & Get Bot Token + Chat IDs

1. Open Telegram, search for **`@BotFather`**, and send `/newbot`.
2. Follow the prompts to set a display name and a username ending in `bot`.
3. Copy the **HTTP API Token** provided by `@BotFather` (example: `123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ`). Keep this private.
4. Get your numeric **Admin Telegram User ID** (e.g., `987654321`) by messaging `@userinfobot`.
5. Create a **Private Telegram Group**, add your bot to the group, promote the bot to **Admin** (needed for `/missing` and `/revert_today` message cleanup), send one message in the group, and get the numeric **Group Chat ID** (supergroups start with `-100`, e.g., `-1001234567890`).

---

## Step 2: Create GitHub Personal Access Token (PAT)

1. Log in to **GitHub.com**, click your **Profile Picture** (top right) > **Settings**.
2. In the left sidebar, scroll to **Developer settings** > **Personal access tokens** > **Tokens (classic)**.
3. Click **Generate new token** > **Generate new token (classic)**.
4. Add a **Note** (e.g., `Stock Report Trigger`), set **Expiration** to **No expiration**, and check **`workflow`** (which also selects `repo` scopes needed to trigger workflows).
5. Click **Generate token** at the bottom and **copy the token immediately** (`ghp_...`). You will save this via Telegram `/secrets` in Step 6.

---

## Step 3: Set Up the Google Sheet from the Template

1. Download **`Closing_Stock_Report_Template.xlsx`** from this repository.
2. Open **Google Sheets** (`sheets.google.com`) > **File** > **Import** > **Upload** > select `Closing_Stock_Report_Template.xlsx` > choose **Create new spreadsheet** > **Import data**.
3. Verify that both tabs exist in the new spreadsheet:
   - `Monthly Report`
   - `Daily Data Entry`
4. On `Monthly Report`, format cell **`A2`** as a Date (**Format** > **Number** > **Custom date and time** > `Month Year` / `mmmm yyyy`) and add **Data validation** (**Data** > **Data validation** > **Is valid date**) so double-clicking `A2` opens a calendar picker.
5. *(Recommended)* Protect `Monthly Report` (**Data** > **Protect sheets and ranges**) and select **Except certain cells** > **`A2`** so users can switch months without accidentally editing formulas.

---

## Step 4: Configure & Deploy `Code.gs` in Google Apps Script

### What to Fill in `Code.gs` Before Saving
Replace these placeholders in the top configuration section of `Code.gs`:

- `TELEGRAM_BOT_TOKEN`: Your `@BotFather` token.
- `GEMINI_API_KEY`: Your Google AI Studio API key (for manual screenshot photo OCR & `/sync_now` OCR).
- `SECRET_KEY`: Any custom private secret string of your choice (e.g., `MY_CUSTOM_SECRET_KEY_2026`) — must match `SECRET_KEY` in `asonstock.py`.
- `MY_ADMIN_USER_ID`: Your numeric Admin Telegram User ID.
- `MY_PRIVATE_GROUP_ID`: Your numeric Private Telegram Group ID (e.g., `-1001234567890`).
- `DEFAULT_CONFIG`:
  - `ERP_REPORT_URL`: URL of your web ERP's stock report page.
  - `USERNAME` & `PASSWORD`: Your ERP login credentials.
  - Selectors (`USER_SEL`, `PASS_SEL`, `ALL_BTN_SEL`, `STOCK_LOC_SEL`, `GRID_CONTAINER_ID`, `ROW_BASE_XPATH`, `CROP_BOTTOM_RIGHT_XPATH`): Adjust to match your ERP's HTML/XPath elements (or update live later by pasting element HTML/XPath into Admin DM).
  - `GITHUB_OWNER`: Your GitHub username or organization name.
  - `GITHUB_REPO`: Your GitHub repository name.

### How to Deploy `Code.gs`
1. In your Google Sheet, go to **Extensions** > **Apps Script**.
2. Delete any placeholder code in `Code.gs`, paste your configured `Code.gs` code, and click **Save** (floppy disk icon).
3. Click **Deploy** (top right) > **New deployment**.
4. Click the **gear icon** next to *Select type* > select **Web app**.
5. Set **Description** (e.g., `v1`), **Execute as**: **Me**, and **Who has access**: **Anyone** (required for Telegram webhooks and GitHub Actions requests; protected by `SECRET_KEY` and user/chat ID checks).
6. Click **Deploy**, authorize permissions when prompted, and **copy the Web App URL** ending in `/exec`.
   *(Important: Whenever you edit `Code.gs` in the future, always deploy via **Deploy > Manage deployments > Edit (Pencil) > Version: New version > Deploy** so changes go live while keeping the same `/exec` URL.)*
7. **Connect Telegram Webhook:** Open this URL in any browser (replacing `<BOT_TOKEN>` and `<WEB_APP_URL>`):
   `https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=<WEB_APP_URL>`
   Confirm the browser displays `{"ok":true,"result":true,...}`.
8. **Initialize Triggers & Menus:** Reload your Google Sheet, then click **🛠️ Advanced Settings** > **⚙️ Setup Triggers & Commands** in the top menu bar.

---

## Step 5: Configure & Upload GitHub Repository Files

### What to Fill in `asonstock.py` Before Committing
Replace these placeholders at the top of `asonstock.py`:

- `GROUP_CHAT_ID`: Same private Telegram group ID as `MY_PRIVATE_GROUP_ID` (as a string, e.g., `"-1001234567890"`).
- `ADMIN_CHAT_ID`: Same admin Telegram user ID as `MY_ADMIN_USER_ID` (as a string, e.g., `"987654321"`).
- `BOT_TOKEN`: Same `@BotFather` token as `TELEGRAM_BOT_TOKEN`.
- `WEB_APP_URL`: The `/exec` Web App URL copied in Step 4.
- `SECRET_KEY`: The exact same custom `SECRET_KEY` string set in `Code.gs`.
- `CONFIG` fallback values: `ERP_REPORT_URL`, `USERNAME`, and `PASSWORD` (used only if the live fetch from Apps Script fails; live updates via Telegram override these automatically).

### Where to Place Each File in Your GitHub Repository
1. **`requirements.txt`** (repository root): Create via **Add file > Create new file**, name it `requirements.txt`, paste `selenium`, `requests`, `pillow`, and commit.
2. **`asonstock.py`** (repository root): Create via **Add file > Create new file**, name it `asonstock.py`, paste your configured Python code, and commit.
3. **`.github/workflows/main.yml`** (inside workflows folder): Create via **Add file > Create new file**, type `.github/workflows/main.yml` as the filename (GitHub creates the `.github` and `workflows` folders automatically), paste the `main.yml` workflow code, and commit.

---

## Step 6: Save GitHub Token via Telegram & Run a Private Test

1. Open a private DM with your Telegram bot, tap `/secrets` > **🔐 Set GitHub Token**, and send your GitHub PAT (`ghp_...`).
2. Send `/status` to confirm schedules (`11:45 PM` daily, `12:05 AM` festival eve), `Group Alerts: 🔕 OFF (Admin Only)`, `GitHub API: ✅ Connected`, and credentials (password and selectors stay hidden until toggled via inline buttons).
3. Send `/run_now` and tap **👤 Personal Only** to run a private test first. Verify that the cropped stock screenshot arrives in your DM and both Google Sheet tabs update cleanly before running for the group. You can also test `/revert_today` to undo a test run cleanly.

---

## Telegram Commands Reference

### Group Menu (`GROUP_CHAT_ID`)
- `/missing` — Interactive Year & Month picker displaying updated and missing stock report dates.

### Admin Private DM Menu (`ADMIN_CHAT_ID` — 7 Regular Commands + 2 Folders)
- `/status` — View schedule, next run time, group alert status, and masked credentials/selectors (with Show/Hide inline toggles).
- `/run_now` — Trigger an immediate report (`Personal Only`, `Group Only`, or `All`).
- `/revert_today` — 2-step safe undo for today's run (clears today's sheet rows, hides today in Monthly Report, and deletes today's logged Telegram posts).
- `/sync_now` — Interactive Year -> Month -> Date picker (+ quick `Check Today` & `Close`) to sync missing Sheet data via Gemini OCR or generate a missing stock table image from Google Sheets.
- `/missing` — Check missing stock report dates by Year & Month.
- `/run_at` — Schedule a one-time custom run time for today/tonight only.
- `/cancel_override` — Cancel today's `/run_at` override and restore normal/festival schedule.
- `/timings` — Folder for `Set Daily Time`, `Set Festival Time`, and `Group Alerts` (`ON / OFF`), with `✖️ Close` and `⬅️ Back / Cancel` on prompts.
- `/secrets` — Folder for `Update Username`, `Update Password`, `Set GitHub Token`, `Update URL`, `Gemini API Key`, `Group Chat ID`, `GitHub Owner`, `GitHub Repo`, `GitHub Branch`, `Sheet Title`, and `Reset Selectors`, with `✖️ Close` and `⬅️ Back / Cancel` on prompts.

---

## 📜 License

This project is licensed under **CC BY-NC 4.0** — see the [LICENSE](LICENSE) file for details.

---

## Tech Stack

- **Automation & Scraping:** Python, Selenium WebDriver, Pillow (PIL), Requests
- **Workflow Runner:** GitHub Actions (YAML — `workflow_dispatch`)
- **Backend, Scheduler & Bot Webhook:** Google Apps Script (JavaScript)
- **Data Ledger & Monthly Dashboard:** Google Sheets
- **Notifications, Controls & OCR:** Telegram Bot API, Gemini API
