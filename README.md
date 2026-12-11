# Automated Closing Stock Report Bot (ERP, Sheets & Telegram) 

## (Setup & Deployment Guide)

A complete step-by-step guide to set up, configure, and run the automated Closing Stock reporting system using **Google Sheets**, **Google Apps Script**, **GitHub Actions (Python + Selenium)**, and **Telegram**.

---

## What This System Does

- Scrapes location-wise closing stock data dynamically for **1 to 10+ locations** from your ERP report page.
- Crops the stock report screenshot dynamically to fit the exact number of active location rows.
- Updates **Daily Data Entry** without touching past dates and dynamically rebuilds **Monthly Report** with live formulas, totals, and auto-hidden empty/future rows.
- Displays a centered missing-dates popup when opening the spreadsheet.
- Posts reports to your private Telegram Group and sends **all errors/debug screenshots strictly to the Admin DM** so group members are never confused.
- Lets the Admin update credentials, URL, selectors, timings, and triggers remotely from Telegram.
- Supports manual photo upload in Telegram using Gemini OCR as a fallback.

---

## Repository Files Overview

| File Path in GitHub Repo | Purpose | Secret / Placeholder Edits Needed? |
| :--- | :--- | :--- |
| `Closing_Stock_Report_Template.xlsx` | Blank Google Sheets template (`Monthly Report` & `Daily Data Entry`) | No (import into Google Sheets first) |
| `Code.gs` | Google Apps Script backend, scheduler, Telegram webhook & sheet builder | Yes (replace config constants at top) |
| `asonstock.py` | Python Selenium scraper, dynamic cropper & Telegram reporter | Yes (replace config constants at top) |
| `.github/workflows/main.yml` | GitHub Actions workflow (`workflow_dispatch` runner) | No (unless changing branch/file names) |
| `requirements.txt` | Python dependencies (`selenium`, `requests`, `pillow`) | No |
| `README.md` | Project documentation | No |

---

## Step 1: Create Telegram Bot & Get Bot Token + Chat IDs

1. Open Telegram, search for **`@BotFather`**, and send `/newbot`.
2. Follow the prompts to name your bot and choose a username ending in `bot`.
3. Copy the **HTTP API Token** given by `@BotFather` (example format: `123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ`). Keep this secret.
4. Get your **Admin Telegram User ID** (numeric ID, e.g., `987654321`) by messaging `@userinfobot` or checking bot update logs.
5. Create a **Private Telegram Group**, add your bot to the group, promote the bot to **Admin**, send a message in the group, and obtain the numeric **Group Chat ID** (supergroups start with `-100`, e.g., `-1001234567890`).

---

## Step 2: Create GitHub Personal Access Token (PAT)

1. Log in to **GitHub.com**, click your **Profile Picture** (top right) > **Settings**.
2. Scroll down the left sidebar to **Developer settings** > **Personal access tokens** > **Tokens (classic)**.
3. Click **Generate new token** > **Generate new token (classic)**.
4. Enter a **Note** (e.g., `Stock Bot Trigger`), set **Expiration** to **No expiration**, and check **`workflow`** (this automatically selects `repo` scopes needed for private repos and workflow dispatches).
5. Click **Generate token** at the bottom and **immediately copy** the generated token (`ghp_...`). You will save this via Telegram `/github_token` later.

---

## Step 3: Set Up the Google Sheet from the Template

1. Download **`Closing_Stock_Report_Template.xlsx`** from this repository.
2. Go to **Google Sheets** (`sheets.google.com`) > **File** > **Import** > **Upload** > select `Closing_Stock_Report_Template.xlsx` > choose **Create new spreadsheet** > **Import data**.
3. Open the newly created Google Sheet and verify both tabs exist:
   - `Monthly Report`
   - `Daily Data Entry`
4. Format cell **`A2`** on `Monthly Report` as a Date (`Format` > `Number` > `Custom date and time` > `Month Year` / `mmmm yyyy`) and set **Data validation** (`Data` > `Data validation` > `Is valid date`) so double-clicking `A2` opens a calendar picker.
5. *(Optional)* Protect `Monthly Report` (`Data` > `Protect sheets and ranges`) and add **`A2`** under **Except certain cells** so users can switch months safely.

---

## Step 4: What to Fill Before Copying `Code.gs`

Before copying `Code.gs`, prepare these values to replace in the top configuration block:

- `TELEGRAM_BOT_TOKEN`: Bot token from `@BotFather`.
- `GEMINI_API_KEY`: API key from Google AI Studio (used only when someone uploads a stock photo manually in Telegram).
- `SECRET_KEY`: A private secret string (e.g., `MY_PRIVATE_STOCK_KEY_2026`) used by `asonstock.py` to authenticate `GET` and `POST` calls to your Apps Script Web App.
- `MY_ADMIN_USER_ID`: Numeric Telegram User ID of the Admin.
- `MY_PRIVATE_GROUP_ID`: Numeric Telegram Chat ID of the report group (e.g., `-100...`).
- `DEFAULT_CONFIG`:
  - `QUANTO_URL`: Your stock report URL.
  - `USERNAME` & `PASSWORD`: Your ERP login credentials.
  - `GITHUB_OWNER`: Your GitHub username or organization name.
  - `GITHUB_REPO`: Your GitHub repository name (e.g., `Zap-Stock-Bot`).
  - `GITHUB_WORKFLOW`: `main.yml`
  - `GITHUB_BRANCH`: `main`

### How to Add & Deploy `Code.gs` in Google Sheets

1. In your Google Sheet, click **Extensions** > **Apps Script**.
2. Delete any existing code in `Code.gs`, paste your filled `Code.gs` code, and click **Save** (floppy disk icon).
3. **Deploy as Web App:**
   - Click **Deploy** (top right) > **New deployment**.
   - Click the **gear icon** next to *Select type* > choose **Web app**.
   - Set **Description** (e.g., `Stock Bot v1`), **Execute as**: **Me**, and **Who has access**: **Anyone** (required so Telegram webhooks and GitHub Actions can reach the endpoint; access is guarded by `SECRET_KEY` and `MY_ADMIN_USER_ID` / `MY_PRIVATE_GROUP_ID`).
   - Click **Deploy**, authorize permissions if prompted, and **copy the Web App URL** ending in `/exec`.
4. **Connect Telegram Webhook to the Web App URL:**
   - Open this URL in your browser (replacing `<BOT_TOKEN>` and `<WEB_APP_URL>`):
     `https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=<WEB_APP_URL>`
   - Confirm the response shows `"ok":true`.
5. **Initialize Sheet Triggers & Telegram Menus:**
   - Reload your Google Sheet.
   - Click **🛠️ Advanced Settings** > **⚙️ Setup Triggers & Commands** and approve permissions.

---

## Step 5: What to Fill Before Copying `asonstock.py` & `main.yml`

Before copying `asonstock.py`, prepare these values to replace at the top of the script:

- `GROUP_CHAT_ID`: Same private Telegram group ID as `MY_PRIVATE_GROUP_ID` (string, e.g., `"-1001234567890"`).
- `ADMIN_CHAT_ID`: Same admin Telegram user ID as `MY_ADMIN_USER_ID` (string, e.g., `"987654321"`).
- `BOT_TOKEN`: Same `@BotFather` token as `TELEGRAM_BOT_TOKEN`.
- `WEB_APP_URL`: The `/exec` Web App URL copied in Step 4.
- `SECRET_KEY`: The exact same `SECRET_KEY` string used in `Code.gs`.
- `CONFIG` fallback values: `QUANTO_URL`, `USERNAME`, and `PASSWORD` (used only if the live config fetch from Apps Script fails; live Telegram updates override them at runtime).

For **`main.yml`** and **`requirements.txt`**:
- No secrets are stored in `main.yml` or `requirements.txt`.
- `main.yml` uses `workflow_dispatch` (no static `cron` schedule, preventing GitHub cron queue delays).

### Where to Save Each File in GitHub

1. Open your GitHub repository (`https://github.com/<GITHUB_OWNER>/<GITHUB_REPO>`).
2. Create **`requirements.txt`** in the repository root (`Add file` > `Create new file` > name it `requirements.txt` > paste `selenium`, `requests`, `pillow` > commit).
3. Create **`asonstock.py`** in the repository root (`Add file` > `Create new file` > name it `asonstock.py` > paste filled Python code > commit).
4. Create **`.github/workflows/main.yml`** inside the workflows folder (`Add file` > `Create new file` > type `.github/workflows/main.yml` so GitHub creates the `.github` and `workflows` folders automatically > paste `main.yml` > commit).

---

## Step 6: Save GitHub Token via Telegram & Test

1. In your private Telegram DM with your bot, send:
   `/github_token <YOUR_GITHUB_PAT>`
2. Send `/status` to verify timings (`11:45 PM` daily, `12:05 AM` festival eve), `GitHub API: ✅ Connected`, and credentials (password and selectors stay hidden until toggled).
3. Send `/run_now` and tap **👤 Personal Only** to run a private test first. Confirm the cropped screenshot arrives in your DM and the Google Sheet updates cleanly before running for the group.
