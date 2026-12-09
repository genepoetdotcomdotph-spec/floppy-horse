// The Google Apps Script version, in a browser: the page Code.gs serves, shown inside a sandboxed
// frame like Google does, with google.script.run wired to Code.gs running in Node (fake Sheet).
import { test, expect } from '@playwright/test';
import { execSync } from 'node:child_process';
import { loadGas } from '../helpers/fake-gas.js';

test.beforeAll(() => { execSync('node build.mjs --gas', { stdio: 'ignore' }); });

const RUN = `<script>
window.google = { script: { get run() {
  const mk = (ok, fail) => new Proxy({}, { get: (_, fn) => {
    if (fn === 'withSuccessHandler') return (h) => mk(h, fail);
    if (fn === 'withFailureHandler') return (h) => mk(ok, h);
    return (...args) => window.__gasCall(fn, JSON.stringify(args)).then(r => ok && ok(JSON.parse(r)), e => fail && fail(e));
  } });
  return mk(null, null);
} } };
</script>`;

async function open(page) {
  const { gas } = loadGas();
  gas.GAME_URLS = [];   // serve the built-in page files (no network here)
  await page.exposeFunction('__gasCall', (fn, args) => JSON.stringify(gas[fn](...JSON.parse(args)) ?? null));
  const html = gas.doGet().getContent().replace('<head>', `<head>${RUN}`);
  await page.route('https://gas.test/app', r => r.fulfill({ contentType: 'text/html', body: html }));
  await page.route('https://gas.test/', r => r.fulfill({ contentType: 'text/html',
    body: '<style>body{margin:0}iframe{border:0;width:100vw;height:100vh}</style><iframe sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals" src="https://gas.test/app"></iframe>' }));
  await page.goto('https://gas.test/');
  const f = page.frameLocator('iframe');
  const frame = page.frames().find(x => x.url() === 'https://gas.test/app');
  await frame.waitForFunction(() => window.__app?.screen === 'menu', null, { timeout: 30000 });
  return { f, frame, gas };
}

test('Apps Script: menu shows Practice and Leaderboard only', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  const { f } = await open(page);
  await expect(f.getByRole('button', { name: /Practice/ })).toBeVisible();
  await expect(f.getByRole('button', { name: /Leaderboard/ })).toBeVisible();
  await expect(f.getByRole('button', { name: /Quick race/ })).toHaveCount(0);
  await expect(f.getByRole('button', { name: /Race with friends/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Apps Script: a finished practice race is saved to the Sheet and shows on the leaderboard', async ({ page }) => {
  test.setTimeout(120000);
  const { f, frame, gas } = await open(page);
  await f.locator('.nick').fill('Sheet Star');
  await f.locator('.btn-practice').click();
  await f.locator('.diff-easy').click();
  for (let i = 0; i < 3; i++) await f.locator('[aria-label="Fewer computer horses"]').click();
  await f.locator('.btn-go').click();
  await frame.waitForFunction(() => window.__app.phase === 'running' && window.__app.game, null, { timeout: 20000 });
  const text = await frame.evaluate(() => window.__app.game.text);
  await page.keyboard.type(text, { delay: 50 });
  await frame.waitForFunction(() => window.__app.screen === 'results', null, { timeout: 30000 });
  await expect(f.getByText('Saved to the leaderboard!')).toBeVisible({ timeout: 10000 });
  expect(gas.getLeaderboard('easy', 'all').map(r => r.name)).toEqual(['Sheet Star']);
  await f.getByRole('button', { name: 'Back to menu' }).click();
  await f.locator('.btn-board').click();
  await f.locator('.tab:has-text("Easy")').click();
  await expect(f.locator('.board-table')).toContainText('Sheet Star');
  await expect(f.getByText('Top 20 finished practice races')).toBeVisible();
});

test('GitHub Pages: the game loads from GitHub, a typo fix is instant, and the race is saved through the Apps Script JSON API', async ({ page }) => {
  test.setTimeout(120000);
  const { gas, books } = loadGas();
  const url = 'https://script.google.com/macros/s/AKfycbTEST_abc-123/exec';
  const { execSync } = await import('node:child_process');
  const { readFileSync, writeFileSync } = await import('node:fs');
  const saved = readFileSync('GAS_URL.txt', 'utf8');
  writeFileSync('GAS_URL.txt', url + '\n');
  try { execSync('node build.mjs --gas', { stdio: 'ignore' }); } finally { writeFileSync('GAS_URL.txt', saved); }
  const index = readFileSync('dist-gas/index.html', 'utf8');
  const gameJs = readFileSync('dist-gas/game.js', 'utf8');
  execSync('node build.mjs --gas', { stdio: 'ignore' });
  const calls = [];
  // Apps Script answers the POST with JSON that any site may read
  await page.route(url, async (r) => {
    const out = gas.doPost({ postData: { contents: r.request().postData() } });
    calls.push(JSON.parse(r.request().postData()).fn);
    await r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: out.getContent() });
  });
  await page.route('https://me.github.io/floppy-horse/', r => r.fulfill({ contentType: 'text/html', body: index }));
  await page.route(/https:\/\/me\.github\.io\/floppy-horse\/game\.js\?v=\w+/, r => r.fulfill({ contentType: 'text/javascript', body: gameJs }));
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('https://me.github.io/floppy-horse/');
  await page.waitForFunction(() => window.__app?.screen === 'menu', null, { timeout: 30000 });
  await page.locator('.nick').fill('Quick Rider');
  await page.locator('.btn-practice').click();
  await page.locator('.diff-easy').click();
  await page.locator('.btn-go').click();
  await page.waitForFunction(() => window.__app.phase === 'running' && window.__app.game, null, { timeout: 20000 });
  const text = await page.evaluate(() => window.__app.game.text);
  await page.keyboard.type(text.slice(0, 3), { delay: 60 });
  await page.keyboard.type('#');                                   // typo: flop
  expect(await page.evaluate(() => window.__app.game.typing.phase)).toBe('flopped');
  await page.keyboard.press('Backspace');
  expect(await page.evaluate(() => window.__app.game.typing.phase)).toBe('ok');   // up at once
  await page.keyboard.type(text.slice(3), { delay: 60 });          // typing on straight away
  await page.waitForFunction(() => window.__app.game.typing.phase === 'done', null, { timeout: 30000 });
  await expect(page.getByText('Saved to the leaderboard')).toBeVisible({ timeout: 20000 });
  expect(calls).toContain('submitScore');
  expect(books.get('book1').sheet.rows.at(-1)[1]).toBe('Quick Rider');
  expect(errors).toEqual([]);
});
