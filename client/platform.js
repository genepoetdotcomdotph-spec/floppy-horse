// Where the game is running. The normal build is the full website with live races.
// `npm run build:gas` sets __GAS__ for Google Apps Script: practice and a Google Sheet leaderboard only,
// because Apps Script cannot hold the live connection that races against other people need.
/* global __GAS__, google */
export const GAS = typeof __GAS__ !== 'undefined' && __GAS__ === true;

// Call a function in Code.gs and get a promise back.
export function gasCall(fn, ...args) {
  return new Promise((ok, fail) => {
    const run = globalThis.google?.script?.run;
    if (!run) return fail(new Error('not-on-apps-script'));
    run.withSuccessHandler(ok).withFailureHandler(fail)[fn](...args);
  });
}
