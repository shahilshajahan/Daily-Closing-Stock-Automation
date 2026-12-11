// ================= CONFIGURATION =================
// Replace placeholders below with your actual bot token, Gemini API key, custom secret key, and IDs
const TELEGRAM_BOT_TOKEN = "YOUR_TELEGRAM_BOT_TOKEN";
const GEMINI_API_KEY = "YOUR_GEMINI_API_KEY";
const SHEET_NAME = "Daily Data Entry";
const REPORT_SHEET_NAME = "Monthly Report";
const SECRET_KEY = "YOUR_CUSTOM_SECRET_KEY";

const MY_ADMIN_USER_ID = 0; // Replace with numeric Admin Telegram User ID (e.g. 123456789)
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
  // Dynamic Timing & GitHub Trigger Settings
  DAILY_TIME: "23:45",         // Default Normal Days: 11:45 PM IST
  FESTIVAL_TIME: "00:05",      // Default Festival Eve: 12:05 AM IST (logs previous Eve business date)
  GITHUB_OWNER: "YOUR_GITHUB_USERNAME_OR_ORG",
  GITHUB_REPO: "YOUR_GITHUB_REPOSITORY_NAME",
  GITHUB_WORKFLOW: "main.yml",
  GITHUB_BRANCH: "main",
  GITHUB_TOKEN: ""             // Set via Telegram /github_token or ScriptProperties
};

const SELECTOR_KEYS = [
  "USER_SEL", "PASS_SEL", "ALL_BTN_SEL", "STOCK_LOC_SEL",
  "GRID_CONTAINER_ID", "ROW_BASE_XPATH", "CROP_BOTTOM_RIGHT_XPATH"
];

// Fixed Annual Festival Dates (Every Year): New Year (Jan 1) & Christmas (Dec 25)
const FIXED_FESTIVALS_MM_DD = ["01-01", "12-25"];

// Yearly Major Indian / South Indian Festival Dates (2026 - 2035)
// Pongal, Ramzan (Eid-ul-Fitr), Bakrid (Eid-ul-Adha), Diwali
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

  UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
}

function answerCallbackQuery(callbackQueryId, text) {
  const url = "https://api.telegram.org/bot" + TELEGRAM_BOT_TOKEN + "/answerCallbackQuery";
  const payload = { callback_query_id: callbackQueryId };
  if (text) payload.text = text;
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

function registerTelegramCommands() {
  const url = "https://api.telegram.org/bot" + TELEGRAM_BOT_TOKEN + "/setMyCommands";

  const publicCommands = [
    { command: "missing", description: "Check missing stock report dates by month & year" }
  ];

  const adminCommands = [
    { command: "status", description: "View Timings, Next Run & Settings" },
    { command: "run_now", description: "Run Stock Report now (Personal / Group / All)" },
    { command: "missing", description: "Check missing stock report dates by month & year" },
    { command: "run_at", description: "One-time custom time for today only (e.g. 12:15 AM)" },
    { command: "cancel_override", description: "Cancel today's one-time /run_at override" },
    { command: "set_time", description: "Change permanent daily time (e.g. 11:45 PM)" },
    { command: "festival_time", description: "Change festival eve late-night time (e.g. 12:05 AM)" },
    { command: "username", description: "Update ERP Username" },
    { command: "password", description: "Update ERP Password" },
    { command: "github_token", description: "Set GitHub Personal Access Token" },
    { command: "url", description: "Update ERP Website URL" },
    { command: "reset_selectors", description: "Reset all selectors to default" }
  ];

  const scopesToRegister = [
    { scope: { type: "default" }, commands: publicCommands },
    { scope: { type: "all_group_chats" }, commands: publicCommands },
    { scope: { type: "chat", chat_id: MY_PRIVATE_GROUP_ID }, commands: publicCommands },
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
  const tokenStatus = cfg.GITHUB_TOKEN ? "✅ Connected" : "❌ Not Set (Use /github_token)";

  let msg = "⚙️ <b>CURRENT STOCK BOT CONFIGURATION</b>\n\n";
  msg += "⏰ <b>TIMING & SCHEDULE:</b>\n";
  msg += "• <b>Daily Time:</b> <code>" + formatTime12h(cfg.DAILY_TIME) + " (" + cfg.DAILY_TIME + ")</code>\n";
  msg += "• <b>Festival Eve Time:</b> <code>" + formatTime12h(cfg.FESTIVAL_TIME) + " (" + cfg.FESTIVAL_TIME + ")</code>\n";
  msg += "• <b>Next Run:</b> <code>" + escapeHtml(nextInfo) + "</code>\n";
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

  const result = triggerGitHubWorkflow("scheduled", "group");
  if (!result.ok) {
    sendTelegramMessage(MY_ADMIN_USER_ID, "⚠️ <b>Scheduled GitHub Trigger Failed:</b>\n<code>" + escapeHtml(result.error) + "</code>", "HTML");
  }
}

function triggerGitHubWorkflow(reason, sendTarget) {
  const cfg = getConfig();
  if (!cfg.GITHUB_TOKEN) {
    return { ok: false, error: "GITHUB_TOKEN is not set! Send /github_token YOUR_TOKEN to this bot first." };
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
    return ContentService.createTextOutput(JSON.stringify({
      status: "OK",
      config: cfg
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

    updateConfig(waitingFor, val);
    const displayVal = (waitingFor === "GITHUB_TOKEN" || waitingFor === "PASSWORD") ? "Saved securely (hidden)" : escapeHtml(val);
    sendTelegramMessage(chatId, "✅ <b>" + waitingFor + "</b> updated successfully:\n<code>" + displayVal + "</code>", "HTML");
    return true;
  }

  if (text.startsWith("/")) {
    props.deleteProperty("WAITING_FOR");
    const parts = text.split(" ");
    const cmd = parts[0].split("@")[0].toLowerCase();
    const arg = parts.slice(1).join(" ").trim();

    if (cmd === "/start") {
      sendTelegramMessage(chatId, "👋 Welcome Admin! Your Stock Tracking Bot is online.\n\n• /status — Check timings & settings\n• /run_now — Run immediately (Personal / Group / All)\n• /missing — Check missing dates by month & year\n• /run_at — Set one-time time for today\n• /cancel_override — Cancel today's one-time run", "HTML");
      return true;
    }

    if (cmd === "/status") {
      const view = buildStatusView(false, false);
      sendTelegramMessage(chatId, view.text, "HTML", view.keyboard);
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
        sendTelegramMessage(chatId, "🌐 Send the new <b>ERP URL</b>:", "HTML");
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

    for (let r = 2; r <= updatedLastRow; r++) {
      if (r <= lastFilledRow) {
        sheet.hideRows(r);
      } else {
        sheet.showRows(r);
      }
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

  for (let i = 0; i < colA.length; i++) {
    const currDate = normalizeSheetDate(colA[i][0]);
    const nextDate = (i + 1 < colA.length) ? normalizeSheetDate(colA[i + 1][0]) : "";
    if (currDate !== "" && currDate !== nextDate) {
      sheet.getRange(i + 2, 1, 1, 10).setBorder(
        null, null, true, null, null, null, "#000000", SpreadsheetApp.BorderStyle.SOLID_MEDIUM
      );
    }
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
    "Old triggers cleared: " + deletedCount + "\n\nNext Stock Run Scheduled:\n" + nextInfo + "\n\nTelegram Menus Updated:\n• Group: /missing only\n• Admin DM: Reordered menu ready",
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
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return HtmlService.createHtmlOutput("OK");
    }

    const payload = JSON.parse(e.postData.contents);

    if (payload.secret === SECRET_KEY) {
      const targetDateStr = payload.date;
      const extractedData = payload.stock_data;
      const sendTarget = (payload.target || "group").toLowerCase();

      const resultMsg = updateSheetWithStockData(extractedData, targetDateStr);
      const isErrorMsg = resultMsg.indexOf("⚠️") === 0 || resultMsg.indexOf("❌") === 0;

      if (isErrorMsg) {
        sendTelegramMessage(MY_ADMIN_USER_ID, resultMsg);
      } else if (sendTarget === "personal") {
        sendTelegramMessage(MY_ADMIN_USER_ID, resultMsg);
      } else if (sendTarget === "all") {
        sendTelegramMessage(MY_ADMIN_USER_ID, resultMsg);
        sendTelegramMessage(MY_PRIVATE_GROUP_ID, resultMsg);
      } else {
        sendTelegramMessage(MY_PRIVATE_GROUP_ID, resultMsg);
      }

      return HtmlService.createHtmlOutput("Success");
    }

    if (payload.callback_query) {
      const cb = payload.callback_query;
      const fromId = cb.from ? cb.from.id : null;
      const cbChatId = (cb.message && cb.message.chat) ? cb.message.chat.id : null;
      const cbMsgId = cb.message ? cb.message.message_id : null;
      const cbData = cb.data || "";

      if (cbData.indexOf("miss_") === 0) {
        if (fromId !== MY_ADMIN_USER_ID && cbChatId !== MY_PRIVATE_GROUP_ID) {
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

      if (fromId !== MY_ADMIN_USER_ID) {
        answerCallbackQuery(cb.id, "Admin Only");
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

    if (chatId !== MY_PRIVATE_GROUP_ID && userId !== MY_ADMIN_USER_ID) {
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

      const resultMsg = updateSheetWithStockData(extractedData, targetDateStr);
      const isErrorMsg = resultMsg.indexOf("⚠️") === 0 || resultMsg.indexOf("❌") === 0;

      if (isErrorMsg) {
        sendTelegramMessage(MY_ADMIN_USER_ID, resultMsg);
      } else {
        sendTelegramMessage(chatId, resultMsg);
      }
      return HtmlService.createHtmlOutput("OK");
    }

  } catch (err) {
    // Silent catch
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
  const base64Image = Utilities.base64Encode(imageBytes);
  let activeModels = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"];

  try {
    const listUrl = "https://generativelanguage.googleapis.com/v1beta/models?key=" + GEMINI_API_KEY;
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
  {"location":"Location A","closing_qty":2500,"cost_wo_tax":750000.00,"cost_w_tax":787500.00,"sale_wo_tax":1100000.00,"sale_w_tax":1155000.00}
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

  let lastError = "";
  for (let m = 0; m < activeModels.length; m++) {
    const modelName = activeModels[m];
    const apiUrl = "https://generativelanguage.googleapis.com/v1beta/models/" + modelName + ":generateContent?key=" + GEMINI_API_KEY;

    try {
      const response = UrlFetchApp.fetch(apiUrl, options);
      const resCode = response.getResponseCode();
      const resText = response.getContentText();
      const respJson = JSON.parse(resText);

      if (resCode === 200 && respJson.candidates && respJson.candidates[0].content) {
        let rawText = respJson.candidates[0].content.parts[0].text.trim();
        if (rawText.startsWith("```")) {
          rawText = rawText.replace(/^```json\s*/i, "").replace(/^```\s*/, "").replace(/\s*```$/, "");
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
    return "❌ Error: No stock data received for " + targetDate + ".";
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) return "❌ Sheet 'Daily Data Entry' Not Found!";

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

  applyDateBlockBorders(sheet);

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

  return "✅ Success! Stock data for " + targetDate + " (" + numLocations + " location" + (numLocations > 1 ? "s" : "") + ") has been updated in the Google Sheet.";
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
  const totalRowIndices = [];
  const blockEndRowIndices = [];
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
      totalRowIndices.push(totR);
      blockEndRowIndices.push(totR);
      currentRow++;
    } else {
      outputRows.push([dateObj, "", "", "", "", "", "", "", "", ""]);
      emptyRowIndices.push(currentRow);
      blockEndRowIndices.push(currentRow);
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

  for (let t = 0; t < totalRowIndices.length; t++) {
    const r = totalRowIndices[t];
    reportSheet.getRange(r, 1, 1, 10).setBackground("#ffd966").setFontWeight("bold");
  }

  for (let b = 0; b < blockEndRowIndices.length; b++) {
    const r = blockEndRowIndices[b];
    reportSheet.getRange(r, 1, 1, 10).setBorder(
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
