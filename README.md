# Daily-AsOn-Stock-Automation-From-Quantosaas

End-to-end daily closing stock automation that scrapes location-wise stock data from a web ERP, dynamically crops the stock table screenshot for 1 to 10+ locations, updates a Google Sheet ledger and dynamic monthly report, posts reports to Telegram, and routes all errors privately to the Admin DM.

---

## Architecture Overview

1. **Google Apps Script (`Code.gs`) — Control Center & Storage**
   - Stores live configuration (ERP credentials, URL, selectors, daily schedule, festival eve schedule, and GitHub PAT) in `PropertiesService` (`ScriptProperties`).
   - Protects `doGet` and `doPost` endpoints using an internal `SECRET_KEY`. Never returns `GITHUB_TOKEN` in `doGet` responses.
   - Plans tonight's run every day at **10:00 AM IST** (`planTodaysStockTrigger`) and triggers GitHub Actions via `workflow_dispatch` API at the scheduled time (`executeScheduledGitHubDispatch`), avoiding static GitHub cron queue delays.
2. **GitHub Actions + Python (`main.yml`, `asonstock.py`, `requirements.txt`) — Scraper & Cropper**
   - Fetches live configuration from Apps Script at startup; falls back to default `CONFIG` values only if the fetch fails.
   - Extracts all valid location rows (`1` to `10+`) and reads each row's location label geometrically to the left of the quantity cell.
   - Crops from `#gridResultContainer` top-left to the last valid row's Sale Price cell (`div[5]`).
   - Sends errors and debug screenshots **only** to the Admin DM (`ADMIN_CHAT_ID`), never to the Group (`GROUP_CHAT_ID`).
3. **Google Sheets (`Daily Data Entry` & `Monthly Report`)**
   - `Daily Data Entry`: Stores raw daily rows (`Date`, `Location`, `Closing Qty`, `Cost w/o Tax`, `Cost w/ Tax`, `Sale w/o Tax`, `Sale w/ Tax`, `%`, `Mark Up %`, `Mark Down %`) and dynamically adjusts rows for the target date without altering historical dates.
   - `Monthly Report`: Rebuilds dynamically for the month selected in cell `A2` (with sheet protection keeping `A2` editable), links populated rows via formulas + yellow `Total` rows, and auto-hides empty/unfilled/future rows without deleting them. Shows a centered missing-dates popup on open.

---

## Secrets & Placeholders to Replace

Before deploying a live instance, replace every placeholder below with your own private values:

| Placeholder | Where It Appears | What to Fill In |
| :--- | :--- | :--- |
| `YOUR_TELEGRAM_BOT_TOKEN` | `Code.gs`, `asonstock.py` | Bot token from `@BotFather` |
| `YOUR_GEMINI_API_KEY` | `Code.gs` | Google AI Studio Gemini API key for manual photo OCR |
| `YOUR_INTERNAL_SECRET_KEY` | `Code.gs`, `asonstock.py` | Shared secret string matching `doGet` and `doPost` |
| `MY_ADMIN_USER_ID` / `ADMIN_CHAT_ID` | `Code.gs`, `asonstock.py` | Numeric Telegram user ID of the bot admin |
| `MY_PRIVATE_GROUP_ID` / `GROUP_CHAT_ID` | `Code.gs`, `asonstock.py` | Numeric Telegram chat ID of the private report group (e.g. `-100...`) |
| `YOUR_ERP_REPORT_URL` | `Code.gs`, `asonstock.py` | Target stock report URL (or update via Telegram `/url`) |
| `YOUR_ERP_USERNAME` / `YOUR_ERP_PASSWORD` | `Code.gs`, `asonstock.py` | ERP login credentials (or update via `/username` & `/password`) |
| `YOUR_GITHUB_USERNAME_OR_ORG` | `Code.gs` (`DEFAULT_CONFIG.GITHUB_OWNER`) | GitHub account or organization owning the repo |
| `YOUR_GITHUB_REPOSITORY_NAME` | `Code.gs` (`DEFAULT_CONFIG.GITHUB_REPO`) | GitHub repository name (e.g. `Zap-Stock-Bot`) |
| `GITHUB_TOKEN` (via `/github_token`) | Telegram Admin DM (`ScriptProperties`) | Classic GitHub PAT with `workflow` (and `repo`) scope |

---

## Step-by-Step Setup

1. **Create a Private GitHub Repository** and add `.github/workflows/main.yml`, `asonstock.py`, `requirements.txt`, `Code.gs`, and `README.md`.
2. **Create & Deploy Google Apps Script**:
   - Paste `Code.gs` into your Google Sheet's Apps Script editor, replace all placeholders, and save.
   - Click **Deploy > Manage deployments > Edit > Version: New version > Deploy**.
3. **Initialize Triggers & Telegram Menus**:
   - Reload the Google Sheet, then click **🛠️ Advanced Settings > ⚙️ Setup Triggers & Commands**.
   - Set the Telegram bot webhook URL to your deployed Apps Script Web App `/exec` URL.
4. **Set GitHub Token & Test Privately**:
   - In Telegram Admin DM, send `/github_token <YOUR_TOKEN>`.
   - Send `/run_now` and choose **👤 Personal Only** to verify data and cropped screenshot delivery to your DM before sending to the group.

---

## Timing, Festival Eve & Cutoff Rules

- **Normal Days:** Default `23:45` (11:45 PM IST), changeable via `/set_time`.
- **Festival Eve (2026–2035):** Checks if tomorrow is a configured major festival (New Year Jan 1, Christmas Dec 25, or yearly Pongal, Ramzan, Bakrid, Diwali dates); if so, schedules tonight's run at `FESTIVAL_TIME` (default `00:05` AM IST).
- **8:00 AM IST Cutoff:** Runs strictly before `08:00` AM IST log under the previous day's date; runs from `08:00` AM IST onwards log under the current date.

---

## Telegram Commands

- **Group Menu (`GROUP_CHAT_ID`):** `/missing` only (interactive `This Month` and `Select Date` -> available years -> months up to current month).
- **Admin DM (`ADMIN_CHAT_ID`):** `/status` (with inline Show/Hide Password & Selectors toggles), `/run_now` (`Personal Only` / `Group Only` / `All`), `/missing`, `/run_at`, `/cancel_override`, `/set_time`, `/festival_time`, `/username`, `/password`, `/github_token`, `/url`, `/reset_selectors`, plus direct paste of `outerHTML`/XPath/CSS selectors and Gemini photo OCR uploads.
