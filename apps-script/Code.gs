/**
 * Floppy Horse Typing Race — Google Apps Script version.
 *
 * Serves the game page and keeps a shared leaderboard in a Google Sheet.
 * The sheet ("Floppy Horse Race — Leaderboard") is created in your Google Drive the first time
 * someone finishes a race. Its id is remembered in this script's properties.
 *
 * Two ways to give Apps Script the game page:
 *   1. EASY: leave GAME_URLS filled in. Apps Script fetches the page from your GitHub site each time it is
 *      opened. The project then needs only this file and appsscript.json.
 *   2. SELF-CONTAINED: set GAME_URLS to [] and also add Index.html, Styles.html and Game1…Game6.html
 *      to the project (they are made by `npm run build:gas`).
 */

// Apps Script tries these addresses in order and uses the first one that answers,
// so the game still loads if the GitHub site is down or being rebuilt.
var GAME_URLS = [
  'https://genepoetdotcomdotph-spec.github.io/floppy-horse/practice.html',
  'https://raw.githubusercontent.com/genepoetdotcomdotph-spec/floppy-horse/main/practice.html'
];

var DIFFICULTIES = ['easy', 'medium', 'hard'];
var MAX_WPM = 250;        // faster than this is not a human
var TOP = 20;
var SHEET_NAME = 'Results';

function doGet(e) {
  // ?fn=getLeaderboard&args=["medium","today"] answers with JSON (handy for checking the API in a browser)
  if (e && e.parameter && e.parameter.fn) {
    var args;
    try { args = JSON.parse(e.parameter.args || '[]'); } catch (err) { return json_({ ok: false, error: 'bad args' }); }
    return callApi_(e.parameter.fn, args);
  }
  var out;
  if (GAME_URLS.length) {
    var page = null, tried = [];
    for (var i = 0; i < GAME_URLS.length && !page; i++) {
      try {
        var res = UrlFetchApp.fetch(GAME_URLS[i], { muteHttpExceptions: true });
        if (res.getResponseCode() === 200 && res.getContentText().indexOf('<canvas id="game"') > -1) page = res.getContentText();
        else tried.push(GAME_URLS[i] + ' (HTTP ' + res.getResponseCode() + ')');
      } catch (e) { tried.push(GAME_URLS[i] + ' (' + e.message + ')'); }
    }
    if (!page) {
      return HtmlService.createHtmlOutput('<p style="font:18px system-ui;padding:2em">The game page could not be loaded. Tried:<br>' +
        tried.join('<br>').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/&lt;br>/g, '<br>') + '<br>Check GAME_URLS in Code.gs.</p>');
    }
    out = HtmlService.createHtmlOutput(page);
  } else {
    out = HtmlService.createTemplateFromFile('Index').evaluate();
  }
  return out
    .setTitle('Floppy Horse Typing Race')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// Used by Index.html to pull in the styles and the game code.
function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

// ---------- leaderboard ----------

function sheet_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('SHEET_ID');
  if (id) {
    try { return SpreadsheetApp.openById(id).getSheetByName(SHEET_NAME); } catch (e) { /* deleted: make a new one */ }
  }
  var book = SpreadsheetApp.create('Floppy Horse Race — Leaderboard');
  var sh = book.getSheets()[0];
  sh.setName(SHEET_NAME);
  sh.appendRow(['at', 'name', 'difficulty', 'wpm', 'accuracy', 'flops']);
  sh.setFrozenRows(1);
  props.setProperty('SHEET_ID', book.getId());
  return sh;
}

// The best result per nickname (any capitals), fastest first. period: 'today' (UTC) or 'all'.
function getLeaderboard(difficulty, period) {
  if (DIFFICULTIES.indexOf(difficulty) < 0) difficulty = 'medium';
  var cache = CacheService.getScriptCache();
  var key = 'board:' + difficulty + ':' + period;
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);

  var sh = sheet_();
  var last = sh.getLastRow();
  var rows = last > 1 ? sh.getRange(2, 1, last - 1, 6).getValues() : [];
  var today = new Date().toISOString().slice(0, 10);
  var best = {};
  rows.forEach(function (r) {
    var at = Number(r[0]), name = String(r[1]), diff = String(r[2]), wpm = Number(r[3]), acc = Number(r[4]);
    if (diff !== difficulty) return;
    if (period === 'today' && new Date(at).toISOString().slice(0, 10) !== today) return;
    var k = name.toLowerCase();
    var b = best[k];
    if (!b || wpm > b.wpm || (wpm === b.wpm && acc > b.accuracy)) best[k] = { name: name, wpm: wpm, accuracy: acc, at: at };
  });
  var list = Object.keys(best).map(function (k) { return best[k]; })
    .sort(function (a, b) { return b.wpm - a.wpm || b.accuracy - a.accuracy || a.at - b.at; })
    .slice(0, TOP);
  cache.put(key, JSON.stringify(list), 30);
  return list;
}

// A finished practice race from the page. Returns {ok:true} or {ok:false, reason}.
function submitScore(r) {
  if (!r || typeof r !== 'object') return { ok: false, reason: 'bad result' };
  var name = String(r.name || '').trim().replace(/\s+/g, ' ');
  if (!/^[A-Za-z0-9 _-]{2,16}$/.test(name)) return { ok: false, reason: 'nickname not allowed' };
  if (DIFFICULTIES.indexOf(r.difficulty) < 0) return { ok: false, reason: 'bad difficulty' };
  var wpm = Number(r.wpm), acc = Number(r.accuracy), flops = Math.max(0, Math.floor(Number(r.flops) || 0));
  if (!(wpm > 0) || wpm > MAX_WPM) return { ok: false, reason: 'too fast to be human' };
  if (!(acc >= 0 && acc <= 1)) return { ok: false, reason: 'bad accuracy' };
  if (looksPasted_(r.charTimes)) return { ok: false, reason: 'looks pasted' };

  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    sheet_().appendRow([Date.now(), name, r.difficulty, Math.round(wpm * 10) / 10, Math.round(acc * 1000) / 1000, flops]);
  } finally {
    lock.releaseLock();
  }
  ['today', 'all'].forEach(function (p) { CacheService.getScriptCache().remove('board:' + r.difficulty + ':' + p); });
  return { ok: true };
}

// Eight keystrokes inside 120 ms is faster than any human: pasted or scripted.
function looksPasted_(times) {
  if (!Array.isArray(times)) return false;
  for (var i = 7; i < times.length; i++) {
    if (Number(times[i]) - Number(times[i - 7]) < 120) return true;
  }
  return false;
}

// ---------- JSON API for the GitHub Pages copy of the game ----------
// The fast GitHub page loads the game from GitHub itself and only sends the leaderboard calls here,
// as a POST whose body is {"fn": "...", "args": [...]}.

var API = { getLeaderboard: getLeaderboard, submitScore: submitScore };

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'bad request' }); }
  return callApi_(req && req.fn, req && req.args);
}

function callApi_(fn, args) {
  if (!Object.prototype.hasOwnProperty.call(API, fn) || !Array.isArray(args)) return json_({ ok: false, error: 'unknown call' });
  try {
    return json_({ ok: true, result: API[fn].apply(null, args) });
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
