// Runs apps-script/Code.gs in Node with small in-memory stand-ins for Google's services.
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';

export function loadGas({ now = () => Date.now(), fetch = null } = {}) {
  const dir = new URL('../../apps-script/', import.meta.url);
  const files = Object.fromEntries(readdirSync(dir).filter(f => f.endsWith('.html')).map(f => [f.replace(/\.html$/, ''), readFileSync(new URL(f, dir), 'utf8')]));
  const props = new Map(), cache = new Map(), books = new Map();
  let created = 0;
  const makeBook = (id) => {
    const rows = [];
    const sheet = {
      rows, name: 'Sheet1',
      setName(n) { sheet.name = n; }, appendRow(r) { rows.push([...r]); }, setFrozenRows() {},
      getLastRow: () => rows.length,
      getRange: (r, c, nr, nc) => ({ getValues: () => rows.slice(r - 1, r - 1 + nr).map(x => x.slice(c - 1, c - 1 + nc)) }),
    };
    const book = { getId: () => id, getSheets: () => [sheet], getSheetByName: (n) => (sheet.name === n ? sheet : null), sheet };
    books.set(id, book);
    return book;
  };
  const output = (html) => {
    const o = { html, title: null, meta: {}, xfo: null,
      getContent: () => o.html, setTitle(t) { o.title = t; return o; }, addMetaTag(k, v) { o.meta[k] = v; return o; },
      setXFrameOptionsMode(m) { o.xfo = m; return o; } };
    return o;
  };
  const ctx = {
    Date: class extends Date { constructor(...a) { super(...(a.length ? a : [now()])); } static now() { return now(); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v), remove: (k) => cache.delete(k) }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: {
      create: () => makeBook(`book${++created}`),
      openById: (id) => { if (!books.has(id)) throw new Error('missing'); return books.get(id); },
    },
    HtmlService: {
      XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
      createHtmlOutput: (html) => output(html),
      createHtmlOutputFromFile: (n) => output(files[n]),
      createTemplateFromFile: (n) => ({
        // the scriptlets Index.html uses: <?!= include('Name') ?>
        evaluate: () => output(files[n].replace(/<\?!=\s*include\('(\w+)'\)\s*\?>/g, (_, f) => ctx.include(f))),
      }),
    },
    UrlFetchApp: { fetch: (url, opts) => { if (!fetch) throw new Error('no network in this test'); const r = fetch(url, opts); return { getResponseCode: () => r.code ?? 200, getContentText: () => r.body ?? '' }; } },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput: (text) => { const o = { text, mime: null, getContent: () => o.text, setMimeType(m) { o.mime = m; return o; } }; return o; },
    },
    JSON, Math, Number, String, Object, Array,
  };
  vm.createContext(ctx);
  vm.runInContext(readFileSync(new URL('Code.gs', dir), 'utf8'), ctx);
  return { gas: ctx, books, props, files };
}
