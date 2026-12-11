// Pointella › IG event: the sheet's side (Phex 2026-12-11). A standalone
// Apps Script web app in phex.dsa's Drive, not bound to one event file, so it
// works whoever manages the event. Setup: docs/app/ig-event.md. Tested in a
// browser with fake Google services: tests/test-ig-event.html.
//
// The app sends JSON by POST: {key, action, ...}
//   copy    {date: 'YYYY-MM-DD', time: 'HH:MM'}  the newest event sheet in
//           the folder copied into the same folder under the new date and
//           time, its signups (Player Base E, F, H) cleared, same editors.
//           -> {ok, id, name, url, from}
//   fill    {id, active: [{name, text}], passive: [name]}  Player Base: E =
//           name, F = the post as written (the sheet's own formulas read it),
//           H = passive names in pulled-number order. -> {ok, active, passive}
//   orders  {id}  the Orders tab: column A (active) and B (passive), one cell
//           per post, under the header row "active" / "passive". -> {ok, active, passive}
// Script properties: KEY (the app's secret), FOLDER (the events folder's id).

var BASE = 'Player Base';
var ORDERS = 'Orders';
var FIRST_ROW = 2; // Player Base: row 1 is the header (NAME, ..., Active DROP, ..., Passive DROP)

function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var props = PropertiesService.getScriptProperties();
    if (!props.getProperty('KEY') || req.key !== props.getProperty('KEY')) throw new Error('Wrong key');
    if (req.action === 'copy') out = copyEvent(props.getProperty('FOLDER'), req.date, req.time);
    else if (req.action === 'fill') out = fillEvent(req.id, req.active || [], req.passive || []);
    else if (req.action === 'orders') out = readOrders(req.id);
    else throw new Error('Unknown action: ' + req.action);
    out.ok = true;
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** 'LOL - Abyss - 03/09/26 - 13:00 - 55%' + 2026-12-14 14:00 -> 'LOL - Abyss - 14/12/26 - 14:00'. */
function eventName(from, date, time) {
  var d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  var t = /^(\d{1,2}):(\d{2})$/.exec(time || '');
  if (!d || !t) throw new Error('Date or time missing');
  var when = d[3] + '/' + d[2] + '/' + d[1].slice(2) + ' - ' + ('0' + t[1]).slice(-2) + ':' + t[2];
  var m = /^(.*?)\s*-\s*\d{1,2}\/\d{1,2}\/\d{2,4}\s*(?:\(|-\s*)\d{1,2}:\d{2}\)?/.exec(from);
  return (m ? m[1] : from.replace(/\s*-\s*\d+(\.\d+)?%\s*$/, '')) + ' - ' + when;
}

function copyEvent(folderId, date, time) {
  if (!folderId) throw new Error('No FOLDER set in the script properties');
  var folder = DriveApp.getFolderById(folderId);
  var files = folder.getFilesByType(MimeType.GOOGLE_SHEETS);
  var newest = null;
  while (files.hasNext()) {
    var f = files.next();
    if (!newest || f.getDateCreated().getTime() > newest.getDateCreated().getTime()) newest = f;
  }
  if (!newest) throw new Error('No event sheet in the folder');
  var name = eventName(newest.getName(), date, time);
  var copy = newest.makeCopy(name, folder);
  // Whoever could edit the last event (its owner too, often another officer) can edit this one.
  var me = Session.getEffectiveUser().getEmail();
  var people = newest.getEditors().concat(newest.getOwner() ? [newest.getOwner()] : []);
  var editors = people.map(function (u) { return u.getEmail(); })
    .filter(function (m, i, all) { return m && m !== me && all.indexOf(m) === i; });
  if (editors.length) copy.addEditors(editors);
  var sheet = SpreadsheetApp.openById(copy.getId()).getSheetByName(BASE);
  if (!sheet) throw new Error('The copy has no "' + BASE + '" tab');
  var last = Math.max(sheet.getLastRow(), FIRST_ROW);
  sheet.getRange(FIRST_ROW, 5, last - FIRST_ROW + 1, 2).clearContent(); // E:F
  sheet.getRange(FIRST_ROW, 8, last - FIRST_ROW + 1, 1).clearContent(); // H
  return { id: copy.getId(), name: name, url: copy.getUrl(), from: newest.getName() };
}

function fillEvent(id, active, passive) {
  var sheet = SpreadsheetApp.openById(id).getSheetByName(BASE);
  if (!sheet) throw new Error('No "' + BASE + '" tab');
  if (active.length) {
    sheet.getRange(FIRST_ROW, 5, active.length, 2).setValues(active.map(function (p) {
      return [String(p.name), String(p.text)];
    }));
  }
  if (passive.length) {
    sheet.getRange(FIRST_ROW, 8, passive.length, 1).setValues(passive.map(function (n) { return [String(n)]; }));
  }
  return { active: active.length, passive: passive.length };
}

function readOrders(id) {
  var sheet = SpreadsheetApp.openById(id).getSheetByName(ORDERS);
  if (!sheet) throw new Error('No "' + ORDERS + '" tab');
  var rows = sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 1), 2).getDisplayValues();
  var head = -1;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === 'active') { head = i; break; }
  }
  if (head < 0) throw new Error('No "active" header in ' + ORDERS);
  var active = [], passive = [];
  for (var r = head + 1; r < rows.length; r++) {
    if (String(rows[r][0]).trim()) active.push(String(rows[r][0]).trim());
    if (String(rows[r][1]).trim()) passive.push(String(rows[r][1]).trim());
  }
  return { active: active, passive: passive };
}
