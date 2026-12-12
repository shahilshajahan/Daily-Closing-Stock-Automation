// ================= CONFIGURATION =================
// Replace placeholders below with your actual bot token, Gemini API key, custom secret key, and IDs
const TELEGRAM_BOT_TOKEN = "YOUR_TELEGRAM_BOT_TOKEN";
const GEMINI_API_KEY = "YOUR_GEMINI_API_KEY";
const SHEET_NAME = "Daily Data Entry";
const REPORT_SHEET_NAME = "Monthly Report";
const SECRET_KEY = "YOUR_CUSTOM_SECRET_KEY";

const MY_ADMIN_USER_ID = 0;    // Replace with numeric Admin Telegram User ID (e.g. 123456789)
const MY_PRIVATE_GROUP_ID = 0; // Replace with numeric Private Group Chat ID (e.g. -1001234567890)

// Default Settings, Selectors & Schedule Config
const DEFAULT_CONFIG = {
  ERP_REPORT_URL: "YOUR_ERP_REPORT_URL",
  USERNAME: "YOUR_ERP_USERNAME",
  PASSWORD: "YOUR_ERP_PASSWORD",
  USER_SEL: "//input[@type='text']",
  PASS_SEL: "//input[@type='password']",
  ALL_BTN_SEL: "//input[@ng-model='SearchCondition.reporttype' and @value='3']",
  STOCK_LOC_SEL: "//td[normalize-space(text())='STOCK LOCATION']",
  GRID_CONTAINER_ID: "gridResultContainer",
  ROW_BASE_XPATH: '//*[@id="gridResultContainer"]/div/div[5]/div[3]/div',
  CROP_BOTTOM_RIGHT_XPATH: '//*[@id="gridResultContainer"]/div/div[5]/div[3]/div/div[3]/div[5]',
  // Dynamic Timing, Alerts, API Keys & GitHub Trigger Settings
  DAILY_TIME: "23:45",           // Default Normal Days: 11:45 PM IST
  FESTIVAL_TIME: "00:05",        // Default Festival Eve: 12:05 AM IST (logs previous Eve business date)
  GROUP_ALERTS_ENABLED: "false", // Default OFF (Admin DM Only); toggle anytime via /timings or /group_alerts
  GEMINI_API_KEY: GEMINI_API_KEY,
  PRIVATE_GROUP_ID: String(MY_PRIVATE_GROUP_ID),
  GITHUB_OWNER: "YOUR_GITHUB_USERNAME_OR_ORG",
  GITHUB_REPO: "YOUR_GITHUB_REPOSITORY_NAME",
  GITHUB_WORKFLOW: "main.yml",
  GITHUB_BRANCH: "main",
  GITHUB_TOKEN: ""               // Set privately via Telegram /secrets -> Set GitHub Token
};

const SELECTOR_KEYS = [
  "USER_SEL", "PASS_SEL", "ALL_BTN_SEL", "STOCK_LOC_SEL",
  "GRID_CONTAINER_ID", "ROW_BASE_XPATH", "CROP_BOTTOM_RIGHT_XPATH"
];

// Fixed Annual Festival Dates (Every Year): New Year (Jan 1) & Christmas (Dec 25)
const FIXED_FESTIVALS_MM_DD = ["01-01", "12-25"];

// Yearly Major Annual / Lunar Festival Dates (2026 - 2035)
const YEARLY_FESTIVALS_YYYY_MM_DD = [
  "2026-01-15", "2026-03-21", "2026-05-28", "2026-11-08",
  "2027-01-15", "2027-03-10", "2027-05-17", "2027-10-29",
  "2028-01-15", "2028-02-27", "2028-05-06", "2028-10-17",
  "2029-01-14", "2029-02-15", "2029-04-25", "2029-11-05",
  "2030-01-14", "2030-02-05", "2030-04-14", "2030-10-26",
  "2031-01-15", "2031-01-25", "2031-04-03", "2031-11-14",
  "2032-01-15", "2032-01-14", "2032-03-23", "2032-11-02",
  "2033-01-14", "2033-01-03", "2033-03-12", "2033-10-22", "2033-12-23",
  "2034-01-14", "2034-03-01", "2034-11-10", "2034-12-12",
  "2035-01-15", "2035-02-19", "2035-10-30", "2035-12-02"
];

const MONTH_NAMES_FULL = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
];
const MONTH_NAMES_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"
];
const DAY_NAMES_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// =================================================

function getConfig() {
  const props = PropertiesService.getScriptProperties();
  const saved = props.getProperties();
  const cfg = {};
  for (let key in DEFAULT_CONFIG) {
    cfg[key] = (saved[key] !== undefined && saved[key] !== "") ? saved[key] : DEFAULT_CONFIG[key];
  }
  return cfg;
}

function getPrivateGroupId() {
  const raw = getConfig().PRIVATE_GROUP_ID;
  const num = Number(raw);
  return (!isNaN(num) && num !== 0) ? num : MY_PRIVATE_GROUP_ID;
}

function updateConfig(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, value);
}

function resetAllSelectorsToDefault() {
  const props = PropertiesService.getScriptProperties();
  for (let i = 0; i < SELECTOR_KEYS.length; i++) {
    const key = SELECTOR_KEYS[i];
    props.setProperty(key, DEFAULT_CONFIG[key]);
  }
  try {
    SpreadsheetApp.getUi().alert("✅ All Selectors have been reset to defaults! (Your Token & Timings are kept safe)");
  } catch (e) {}
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function sendTelegramMessage(chatId, text, parseMode, replyMarkup) {
  const url = "https://api.telegram.org/bot" + TELEGRAM_BOT_TOKEN + "/sendMessage";
  const payload = { chat_id: chatId, text: text };
  if (parseMode) payload.parse_mode = parseMode;
  if (replyMarkup) payload.reply_markup = replyMarkup;

  const res = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  try {
    const json = JSON.parse(res.getContentText());
    if (json && json.ok && json.result && json.result.message_id) {
      return json.result.message_id;
    }
  } catch (e) {}
  return null;
}

function deleteTelegramMessage(chatId, messageId) {
  const url = "https://api.telegram.org/bot" + TELEGRAM_BOT_TOKEN + "/deleteMessage";
  try {
    const res = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({ chat_id: chatId, message_id: messageId }),
      muteHttpExceptions: true
    });
    const json = JSON.parse(res.getContentText());
    return !!(json && json.ok);
  } catch (e) {
    return false;
  }
}

function answerCallbackQuery(callbackQueryId, text, showAlert) {
  const url = "https://api.telegram.org/bot" + TELEGRAM_BOT_TOKEN + "/answerCallbackQuery";
  const payload = { callback_query_id: callbackQueryId };
  if (text) payload.text = text;
  if (showAlert) payload.show_alert = true;
  UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
}

function editTelegramMessage(chatId, messageId, text, parseMode, replyMarkup) {
  const url = "https://api.telegram.org/bot" + TELEGRAM_BOT_TOKEN + "/editMessageText";
  const payload = { chat_id: chatId, message_id: messageId, text: text };
  if (parseMode) payload.parse_mode = parseMode;
  if (replyMarkup) payload.reply_markup = replyMarkup;
  UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
}

// ---------------- ADMIN FOLDER MENUS: /timings & /secrets ----------------

function buildTimingsFolderView() {
  const props = PropertiesService.getScriptProperties();
  const cfg = getConfig();
  const nextInfo = props.getProperty("NEXT_SCHEDULED_INFO") || "Not scheduled yet";
  const isAlertsOn = (String(cfg.GROUP_ALERTS_ENABLED).toLowerCase() === "true");

  let msg = "⏰ <b>TIMINGS & ALERTS SETTINGS</b>\n\n";
  msg += "• <b>Daily Time:</b> <code>" + formatTime12h(cfg.DAILY_TIME) + " (" + cfg.DAILY_TIME + ")</code>\n";
  msg += "• <b>Festival Eve Time:</b> <code>" + formatTime12h(cfg.FESTIVAL_TIME) + " (" + cfg.FESTIVAL_TIME + ")</code>\n";
  msg += "• <b>Next Run:</b> <code>" + escapeHtml(nextInfo) + "</code>\n";
  msg += "• <b>Group Alerts:</b> " + (isAlertsOn ? "🔔 ON (Group + Admin)" : "🔕 OFF (Admin Only)") + "\n\n";
  msg += "Select an option below to update:";

  const kb = {
    inline_keyboard: [
      [
        { text: "🕒 Set Daily Time", callback_data: "cfg_prompt:DAILY_TIME" },
        { text: "🎉 Set Festival Time", callback_data: "cfg_prompt:FESTIVAL_TIME" }
      ],
      [
        {
          text: isAlertsOn ? "🔔 Group Alerts: ON (Tap to Change)" : "🔕 Group Alerts: OFF (Tap to Change)",
          callback_data: "cfg_open:group_alerts"
        }
      ],
      [
        { text: "✖️ Close", callback_data: "cfg_close:timings" }
      ]
    ]
  };
  return { text: msg, keyboard: kb };
}

function buildSecretsFolderView() {
  const cfg = getConfig();
  const tokenStatus = cfg.GITHUB_TOKEN ? "✅ Connected" : "❌ Not Set";
  const geminiStatus = cfg.GEMINI_API_KEY ? "✅ Set (Hidden)" : "❌ Not Set";
  let sheetTitle = "Unknown";
  try {
    sheetTitle = SpreadsheetApp.getActiveSpreadsheet().getName();
  } catch (e) {}

  let msg = "🔐 <b>PRIVATE CONFIG & SECRETS</b>\n\n";
  msg += "• <b>ERP Username:</b> <code>" + escapeHtml(cfg.USERNAME) + "</code>\n";
  msg += "• <b>ERP Password:</b> <code>••••••••</code> <i>(Hidden)</i>\n";
  msg += "• <b>ERP Report URL:</b> <code>" + escapeHtml(cfg.ERP_REPORT_URL) + "</code>\n";
  msg += "• <b>Gemini API Key:</b> " + geminiStatus + "\n";
  msg += "• <b>Private Group ID:</b> <code>" + escapeHtml(String(getPrivateGroupId())) + "</code>\n";
  msg += "• <b>GitHub Repo:</b> <code>" + escapeHtml(cfg.GITHUB_OWNER + "/" + cfg.GITHUB_REPO) + "</code> (<code>" + escapeHtml(cfg.GITHUB_BRANCH) + "</code>)\n";
  msg += "• <b>GitHub Token:</b> " + tokenStatus + "\n";
  msg += "• <b>Sheet Title:</b> <code>" + escapeHtml(sheetTitle) + "</code>\n";
  msg += "• <b>Active Selectors:</b> <i>7 configured</i>\n\n";
  msg += "Select an option below to update:";

  const kb = {
    inline_keyboard: [
      [
        { text: "👤 Update Username", callback_data: "cfg_prompt:USERNAME" },
        { text: "🔑 Update Password", callback_data: "cfg_prompt:PASSWORD" }
      ],
      [
        { text: "🔐 Set GitHub Token", callback_data: "cfg_prompt:GITHUB_TOKEN" },
        { text: "🌐 Update URL", callback_data: "cfg_prompt:ERP_REPORT_URL" }
      ],
      [
        { text: "✨ Gemini API Key", callback_data: "cfg_prompt:GEMINI_API_KEY" },
        { text: "👥 Group Chat ID", callback_data: "cfg_prompt:PRIVATE_GROUP_ID" }
      ],
      [
        { text: "🐙 GitHub Owner", callback_data: "cfg_prompt:GITHUB_OWNER" },
        { text: "📦 GitHub Repo", callback_data: "cfg_prompt:GITHUB_REPO" }
      ],
      [
        { text: "🌿 GitHub Branch", callback_data: "cfg_prompt:GITHUB_BRANCH" },
        { text: "📄 Sheet Title", callback_data: "cfg_prompt:SHEET_TITLE" }
      ],
      [
        { text: "🔄 Reset Selectors to Default", callback_data: "cfg_prompt:RESET_SELECTORS" }
      ],
      [
        { text: "✖️ Close", callback_data: "cfg_close:secrets" }
      ]
    ]
  };
  return { text: msg, keyboard: kb };
}

// ---------------- MONTHLY TELEGRAM PHOTO REGISTRY (FOR /sync_now) ----------------

function getPhotoRegKeyForDate(dateStr) {
  if (!dateStr || !/^\d{2}-\d{2}-\d{4}$/.test(dateStr)) return null;
  const parts = dateStr.split("-");
  return "PHOTO_REG_" + parts[2] + "_" + parts[1];
}

function savePhotoRecordForDate(dateStr, fileId, targetMode) {
  const propKey = getPhotoRegKeyForDate(dateStr);
  if (!propKey || !fileId) return;
  const props = PropertiesService.getScriptProperties();
  let map = {};
  try {
    map = JSON.parse(props.getProperty(propKey) || "{}");
  } catch (e) {
    map = {};
  }
  map[dateStr] = {
    file_id: String(fileId),
    target: String(targetMode || "group"),
    ts: Date.now()
  };
  props.setProperty(propKey, JSON.stringify(map));
}

function getPhotoRecordForDate(dateStr) {
  const propKey = getPhotoRegKeyForDate(dateStr);
  if (!propKey) return null;
  const props = PropertiesService.getScriptProperties();
  try {
    const map = JSON.parse(props.getProperty(propKey) || "{}");
    return map[dateStr] || null;
  } catch (e) {
    return null;
  }
}

function deletePhotoRecordForDate(dateStr) {
  const propKey = getPhotoRegKeyForDate(dateStr);
  if (!propKey) return;
  const props = PropertiesService.getScriptProperties();
  try {
    const map = JSON.parse(props.getProperty(propKey) || "{}");
    if (map[dateStr]) {
      delete map[dateStr];
      props.setProperty(propKey, JSON.stringify(map));
    }
  } catch (e) {}
}

function getSheetRowsForDate(targetDateStr) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return [];
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const vals = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
  const rows = [];
  for (let i = 0; i < vals.length; i++) {
    if (normalizeSheetDate(vals[i][0]) === targetDateStr) {
      const qtyVal = vals[i][2];
      const hasNumericQty = qtyVal !== "" && qtyVal !== null && !isNaN(Number(qtyVal));
      if (hasNumericQty) {
        rows.push({
          location: String(vals[i][1] || "").trim(),
          closing_qty: Number(vals[i][2]) || 0,
          cost_wo_tax: Number(vals[i][3]) || 0,
          cost_w_tax: Number(vals[i][4]) || 0,
          sale_wo_tax: Number(vals[i][5]) || 0,
          sale_w_tax: Number(vals[i][6]) || 0
        });
      }
    }
  }
  return rows;
}

// ---------------- /sync_now INTERACTIVE PICKER & DIAGNOSIS ENGINE (ADMIN ONLY) ----------------

function buildSyncYearKeyboard() {
  const nowParts = getIstNowParts();
  const currYear = nowParts.year;
  const todayStr = getCurrentBusinessDateStr();
  const sheetYears = getFilledDatesMap().years;

  const yearSet = {};
  for (let i = 0; i < sheetYears.length; i++) {
    if (sheetYears[i] <= currYear) {
      yearSet[sheetYears[i]] = true;
    }
  }
  yearSet[currYear] = true;

  const sortedYears = Object.keys(yearSet).map(Number).sort();
  const rows = [
    [{ text: "⚡ Check Today (" + todayStr + ")", callback_data: "sync_dt:" + todayStr }]
  ];

  for (let i = 0; i < sortedYears.length; i += 3) {
    const row = [];
    for (let j = i; j < i + 3 && j < sortedYears.length; j++) {
      row.push({
        text: "📆 " + sortedYears[j],
        callback_data: "sync_yr:" + sortedYears[j]
      });
    }
    rows.push(row);
  }
  rows.push([{ text: "✖️ Close", callback_data: "cfg_close:sync" }]);
  return { inline_keyboard: rows };
}

function buildSyncMonthKeyboard(year) {
  const nowParts = getIstNowParts();
  const currYear = nowParts.year;
  const currMonth = nowParts.month - 1;

  const maxMonth = (year < currYear) ? 11 : (year === currYear ? currMonth : -1);
  const rows = [];
  let row = [];

  for (let mIdx = 0; mIdx <= maxMonth; mIdx++) {
    row.push({
      text: MONTH_NAMES_SHORT[mIdx],
      callback_data: "sync_mo:" + year + ":" + mIdx
    });
    if (row.length === 3) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);

  rows.push([{ text: "⬅️ Change Year", callback_data: "sync_home" }]);
  return { inline_keyboard: rows };
}

function buildSyncDateKeyboard(year, month) {
  const nowParts = getIstNowParts();
  const currYear = nowParts.year;
  const currMonth = nowParts.month - 1;
  const currDay = nowParts.day;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const maxDay = (year === currYear && month === currMonth) ? currDay : daysInMonth;
  const pad = function(n) { return n < 10 ? "0" + n : "" + n; };

  const rows = [];
  let row = [];
  for (let d = 1; d <= maxDay; d++) {
    const dateStr = pad(d) + "-" + pad(month + 1) + "-" + year;
    row.push({
      text: pad(d),
      callback_data: "sync_dt:" + dateStr
    });
    if (row.length === 7) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);

  rows.push([
    { text: "⬅️ Months (" + year + ")", callback_data: "sync_yr:" + year },
    { text: "📅 Change Year", callback_data: "sync_home" }
  ]);
  return { inline_keyboard: rows };
}

function buildSyncDiagnosisView(dateStr) {
  const parts = dateStr.split("-");
  const yr = parseInt(parts[2], 10);
  const mo = parseInt(parts[1], 10) - 1;

  const sheetRows = getSheetRowsForDate(dateStr);
  const hasSheet = sheetRows.length > 0;
  const photoRec = getPhotoRecordForDate(dateStr);
  const hasPhoto = !!(photoRec && photoRec.file_id);

  let msg = "🔄 <b>SYNC DIAGNOSIS — " + dateStr + "</b>\n\n";
  msg += "• <b>Google Sheet:</b> " + (hasSheet ? ("✅ Updated (" + sheetRows.length + " location" + (sheetRows.length > 1 ? "s" : "") + ")") : "❌ Missing") + "\n";
  msg += "• <b>Telegram Screenshot:</b> " + (hasPhoto ? "✅ Available" : "❌ Missing") + "\n\n";

  const kbRows = [];

  if (hasPhoto && !hasSheet) {
    msg += "🔎 <b>Issue Found:</b> Screenshot is in Telegram, but Google Sheet is missing.\n";
    msg += "👉 Tap <b>Sync Now</b> below to auto-OCR the screenshot into Google Sheet!";
    kbRows.push([
      { text: "🔄 Sync Now (OCR → Google Sheet)", callback_data: "sync_exec:ocr:" + dateStr }
    ]);
  } else if (hasSheet && !hasPhoto) {
    msg += "🔎 <b>Issue Found:</b> Google Sheet is updated, but Telegram screenshot is missing.\n";
    msg += "👉 Choose where to generate and send the stock table image from Google Sheet:";
    kbRows.push([
      { text: "👥 Sync to Group", callback_data: "sync_exec:img:group:" + dateStr },
      { text: "👤 Sync to Personal", callback_data: "sync_exec:img:personal:" + dateStr }
    ]);
    kbRows.push([
      { text: "📢 Sync to All (Group + Personal)", callback_data: "sync_exec:img:all:" + dateStr }
    ]);
  } else if (hasSheet && hasPhoto) {
    msg += "✅ <b>Already Synced!</b> Both Google Sheet and Telegram Screenshot exist for <code>" + dateStr + "</code>. No action needed.";
  } else {
    msg += "❌ <b>Both Missing!</b> Neither Google Sheet data nor a tracked Telegram screenshot exists for <code>" + dateStr + "</code>.\n\n";
    msg += "<i>Sync Now only works when one side exists. For today use /run_now, or forward an existing screenshot to this bot with caption <code>" + dateStr + "</code>.</i>";
  }

  kbRows.push([
    { text: "⬅️ Pick Date", callback_data: "sync_mo:" + yr + ":" + mo },
    { text: "📅 Change Year", callback_data: "sync_home" }
  ]);
  kbRows.push([
    { text: "✖️ Close", callback_data: "cfg_close:sync" }
  ]);

  return { text: msg, keyboard: { inline_keyboard: kbRows } };
}

// ---------------- SMART HUMAN-FRIENDLY ALERTS & HIDDEN ADMIN LOGS ----------------

function saveSmartAlertLog(alertData) {
  const props = PropertiesService.getScriptProperties();
  const alertId = String(Date.now()).slice(-7) + Math.floor(10 + Math.random() * 89);

  const record = {
    id: alertId,
    date: alertData.date || getCurrentBusinessDateStr(),
    code: alertData.code || "unknown",
    title: alertData.title || "Stock Report Alert",
    admin_summary: alertData.admin_summary || "An issue occurred during today's stock report.",
    tech_log: String(alertData.tech_log || "No technical details captured.").substring(0, 2400),
    time_ist: Utilities.formatDate(new Date(), "Asia/Kolkata", "dd-MM-yyyy hh:mm a")
  };

  props.setProperty("ALERT_LOG_" + alertId, JSON.stringify(record));
  props.setProperty("LAST_ALERT_DATE", record.date);
  props.setProperty("LAST_ALERT_TS", String(Date.now()));

  let ids = [];
  try {
    ids = JSON.parse(props.getProperty("ALERT_LOG_IDS") || "[]");
  } catch (e) {
    ids = [];
  }
  ids.push(alertId);
  while (ids.length > 8) {
    const oldId = ids.shift();
    props.deleteProperty("ALERT_LOG_" + oldId);
  }
  props.setProperty("ALERT_LOG_IDS", JSON.stringify(ids));

  return record;
}

function getSmartAlertLog(alertId) {
  const raw = PropertiesService.getScriptProperties().getProperty("ALERT_LOG_" + alertId);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function buildAdminAlertHtml(record, showLog) {
  let msg = "⚠️ <b>" + escapeHtml(record.title) + "</b>\n";
  msg += "📅 <b>Date:</b> <code>" + escapeHtml(record.date) + "</code>  |  🕒 <i>" + escapeHtml(record.time_ist) + "</i>\n\n";
  msg += escapeHtml(record.admin_summary);

  if (showLog) {
    msg += "\n\n🛠️ <b>TECHNICAL LOG (Copy for AI Debug):</b>\n";
    msg += "<pre>" + escapeHtml(record.tech_log) + "</pre>";
  }
  return msg;
}

function buildAdminAlertKeyboard(record, isExpanded) {
  const kbRows = [
    [{
      text: isExpanded ? "🙈 Hide Technical Log" : "🔍 View Technical Log",
      callback_data: "alert_log:" + record.id + ":" + (isExpanded ? "hide" : "show")
    }]
  ];
  if (record.code === "photo_ok_sheet_failed" || record.code === "sheet_ok_photo_failed") {
    kbRows.push([
      { text: "🔄 Sync Now (" + record.date + ")", callback_data: "sync_dt:" + record.date }
    ]);
  }
  return { inline_keyboard: kbRows };
}

function dispatchSmartAlert(alertPayload) {
  const cfg = getConfig();
  const record = saveSmartAlertLog(alertPayload);
  const sendTarget = String(alertPayload.target || "group").toLowerCase();

  const adminHtml = buildAdminAlertHtml(record, false);
  sendTelegramMessage(MY_ADMIN_USER_ID, adminHtml, "HTML", buildAdminAlertKeyboard(record, false));

  const groupAlertsOn = (String(cfg.GROUP_ALERTS_ENABLED).toLowerCase() === "true");
  if (groupAlertsOn && sendTarget !== "personal") {
    let grpMsg = "ℹ️ <b>" + escapeHtml(record.title) + "</b>\n";
    grpMsg += "📅 <b>Date:</b> <code>" + escapeHtml(record.date) + "</code>\n\n";
    grpMsg += escapeHtml(alertPayload.group_summary || "Today's closing stock report had an issue. Admin has been notified.");

    const grpKb = {
      inline_keyboard: [[
        { text: "🔍 View Technical Log (Admin)", callback_data: "alert_log:" + record.id + ":dm" }
      ]]
    };
    sendTelegramMessage(getPrivateGroupId(), grpMsg, "HTML", grpKb);
  }
}

function buildGroupAlertsView(showBackToTimings) {
  const cfg = getConfig();
  const isOn = (String(cfg.GROUP_ALERTS_ENABLED).toLowerCase() === "true");
  const backFlag = showBackToTimings ? "1" : "0";

  let msg = "🔔 <b>GROUP ERROR / INTIMATION ALERTS</b>\n\n";
  msg += "• <b>Current Status:</b> " + (isOn ? "🔔 <b>ON</b> (Group + Admin DM)" : "🔕 <b>OFF</b> (Admin DM Only)") + "\n\n";
  msg += "<i>Note: Even when ON, usernames, passwords, and technical logs are NEVER shown in the Group — only a clean status summary is posted. Private /run_now Personal tests also stay in Admin DM only.</i>";

  const kbRows = [
    [{
      text: isOn ? "🔕 Turn OFF (Admin Only)" : "🔔 Turn ON (Include Group)",
      callback_data: "grp_alerts:" + (isOn ? "false" : "true") + ":" + backFlag
    }]
  ];
  if (showBackToTimings) {
    kbRows.push([{ text: "⬅️ Back to Timings", callback_data: "cfg_open:timings" }]);
  }
  return { text: msg, keyboard: { inline_keyboard: kbRows } };
}

// ---------------- SILENT FAILURE WATCHDOG (15-MIN POST-SCHEDULE CHECK) ----------------

function clearWatchdogTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "verifyScheduledRunCompleted") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
}

function scheduleRunWatchdog(targetDateStr) {
  clearWatchdogTriggers();
  const props = PropertiesService.getScriptProperties();
  props.setProperty("WATCHDOG_TARGET_DATE", targetDateStr);
  props.setProperty("WATCHDOG_STARTED_TS", String(Date.now()));

  ScriptApp.newTrigger("verifyScheduledRunCompleted")
    .timeBased()
    .after(15 * 60 * 1000)
    .create();
}

function verifyScheduledRunCompleted() {
  clearWatchdogTriggers();
  const props = PropertiesService.getScriptProperties();
  const targetDate = props.getProperty("WATCHDOG_TARGET_DATE");
  const startedTs = Number(props.getProperty("WATCHDOG_STARTED_TS") || "0");
  props.deleteProperty("WATCHDOG_TARGET_DATE");
  props.deleteProperty("WATCHDOG_STARTED_TS");

  if (!targetDate) return;

  const lastAlertDate = props.getProperty("LAST_ALERT_DATE");
  const lastAlertTs = Number(props.getProperty("LAST_ALERT_TS") || "0");
  if (lastAlertDate === targetDate && lastAlertTs >= startedTs) {
    return;
  }

  const filledMap = getFilledDatesMap().filledMap;
  if (filledMap[targetDate]) {
    return;
  }

  dispatchSmartAlert({
    date: targetDate,
    target: "group",
    code: "missed_run",
    title: "Scheduled Stock Report Did Not Complete",
    admin_summary: "Tonight's scheduled run was triggered 15 minutes ago, but Google Sheet is still not updated and no error was received.\n👉 Please check GitHub Actions logs or trigger manually with /run_now.",
    group_summary: "Today's scheduled closing stock report has not updated yet.\nAdmin has been notified to check and re-run.",
    tech_log: "Watchdog Alert: executeScheduledGitHubDispatch fired at " + new Date(startedTs).toISOString() + ", but Daily Data Entry still has no numeric data for " + targetDate + " after 15 minutes."
  });
}

// ---------------- SENT MESSAGE TRACKER & /revert_today ENGINE ----------------

function getCurrentBusinessDateStr() {
  const p = getIstNowParts();
  const pad = function(n) { return n < 10 ? "0" + n : "" + n; };
  let targetYmd = { year: p.year, month: p.month, day: p.day };
  if (p.hour < 8) {
    targetYmd = addDaysToIstYmd(p.year, p.month, p.day, -1);
  }
  return pad(targetYmd.day) + "-" + pad(targetYmd.month) + "-" + targetYmd.year;
}

function logSentRunMessages(dateStr, msgList) {
  if (!dateStr || !msgList || msgList.length === 0) return;
  const props = PropertiesService.getScriptProperties();
  let stored = { date: dateStr, messages: [] };
  try {
    const raw = props.getProperty("LAST_RUN_MESSAGES");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.date === dateStr && Array.isArray(parsed.messages)) {
        stored = parsed;
      }
    }
  } catch (e) {}

  for (let i = 0; i < msgList.length; i++) {
    const m = msgList[i];
    if (!m || !m.chat_id || !m.message_id) continue;
    const cStr = String(m.chat_id);
    const mId = Number(m.message_id);
    let exists = false;
    for (let j = 0; j < stored.messages.length; j++) {
      if (String(stored.messages[j].chat_id) === cStr && Number(stored.messages[j].message_id) === mId) {
        exists = true;
        break;
      }
    }
    if (!exists) {
      stored.messages.push({ chat_id: cStr, message_id: mId });
    }
  }
  props.setProperty("LAST_RUN_MESSAGES", JSON.stringify(stored));
}

function getLoggedMessagesForDate(dateStr) {
  const props = PropertiesService.getScriptProperties();
  try {
    const raw = props.getProperty("LAST_RUN_MESSAGES");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.date === dateStr && Array.isArray(parsed.messages)) {
        return parsed.messages;
      }
    }
  } catch (e) {}
  return [];
}

function revertTodayRunData(targetDateStr) {
  if (!targetDateStr || !/^\d{2}-\d{2}-\d{4}$/.test(targetDateStr)) {
    return { ok: false, error: "Invalid target date format." };
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return { ok: false, error: "Sheet 'Daily Data Entry' not found." };

  const targetDateObj = parseDateStrToObj(targetDateStr);
  let clearedRowsCount = 0;

  const lastRow = sheet.getLastRow();
  const matchingRows = [];
  if (lastRow >= 2) {
    const colA = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < colA.length; i++) {
      if (normalizeSheetDate(colA[i][0]) === targetDateStr) {
        matchingRows.push(i + 2);
      }
    }
  }

  if (matchingRows.length > 0) {
    const firstRow = matchingRows[0];
    for (let d = matchingRows.length - 1; d >= 1; d--) {
      sheet.deleteRow(matchingRows[d]);
    }
    sheet.getRange(firstRow, 2, 1, 9).clearContent();
    sheet.getRange(firstRow, 1, 1, 10).setBorder(
      null, null, true, null, null, null, "#000000", SpreadsheetApp.BorderStyle.SOLID_MEDIUM
    );
    sheet.showRows(firstRow, 1);
    clearedRowsCount = matchingRows.length;
    SpreadsheetApp.flush();
  }

  try {
    const reportSheet = ss.getSheetByName(REPORT_SHEET_NAME);
    if (reportSheet && targetDateObj) {
      const a2Val = reportSheet.getRange("A2").getValue();
      const selDate = (a2Val instanceof Date) ? a2Val : new Date("1 " + a2Val);
      if (!isNaN(selDate.getTime()) &&
          selDate.getFullYear() === targetDateObj.getFullYear() &&
          selDate.getMonth() === targetDateObj.getMonth()) {
        rebuildMonthlyReport(selDate);
      }
    }
  } catch (repErr) {}

  const loggedMsgs = getLoggedMessagesForDate(targetDateStr);
  let deletedMsgCount = 0;
  for (let i = 0; i < loggedMsgs.length; i++) {
    if (deleteTelegramMessage(loggedMsgs[i].chat_id, loggedMsgs[i].message_id)) {
      deletedMsgCount++;
    }
  }
  PropertiesService.getScriptProperties().deleteProperty("LAST_RUN_MESSAGES");
  deletePhotoRecordForDate(targetDateStr);

  return {
    ok: true,
    date: targetDateStr,
    clearedRows: clearedRowsCount,
    deletedMessages: deletedMsgCount
  };
}

/**
 * Registers clean scoped Telegram menus:
 * - Group & Default Scope: ONLY /missing
 * - Admin Private DM Scope: 7 Regular commands + /timings + /secrets folders
 */
function registerTelegramCommands() {
  const url = "https://api.telegram.org/bot" + TELEGRAM_BOT_TOKEN + "/setMyCommands";

  const publicCommands = [
    { command: "missing", description: "Check missing stock report dates by month & year" }
  ];

  const adminCommands = [
    { command: "status", description: "View Timings, Next Run & Settings" },
    { command: "run_now", description: "Run Stock Report now (Personal / Group / All)" },
    { command: "revert_today", description: "Undo today's run (Clear Sheet & Delete Telegram posts)" },
    { command: "sync_now", description: "Sync missing Sheet or Screenshot by date" },
    { command: "missing", description: "Check missing stock report dates by month & year" },
    { command: "run_at", description: "One-time custom time for today only (e.g. 12:15 AM)" },
    { command: "cancel_override", description: "Cancel today's one-time /run_at override" },
    { command: "timings", description: "⏰ Schedule & Alerts (Daily Time, Festival, Group Alerts)" },
    { command: "secrets", description: "🔐 Private Config (Login, Keys, Group, GitHub, Sheet)" }
  ];

  const scopesToRegister = [
    { scope: { type: "default" }, commands: publicCommands },
    { scope: { type: "all_group_chats" }, commands: publicCommands },
    { scope: { type: "chat", chat_id: getPrivateGroupId() }, commands: publicCommands },
    { scope: { type: "chat", chat_id: MY_ADMIN_USER_ID }, commands: adminCommands }
  ];

  for (let i = 0; i < scopesToRegister.length; i++) {
    UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify(scopesToRegister[i]),
      muteHttpExceptions: true
    });
  }
}

function buildStatusView(showPassword, showSelectors) {
  const props = PropertiesService.getScriptProperties();
  const cfg = getConfig();
  const nextInfo = props.getProperty("NEXT_SCHEDULED_INFO") || "Not scheduled yet (Click Setup Triggers in Sheet)";
  const tokenStatus = cfg.GITHUB_TOKEN ? "✅ Connected" : "❌ Not Set (Open /secrets)";
  const grpAlertStatus = (String(cfg.GROUP_ALERTS_ENABLED).toLowerCase() === "true") ? "🔔 ON (Group + Admin)" : "🔕 OFF (Admin Only)";

  let msg = "⚙️ <b>CURRENT STOCK BOT CONFIGURATION</b>\n\n";
  msg += "⏰ <b>TIMING & ALERTS:</b>\n";
  msg += "• <b>Daily Time:</b> <code>" + formatTime12h(cfg.DAILY_TIME) + " (" + cfg.DAILY_TIME + ")</code>\n";
  msg += "• <b>Festival Eve Time:</b> <code>" + formatTime12h(cfg.FESTIVAL_TIME) + " (" + cfg.FESTIVAL_TIME + ")</code>\n";
  msg += "• <b>Next Run:</b> <code>" + escapeHtml(nextInfo) + "</code>\n";
  msg += "• <b>Group Alerts:</b> " + grpAlertStatus + "\n";
  msg += "• <b>GitHub Repo:</b> <code>" + escapeHtml(cfg.GITHUB_OWNER + "/" + cfg.GITHUB_REPO) + "</code> (<code>" + escapeHtml(cfg.GITHUB_BRANCH) + "</code>)\n";
  msg += "• <b>GitHub API:</b> " + tokenStatus + "\n\n";

  msg += "🔐 <b>ERP CREDENTIALS:</b>\n";
  msg += "• <b>URL:</b> <code>" + escapeHtml(cfg.ERP_REPORT_URL) + "</code>\n";
  msg += "• <b>Username:</b> <code>" + escapeHtml(cfg.USERNAME) + "</code>\n";
  if (showPassword) {
    msg += "• <b>Password:</b> <code>" + escapeHtml(cfg.PASSWORD) + "</code>\n\n";
  } else {
    msg += "• <b>Password:</b> <code>••••••••</code> <i>(Hidden)</i>\n\n";
  }

  if (showSelectors) {
    msg += "🎯 <b>ACTIVE SELECTORS:</b>\n";
    msg += "• <b>User Input:</b> <code>" + escapeHtml(cfg.USER_SEL) + "</code>\n";
    msg += "• <b>Pass Input:</b> <code>" + escapeHtml(cfg.PASS_SEL) + "</code>\n";
    msg += "• <b>All Radio Btn:</b> <code>" + escapeHtml(cfg.ALL_BTN_SEL) + "</code>\n";
    msg += "• <b>Stock Loc Filter:</b> <code>" + escapeHtml(cfg.STOCK_LOC_SEL) + "</code>\n";
    msg += "• <b>Grid ID:</b> <code>" + escapeHtml(cfg.GRID_CONTAINER_ID) + "</code>\n";
    msg += "• <b>Row Base XPath:</b> <code>" + escapeHtml(cfg.ROW_BASE_XPATH) + "</code>\n";
    msg += "• <b>Crop Corner XPath:</b> <code>" + escapeHtml(cfg.CROP_BOTTOM_RIGHT_XPATH) + "</code>";
  } else {
    msg += "🎯 <b>ACTIVE SELECTORS:</b> <i>Hidden (7 active)</i>";
  }

  const pNext = showPassword ? "0" : "1";
  const sNext = showSelectors ? "0" : "1";
  const pCur = showPassword ? "1" : "0";
  const sCur = showSelectors ? "1" : "0";

  const keyboard = {
    inline_keyboard: [
      [
        {
          text: showPassword ? "🙈 Hide Password" : "🔑 Show Password",
          callback_data: "status_view:" + pNext + ":" + sCur
        },
        {
          text: showSelectors ? "🙈 Hide Selectors" : "🎯 Show Selectors",
          callback_data: "status_view:" + pCur + ":" + sNext
        }
      ]
    ]
  };

  return { text: msg, keyboard: keyboard };
}

function getFilledDatesMap() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const dailySheet = ss.getSheetByName(SHEET_NAME);
  const filledMap = {};
  const yearsFound = {};

  if (!dailySheet) return { filledMap: filledMap, years: [] };
  const lastRow = dailySheet.getLastRow();
  if (lastRow < 2) return { filledMap: filledMap, years: [] };

  const vals = dailySheet.getRange(2, 1, lastRow - 1, 3).getValues();
  for (let i = 0; i < vals.length; i++) {
    const dateKey = normalizeSheetDate(vals[i][0]);
    if (!dateKey || dateKey.length < 10) continue;

    const yr = parseInt(dateKey.substring(6, 10), 10);
    if (!isNaN(yr)) yearsFound[yr] = true;

    const qtyVal = vals[i][2];
    const hasNumericQty = qtyVal !== "" && qtyVal !== null && !isNaN(Number(qtyVal));
    if (hasNumericQty) {
      filledMap[dateKey] = true;
    }
  }

  const years = Object.keys(yearsFound).map(Number).sort();
  return { filledMap: filledMap, years: years };
}

function getMissingDatesReport(year, month) {
  const nowParts = getIstNowParts();
  const currYear = nowParts.year;
  const currMonth = nowParts.month - 1;
  const currDay = nowParts.day;

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const monthLabel = MONTH_NAMES_FULL[month] + " " + year;
  const pad = function(n) { return n < 10 ? "0" + n : "" + n; };
  const data = getFilledDatesMap();
  const filledMap = data.filledMap;

  if (year > currYear || (year === currYear && month > currMonth)) {
    return {
      status: "future",
      year: year,
      month: month,
      monthLabel: monthLabel,
      daysInMonth: daysInMonth,
      checkedDays: 0,
      updatedDays: 0,
      missingDays: [],
      todayDay: currDay,
      todayUpdated: false
    };
  }

  const isCurrentMonth = (year === currYear && month === currMonth);
  const checkEndDay = isCurrentMonth ? (currDay - 1) : daysInMonth;

  const missingDays = [];
  let updatedDays = 0;

  for (let d = 1; d <= checkEndDay; d++) {
    const key = pad(d) + "-" + pad(month + 1) + "-" + year;
    if (filledMap[key]) {
      updatedDays++;
    } else {
      missingDays.push(d);
    }
  }

  let todayUpdated = false;
  if (isCurrentMonth) {
    const todayKey = pad(currDay) + "-" + pad(month + 1) + "-" + year;
    todayUpdated = !!filledMap[todayKey];
    if (todayUpdated) updatedDays++;
  }

  return {
    status: isCurrentMonth ? "current" : "past",
    year: year,
    month: month,
    monthLabel: monthLabel,
    daysInMonth: daysInMonth,
    checkedDays: checkEndDay > 0 ? checkEndDay : 0,
    updatedDays: updatedDays,
    missingDays: missingDays,
    todayDay: currDay,
    todayUpdated: todayUpdated
  };
}

function formatMissingDaysReadable(year, month, missingDays) {
  if (!missingDays || missingDays.length === 0) return "";
  const pad = function(n) { return n < 10 ? "0" + n : "" + n; };
  const mShort = MONTH_NAMES_SHORT[month];
  const lines = [];

  let i = 0;
  while (i < missingDays.length) {
    const startDay = missingDays[i];
    let endDay = startDay;
    while (i + 1 < missingDays.length && missingDays[i + 1] === endDay + 1) {
      endDay = missingDays[i + 1];
      i++;
    }

    if (startDay === endDay) {
      const dow = DAY_NAMES_SHORT[new Date(year, month, startDay).getDay()];
      lines.push("• " + pad(startDay) + " " + mShort + " (" + dow + ")");
    } else {
      const count = endDay - startDay + 1;
      lines.push("• " + pad(startDay) + " " + mShort + " – " + pad(endDay) + " " + mShort + " (" + count + " days)");
    }
    i++;
  }
  return lines.join("\n");
}

function showMissingDatesPopup(monthDate) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let dt = (monthDate instanceof Date && !isNaN(monthDate.getTime())) ? monthDate : null;

  if (!dt) {
    const reportSheet = ss.getSheetByName(REPORT_SHEET_NAME);
    if (reportSheet) {
      const a2 = reportSheet.getRange("A2").getValue();
      if (a2 instanceof Date && !isNaN(a2.getTime())) {
        dt = a2;
      } else if (a2) {
        const parsed = new Date("1 " + a2);
        if (!isNaN(parsed.getTime())) dt = parsed;
      }
    }
  }
  if (!dt) dt = new Date();

  const report = getMissingDatesReport(dt.getFullYear(), dt.getMonth());

  if (report.status === "future") {
    SpreadsheetApp.getUi().alert("📅 " + report.monthLabel, "This month hasn't started yet.", SpreadsheetApp.getUi().ButtonSet.OK);
    return;
  }

  if (report.missingDays.length === 0) {
    ss.toast("✅ All stock reports are updated for " + report.monthLabel + "!", "No Missing Dates", 4);
    return;
  }

  const formattedList = formatMissingDaysReadable(report.year, report.month, report.missingDays);
  const title = "📅 Missing Stock Dates — " + report.monthLabel;
  const scopeNote = (report.status === "current") ? " (up to yesterday)" : "";
  let body = "Total Missing" + scopeNote + ": " + report.missingDays.length + " day(s)\n\n";
  body += formattedList + "\n\n";
  body += "✅ Updated: " + report.updatedDays + " day(s)\n";
  body += "Note: Empty & future dates are hidden automatically in Monthly Report.";

  SpreadsheetApp.getUi().alert(title, body, SpreadsheetApp.getUi().ButtonSet.OK);
}

function buildMissingHomeKeyboard() {
  const nowParts = getIstNowParts();
  const currYear = nowParts.year;
  const currMonth = nowParts.month - 1;

  return {
    inline_keyboard: [
      [
        {
          text: "⚡ This Month (" + MONTH_NAMES_SHORT[currMonth] + " " + currYear + ")",
          callback_data: "miss_mo:" + currYear + ":" + currMonth
        }
      ],
      [
        {
          text: "📅 Select Date",
          callback_data: "miss_select_date"
        }
      ]
    ]
  };
}

function buildMissingYearKeyboard() {
  const nowParts = getIstNowParts();
  const currYear = nowParts.year;
  const sheetYears = getFilledDatesMap().years;

  const yearSet = {};
  for (let i = 0; i < sheetYears.length; i++) {
    if (sheetYears[i] <= currYear) {
      yearSet[sheetYears[i]] = true;
    }
  }
  yearSet[currYear] = true;

  const sortedYears = Object.keys(yearSet).map(Number).sort();
  const rows = [];
  for (let i = 0; i < sortedYears.length; i += 3) {
    const row = [];
    for (let j = i; j < i + 3 && j < sortedYears.length; j++) {
      row.push({
        text: "📆 " + sortedYears[j],
        callback_data: "miss_yr:" + sortedYears[j]
      });
    }
    rows.push(row);
  }

  rows.push([{ text: "⬅️ Back", callback_data: "miss_home" }]);
  return { inline_keyboard: rows };
}

function buildMissingMonthKeyboard(year) {
  const nowParts = getIstNowParts();
  const currYear = nowParts.year;
  const currMonth = nowParts.month - 1;

  const maxMonth = (year < currYear) ? 11 : (year === currYear ? currMonth : -1);
  const rows = [];
  let row = [];

  for (let mIdx = 0; mIdx <= maxMonth; mIdx++) {
    row.push({
      text: MONTH_NAMES_SHORT[mIdx],
      callback_data: "miss_mo:" + year + ":" + mIdx
    });
    if (row.length === 3) {
      rows.push(row);
      row = [];
    }
  }
  if (row.length > 0) rows.push(row);

  rows.push([{ text: "⬅️ Change Year", callback_data: "miss_select_date" }]);
  return { inline_keyboard: rows };
}

function sendMissingHomePicker(chatId) {
  const text = "📅 <b>Check Missing Stock Reports</b>\nChoose an option below:";
  sendTelegramMessage(chatId, text, "HTML", buildMissingHomeKeyboard());
}

function buildMissingTelegramReportHtml(year, month) {
  const r = getMissingDatesReport(year, month);
  const pad = function(n) { return n < 10 ? "0" + n : "" + n; };

  if (r.status === "future") {
    return "📅 <b>" + r.monthLabel + "</b>\n\nℹ️ This month hasn't started yet.";
  }

  let msg = "📅 <b>MISSING STOCK REPORT — " + r.monthLabel.toUpperCase() + "</b>\n\n";
  msg += "✅ <b>Updated:</b> " + r.updatedDays + " day(s)\n";
  msg += "⚠️ <b>Missing:</b> " + r.missingDays.length + " day(s)\n\n";

  if (r.missingDays.length === 0) {
    msg += "🎉 <b>No missing dates!</b> All stock reports are up to date.";
  } else {
    msg += "<b>Missing Dates:</b>\n" + escapeHtml(formatMissingDaysReadable(year, month, r.missingDays));
  }

  if (r.status === "current") {
    const todayStr = pad(r.todayDay) + " " + MONTH_NAMES_SHORT[month];
    msg += "\n\n📌 <b>Today (" + todayStr + "):</b> " + (r.todayUpdated ? "✅ Updated" : "⏳ Pending tonight");
  }

  return msg;
}

function getIstNowParts() {
  const now = new Date();
  const str = Utilities.formatDate(now, "Asia/Kolkata", "yyyy-MM-dd-HH-mm-ss");
  const p = str.split("-").map(Number);
  return { year: p[0], month: p[1], day: p[2], hour: p[3], minute: p[4], second: p[5] };
}

function buildIstDate(year, month, day, hour, minute) {
  const pad = function(n) { return n < 10 ? "0" + n : "" + n; };
  const iso = year + "-" + pad(month) + "-" + pad(day) + "T" + pad(hour) + ":" + pad(minute) + ":00+05:30";
  return new Date(iso);
}

function addDaysToIstYmd(year, month, day, daysToAdd) {
  const noon = buildIstDate(year, month, day, 12, 0);
  const shifted = new Date(noon.getTime() + daysToAdd * 86400000);
  const str = Utilities.formatDate(shifted, "Asia/Kolkata", "yyyy-MM-dd");
  const p = str.split("-").map(Number);
  return { year: p[0], month: p[1], day: p[2] };
}

function parseTimeString(input) {
  if (!input) return null;
  const cleaned = String(input).trim().toUpperCase().replace(/\./g, ":");
  const match = cleaned.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!match) return null;

  let hour = parseInt(match[1], 10);
  const minute = match[2] ? parseInt(match[2], 10) : 0;
  const meridiem = match[3] || null;

  if (minute < 0 || minute > 59) return null;

  if (meridiem) {
    if (hour < 1 || hour > 12) return null;
    if (meridiem === "AM" && hour === 12) hour = 0;
    else if (meridiem === "PM" && hour !== 12) hour += 12;
  } else {
    if (hour < 0 || hour > 23) return null;
  }

  const pad = function(n) { return n < 10 ? "0" + n : "" + n; };
  return { hour: hour, minute: minute, hhmm: pad(hour) + ":" + pad(minute) };
}

function formatTime12h(hhmm) {
  const parsed = parseTimeString(hhmm);
  if (!parsed) return hhmm;
  const suffix = parsed.hour >= 12 ? "PM" : "AM";
  let h12 = parsed.hour % 12;
  if (h12 === 0) h12 = 12;
  const pad = function(n) { return n < 10 ? "0" + n : "" + n; };
  return h12 + ":" + pad(parsed.minute) + " " + suffix;
}

function isFestivalDateIso(yyyyMmDd) {
  const mmDd = yyyyMmDd.substring(5);
  return FIXED_FESTIVALS_MM_DD.indexOf(mmDd) !== -1 || YEARLY_FESTIVALS_YYYY_MM_DD.indexOf(yyyyMmDd) !== -1;
}

function clearScheduledDispatchTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  for (let i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === "executeScheduledGitHubDispatch") {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
}

function planTodaysStockTrigger(forceReset) {
  const props = PropertiesService.getScriptProperties();
  const existingOverride = props.getProperty("ONE_TIME_OVERRIDE");

  if (existingOverride && !forceReset) {
    return "Kept existing one-time override: " + existingOverride;
  }

  clearScheduledDispatchTriggers();
  props.deleteProperty("ONE_TIME_OVERRIDE");

  const cfg = getConfig();
  const p = getIstNowParts();
  const pad = function(n) { return n < 10 ? "0" + n : "" + n; };

  const tomorrowYmd = addDaysToIstYmd(p.year, p.month, p.day, 1);
  const tomorrowIso = tomorrowYmd.year + "-" + pad(tomorrowYmd.month) + "-" + pad(tomorrowYmd.day);
  const isFestivalEve = isFestivalDateIso(tomorrowIso);

  const chosenHhmm = isFestivalEve ? cfg.FESTIVAL_TIME : cfg.DAILY_TIME;
  const t = parseTimeString(chosenHhmm) || { hour: 23, minute: 45, hhmm: "23:45" };

  let targetYmd = { year: p.year, month: p.month, day: p.day };
  if (t.hour < 8) {
    targetYmd = tomorrowYmd;
  }

  let targetDate = buildIstDate(targetYmd.year, targetYmd.month, targetYmd.day, t.hour, t.minute);
  const nowMs = Date.now();

  if (targetDate.getTime() <= nowMs + 60000) {
    const label = "Time " + formatTime12h(t.hhmm) + " already passed today. Next auto-plan tomorrow 10 AM IST.";
    props.setProperty("NEXT_SCHEDULED_INFO", label);
    return label;
  }

  ScriptApp.newTrigger("executeScheduledGitHubDispatch")
    .timeBased()
    .at(targetDate)
    .create();

  const prettyTime = Utilities.formatDate(targetDate, "Asia/Kolkata", "dd-MM-yyyy hh:mm a");
  const modeTag = isFestivalEve ? "Festival Eve Schedule" : "Daily Schedule";
  const info = prettyTime + " IST (" + modeTag + ")";
  props.setProperty("NEXT_SCHEDULED_INFO", info);
  return info;
}

function scheduleOneTimeOverride(timeInput) {
  const t = parseTimeString(timeInput);
  if (!t) return { ok: false, error: "Invalid time format! Examples: <code>11:45 PM</code>, <code>12:15 AM</code>, <code>23:45</code>, <code>00:15</code>" };

  const p = getIstNowParts();
  let targetDate = buildIstDate(p.year, p.month, p.day, t.hour, t.minute);

  if (targetDate.getTime() <= Date.now() + 60000) {
    const nextYmd = addDaysToIstYmd(p.year, p.month, p.day, 1);
    targetDate = buildIstDate(nextYmd.year, nextYmd.month, nextYmd.day, t.hour, t.minute);
  }

  clearScheduledDispatchTriggers();
  ScriptApp.newTrigger("executeScheduledGitHubDispatch")
    .timeBased()
    .at(targetDate)
    .create();

  const prettyTime = Utilities.formatDate(targetDate, "Asia/Kolkata", "dd-MM-yyyy hh:mm a");
  const info = prettyTime + " IST (One-Time Override)";
  const props = PropertiesService.getScriptProperties();
  props.setProperty("ONE_TIME_OVERRIDE", info);
  props.setProperty("NEXT_SCHEDULED_INFO", info);

  return { ok: true, info: info };
}

function executeScheduledGitHubDispatch() {
  const props = PropertiesService.getScriptProperties();
  props.deleteProperty("ONE_TIME_OVERRIDE");
  props.setProperty("NEXT_SCHEDULED_INFO", "Completed! Waiting for next 10 AM IST daily plan.");
  clearScheduledDispatchTriggers();

  const targetDateStr = getCurrentBusinessDateStr();
  const result = triggerGitHubWorkflow("scheduled", "group");
  if (!result.ok) {
    dispatchSmartAlert({
      date: targetDateStr,
      target: "group",
      code: "github_dispatch_failed",
      title: "Scheduled GitHub Trigger Failed",
      admin_summary: "Could not start tonight's GitHub Actions stock run (GitHub Token or API issue).\n👉 Open /secrets to update GitHub Token/Repo or run manually via /run_now.",
      group_summary: "Tonight's scheduled stock report could not start automatically.\nAdmin has been notified.",
      tech_log: result.error
    });
  } else {
    scheduleRunWatchdog(targetDateStr);
  }
}

function triggerGitHubWorkflow(reason, sendTarget) {
  const cfg = getConfig();
  if (!cfg.GITHUB_TOKEN) {
    return { ok: false, error: "GITHUB_TOKEN is not set! Open /secrets and tap Set GitHub Token first." };
  }

  const targetMode = sendTarget || "group";
  const url = "https://api.github.com/repos/" + cfg.GITHUB_OWNER + "/" + cfg.GITHUB_REPO + "/actions/workflows/" + cfg.GITHUB_WORKFLOW + "/dispatches";
  try {
    const res = UrlFetchApp.fetch(url, {
      method: "post",
      contentType: "application/json",
      headers: {
        "Authorization": "Bearer " + cfg.GITHUB_TOKEN,
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28"
      },
      payload: JSON.stringify({
        ref: cfg.GITHUB_BRANCH,
        inputs: { target: targetMode }
      }),
      muteHttpExceptions: true
    });

    const code = res.getResponseCode();
    if (code === 204 || code === 200) {
      return { ok: true };
    }
    return { ok: false, error: "GitHub API HTTP " + code + ": " + res.getContentText() };
  } catch (err) {
    return { ok: false, error: err.toString() };
  }
}

function getTargetLabel(targetMode) {
  if (targetMode === "personal") return "👤 Personal Only (Bot DM)";
  if (targetMode === "all") return "📢 All (Personal + Group)";
  return "👥 Group Only";
}

function doGet(e) {
  if (e && e.parameter && e.parameter.secret === SECRET_KEY) {
    const cfg = getConfig();
    delete cfg.GITHUB_TOKEN;
    delete cfg.GEMINI_API_KEY;

    let syncJob = null;
    const props = PropertiesService.getScriptProperties();
    const rawSync = props.getProperty("PENDING_SYNC_IMAGE_JOB");
    if (rawSync) {
      props.deleteProperty("PENDING_SYNC_IMAGE_JOB");
      try {
        const parsed = JSON.parse(rawSync);
        if (parsed && parsed.created_ts && (Date.now() - parsed.created_ts) < 15 * 60 * 1000) {
          syncJob = parsed;
        }
      } catch (err) {}
    }

    return ContentService.createTextOutput(JSON.stringify({
      status: "OK",
      config: cfg,
      sync_job: syncJob
    })).setMimeType(ContentService.MimeType.JSON);
  }
  return ContentService.createTextOutput("Unauthorized").setMimeType(ContentService.MimeType.TEXT);
}

function handleAdminConfigCommands(chatId, text) {
  const props = PropertiesService.getScriptProperties();
  const waitingFor = props.getProperty("WAITING_FOR");

  if (waitingFor && !text.startsWith("/")) {
    props.deleteProperty("WAITING_FOR");
    const val = text.trim();

    if (waitingFor === "RUN_NOW_TARGET") {
      const lower = val.toLowerCase();
      let chosen = null;
      if (lower === "1" || lower.indexOf("personal") !== -1 || lower.indexOf("me") !== -1 || lower.indexOf("bot") !== -1) {
        chosen = "personal";
      } else if (lower === "2" || lower.indexOf("group") !== -1) {
        chosen = "group";
      } else if (lower === "3" || lower.indexOf("all") !== -1 || lower.indexOf("both") !== -1) {
        chosen = "all";
      }

      if (!chosen) {
        sendTelegramMessage(chatId, "❌ Invalid choice. Please tap one of the buttons or reply: <code>personal</code>, <code>group</code>, or <code>all</code>.", "HTML");
        return true;
      }

      sendTelegramMessage(chatId, "🚀 Triggering Stock Report now...\n📍 <b>Target:</b> " + getTargetLabel(chosen) + "\nPlease wait ~1 min.", "HTML");
      const res = triggerGitHubWorkflow("telegram_run_now", chosen);
      if (!res.ok) {
        sendTelegramMessage(chatId, "❌ <b>Trigger Failed:</b>\n<code>" + escapeHtml(res.error) + "</code>", "HTML");
      }
      return true;
    }

    if (waitingFor === "RUN_AT") {
      const res = scheduleOneTimeOverride(val);
      if (res.ok) {
        sendTelegramMessage(chatId, "⏰ <b>One-Time Schedule Set!</b>\nWill run once at: <code>" + escapeHtml(res.info) + "</code>\n(Future days remain unchanged)", "HTML");
      } else {
        sendTelegramMessage(chatId, "❌ " + res.error, "HTML");
      }
      return true;
    }

    if (waitingFor === "DAILY_TIME" || waitingFor === "FESTIVAL_TIME") {
      const parsed = parseTimeString(val);
      if (!parsed) {
        sendTelegramMessage(chatId, "❌ Invalid time format! Examples: <code>11:45 PM</code>, <code>23:45</code>, <code>12:05 AM</code>", "HTML");
        return true;
      }
      updateConfig(waitingFor, parsed.hhmm);
      const nextInfo = planTodaysStockTrigger(true);
      sendTelegramMessage(chatId, "✅ <b>" + waitingFor + "</b> permanently updated to <code>" + formatTime12h(parsed.hhmm) + " (" + parsed.hhmm + ")</code>\n\n📅 <b>Next Run:</b> <code>" + escapeHtml(nextInfo) + "</code>", "HTML");
      return true;
    }

    if (waitingFor === "PRIVATE_GROUP_ID") {
      const cleanedId = val.replace(/\s+/g, "");
      if (!/^-\d{6,}$/.test(cleanedId)) {
        sendTelegramMessage(chatId, "❌ Invalid Group ID! Telegram group IDs must be a negative number (e.g. <code>-1001234567890</code>). Nothing was changed.", "HTML");
        return true;
      }
      updateConfig("PRIVATE_GROUP_ID", cleanedId);
      try {
        registerTelegramCommands();
      } catch (e) {}
      sendTelegramMessage(chatId, "✅ <b>PRIVATE_GROUP_ID</b> updated to:\n<code>" + escapeHtml(cleanedId) + "</code>\n\n<i>Both Google Apps Script & Python script will now use this group automatically, and /missing menu has been synced!</i>", "HTML");
      return true;
    }

    if (waitingFor === "GITHUB_OWNER" || waitingFor === "GITHUB_REPO" || waitingFor === "GITHUB_BRANCH") {
      const cleanVal = val.replace(/\s+/g, "");
      if (!cleanVal) {
        sendTelegramMessage(chatId, "❌ Value cannot be empty. Nothing was changed.", "HTML");
        return true;
      }
      updateConfig(waitingFor, cleanVal);
      sendTelegramMessage(chatId, "✅ <b>" + waitingFor + "</b> updated to:\n<code>" + escapeHtml(cleanVal) + "</code>", "HTML");
      return true;
    }

    if (waitingFor === "SHEET_TITLE") {
      if (!val) {
        sendTelegramMessage(chatId, "❌ Sheet title cannot be empty. Nothing was changed.", "HTML");
        return true;
      }
      SpreadsheetApp.getActiveSpreadsheet().rename(val);
      sendTelegramMessage(chatId, "✅ <b>Google Sheet Title</b> renamed to:\n<code>" + escapeHtml(val) + "</code>\n<i>(Sheet URL, tabs & automation remain untouched.)</i>", "HTML");
      return true;
    }

    updateConfig(waitingFor, val);
    const displayVal = (waitingFor === "GITHUB_TOKEN" || waitingFor === "PASSWORD" || waitingFor === "GEMINI_API_KEY") ? "Saved securely (hidden)" : escapeHtml(val);
    sendTelegramMessage(chatId, "✅ <b>" + waitingFor + "</b> updated successfully:\n<code>" + displayVal + "</code>", "HTML");
    return true;
  }

  if (text.startsWith("/")) {
    props.deleteProperty("WAITING_FOR");
    const parts = text.split(" ");
    const cmd = parts[0].split("@")[0].toLowerCase();
    const arg = parts.slice(1).join(" ").trim();

    if (cmd === "/start") {
      sendTelegramMessage(
        chatId,
        "👋 Welcome Admin! Your Stock Tracking Bot is online.\n\n" +
        "• /status — Check timings & settings\n" +
        "• /run_now — Run immediately (Personal / Group / All)\n" +
        "• /revert_today — Undo today's test run\n" +
        "• /sync_now — Sync missing Sheet or Screenshot\n" +
        "• /missing — Check missing dates\n" +
        "• /run_at & /cancel_override — Today's schedule override\n" +
        "• /timings — Schedule & Group Alerts folder\n" +
        "• /secrets — Private Login, Keys, Group, GitHub & Sheet folder",
        "HTML"
      );
      return true;
    }

    if (cmd === "/status") {
      const view = buildStatusView(false, false);
      sendTelegramMessage(chatId, view.text, "HTML", view.keyboard);
      return true;
    }

    if (cmd === "/timings") {
      const view = buildTimingsFolderView();
      sendTelegramMessage(chatId, view.text, "HTML", view.keyboard);
      return true;
    }

    if (cmd === "/secrets") {
      const view = buildSecretsFolderView();
      sendTelegramMessage(chatId, view.text, "HTML", view.keyboard);
      return true;
    }

    if (cmd === "/sync_now") {
      if (arg && /^\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}$/.test(arg)) {
        const dStr = parseUserDate(arg);
        const view = buildSyncDiagnosisView(dStr);
        sendTelegramMessage(chatId, view.text, "HTML", view.keyboard);
      } else {
        sendTelegramMessage(
          chatId,
          "🔄 <b>Sync Now — Select Year</b>\nChoose a <b>Year</b> (or check today) to inspect and sync missing Sheet data or Telegram screenshot:",
          "HTML",
          buildSyncYearKeyboard()
        );
      }
      return true;
    }

    if (cmd === "/group_alerts") {
      const a = arg.toLowerCase();
      if (a === "on" || a === "true") {
        updateConfig("GROUP_ALERTS_ENABLED", "true");
      } else if (a === "off" || a === "false") {
        updateConfig("GROUP_ALERTS_ENABLED", "false");
      }
      const view = buildGroupAlertsView(false);
      sendTelegramMessage(chatId, view.text, "HTML", view.keyboard);
      return true;
    }

    if (cmd === "/revert_today") {
      const targetDate = getCurrentBusinessDateStr();
      const loggedMsgs = getLoggedMessagesForDate(targetDate);
      const keyboard = {
        inline_keyboard: [
          [
            { text: "🗑️ Yes, Revert " + targetDate, callback_data: "revert_confirm:" + targetDate },
            { text: "❌ Cancel", callback_data: "revert_cancel" }
          ]
        ]
      };
      let promptText = "⚠️ <b>Revert Today's Stock Report (" + targetDate + ")?</b>\n\n";
      promptText += "• Clears <b>ONLY</b> <code>" + targetDate + "</code> in Daily Data Entry\n";
      promptText += "• Auto-hides <code>" + targetDate + "</code> row in Monthly Report\n";
      promptText += "• Deletes <b>" + loggedMsgs.length + "</b> Telegram message(s) / screenshot(s) sent today\n\n";
      promptText += "<i>Past historical dates will NOT be touched.</i>";
      sendTelegramMessage(chatId, promptText, "HTML", keyboard);
      return true;
    }

    if (cmd === "/run_now") {
      const a = arg.toLowerCase();
      if (a === "personal" || a === "group" || a === "all") {
        sendTelegramMessage(chatId, "🚀 Triggering Stock Report now...\n📍 <b>Target:</b> " + getTargetLabel(a) + "\nPlease wait ~1 min.", "HTML");
        const res = triggerGitHubWorkflow("telegram_run_now", a);
        if (!res.ok) {
          sendTelegramMessage(chatId, "❌ <b>Trigger Failed:</b>\n<code>" + escapeHtml(res.error) + "</code>", "HTML");
        }
        return true;
      }

      props.setProperty("WAITING_FOR", "RUN_NOW_TARGET");
      const keyboard = {
        inline_keyboard: [
          [
            { text: "👤 Personal Only", callback_data: "run_now:personal" },
            { text: "👥 Group Only", callback_data: "run_now:group" }
          ],
          [
            { text: "📢 All (Personal + Group)", callback_data: "run_now:all" }
          ]
        ]
      };
      sendTelegramMessage(
        chatId,
        "📍 <b>Where should I send this Stock Report?</b>\nSelect an option below:",
        "HTML",
        keyboard
      );
      return true;
    }

    if (cmd === "/run_at") {
      if (arg) {
        const res = scheduleOneTimeOverride(arg);
        if (res.ok) {
          sendTelegramMessage(chatId, "⏰ <b>One-Time Schedule Set!</b>\nWill run once at: <code>" + escapeHtml(res.info) + "</code>\n(Future days remain unchanged)", "HTML");
        } else {
          sendTelegramMessage(chatId, "❌ " + res.error, "HTML");
        }
      } else {
        props.setProperty("WAITING_FOR", "RUN_AT");
        sendTelegramMessage(chatId, "⏰ Send the <b>one-time run time for today/tonight</b> (e.g. <code>12:15 AM</code> or <code>23:45</code>):", "HTML");
      }
      return true;
    }

    if (cmd === "/cancel_override") {
      const nextInfo = planTodaysStockTrigger(true);
      sendTelegramMessage(chatId, "🔄 One-time override cleared!\n📅 <b>Restored Schedule:</b> <code>" + escapeHtml(nextInfo) + "</code>", "HTML");
      return true;
    }

    if (cmd === "/set_time") {
      if (arg) {
        const parsed = parseTimeString(arg);
        if (!parsed) {
          sendTelegramMessage(chatId, "❌ Invalid time format! Examples: <code>11:45 PM</code>, <code>23:45</code>", "HTML");
        } else {
          updateConfig("DAILY_TIME", parsed.hhmm);
          const nextInfo = planTodaysStockTrigger(true);
          sendTelegramMessage(chatId, "✅ <b>Permanent Daily Time</b> updated to <code>" + formatTime12h(parsed.hhmm) + " (" + parsed.hhmm + ")</code>\n\n📅 <b>Next Run:</b> <code>" + escapeHtml(nextInfo) + "</code>", "HTML");
        }
      } else {
        props.setProperty("WAITING_FOR", "DAILY_TIME");
        sendTelegramMessage(chatId, "🕒 Send the new <b>Permanent Daily Time</b> for all future normal days (e.g. <code>11:45 PM</code> or <code>23:45</code>):", "HTML");
      }
      return true;
    }

    if (cmd === "/festival_time") {
      if (arg) {
        const parsed = parseTimeString(arg);
        if (!parsed) {
          sendTelegramMessage(chatId, "❌ Invalid time format! Example: <code>12:05 AM</code> or <code>00:15</code>", "HTML");
        } else {
          updateConfig("FESTIVAL_TIME", parsed.hhmm);
          const nextInfo = planTodaysStockTrigger(true);
          sendTelegramMessage(chatId, "🎉 <b>Festival Eve Late-Night Time</b> updated to <code>" + formatTime12h(parsed.hhmm) + " (" + parsed.hhmm + ")</code>\n\n📅 <b>Next Run:</b> <code>" + escapeHtml(nextInfo) + "</code>", "HTML");
        }
      } else {
        props.setProperty("WAITING_FOR", "FESTIVAL_TIME");
        sendTelegramMessage(chatId, "🎉 Send the new <b>Festival Eve Late-Night Time</b> (e.g. <code>12:05 AM</code> or <code>00:15</code>):", "HTML");
      }
      return true;
    }

    if (cmd === "/username") {
      if (arg) {
        updateConfig("USERNAME", arg);
        sendTelegramMessage(chatId, "✅ <b>USERNAME</b> updated to: <code>" + escapeHtml(arg) + "</code>", "HTML");
      } else {
        props.setProperty("WAITING_FOR", "USERNAME");
        sendTelegramMessage(chatId, "👤 Send the new <b>ERP Username</b>:", "HTML");
      }
      return true;
    }

    if (cmd === "/password") {
      if (arg) {
        updateConfig("PASSWORD", arg);
        sendTelegramMessage(chatId, "✅ <b>PASSWORD</b> saved securely (hidden)!", "HTML");
      } else {
        props.setProperty("WAITING_FOR", "PASSWORD");
        sendTelegramMessage(chatId, "🔑 Send the new <b>ERP Password</b>:", "HTML");
      }
      return true;
    }

    if (cmd === "/github_token") {
      if (arg) {
        updateConfig("GITHUB_TOKEN", arg);
        sendTelegramMessage(chatId, "✅ <b>GITHUB_TOKEN</b> saved securely! Test it anytime with /run_now", "HTML");
      } else {
        props.setProperty("WAITING_FOR", "GITHUB_TOKEN");
        sendTelegramMessage(chatId, "🔐 Paste your <b>GitHub Personal Access Token</b> (with Actions Read & Write access):", "HTML");
      }
      return true;
    }

    if (cmd === "/url") {
      if (arg) {
        updateConfig("ERP_REPORT_URL", arg);
        sendTelegramMessage(chatId, "✅ <b>ERP_REPORT_URL</b> updated to: <code>" + escapeHtml(arg) + "</code>", "HTML");
      } else {
        props.setProperty("WAITING_FOR", "ERP_REPORT_URL");
        sendTelegramMessage(chatId, "🌐 Send the new <b>ERP Report URL</b>:", "HTML");
      }
      return true;
    }

    if (cmd === "/gemini_key") {
      if (arg) {
        updateConfig("GEMINI_API_KEY", arg);
        sendTelegramMessage(chatId, "✅ <b>GEMINI_API_KEY</b> saved securely (hidden)!", "HTML");
      } else {
        props.setProperty("WAITING_FOR", "GEMINI_API_KEY");
        sendTelegramMessage(chatId, "✨ Paste your new <b>Gemini API Key</b>:", "HTML");
      }
      return true;
    }

    if (cmd === "/group_id") {
      if (arg) {
        const cleanedId = arg.replace(/\s+/g, "");
        if (!/^-\d{6,}$/.test(cleanedId)) {
          sendTelegramMessage(chatId, "❌ Invalid Group ID! Must be a negative number (e.g. <code>-1001234567890</code>).", "HTML");
        } else {
          updateConfig("PRIVATE_GROUP_ID", cleanedId);
          try { registerTelegramCommands(); } catch (e) {}
          sendTelegramMessage(chatId, "✅ <b>PRIVATE_GROUP_ID</b> updated to: <code>" + escapeHtml(cleanedId) + "</code>", "HTML");
        }
      } else {
        props.setProperty("WAITING_FOR", "PRIVATE_GROUP_ID");
        sendTelegramMessage(chatId, "👥 Send the new <b>Private Telegram Group ID</b> (must start with <code>-</code>, e.g. <code>-1001234567890</code>):", "HTML");
      }
      return true;
    }

    if (cmd === "/github_owner") {
      if (arg) {
        updateConfig("GITHUB_OWNER", arg.replace(/\s+/g, ""));
        sendTelegramMessage(chatId, "✅ <b>GITHUB_OWNER</b> updated to: <code>" + escapeHtml(arg.replace(/\s+/g, "")) + "</code>", "HTML");
      } else {
        props.setProperty("WAITING_FOR", "GITHUB_OWNER");
        sendTelegramMessage(chatId, "🐙 Send the new <b>GitHub Owner / Username</b>:", "HTML");
      }
      return true;
    }

    if (cmd === "/github_repo") {
      if (arg) {
        updateConfig("GITHUB_REPO", arg.replace(/\s+/g, ""));
        sendTelegramMessage(chatId, "✅ <b>GITHUB_REPO</b> updated to: <code>" + escapeHtml(arg.replace(/\s+/g, "")) + "</code>", "HTML");
      } else {
        props.setProperty("WAITING_FOR", "GITHUB_REPO");
        sendTelegramMessage(chatId, "📦 Send the new <b>GitHub Repository Name</b>:", "HTML");
      }
      return true;
    }

    if (cmd === "/github_branch") {
      if (arg) {
        updateConfig("GITHUB_BRANCH", arg.replace(/\s+/g, ""));
        sendTelegramMessage(chatId, "✅ <b>GITHUB_BRANCH</b> updated to: <code>" + escapeHtml(arg.replace(/\s+/g, "")) + "</code>", "HTML");
      } else {
        props.setProperty("WAITING_FOR", "GITHUB_BRANCH");
        sendTelegramMessage(chatId, "🌿 Send the new <b>GitHub Branch Name</b> (e.g. <code>main</code>):", "HTML");
      }
      return true;
    }

    if (cmd === "/sheet_title") {
      if (arg) {
        SpreadsheetApp.getActiveSpreadsheet().rename(arg);
        sendTelegramMessage(chatId, "✅ <b>Google Sheet Title</b> renamed to: <code>" + escapeHtml(arg) + "</code>", "HTML");
      } else {
        props.setProperty("WAITING_FOR", "SHEET_TITLE");
        sendTelegramMessage(chatId, "📄 Send the new <b>Google Sheet Title</b>:", "HTML");
      }
      return true;
    }

    if (cmd === "/reset_selectors") {
      for (let i = 0; i < SELECTOR_KEYS.length; i++) {
        const key = SELECTOR_KEYS[i];
        updateConfig(key, DEFAULT_CONFIG[key]);
      }
      sendTelegramMessage(chatId, "🔄 All Selectors have been reset to default! (Timings & Token unchanged)", "HTML");
      return true;
    }
  }

  if (text.includes("<") || text.includes("//") || text.includes("#") || text.includes(".") || text.includes("[") || text.includes(">")) {
    const detected = autoDetectAndSaveStockSelectors(text);
    if (detected.length > 0) {
      let reply = "🧠 <b>Smart Auto-Detector:</b> Updated the following selectors automatically:\n\n";
      for (let i = 0; i < detected.length; i++) {
        reply += "✅ <b>" + detected[i].key + "</b> = <code>" + escapeHtml(detected[i].val) + "</code>\n";
      }
      sendTelegramMessage(chatId, reply, "HTML");
      return true;
    }
  }

  return false;
}

function autoDetectAndSaveStockSelectors(rawText) {
  const t = rawText.trim();
  const updates = [];

  if (t.startsWith("<")) {
    const idMatch = t.match(/id=["']([^"']+)["']/i);
    const ngModelMatch = t.match(/ng-model=["']([^"']+)["']/i);
    const valMatch = t.match(/value=["']([^"']+)["']/i);
    const typePass = /type=["']password["']/i.test(t);
    const typeText = /type=["']text["']/i.test(t);
    const isInput = /^<input/i.test(t);

    if (ngModelMatch && ngModelMatch[1].includes("reporttype")) {
      const v = valMatch ? valMatch[1] : "3";
      const sel = "//input[@ng-model='" + ngModelMatch[1] + "' and @value='" + v + "']";
      updateConfig("ALL_BTN_SEL", sel);
      updates.push({ key: "ALL_BTN_SEL", val: sel });
    } else if (t.toUpperCase().includes("STOCK LOCATION") || /^<td/i.test(t)) {
      const textMatch = t.match(/>([^<]+)</);
      const label = textMatch ? textMatch[1].trim() : "STOCK LOCATION";
      const sel = "//td[normalize-space(text())='" + label + "']";
      updateConfig("STOCK_LOC_SEL", sel);
      updates.push({ key: "STOCK_LOC_SEL", val: sel });
    } else if (isInput && typePass) {
      const sel = idMatch ? "#" + idMatch[1] : "//input[@type='password']";
      updateConfig("PASS_SEL", sel);
      updates.push({ key: "PASS_SEL", val: sel });
    } else if (isInput && (typeText || !typePass)) {
      const sel = idMatch ? "#" + idMatch[1] : "//input[@type='text']";
      updateConfig("USER_SEL", sel);
      updates.push({ key: "USER_SEL", val: sel });
    } else if (idMatch && (idMatch[1].toLowerCase().includes("grid") || t.includes("ui-grid"))) {
      updateConfig("GRID_CONTAINER_ID", idMatch[1]);
      updates.push({ key: "GRID_CONTAINER_ID", val: idMatch[1] });
    }
    return updates;
  }

  if (t.includes("reporttype")) {
    updateConfig("ALL_BTN_SEL", t);
    updates.push({ key: "ALL_BTN_SEL", val: t });
  } else if (t.toUpperCase().includes("STOCK LOCATION")) {
    updateConfig("STOCK_LOC_SEL", t);
    updates.push({ key: "STOCK_LOC_SEL", val: t });
  } else if (t.includes("div[3]/div[5]") || t.includes("div[5]")) {
    updateConfig("CROP_BOTTOM_RIGHT_XPATH", t);
    updates.push({ key: "CROP_BOTTOM_RIGHT_XPATH", val: t });
  } else if (t.includes("div[5]/div[3]/div")) {
    const cleanBase = t.replace(/\/div\[\d+\](\/div\[\d+\])?$/, "");
    updateConfig("ROW_BASE_XPATH", cleanBase);
    updates.push({ key: "ROW_BASE_XPATH", val: cleanBase });
  } else if (t.toLowerCase().includes("password") || t.includes("nth-child(2)")) {
    updateConfig("PASS_SEL", t);
    updates.push({ key: "PASS_SEL", val: t });
  } else if (t.toLowerCase().includes("text") || t.includes("nth-child(1)") || t.toLowerCase().includes("user")) {
    updateConfig("USER_SEL", t);
    updates.push({ key: "USER_SEL", val: t });
  } else if (t.toLowerCase().includes("grid")) {
    const cleanId = t.replace(/^#/, "");
    updateConfig("GRID_CONTAINER_ID", cleanId);
    updates.push({ key: "GRID_CONTAINER_ID", val: cleanId });
  }

  return updates;
}

function dailyMidnightStockSetup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  const reportSheet = ss.getSheetByName(REPORT_SHEET_NAME);
  if (!sheet) return;

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  if (today.getDate() === 1 && reportSheet) {
    const currentMonthFirstDay = new Date(today.getFullYear(), today.getMonth(), 1);
    reportSheet.getRange("A2").setValue(currentMonthFirstDay);
    rebuildMonthlyReport(currentMonthFirstDay);
  } else if (reportSheet) {
    rebuildMonthlyReport();
  }

  const lastRow = sheet.getLastRow();
  let lastRecordedDate = null;

  if (lastRow >= 2) {
    for (let r = lastRow; r >= 2; r--) {
      const val = sheet.getRange(r, 1).getValue();
      if (val instanceof Date && !isNaN(val.getTime())) {
        lastRecordedDate = new Date(val.getTime());
        lastRecordedDate.setHours(0, 0, 0, 0);
        break;
      } else if (typeof val === "string" && val.trim() !== "") {
        const parsed = parseDateStrToObj(normalizeSheetDate(val));
        if (parsed) {
          lastRecordedDate = parsed;
          break;
        }
      }
    }
  }

  if (!lastRecordedDate) {
    lastRecordedDate = new Date(today.getTime());
    lastRecordedDate.setDate(lastRecordedDate.getDate() - 1);
  }

  let nextDate = new Date(lastRecordedDate.getTime());
  nextDate.setDate(nextDate.getDate() + 1);

  const newRows = [];
  while (nextDate <= today) {
    const cellDate = new Date(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate());
    newRows.push([cellDate, "", "", "", "", "", "", "", "", ""]);
    nextDate.setDate(nextDate.getDate() + 1);
  }

  if (newRows.length > 0) {
    const startAppendRow = sheet.getLastRow() + 1;
    sheet.getRange(startAppendRow, 1, newRows.length, 10).setValues(newRows);
    sheet.getRange(startAppendRow, 1, newRows.length, 1).setNumberFormat("dd-MM-yyyy");
    sheet.getRange(startAppendRow, 3, newRows.length, 1).setNumberFormat("#,##0");
    sheet.getRange(startAppendRow, 4, newRows.length, 4).setNumberFormat("₹#,##0.00");
    sheet.getRange(startAppendRow, 8, newRows.length, 3).setNumberFormat("0.00%");
  }

  applyDateBlockBorders(sheet);

  const updatedLastRow = sheet.getLastRow();
  if (updatedLastRow >= 2) {
    const qtyValues = sheet.getRange(2, 3, updatedLastRow - 1, 1).getValues();
    let lastFilledRow = 1;
    for (let i = qtyValues.length - 1; i >= 0; i--) {
      const qty = qtyValues[i][0];
      if (qty !== "" && qty !== null && !isNaN(Number(qty))) {
        lastFilledRow = i + 2;
        break;
      }
    }

    if (lastFilledRow >= 2) {
      sheet.hideRows(2, lastFilledRow - 1);
    }
    if (updatedLastRow > lastFilledRow) {
      sheet.showRows(lastFilledRow + 1, updatedLastRow - lastFilledRow);
    }
  }
}

function applyDateBlockBorders(sheetTarget) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = sheetTarget || ss.getSheetByName(SHEET_NAME);
  if (!sheet) return;

  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const colA = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  sheet.getRange(2, 1, lastRow - 1, 10).setBorder(null, null, false, null, null, null);

  const borderA1List = [];
  for (let i = 0; i < colA.length; i++) {
    const currDate = normalizeSheetDate(colA[i][0]);
    const nextDate = (i + 1 < colA.length) ? normalizeSheetDate(colA[i + 1][0]) : "";
    if (currDate !== "" && currDate !== nextDate) {
      const rowNum = i + 2;
      borderA1List.push("A" + rowNum + ":J" + rowNum);
    }
  }

  if (borderA1List.length > 0) {
    sheet.getRangeList(borderA1List).setBorder(
      null, null, true, null, null, null, "#000000", SpreadsheetApp.BorderStyle.SOLID_MEDIUM
    );
  }
}

function setupDailyMidnightTrigger() {
  const managedFuncs = [
    "dailyMidnightStockSetup",
    "planTodaysStockTrigger",
    "onUserEdit"
  ];

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const triggers = ScriptApp.getProjectTriggers();
  let deletedCount = 0;

  for (let i = 0; i < triggers.length; i++) {
    const handlerName = triggers[i].getHandlerFunction();
    if (managedFuncs.indexOf(handlerName) !== -1) {
      ScriptApp.deleteTrigger(triggers[i]);
      deletedCount++;
    }
  }

  ScriptApp.newTrigger("dailyMidnightStockSetup")
    .timeBased()
    .everyDays(1)
    .atHour(0)
    .inTimezone("Asia/Kolkata")
    .create();

  ScriptApp.newTrigger("planTodaysStockTrigger")
    .timeBased()
    .everyDays(1)
    .atHour(10)
    .inTimezone("Asia/Kolkata")
    .create();

  ScriptApp.newTrigger("onUserEdit")
    .forSpreadsheet(ss)
    .onEdit()
    .create();

  try {
    registerTelegramCommands();
  } catch (e) {}

  const nextInfo = planTodaysStockTrigger(false);

  const ui = SpreadsheetApp.getUi();
  ui.alert(
    "✅ Triggers & Telegram Commands Ready!",
    "Old triggers cleared: " + deletedCount + "\n\nNext Stock Run Scheduled:\n" + nextInfo + "\n\nTelegram Menus Updated:\n• Group: /missing only\n• Admin DM: 7 Regular + /timings + /secrets",
    ui.ButtonSet.OK
  );
}

function syncMonthlyReportSelector() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const reportSheet = ss.getSheetByName(REPORT_SHEET_NAME);
  if (!reportSheet) return;

  reportSheet.getRange("A2").setNumberFormat("mmmm yyyy");

  const rule = SpreadsheetApp.newDataValidation()
    .requireDate()
    .setAllowInvalid(false)
    .build();

  reportSheet.getRange("A2").setDataValidation(rule);
}

function unhideAllRows() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const reportSheet = ss.getSheetByName(REPORT_SHEET_NAME);
  if (reportSheet) {
    reportSheet.activate();
    const maxR = reportSheet.getMaxRows();
    if (maxR >= 4) {
      reportSheet.showRows(4, maxR - 3);
    }
    ss.toast("Click 'Refresh Monthly Report' anytime to hide empty dates again.", "👁️ All Rows Visible", 5);
  }
}

function doPost(e) {
  let isAutomationPost = false;
  let autoTargetDate = getCurrentBusinessDateStr();
  let autoSendTarget = "group";

  try {
    if (!e || !e.postData || !e.postData.contents) {
      return HtmlService.createHtmlOutput("OK");
    }

    const payload = JSON.parse(e.postData.contents);
    const activeGroupId = getPrivateGroupId();

    // =================================================================
    // ROUTE 1A: LOG SENT SCREENSHOT MESSAGE IDs + PHOTO FILE_ID
    // =================================================================
    if (payload.secret === SECRET_KEY && payload.action === "log_sent_messages") {
      logSentRunMessages(payload.date, payload.messages);
      if (payload.photo_file_id) {
        savePhotoRecordForDate(payload.date, payload.photo_file_id, payload.target || "group");
      }
      return HtmlService.createHtmlOutput("Logged");
    }

    // =================================================================
    // ROUTE 1B: SMART INTIMATION & HIDDEN TECHNICAL LOG DISPATCH
    // =================================================================
    if (payload.secret === SECRET_KEY && payload.action === "send_alert") {
      dispatchSmartAlert(payload);
      return HtmlService.createHtmlOutput("OK");
    }

    // =================================================================
    // ROUTE 1C: PYTHON AUTOMATION SCRIPT (Direct Data Entry + Read-Back Verification)
    // =================================================================
    if (payload.secret === SECRET_KEY) {
      isAutomationPost = true;
      const targetDateStr = payload.date;
      const extractedData = payload.stock_data;
      const sendTarget = (payload.target || "group").toLowerCase();
      autoTargetDate = targetDateStr || autoTargetDate;
      autoSendTarget = sendTarget;

      const resObj = updateSheetWithStockData(extractedData, targetDateStr);
      const resultMsg = resObj.message;
      const loggedNow = [];

      if (!resObj.ok) {
        dispatchSmartAlert({
          date: targetDateStr,
          target: sendTarget,
          code: "sheet_write_error",
          title: "Google Sheet Update Error",
          admin_summary: "Could not save today's stock data into Google Sheets.\n👉 Tap 'View Technical Log' below for details.",
          group_summary: "Today's closing stock data could not be saved to Google Sheets. Admin has been notified.",
          tech_log: resultMsg
        });
      } else if (sendTarget === "personal") {
        const mid = sendTelegramMessage(MY_ADMIN_USER_ID, resultMsg);
        if (mid) loggedNow.push({ chat_id: MY_ADMIN_USER_ID, message_id: mid });
      } else if (sendTarget === "all") {
        const mid1 = sendTelegramMessage(MY_ADMIN_USER_ID, resultMsg);
        const mid2 = sendTelegramMessage(activeGroupId, resultMsg);
        if (mid1) loggedNow.push({ chat_id: MY_ADMIN_USER_ID, message_id: mid1 });
        if (mid2) loggedNow.push({ chat_id: activeGroupId, message_id: mid2 });
      } else {
        const mid = sendTelegramMessage(activeGroupId, resultMsg);
        if (mid) loggedNow.push({ chat_id: activeGroupId, message_id: mid });
      }

      if (loggedNow.length > 0) {
        logSentRunMessages(targetDateStr, loggedNow);
      }

      return ContentService.createTextOutput(JSON.stringify({
        ok: resObj.ok,
        status: resObj.ok ? "Success" : "Error",
        message: resultMsg,
        verification: resObj.verification || null
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =================================================================
    // ROUTE 2A: TELEGRAM INLINE BUTTON CLICKS
    // =================================================================
    if (payload.callback_query) {
      const cb = payload.callback_query;
      const fromId = cb.from ? cb.from.id : null;
      const cbChatId = (cb.message && cb.message.chat) ? cb.message.chat.id : null;
      const cbMsgId = cb.message ? cb.message.message_id : null;
      const cbData = cb.data || "";

      // Public + Admin: /missing picker
      if (cbData.indexOf("miss_") === 0) {
        if (fromId !== MY_ADMIN_USER_ID && cbChatId !== activeGroupId) {
          answerCallbackQuery(cb.id, "Unauthorized");
          return HtmlService.createHtmlOutput("OK");
        }

        if (cbData === "miss_home") {
          answerCallbackQuery(cb.id);
          editTelegramMessage(
            cbChatId,
            cbMsgId,
            "📅 <b>Check Missing Stock Reports</b>\nChoose an option below:",
            "HTML",
            buildMissingHomeKeyboard()
          );
          return HtmlService.createHtmlOutput("OK");
        }

        if (cbData === "miss_select_date") {
          answerCallbackQuery(cb.id);
          editTelegramMessage(
            cbChatId,
            cbMsgId,
            "📆 <b>Select Year</b>\nChoose an available year below:",
            "HTML",
            buildMissingYearKeyboard()
          );
          return HtmlService.createHtmlOutput("OK");
        }

        if (cbData.indexOf("miss_yr:") === 0) {
          const yr = parseInt(cbData.split(":")[1], 10);
          answerCallbackQuery(cb.id);
          editTelegramMessage(
            cbChatId,
            cbMsgId,
            "📆 <b>Year " + yr + "</b> — Select a <b>Month</b>:",
            "HTML",
            buildMissingMonthKeyboard(yr)
          );
          return HtmlService.createHtmlOutput("OK");
        }

        if (cbData.indexOf("miss_mo:") === 0) {
          const parts = cbData.split(":");
          const yr = parseInt(parts[1], 10);
          const mo = parseInt(parts[2], 10);
          answerCallbackQuery(cb.id, "Checking " + MONTH_NAMES_SHORT[mo] + " " + yr + "...");
          const reportHtml = buildMissingTelegramReportHtml(yr, mo);
          const navKeyboard = {
            inline_keyboard: [
              [
                { text: "⬅️ Months (" + yr + ")", callback_data: "miss_yr:" + yr },
                { text: "📅 Select Date", callback_data: "miss_select_date" }
              ]
            ]
          };
          editTelegramMessage(cbChatId, cbMsgId, reportHtml, "HTML", navKeyboard);
          return HtmlService.createHtmlOutput("OK");
        }
      }

      // Admin-only technical log button (strictly blocks non-admins)
      if (cbData.indexOf("alert_log:") === 0) {
        if (fromId !== MY_ADMIN_USER_ID) {
          answerCallbackQuery(cb.id, "🔒 Admin Only: Technical logs are restricted.", true);
          return HtmlService.createHtmlOutput("OK");
        }

        const parts = cbData.split(":");
        const alertId = parts[1];
        const mode = parts[2];
        const record = getSmartAlertLog(alertId);

        if (!record) {
          answerCallbackQuery(cb.id, "Log expired (only last 8 logs are kept).", true);
          return HtmlService.createHtmlOutput("OK");
        }

        if (mode === "dm") {
          answerCallbackQuery(cb.id, "📩 Technical log sent to your Bot DM!");
          const dmHtml = buildAdminAlertHtml(record, true);
          sendTelegramMessage(MY_ADMIN_USER_ID, dmHtml, "HTML", buildAdminAlertKeyboard(record, true));
          return HtmlService.createHtmlOutput("OK");
        }

        const expand = (mode === "show");
        answerCallbackQuery(cb.id);
        const updatedHtml = buildAdminAlertHtml(record, expand);
        editTelegramMessage(cbChatId, cbMsgId, updatedHtml, "HTML", buildAdminAlertKeyboard(record, expand));
        return HtmlService.createHtmlOutput("OK");
      }

      // All remaining callbacks are strictly Admin ONLY
      if (fromId !== MY_ADMIN_USER_ID) {
        answerCallbackQuery(cb.id, "Admin Only");
        return HtmlService.createHtmlOutput("OK");
      }

      // Admin-only: Safe Close button (removes inline buttons to prevent accidental clicks)
      if (cbData.indexOf("cfg_close:") === 0) {
        const area = cbData.split(":")[1];
        PropertiesService.getScriptProperties().deleteProperty("WAITING_FOR");
        answerCallbackQuery(cb.id, "Menu closed");
        let closedText = "🔒 <b>Menu closed.</b>";
        if (area === "secrets") {
          closedText = "🔒 <b>Private Config &amp; Secrets menu closed.</b>";
        } else if (area === "timings") {
          closedText = "🔒 <b>Timings &amp; Alerts menu closed.</b>";
        } else if (area === "sync") {
          closedText = "🔒 <b>Sync Now menu closed.</b>";
        }
        editTelegramMessage(cbChatId, cbMsgId, closedText, "HTML", { inline_keyboard: [] });
        return HtmlService.createHtmlOutput("OK");
      }

      // Admin-only: Cancel pending input prompt & return cleanly to parent folder
      if (cbData.indexOf("cfg_cancel_input:") === 0) {
        const parent = cbData.split(":")[1];
        PropertiesService.getScriptProperties().deleteProperty("WAITING_FOR");
        answerCallbackQuery(cb.id, "Cancelled");
        const v = (parent === "timings") ? buildTimingsFolderView() : buildSecretsFolderView();
        editTelegramMessage(cbChatId, cbMsgId, v.text, "HTML", v.keyboard);
        return HtmlService.createHtmlOutput("OK");
      }

      // Admin-only: /timings & /secrets folder navigation
      if (cbData.indexOf("cfg_open:") === 0) {
        const sub = cbData.split(":")[1];
        answerCallbackQuery(cb.id);
        if (sub === "timings") {
          const v = buildTimingsFolderView();
          editTelegramMessage(cbChatId, cbMsgId, v.text, "HTML", v.keyboard);
        } else if (sub === "secrets") {
          const v = buildSecretsFolderView();
          editTelegramMessage(cbChatId, cbMsgId, v.text, "HTML", v.keyboard);
        } else if (sub === "group_alerts") {
          const v = buildGroupAlertsView(true);
          editTelegramMessage(cbChatId, cbMsgId, v.text, "HTML", v.keyboard);
        }
        return HtmlService.createHtmlOutput("OK");
      }

      // Admin-only: /timings & /secrets interactive prompts (with Back / Cancel button)
      if (cbData.indexOf("cfg_prompt:") === 0) {
        const key = cbData.split(":")[1];
        const props = PropertiesService.getScriptProperties();

        if (key === "RESET_SELECTORS") {
          answerCallbackQuery(cb.id);
          const confirmKb = {
            inline_keyboard: [
              [
                { text: "✅ Yes, Reset Selectors", callback_data: "cfg_reset_sel:confirm" },
                { text: "❌ Cancel", callback_data: "cfg_open:secrets" }
              ]
            ]
          };
          editTelegramMessage(
            cbChatId,
            cbMsgId,
            "⚠️ <b>Reset All 7 Selectors to Default?</b>\n\n<i>Your GitHub Token, Login, URL, API Keys & Timings will remain untouched.</i>",
            "HTML",
            confirmKb
          );
          return HtmlService.createHtmlOutput("OK");
        }

        const promptMap = {
          DAILY_TIME: "🕒 Send the new <b>Permanent Daily Time</b> for normal days (e.g. <code>11:45 PM</code> or <code>23:45</code>):",
          FESTIVAL_TIME: "🎉 Send the new <b>Festival Eve Late-Night Time</b> (e.g. <code>12:05 AM</code> or <code>00:15</code>):",
          USERNAME: "👤 Send the new <b>ERP Username</b>:",
          PASSWORD: "🔑 Send the new <b>ERP Password</b>:",
          GITHUB_TOKEN: "🔐 Paste your <b>GitHub Personal Access Token</b> (with Actions Read & Write access):",
          ERP_REPORT_URL: "🌐 Send the new <b>ERP Report URL</b>:",
          GEMINI_API_KEY: "✨ Paste your new <b>Gemini API Key</b> (for manual photo & /sync_now OCR):",
          PRIVATE_GROUP_ID: "👥 Send the new <b>Private Telegram Group ID</b> (must start with <code>-</code>, e.g. <code>-1001234567890</code>):",
          GITHUB_OWNER: "🐙 Send the new <b>GitHub Owner / Username</b>:",
          GITHUB_REPO: "📦 Send the new <b>GitHub Repository Name</b>:",
          GITHUB_BRANCH: "🌿 Send the new <b>GitHub Branch Name</b> (e.g. <code>main</code>):",
          SHEET_TITLE: "📄 Send the new <b>Google Sheet Title</b> (renames the spreadsheet file safely without changing its URL):"
        };

        if (promptMap[key]) {
          const parentFolder = (key === "DAILY_TIME" || key === "FESTIVAL_TIME") ? "timings" : "secrets";
          props.setProperty("WAITING_FOR", key);
          answerCallbackQuery(cb.id, "Waiting for your input...");
          const cancelKb = {
            inline_keyboard: [[
              { text: "⬅️ Back / Cancel", callback_data: "cfg_cancel_input:" + parentFolder }
            ]]
          };
          editTelegramMessage(cbChatId, cbMsgId, promptMap[key], "HTML", cancelKb);
        } else {
          answerCallbackQuery(cb.id);
        }
        return HtmlService.createHtmlOutput("OK");
      }

      if (cbData === "cfg_reset_sel:confirm") {
        for (let i = 0; i < SELECTOR_KEYS.length; i++) {
          const sk = SELECTOR_KEYS[i];
          updateConfig(sk, DEFAULT_CONFIG[sk]);
        }
        answerCallbackQuery(cb.id, "Selectors reset!");
        const v = buildSecretsFolderView();
        editTelegramMessage(
          cbChatId,
          cbMsgId,
          "🔄 <b>All 7 Selectors reset to defaults!</b>\n\n" + v.text,
          "HTML",
          v.keyboard
        );
        return HtmlService.createHtmlOutput("OK");
      }

      // Admin-only: /sync_now interactive picker & execution
      if (cbData.indexOf("sync_") === 0) {
        if (cbData === "sync_home") {
          answerCallbackQuery(cb.id);
          editTelegramMessage(
            cbChatId,
            cbMsgId,
            "🔄 <b>Sync Now — Select Year</b>\nChoose a <b>Year</b> (or check today) to inspect and sync missing Sheet data or Telegram screenshot:",
            "HTML",
            buildSyncYearKeyboard()
          );
          return HtmlService.createHtmlOutput("OK");
        }

        if (cbData.indexOf("sync_yr:") === 0) {
          const yr = parseInt(cbData.split(":")[1], 10);
          answerCallbackQuery(cb.id);
          editTelegramMessage(
            cbChatId,
            cbMsgId,
            "🔄 <b>Sync Now — Year " + yr + "</b>\nSelect a <b>Month</b>:",
            "HTML",
            buildSyncMonthKeyboard(yr)
          );
          return HtmlService.createHtmlOutput("OK");
        }

        if (cbData.indexOf("sync_mo:") === 0) {
          const parts = cbData.split(":");
          const yr = parseInt(parts[1], 10);
          const mo = parseInt(parts[2], 10);
          answerCallbackQuery(cb.id);
          editTelegramMessage(
            cbChatId,
            cbMsgId,
            "🔄 <b>Sync Now — " + MONTH_NAMES_FULL[mo] + " " + yr + "</b>\nSelect a <b>Date</b>:",
            "HTML",
            buildSyncDateKeyboard(yr, mo)
          );
          return HtmlService.createHtmlOutput("OK");
        }

        if (cbData.indexOf("sync_dt:") === 0) {
          const dStr = cbData.split(":")[1];
          answerCallbackQuery(cb.id, "Checking " + dStr + "...");
          const view = buildSyncDiagnosisView(dStr);
          editTelegramMessage(cbChatId, cbMsgId, view.text, "HTML", view.keyboard);
          return HtmlService.createHtmlOutput("OK");
        }

        if (cbData.indexOf("sync_exec:ocr:") === 0) {
          const dStr = cbData.split(":")[2];
          answerCallbackQuery(cb.id, "Syncing via OCR...");
          editTelegramMessage(
            cbChatId,
            cbMsgId,
            "⏳ <b>Syncing " + dStr + " via Gemini OCR...</b>\nReading stored Telegram screenshot and updating Google Sheet.",
            "HTML"
          );

          try {
            const photoRec = getPhotoRecordForDate(dStr);
            if (!photoRec || !photoRec.file_id) {
              editTelegramMessage(cbChatId, cbMsgId, "❌ <b>Sync Failed:</b> Stored Telegram screenshot not found for <code>" + dStr + "</code>.", "HTML");
              return HtmlService.createHtmlOutput("OK");
            }
            const imgBytes = getTelegramFileBytes(photoRec.file_id);
            const extracted = extractStockDataWithGemini(imgBytes);
            if (!extracted || extracted.length === 0) {
              const rec = saveSmartAlertLog({
                date: dStr,
                code: "sync_ocr_empty",
                title: "Sync OCR Could Not Read Stock Table",
                admin_summary: "Gemini OCR could not extract stock numbers from the stored screenshot for " + dStr + ".",
                tech_log: "extractStockDataWithGemini returned empty array [] for file_id: " + photoRec.file_id
              });
              editTelegramMessage(cbChatId, cbMsgId, buildAdminAlertHtml(rec, false), "HTML", buildAdminAlertKeyboard(rec, false));
              return HtmlService.createHtmlOutput("OK");
            }

            const resObj = updateSheetWithStockData(extracted, dStr);
            if (resObj.ok) {
              editTelegramMessage(
                cbChatId,
                cbMsgId,
                "✅ <b>Sync Complete (" + dStr + ")!</b>\n\n• Extracted <b>" + extracted.length + "</b> location(s) via Gemini OCR from the Telegram screenshot\n• Updated <b>Daily Data Entry</b> & rebuilt <b>Monthly Report</b> cleanly!",
                "HTML"
              );
            } else {
              const rec = saveSmartAlertLog({
                date: dStr,
                code: "sync_ocr_sheet_err",
                title: "Sync OCR Sheet Write Failed",
                admin_summary: "Extracted data from screenshot, but updating Google Sheet failed for " + dStr + ".",
                tech_log: resObj.message
              });
              editTelegramMessage(cbChatId, cbMsgId, buildAdminAlertHtml(rec, false), "HTML", buildAdminAlertKeyboard(rec, false));
            }
          } catch (ocrErr) {
            const rec = saveSmartAlertLog({
              date: dStr,
              code: "sync_ocr_crash",
              title: "Sync OCR Error",
              admin_summary: "Failed to run OCR sync for " + dStr + ". Tap 'View Technical Log' below for details.",
              tech_log: ocrErr.stack || ocrErr.toString()
            });
            editTelegramMessage(cbChatId, cbMsgId, buildAdminAlertHtml(rec, false), "HTML", buildAdminAlertKeyboard(rec, false));
          }
          return HtmlService.createHtmlOutput("OK");
        }

        if (cbData.indexOf("sync_exec:img:") === 0) {
          const parts = cbData.split(":");
          const chosenTarget = parts[2];
          const dStr = parts[3];

          const sheetRows = getSheetRowsForDate(dStr);
          if (!sheetRows || sheetRows.length === 0) {
            answerCallbackQuery(cb.id, "No sheet data found!");
            editTelegramMessage(cbChatId, cbMsgId, "❌ <b>Sync Failed:</b> No Google Sheet rows found for <code>" + dStr + "</code>.", "HTML");
            return HtmlService.createHtmlOutput("OK");
          }

          answerCallbackQuery(cb.id, "Generating table image...");
          PropertiesService.getScriptProperties().setProperty(
            "PENDING_SYNC_IMAGE_JOB",
            JSON.stringify({
              date: dStr,
              target: chosenTarget,
              rows: sheetRows,
              created_ts: Date.now()
            })
          );

          editTelegramMessage(
            cbChatId,
            cbMsgId,
            "🖼️ <b>Generating Stock Table Image (" + dStr + ")...</b>\n• <b>Source:</b> Google Sheet (" + sheetRows.length + " location" + (sheetRows.length > 1 ? "s" : "") + ")\n• <b>Target:</b> " + getTargetLabel(chosenTarget) + "\n\nPlease wait ~30 sec.",
            "HTML"
          );

          const res = triggerGitHubWorkflow("sync_image", chosenTarget);
          if (!res.ok) {
            PropertiesService.getScriptProperties().deleteProperty("PENDING_SYNC_IMAGE_JOB");
            sendTelegramMessage(cbChatId, "❌ <b>Sync Image Trigger Failed:</b>\n<code>" + escapeHtml(res.error) + "</code>", "HTML");
          }
          return HtmlService.createHtmlOutput("OK");
        }
      }

      // Admin-only: Group Alerts toggle (works standalone or inside /timings folder)
      if (cbData.indexOf("grp_alerts:") === 0) {
        const parts = cbData.split(":");
        const nextVal = (parts[1] === "true") ? "true" : "false";
        const showBack = (parts[2] === "1");
        updateConfig("GROUP_ALERTS_ENABLED", nextVal);
        answerCallbackQuery(cb.id, nextVal === "true" ? "Group Alerts ON" : "Group Alerts OFF");
        const view = buildGroupAlertsView(showBack);
        editTelegramMessage(cbChatId, cbMsgId, view.text, "HTML", view.keyboard);
        return HtmlService.createHtmlOutput("OK");
      }

      // Admin-only: /revert_today confirmation buttons
      if (cbData === "revert_cancel") {
        answerCallbackQuery(cb.id, "Cancelled");
        editTelegramMessage(cbChatId, cbMsgId, "❎ <b>Revert cancelled.</b> Nothing was changed.", "HTML");
        return HtmlService.createHtmlOutput("OK");
      }

      if (cbData.indexOf("revert_confirm:") === 0) {
        const targetDate = cbData.split(":")[1];
        answerCallbackQuery(cb.id, "Reverting " + targetDate + "...");
        editTelegramMessage(cbChatId, cbMsgId, "⏳ <b>Reverting " + targetDate + "...</b>", "HTML");

        const revRes = revertTodayRunData(targetDate);
        if (revRes.ok) {
          let doneMsg = "✅ <b>Reverted " + revRes.date + " Successfully!</b>\n\n";
          doneMsg += "• <b>Daily Data Entry:</b> Cleared " + revRes.clearedRows + " row(s) for <code>" + revRes.date + "</code>\n";
          doneMsg += "• <b>Monthly Report:</b> Row auto-hidden\n";
          doneMsg += "• <b>Telegram Cleanup:</b> Deleted " + revRes.deletedMessages + " message(s) / screenshot(s)\n\n";
          doneMsg += "<i>All previous dates remain untouched. Tonight's scheduled run will fill today normally.</i>";
          editTelegramMessage(cbChatId, cbMsgId, doneMsg, "HTML");
        } else {
          editTelegramMessage(cbChatId, cbMsgId, "❌ <b>Revert Failed:</b>\n<code>" + escapeHtml(revRes.error) + "</code>", "HTML");
        }
        return HtmlService.createHtmlOutput("OK");
      }

      if (cbData.indexOf("status_view:") === 0) {
        const parts = cbData.split(":");
        const showPass = (parts[1] === "1");
        const showSel = (parts[2] === "1");
        answerCallbackQuery(cb.id);
        const view = buildStatusView(showPass, showSel);
        editTelegramMessage(cbChatId, cbMsgId, view.text, "HTML", view.keyboard);
        return HtmlService.createHtmlOutput("OK");
      }

      if (cbData.indexOf("run_now:") === 0) {
        const chosenTarget = cbData.split(":")[1];
        PropertiesService.getScriptProperties().deleteProperty("WAITING_FOR");
        answerCallbackQuery(cb.id, "Starting report...");

        editTelegramMessage(
          cbChatId,
          cbMsgId,
          "🚀 <b>Running Stock Report now...</b>\n📍 <b>Target:</b> " + getTargetLabel(chosenTarget) + "\nPlease wait ~1 min.",
          "HTML"
        );

        const res = triggerGitHubWorkflow("telegram_run_now", chosenTarget);
        if (!res.ok) {
          sendTelegramMessage(cbChatId, "❌ <b>Trigger Failed:</b>\n<code>" + escapeHtml(res.error) + "</code>", "HTML");
        }
      }
      return HtmlService.createHtmlOutput("OK");
    }

    const message = payload.message;
    if (!message) return HtmlService.createHtmlOutput("OK");

    const chatId = message.chat.id;
    const userId = message.from.id;

    if (chatId !== activeGroupId && userId !== MY_ADMIN_USER_ID) {
      return HtmlService.createHtmlOutput("OK");
    }

    if (message.text) {
      const trimmed = message.text.trim();
      const baseCmd = trimmed.split(" ")[0].split("@")[0].toLowerCase();

      if (baseCmd === "/missing") {
        sendMissingHomePicker(chatId);
        return HtmlService.createHtmlOutput("OK");
      }

      if (userId === MY_ADMIN_USER_ID) {
        handleAdminConfigCommands(chatId, trimmed);
      }
      return HtmlService.createHtmlOutput("OK");
    }

    if (message.photo) {
      const caption = message.caption ? message.caption.trim() : "";
      const targetDateStr = parseUserDate(caption);

      const photos = message.photo;
      const fileId = photos[photos.length - 1].file_id;
      const imageBytes = getTelegramFileBytes(fileId);

      const extractedData = extractStockDataWithGemini(imageBytes);

      if (!extractedData || extractedData.length === 0) {
        return HtmlService.createHtmlOutput("OK");
      }

      savePhotoRecordForDate(targetDateStr, fileId, chatId === activeGroupId ? "group" : "personal");

      const resObj = updateSheetWithStockData(extractedData, targetDateStr);
      if (!resObj.ok) {
        dispatchSmartAlert({
          date: targetDateStr,
          target: "personal",
          code: "ocr_sheet_error",
          title: "Manual Photo OCR Update Failed",
          admin_summary: "Stock numbers were extracted from the photo, but saving to Google Sheets failed.",
          group_summary: "Could not save photo stock data to Google Sheets.",
          tech_log: resObj.message
        });
      } else {
        const mid = sendTelegramMessage(chatId, resObj.message);
        if (mid && targetDateStr === getCurrentBusinessDateStr()) {
          logSentRunMessages(targetDateStr, [{ chat_id: chatId, message_id: mid }]);
        }
      }
      return HtmlService.createHtmlOutput("OK");
    }

  } catch (err) {
    if (isAutomationPost) {
      try {
        dispatchSmartAlert({
          date: autoTargetDate,
          target: autoSendTarget,
          code: "apps_script_crash",
          title: "Google Sheet Backend Script Error",
          admin_summary: "An unexpected error occurred in Google Apps Script while saving today's stock report.\n👉 Tap 'View Technical Log' below for details.",
          group_summary: "Today's stock data could not be saved due to a Google Sheet backend error. Admin has been notified.",
          tech_log: err.stack || err.toString()
        });
      } catch (e2) {}
    }
  }
  return HtmlService.createHtmlOutput("OK");
}

function getTelegramFileBytes(fileId) {
  const getFileUrl = "https://api.telegram.org/bot" + TELEGRAM_BOT_TOKEN + "/getFile?file_id=" + fileId;
  const res = UrlFetchApp.fetch(getFileUrl);
  const filePath = JSON.parse(res.getContentText()).result.file_path;
  const fileUrl = "https://api.telegram.org/file/bot" + TELEGRAM_BOT_TOKEN + "/" + filePath;
  return UrlFetchApp.fetch(fileUrl).getBlob().getBytes();
}

function extractStockDataWithGemini(imageBytes) {
  const activeGeminiKey = getConfig().GEMINI_API_KEY || GEMINI_API_KEY;
  const base64Image = Utilities.base64Encode(imageBytes);
  let activeModels = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"];

  try {
    const listUrl = "https://generativelanguage.googleapis.com/v1beta/models?key=" + activeGeminiKey;
    const listRes = UrlFetchApp.fetch(listUrl, { muteHttpExceptions: true });
    const listJson = JSON.parse(listRes.getContentText());
    if (listJson.models && listJson.models.length > 0) {
      const supported = listJson.models
        .filter(m => m.supportedGenerationMethods && m.supportedGenerationMethods.includes("generateContent"))
        .map(m => m.name.replace("models/", ""))
        .filter(name => name.includes("flash") && !name.includes("tts") && !name.includes("audio") && !name.includes("image"));

      if (supported.length > 0) {
        activeModels = supported.sort((a, b) => (b.includes("2.5") ? 1 : 0) - (a.includes("2.5") ? 1 : 0));
      }
    }
  } catch (err) {}

  const prompt = `Analyze this image carefully.
Is this a closing stock report?
If YES, extract the daily stock data for ALL the locations found in the image (whether 1 single location or multiple locations).
If NO (e.g., it is a random photo, selfie, unrelated document, or irrelevant image), you MUST return exactly an empty JSON array: []

Return ONLY a pure valid JSON array of objects without markdown backticks.
Format if YES:
[
  {"location":"Location A","closing_qty":2500,"cost_wo_tax":750000.00,"cost_w_tax":787500.00,"sale_wo_tax":1100000.00,"sale_w_tax":1155000.00},
  {"location":"Location B","closing_qty":8400,"cost_wo_tax":2450000.00,"cost_w_tax":2572500.00,"sale_wo_tax":3500000.00,"sale_w_tax":3675000.00}
]
Format if NO:
[]`;

  const payload = {
    contents: [{
      parts: [
        { text: prompt },
        { inline_data: { mime_type: "image/jpeg", data: base64Image } }
      ]
    }],
    generationConfig: {
      response_mime_type: "application/json",
      temperature: 0.1
    }
  };

  const options = {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  const fence = String.fromCharCode(96, 96, 96);
  let lastError = "";
  for (let m = 0; m < activeModels.length; m++) {
    const modelName = activeModels[m];
    const apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/" + modelName + ":generateContent?key=" + activeGeminiKey;

    try {
      const response = UrlFetchApp.fetch(apiUrl, options);
      const resCode = response.getResponseCode();
      const resText = response.getContentText();
      const respJson = JSON.parse(resText);

      if (resCode === 200 && respJson.candidates && respJson.candidates[0].content) {
        let rawText = respJson.candidates[0].content.parts[0].text.trim();
        if (rawText.startsWith(fence)) {
          rawText = rawText
            .replace(new RegExp("^" + fence + "json\\s*", "i"), "")
            .replace(new RegExp("^" + fence + "\\s*"), "")
            .replace(new RegExp("\\s*" + fence + "$"), "");
        }
        return JSON.parse(rawText);
      } else if (respJson.error) {
        lastError = respJson.error.message;
        Utilities.sleep(1200);
      }
    } catch (e) {
      lastError = e.toString();
      Utilities.sleep(1200);
    }
  }
  throw new Error("Gemini API Error: " + lastError);
}

function parseUserDate(captionText) {
  const today = new Date();
  const defaultToday = Utilities.formatDate(today, "Asia/Kolkata", "dd-MM-yyyy");
  if (!captionText) return defaultToday;

  const match = captionText.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (!match) return defaultToday;

  let day = parseInt(match[1], 10);
  let month = parseInt(match[2], 10);
  let year = parseInt(match[3], 10);

  if (year < 100) {
    year = 2000 + year;
  }

  const dStr = day < 10 ? "0" + day : "" + day;
  const mStr = month < 10 ? "0" + month : "" + month;
  return dStr + "-" + mStr + "-" + year;
}

function parseDateStrToObj(ddMmYyyy) {
  if (!ddMmYyyy) return null;
  const parts = String(ddMmYyyy).trim().split(/[-/]/);
  if (parts.length !== 3) return null;
  let d, m, y;
  if (parts[0].length === 4) {
    y = parseInt(parts[0], 10);
    m = parseInt(parts[1], 10) - 1;
    d = parseInt(parts[2], 10);
  } else {
    d = parseInt(parts[0], 10);
    m = parseInt(parts[1], 10) - 1;
    y = parseInt(parts[2], 10);
  }
  const dt = new Date(y, m, d);
  if (isNaN(dt.getTime())) return null;
  dt.setHours(0, 0, 0, 0);
  return dt;
}

function normalizeSheetDate(val) {
  if (!val) return "";
  if (val instanceof Date) {
    return Utilities.formatDate(val, "Asia/Kolkata", "dd-MM-yyyy");
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const parts = s.split(/[-/]/);
    return parts[2].substring(0, 2) + "-" + parts[1] + "-" + parts[0];
  }
  if (/^\d{2}-\d{2}-\d{4}/.test(s)) {
    return s.substring(0, 10);
  }
  return s;
}

function updateSheetWithStockData(dataArray, targetDateStr) {
  const targetDate = targetDateStr || Utilities.formatDate(new Date(), "Asia/Kolkata", "dd-MM-yyyy");

  if (!dataArray || dataArray.length === 0) {
    return { ok: false, message: "❌ Error: No stock data received for " + targetDate + ".", verification: null };
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    return { ok: false, message: "❌ Sheet 'Daily Data Entry' Not Found!", verification: null };
  }

  const targetDateObj = parseDateStrToObj(targetDate) || new Date();
  const numLocations = dataArray.length;

  let totalCostWoTax = 0;
  for (let i = 0; i < numLocations; i++) {
    totalCostWoTax += (parseFloat(dataArray[i].cost_wo_tax) || 0);
  }

  const rowsToWrite = [];
  for (let i = 0; i < numLocations; i++) {
    const item = dataArray[i];
    const costWo = parseFloat(item.cost_wo_tax) || 0;
    const saleWo = parseFloat(item.sale_wo_tax) || 0;

    const pct = item.percent || (totalCostWoTax > 0 ? costWo / totalCostWoTax : "");
    const markup = item.markup_percent || (costWo > 0 ? (saleWo - costWo) / costWo : "");
    const markdown = item.markdown_percent || (saleWo > 0 ? (saleWo - costWo) / saleWo : "");

    rowsToWrite.push([
      targetDateObj,
      item.location || "",
      item.closing_qty !== undefined ? item.closing_qty : "",
      item.cost_wo_tax !== undefined ? item.cost_wo_tax : "",
      item.cost_w_tax !== undefined ? item.cost_w_tax : "",
      item.sale_wo_tax !== undefined ? item.sale_wo_tax : "",
      item.sale_w_tax !== undefined ? item.sale_w_tax : "",
      pct,
      markup,
      markdown
    ]);
  }

  const lastRow = sheet.getLastRow();
  const matchingRows = [];
  if (lastRow >= 2) {
    const colA = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    for (let i = 0; i < colA.length; i++) {
      if (normalizeSheetDate(colA[i][0]) === targetDate) {
        matchingRows.push(i + 2);
      }
    }
  }

  let startWriteRow;
  if (matchingRows.length === 0) {
    startWriteRow = lastRow + 1;
  } else {
    startWriteRow = matchingRows[0];
    if (matchingRows.length < numLocations) {
      const toInsert = numLocations - matchingRows.length;
      sheet.insertRowsAfter(matchingRows[matchingRows.length - 1], toInsert);
    } else if (matchingRows.length > numLocations) {
      for (let d = matchingRows.length - 1; d >= numLocations; d--) {
        sheet.deleteRow(matchingRows[d]);
      }
    }
  }

  sheet.getRange(startWriteRow, 1, numLocations, 10).setValues(rowsToWrite);
  sheet.getRange(startWriteRow, 1, numLocations, 1).setNumberFormat("dd-MM-yyyy");
  sheet.getRange(startWriteRow, 3, numLocations, 1).setNumberFormat("#,##0");
  sheet.getRange(startWriteRow, 4, numLocations, 4).setNumberFormat("₹#,##0.00");
  sheet.getRange(startWriteRow, 8, numLocations, 3).setNumberFormat("0.00%");
  sheet.showRows(startWriteRow, numLocations);

  sheet.getRange(startWriteRow, 1, numLocations, 10).setBorder(null, null, false, null, null, null);
  const blockEndRow = startWriteRow + numLocations - 1;
  sheet.getRange(blockEndRow, 1, 1, 10).setBorder(
    null, null, true, null, null, null, "#000000", SpreadsheetApp.BorderStyle.SOLID_MEDIUM
  );
  if (startWriteRow > 2) {
    sheet.getRange(startWriteRow - 1, 1, 1, 10).setBorder(
      null, null, true, null, null, null, "#000000", SpreadsheetApp.BorderStyle.SOLID_MEDIUM
    );
  }

  SpreadsheetApp.flush();

  const savedVals = sheet.getRange(startWriteRow, 1, numLocations, 7).getValues();
  const vLocs = [];
  let vQty = 0;
  let vCostWTax = 0;
  let vSaleWTax = 0;
  for (let i = 0; i < savedVals.length; i++) {
    vLocs.push(String(savedVals[i][1] || "").trim());
    vQty += (parseFloat(savedVals[i][2]) || 0);
    vCostWTax += (parseFloat(savedVals[i][4]) || 0);
    vSaleWTax += (parseFloat(savedVals[i][6]) || 0);
  }

  try {
    const reportSheet = ss.getSheetByName(REPORT_SHEET_NAME);
    if (reportSheet) {
      const a2Val = reportSheet.getRange("A2").getValue();
      const selDate = (a2Val instanceof Date) ? a2Val : new Date("1 " + a2Val);
      if (!isNaN(selDate.getTime()) &&
          selDate.getFullYear() === targetDateObj.getFullYear() &&
          selDate.getMonth() === targetDateObj.getMonth()) {
        rebuildMonthlyReport(selDate);
      }
    }
  } catch (repErr) {}

  return {
    ok: true,
    message: "✅ Success! Stock data for " + targetDate + " (" + numLocations + " location" + (numLocations > 1 ? "s" : "") + ") has been updated in the Google Sheet.",
    verification: {
      rows: savedVals.length,
      locations: vLocs,
      total_qty: Math.round(vQty * 100) / 100,
      total_cost_w_tax: Math.round(vCostWTax * 100) / 100,
      total_sale_w_tax: Math.round(vSaleWTax * 100) / 100
    }
  };
}

function rebuildMonthlyReport(selectedValue) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const reportSheet = ss.getSheetByName(REPORT_SHEET_NAME);
  const dailySheet = ss.getSheetByName(SHEET_NAME);
  if (!reportSheet || !dailySheet) return;

  const val = selectedValue || reportSheet.getRange("A2").getValue();
  if (!val) return;

  let year, month;
  if (val instanceof Date && !isNaN(val.getTime())) {
    year = val.getFullYear();
    month = val.getMonth();
  } else {
    const tempDate = new Date("1 " + val);
    if (isNaN(tempDate.getTime())) return;
    year = tempDate.getFullYear();
    month = tempDate.getMonth();
  }

  const dailyLastRow = dailySheet.getLastRow();
  const entriesByDate = {};
  if (dailyLastRow >= 2) {
    const dailyVals = dailySheet.getRange(2, 1, dailyLastRow - 1, 3).getValues();
    for (let i = 0; i < dailyVals.length; i++) {
      const dateKey = normalizeSheetDate(dailyVals[i][0]);
      const qtyVal = dailyVals[i][2];
      const hasData = qtyVal !== "" && qtyVal !== null && !isNaN(Number(qtyVal));
      if (dateKey && hasData) {
        if (!entriesByDate[dateKey]) entriesByDate[dateKey] = [];
        entriesByDate[dateKey].push(i + 2);
      }
    }
  }

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const pad = function(n) { return n < 10 ? "0" + n : "" + n; };
  const outputRows = [];
  const mergeRanges = [];
  const totalA1List = [];
  const blockEndA1List = [];
  const emptyRowIndices = [];

  let currentRow = 4;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateObj = new Date(year, month, d);
    const dateKey = pad(d) + "-" + pad(month + 1) + "-" + year;
    const rowNums = entriesByDate[dateKey] || [];

    if (rowNums.length > 0) {
      const startRow = currentRow;
      for (let k = 0; k < rowNums.length; k++) {
        const srcR = rowNums[k];
        outputRows.push([
          dateObj,
          "='Daily Data Entry'!B" + srcR,
          "='Daily Data Entry'!C" + srcR,
          "='Daily Data Entry'!D" + srcR,
          "='Daily Data Entry'!E" + srcR,
          "='Daily Data Entry'!F" + srcR,
          "='Daily Data Entry'!G" + srcR,
          "='Daily Data Entry'!H" + srcR,
          "='Daily Data Entry'!I" + srcR,
          "='Daily Data Entry'!J" + srcR
        ]);
        currentRow++;
      }
      const endRow = currentRow - 1;

      if (endRow > startRow) {
        mergeRanges.push("A" + startRow + ":A" + endRow);
      }

      const totR = currentRow;
      outputRows.push([
        dateObj,
        "Total",
        "=SUM(C" + startRow + ":C" + endRow + ")",
        "=SUM(D" + startRow + ":D" + endRow + ")",
        "=SUM(E" + startRow + ":E" + endRow + ")",
        "=SUM(F" + startRow + ":F" + endRow + ")",
        "=SUM(G" + startRow + ":G" + endRow + ")",
        "=SUM(H" + startRow + ":H" + endRow + ")",
        '=IF(D' + totR + '>0,(F' + totR + '-D' + totR + ')/D' + totR + ',"")',
        '=IF(F' + totR + '>0,(F' + totR + '-D' + totR + ')/F' + totR + ',"")'
      ]);
      totalA1List.push("A" + totR + ":J" + totR);
      blockEndA1List.push("A" + totR + ":J" + totR);
      currentRow++;
    } else {
      outputRows.push([dateObj, "", "", "", "", "", "", "", "", ""]);
      emptyRowIndices.push(currentRow);
      blockEndA1List.push("A" + currentRow + ":J" + currentRow);
      currentRow++;
    }
  }

  const totalOut = outputRows.length;
  const neededLastRow = 3 + totalOut;
  const existingMaxRow = reportSheet.getMaxRows();

  if (existingMaxRow >= 4) {
    reportSheet.showRows(4, existingMaxRow - 3);
    const clearRange = reportSheet.getRange(4, 1, existingMaxRow - 3, 10);
    clearRange.breakApart();
    clearRange.clearContent();
    clearRange.clearFormat();
  }

  if (existingMaxRow < neededLastRow) {
    reportSheet.insertRowsAfter(existingMaxRow, neededLastRow - existingMaxRow);
  } else if (existingMaxRow > neededLastRow) {
    reportSheet.deleteRows(neededLastRow + 1, existingMaxRow - neededLastRow);
  }

  const dataRange = reportSheet.getRange(4, 1, totalOut, 10);
  dataRange.setValues(outputRows);
  dataRange.setBackground("#ffffff");
  dataRange.setFontWeight("normal");
  dataRange.setVerticalAlignment("middle");
  dataRange.setBorder(true, true, true, true, true, true, "#d9d9d9", SpreadsheetApp.BorderStyle.SOLID);

  reportSheet.getRange(4, 1, totalOut, 1).setNumberFormat("dd-MM-yyyy").setHorizontalAlignment("center");
  reportSheet.getRange(4, 2, totalOut, 1).setHorizontalAlignment("left");
  reportSheet.getRange(4, 3, totalOut, 1).setNumberFormat("#,##0").setHorizontalAlignment("right");
  reportSheet.getRange(4, 4, totalOut, 4).setNumberFormat("₹#,##0.00").setHorizontalAlignment("right");
  reportSheet.getRange(4, 8, totalOut, 3).setNumberFormat("0.00%").setHorizontalAlignment("right");

  for (let m = 0; m < mergeRanges.length; m++) {
    reportSheet.getRange(mergeRanges[m]).mergeVertically();
  }

  if (totalA1List.length > 0) {
    reportSheet.getRangeList(totalA1List).setBackground("#ffd966").setFontWeight("bold");
  }

  if (blockEndA1List.length > 0) {
    reportSheet.getRangeList(blockEndA1List).setBorder(
      null, null, true, null, null, null, "#1c4587", SpreadsheetApp.BorderStyle.SOLID_MEDIUM
    );
  }

  let eIdx = 0;
  while (eIdx < emptyRowIndices.length) {
    const startHide = emptyRowIndices[eIdx];
    let countHide = 1;
    while (eIdx + 1 < emptyRowIndices.length && emptyRowIndices[eIdx + 1] === startHide + countHide) {
      countHide++;
      eIdx++;
    }
    reportSheet.hideRows(startHide, countHide);
    eIdx++;
  }
}

function onOpen() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const reportSheet = ss.getSheetByName(REPORT_SHEET_NAME);
  const today = new Date();
  const currentMonthFirstDay = new Date(today.getFullYear(), today.getMonth(), 1);

  if (reportSheet) {
    reportSheet.activate();
    try {
      const a2Val = reportSheet.getRange("A2").getValue();
      const isSameMonth = (a2Val instanceof Date && !isNaN(a2Val.getTime()) &&
        a2Val.getFullYear() === currentMonthFirstDay.getFullYear() &&
        a2Val.getMonth() === currentMonthFirstDay.getMonth());
      if (!isSameMonth) {
        reportSheet.getRange("A2").setValue(currentMonthFirstDay);
      }
    } catch (err) {}

    try {
      rebuildMonthlyReport(currentMonthFirstDay);
    } catch (err) {}
  }

  try {
    syncMonthlyReportSelector();
  } catch (err) {}

  const owner = ss.getOwner();
  const ownerEmail = owner ? owner.getEmail().toLowerCase() : "";
  const currentUser = (Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail()).toLowerCase();

  if (ownerEmail && currentUser === ownerEmail) {
    const ui = SpreadsheetApp.getUi();

    ui.createMenu("⚡ Daily Automation")
      .addItem("▶️ Run Today's Setup Now", "dailyMidnightStockSetup")
      .addItem("📅 Show Missing Dates", "showMissingDatesPopup")
      .addSeparator()
      .addItem("👁️ Show All Hidden Rows", "unhideAllRows")
      .addItem("🔄 Refresh Monthly Report", "rebuildMonthlyReport")
      .addToUi();

    ui.createMenu("🛠️ Advanced Settings")
      .addItem("⚙️ Setup Triggers & Commands", "setupDailyMidnightTrigger")
      .addItem("🔄 Reset Selectors to Default", "resetAllSelectorsToDefault")
      .addToUi();
  }

  try {
    showMissingDatesPopup(currentMonthFirstDay);
  } catch (err) {}
}

function onUserEdit(e) {
  if (!e || !e.range) return;

  const sheet = e.source.getActiveSheet();
  const range = e.range;

  if (sheet.getName() === REPORT_SHEET_NAME && range.getRow() === 2 && range.getColumn() === 1) {
    const selectedValue = sheet.getRange(2, 1).getValue();
    if (!selectedValue) return;

    rebuildMonthlyReport(selectedValue);
  }
}
