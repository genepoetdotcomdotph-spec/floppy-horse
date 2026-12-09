// Where the game is running. The normal build is the full website with live races.
// `npm run build:gas` sets __GAS__ for Google Apps Script: practice and a Google Sheet leaderboard only,
// because Apps Script cannot hold the live connection that races against other people need.
/* global __GAS__, google */
export const GAS = typeof __GAS__ !== 'undefined' && __GAS__ === true;

// Call a function in Code.gs and get a promise back.
// Inside Apps Script this uses google.script.run. On the GitHub Pages copy of the game, the page sets
// globalThis.FH_API to the web app's /exec link and the call goes there as a small JSON request.
export function gasCall(fn, ...args) {
  const run = globalThis.google?.script?.run;
  if (run) return new Promise((ok, fail) => { run.withSuccessHandler(ok).withFailureHandler(fail)[fn](...args); });
  const api = globalThis.FH_API;
  if (typeof api !== 'string' || !api) return Promise.reject(new Error('not-on-apps-script'));
  // text/plain keeps it a "simple" request, so the browser needs no CORS preflight that Apps Script can't answer
  return fetch(api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ fn, args }) })
    .then((r) => { if (!r.ok) throw new Error(`http ${r.status}`); return r.json(); })
    .then((j) => { if (!j || j.ok !== true) throw new Error(j?.error || 'api-error'); return j.result; });
}
