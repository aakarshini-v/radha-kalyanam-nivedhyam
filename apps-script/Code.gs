/**
 * Sri Radha Kalyanam – Mahanivedhyam sign-up backend
 * Standalone Apps Script project (script.google.com) that reads the "Nivedhyam Repsonses" sheet by ID.
 * then Deploy > New deployment > Web app (Execute as: Me, Who has access: Anyone).
 * After changing this code later: Deploy > Manage deployments > ✏️ > Version: New version > Deploy.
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
