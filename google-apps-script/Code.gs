/**
 * KINK intimacy quiz → Google Sheet + email notifications.
 *
 * Setup (once):
 *   1. Open the leads spreadsheet → Extensions → Apps Script, paste this file over Code.gs, save.
 *   2. Fill in NOTIFY_EMAILS below.
 *   3. Run `setup` once from the editor and approve the permissions it asks for.
 *   4. Deploy → New deployment → Web app. Execute as: Me. Who has access: Anyone. Deploy.
 *   5. Copy the Web app URL into CONFIG.webhookUrl in app.js.
 *
 * After editing this script, publish the change with Deploy → Manage deployments →
 * edit (pencil) → Version: New version, so the same URL keeps working.
 */

// Who gets an email for each new lead. Separate addresses with commas.
// Fill these in inside the Apps Script editor only: this repo is public.
const NOTIFY_EMAILS = 'YOUR_EMAIL_HERE, CLIENT_EMAIL_HERE';

const SHEET_NAME = 'Leads';
const HEADERS = [
  'Submitted at', 'Type', 'First name', 'Email', '21+', 'Marketing opt-in',
  'Intimacy language', 'Aftercare style',
  'UTM source', 'UTM medium', 'UTM campaign', 'UTM content', 'UTM term', 'fbclid', 'Referrer'
];

function setup() {
  sheet_();
  // Touching MailApp here makes the editor ask for the email permission up front.
  MailApp.getRemainingDailyQuota();
}

function doGet() {
  return json_({ ok: true });
}

function doPost(e) {
  let data;
  try {
    data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'bad json' });
  }

  // Honeypot: real visitors never see or fill the `company` field.
  if (data.company) return json_({ ok: true });

  const email = clean_(data.email, 254);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return json_({ ok: false, error: 'bad email' });

  const type = data.request === 'full_questionnaire' ? 'Full questionnaire request' : 'Quiz lead';
  const row = [
    new Date(), type, clean_(data.first_name, 80), email,
    data.age_21 === true ? 'Yes' : '', data.marketing_opt_in === true ? 'Yes' : 'No',
    clean_(data.intimacy_language, 120), clean_(data.aftercare_style, 120),
    clean_(data.utm_source, 120), clean_(data.utm_medium, 120), clean_(data.utm_campaign, 120),
    clean_(data.utm_content, 120), clean_(data.utm_term, 120), clean_(data.fbclid, 255), clean_(data.referrer, 255)
  ];

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    sheet_().appendRow(row);
  } finally {
    lock.releaseLock();
  }

  notify_(type, row);
  return json_({ ok: true });
}

function notify_(type, row) {
  const to = NOTIFY_EMAILS.split(',').map(s => s.trim()).filter(s => s.includes('@')).join(',');
  if (!to) return;
  const [, , name, email, , optin, lang, aftercare, src, medium, campaign] = row;
  const subject = type === 'Quiz lead'
    ? 'New quiz lead: ' + (name || email) + (lang ? ' · ' + lang : '')
    : 'Full questionnaire requested: ' + (name || email);
  const lines = [
    type,
    '',
    'Name: ' + (name || '(not given)'),
    'Email: ' + email,
    'Marketing opt-in: ' + optin,
    'Intimacy language: ' + (lang || '—'),
    'Aftercare style: ' + (aftercare || '—'),
    'Source: ' + ([src, medium, campaign].filter(String).join(' / ') || 'direct'),
    '',
    'All leads: ' + SpreadsheetApp.getActiveSpreadsheet().getUrl()
  ];
  MailApp.sendEmail({ to: to, subject: subject, body: lines.join('\n'), replyTo: email, name: 'KINK Intimacy Quiz' });
}

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
  }
  return sh;
}

// Trim, cap the length, and stop values starting with = + - @ from running as formulas.
function clean_(v, max) {
  const s = String(v == null ? '' : v).trim().slice(0, max);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
