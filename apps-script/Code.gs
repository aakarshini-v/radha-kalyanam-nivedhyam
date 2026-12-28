/**
 * Sri Radha Kalyanam – Mahanivedhyam sign-up backend
 * Standalone Apps Script project (script.google.com) that reads the "Nivedhyam Repsonses" sheet by ID.
 * It also runs the Radha Kalyanam app: updates, programme, saman and accounts tabs.
 *
 * To update: paste all of this, save, choose "setup" at the top and press Run,
 * then Deploy > Manage deployments > Edit > Version: New version > Deploy. The link stays the same.
 *
 * Layout (first tab):
 *   Title row, e.g. "Jan 9 -- For Ashtapadhi (Morning)"
 *   Header row with these names (any order): S.No | Item | Qty | Name | Cont.No | Category | Time
 *   Dish rows below.
 * "Category" = Ashtapathi, Poojai or Dolotsavam; each one is an icon on the site.
 * Category and Time cells may be merged down over several dishes.
 * "Time" = when to bring the dish; it is shown to the person on the site.
 * Optional column "Submitted At" – if you add it, the sign-up time is saved there.
 *
 * Rules:
 *   - A dish is taken once its Name cell has anything in it (clear Name + Cont.No to free it).
 *   - Qty "Catering" is never shown.
 *   - One dish per phone number.
 */

var SHEET_ID = '15-2B_Te5hypKwY_SfFfHHLatznabOH6XeCzSCfaIrJk'; // the Nivedhyam Repsonses sheet
var SHEET_NAME = ''; // leave blank to use the first tab

function getSheet_() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  return SHEET_NAME ? ss.getSheetByName(SHEET_NAME) : ss.getSheets()[0];
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Finds which column is which by reading the header row.
function findCols_(row) {
  var c = { sno: -1, item: -1, qty: -1, name: -1, phone: -1, time: -1, stamp: -1, cat: -1 };
  for (var j = 0; j < row.length; j++) {
    var h = String(row[j]).trim().toLowerCase();
    if (!h) continue;
    if (c.sno < 0 && /^s\.?\s*no/.test(h)) c.sno = j;
    else if (c.item < 0 && /^(item|dish)/.test(h)) c.item = j;
    else if (c.qty < 0 && /^(qty|quantity)/.test(h)) c.qty = j;
    else if (c.name < 0 && /^name/.test(h)) c.name = j;
    else if (c.phone < 0 && /(cont|phone|mobile|number)/.test(h)) c.phone = j;
    else if (c.cat < 0 && /^categ/.test(h)) c.cat = j;
    else if (c.stamp < 0 && /(submitted|timestamp)/.test(h)) c.stamp = j;
    else if (c.time < 0 && /(time|timing|bring|when)/.test(h)) c.time = j;
  }
  return c.item >= 0 && c.name >= 0 && c.phone >= 0 ? c : null;
}

// The sheet as text, with merged Category and Time cells copied down to every dish they cover.
// Only those columns are filled in, so a merged "Catering" never looks like a person's name.
function readRows_(sheet) {
  var range = sheet.getDataRange(), rows = range.getDisplayValues(), cols = null;
  for (var i = 0; i < rows.length && !cols; i++) cols = findCols_(rows[i]);
  if (!cols) return rows;
  range.getMergedRanges().forEach(function (m) {
    var j = m.getColumn() - 1, top = m.getRow() - 1;
    if (j !== cols.cat && j !== cols.time) return;
    for (var k = 1; k < m.getNumRows() && top + k < rows.length; k++) rows[top + k][j] = rows[top][j];
  });
  return rows;
}

function readDishes_(rows) {
  var out = [], section = '', cols = null;
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    var hdr = findCols_(r);
    if (hdr) { cols = hdr; continue; }                         // header row
    var first = String(r[0]).trim();
    var filled = r.filter(function (v) { return String(v).trim() !== ''; }).length;
    if (filled === 1 && first && !/^\d+$/.test(first)) { section = first; continue; } // title row
    if (!cols) continue;
    var item = String(r[cols.item]).trim();
    if (!item) continue;
    out.push({
      row: i + 1, cols: cols, section: (cols.cat >= 0 && String(r[cols.cat]).trim()) || section || 'Mahanivedhyam', item: item,
      qty: cols.qty >= 0 ? String(r[cols.qty]).trim() : '',
      time: cols.time >= 0 ? String(r[cols.time]).trim() : '',
      name: String(r[cols.name]).trim(),
      phone: String(r[cols.phone]).replace(/\D/g, '').slice(-10)
    });
  }
  return out;
}

function isOpen_(d) { return !d.name && !/catering/i.test(d.qty); }

// Public list: only dishes still free. Never returns names or numbers.
function doGet(e) {
  if (e && e.parameter && e.parameter.app) return appGet_();
  var dishes = readDishes_(readRows_(getSheet_()));
  // ?phone=XXXXXXXXXX -> does this number still hold a dish? (lets a person choose again once you clear their row)
  var ph = e && e.parameter && e.parameter.phone ? String(e.parameter.phone).replace(/\D/g, '').slice(-10) : '';
  if (ph) {
    var m = dishes.filter(function (x) { return x.phone === ph; })[0];
    return json_({ ok: true, mine: m ? { item: m.item, qty: m.qty, time: m.time, section: m.section } : null });
  }
  var items = dishes.filter(isOpen_).map(function (d) {
    return { id: 'r' + d.row, section: d.section, item: d.item, qty: d.qty, time: d.time };
  });
  return json_({ ok: true, items: items });
}

function clean_(s, max) {
  s = String(s || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
  if (/^[=+\-@]/.test(s)) s = "'" + s; // stop spreadsheet formulas
  return s;
}

// Claim one dish. The lock makes sure two people can never get the same dish.
function doPost(e) {
  var data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad_request' }); }
  if (data.action === 'volunteer') return appVolunteer_(data);

  var row = parseInt(String(data.id || '').replace(/^r/, ''), 10);
  var item = String(data.item || '').trim();
  var name = clean_(data.name, 60);
  var phone = String(data.phone || '').replace(/\D/g, '');
  if (phone.length === 12 && phone.indexOf('91') === 0) phone = phone.slice(2);
  if (!row || !item || name.length < 2) return json_({ ok: false, error: 'invalid_name' });
  if (!/^[6-9]\d{9}$/.test(phone)) return json_({ ok: false, error: 'invalid_phone' });

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return json_({ ok: false, error: 'busy' });
  try {
    var sheet = getSheet_();
    var dishes = readDishes_(readRows_(sheet));

    var mine = dishes.filter(function (x) { return x.phone === phone; })[0];
    if (mine) return json_({ ok: false, error: 'already', item: mine.item, qty: mine.qty, time: mine.time, section: mine.section });

    var d = dishes.filter(function (x) { return x.row === row; })[0];
    if (!d || d.item.toLowerCase() !== item.toLowerCase()) return json_({ ok: false, error: 'not_found' });
    if (!isOpen_(d)) return json_({ ok: false, error: 'taken' });

    sheet.getRange(row, d.cols.name + 1).setValue(name);
    sheet.getRange(row, d.cols.phone + 1).setValue("'" + phone);
    if (d.cols.stamp >= 0) sheet.getRange(row, d.cols.stamp + 1).setValue(new Date());
    SpreadsheetApp.flush();
    return json_({ ok: true, item: d.item, qty: d.qty, time: d.time, section: d.section });
  } finally {
    lock.releaseLock();
  }
}

/* ==================== The Radha Kalyanam app ====================
 * Everything below uses its own tabs, after the dishes tab. Organisers type in the tabs; the app shows them.
 *   Updates: newest at the bottom. Programme: put "now" in Status for the item going on.
 *   App settings: relayLink (YouTube link) and relayOn (yes or no); unchavruthi (a message shown to all).
 *   Gallery: paste the Google Drive link of a photo under File (shared as "Anyone with the link"); Type "video" for a video.
 *   Activities: Activity, When, People needed (empty = no limit). People add their own names in the app, and everyone
 *     can see them. To remove someone, delete the name in the Volunteers column. Names are separated by commas.
 *   The two accounts tabs are never sent to the app; it only links to them.
 */
var APP_TABS = {
  'App settings': ['Key', 'Value'],
  'Updates': ['Time', 'Text', 'Text Tamil', 'Photo link'],
  'Programme': ['Day', 'Time', 'Title', 'Note', 'Status', 'Title Tamil', 'Note Tamil'],
  'Unchavruthi': ['Date', 'Time', 'Place', 'Note', 'Place Tamil', 'Note Tamil'],
  'Unchavruthi Saman': ['Item', 'Quantity', 'Ready', 'Who'],
  'Activities': ['Activity', 'Activity Tamil', 'When', 'People needed', 'Volunteers'],
  'Gallery': ['Time', 'File', 'Caption', 'Type'],
  'Radha Kalyanam Accounts': ['Date', 'Received', 'Spent', 'Details'],
  'Unchavruthi Accounts': ['Date', 'Received', 'Spent', 'Details']
};
var APP_KEYS = ['relayLink', 'relayOn', 'unchavruthi', 'unchavruthiTa'];

// The first list of activities. Used only when the Activities tab is made; after that, change them in the sheet.
var FIRST_ACTIVITIES = [
  ["Swamy padam collection", "ஸ்வாமி படம் சேகரிப்பு"],
  ["Kolam", "கோலம்"],
  ["Swamy alankaram", "ஸ்வாமி அலங்காரம்"],
  ["Mangala akshadhai", "மங்கள அக்ஷதை"],
  ["Poojai", "பூஜை"],
  ["Money collection and reception at the entrance", "நுழைவாயிலில் வரவேற்பு மற்றும் பண வசூல்"],
  ["Periya vilakku: thiri, ennai", "பெரிய விளக்கு: திரி, எண்ணெய்"],
  ["Dhivyanamam: thiri, nei", "திவ்யநாமம்: திரி, நெய்"],
  ["Ganapathi homam: kozhukattai, appam, ellu urundai", "கணபதி ஹோமம்: கொழுக்கட்டை, அப்பம், எள்ளு உருண்டை"],
  ["Pushpa alankaram", "புஷ்ப அலங்காரம்"],
  ["Bakshanam collection and distribution", "பக்ஷணங்கள் சேகரிப்பு மற்றும் விநியோகம்"],
  ["Veshti, podavai and paruppu thengai: collection, recording and distribution", "வேஷ்டி, புடவை, பருப்பு தேங்காய்: சேகரிப்பு, பதிவு மற்றும் விநியோகம்"],
  ["Akshadhai packeting after muhurtham", "முஹூர்த்தத்திற்குப் பின் அக்ஷதை பொட்டலம் போடுதல்"]
];

// Run this once from the editor. It is safe to run again: it never changes tabs that are already there.
function setup() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  Object.keys(APP_TABS).forEach(function (name) { if (!ss.getSheetByName(name)) makeTab_(ss, name); });
}
function makeTab_(ss, name) {
  var s = ss.insertSheet(name, ss.getSheets().length); // at the end, so the dishes stay the first tab
  var head = APP_TABS[name], money = / Accounts$/.test(name);
  if (!money) s.getRange(1, 1, s.getMaxRows(), head.length).setNumberFormat('@'); // times stay as typed
  s.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  s.setFrozenRows(1);
  if (name === 'App settings') s.getRange(2, 1, APP_KEYS.length, 1).setValues(APP_KEYS.map(function (k) { return [k]; }));
  if (name === 'Activities') s.getRange(2, 1, FIRST_ACTIVITIES.length, 2).setValues(FIRST_ACTIVITIES);
  if (money) s.getRange(1, 6, 1, 2).setValues([['Balance', '=SUM(B2:B)-SUM(C2:C)']]).setFontWeight('bold');
}

function appRows_(ss, name) {
  var s = ss.getSheetByName(name);
  if (!s) throw new Error('Run setup first.');
  return s.getRange(1, 1, Math.max(s.getLastRow(), 1), APP_TABS[name].length).getDisplayValues().slice(1);
}
function driveId_(v) { var m = String(v).match(/[-\w]{25,}/); return m ? m[0] : ''; }

function appRead_() {
  var ss = SpreadsheetApp.openById(SHEET_ID), settings = {}, link = function (name) { return ss.getUrl().replace(/[?#].*$/, '') + '#gid=' + ss.getSheetByName(name).getSheetId(); };
  appRows_(ss, 'App settings').forEach(function (r) { if (APP_KEYS.indexOf(r[0]) >= 0) settings[r[0]] = r[1]; });
  return {
    ok: true, app: true, settings: settings,
    programme: appRows_(ss, 'Programme').filter(function (r) { return r[2] || r[5]; }).map(function (r) {
      return { day: r[0].replace(/\D/g, '') || '1', time: r[1], title: r[2], note: r[3], status: r[4].trim(), titleTa: r[5], noteTa: r[6] };
    }),
    unchavruthi: appRows_(ss, 'Unchavruthi').filter(function (r) { return r[0] || r[2] || r[4]; }).map(function (r) {
      return { date: r[0], time: r[1], place: r[2], note: r[3], placeTa: r[4], noteTa: r[5] };
    }),
    saman: appRows_(ss, 'Unchavruthi Saman').filter(function (r) { return r[0]; }).map(function (r) { // "Who" stays in the sheet
      return { item: r[0], qty: r[1], done: /^(yes|y|true|done|ready)/i.test(r[2].trim()) };
    }),
    updates: appRows_(ss, 'Updates').map(function (r, i) { return { id: 'u' + i, time: r[0], text: r[1], textTa: r[2], photo: driveId_(r[3]) }; })
      .filter(function (u) { return u.text || u.textTa || u.photo; }).slice(-60).reverse(),
    gallery: appRows_(ss, 'Gallery').filter(function (r) { return driveId_(r[1]); }).slice(-300).reverse().map(function (r) {
      return { photo: driveId_(r[1]), caption: r[2], type: r[3].trim().toLowerCase() };
    }),
    activities: appActivities_(ss),
    rkLink: link('Radha Kalyanam Accounts'), uvLink: link('Unchavruthi Accounts')
  };
}

function appActivities_(ss) {
  if (!ss.getSheetByName('Activities')) { // the first time only: make the tab, so nobody has to run setup
    var lock = LockService.getScriptLock();
    if (lock.tryLock(5000)) { try { if (!ss.getSheetByName('Activities')) makeTab_(ss, 'Activities'); SpreadsheetApp.flush(); } finally { lock.releaseLock(); } }
    if (!ss.getSheetByName('Activities')) return [];
  }
  return appRows_(ss, 'Activities').map(function (r, i) {
    return { id: i + 2, title: r[0].trim(), titleTa: r[1].trim(), when: r[2].trim(), need: parseInt(r[3], 10) || 0, names: names_(r[4]) };
  }).filter(function (a) { return a.title || a.titleTa; });
}
function names_(cell) { return String(cell).split(/[,\n]+/).map(function (x) { return x.trim(); }).filter(String); }

// Anyone can add their name to an activity.
function appVolunteer_(b) {
  var name = clean_(String(b.name || '').replace(/[,\s]+/g, ' '), 60);
  if (name.length < 2) return json_({ ok: false, error: 'name' });
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) return json_({ ok: false, error: 'busy' });
  try {
    var ss = SpreadsheetApp.openById(SHEET_ID);
    var a = appActivities_(ss).filter(function (x) { return x.id === Number(b.id); })[0];
    if (!a || (a.title || a.titleTa) !== String(b.activity || '')) return json_({ ok: false, error: 'gone' });
    if (a.names.some(function (x) { return x.toLowerCase() === name.toLowerCase(); })) return json_({ ok: false, error: 'already' });
    if (a.names.length >= (a.need || 200)) return json_({ ok: false, error: 'full' });
    ss.getSheetByName('Activities').getRange(a.id, 5).setNumberFormat('@').setValue(a.names.concat(name).join(', '));
    SpreadsheetApp.flush();
    return ContentService.createTextOutput(appFresh_()).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function appGet_() {
  try {
    var cache = CacheService.getScriptCache(), hit = cache.get('app');
    return ContentService.createTextOutput(hit || appFresh_()).setMimeType(ContentService.MimeType.JSON);
  } catch (err) { return json_({ ok: false, error: String(err.message || err) }); }
}
function appFresh_() {
  var text = JSON.stringify(appRead_());
  try { CacheService.getScriptCache().put('app', text, 15); } catch (err) { /* too big to keep: only slower */ }
  return text;
}
