import { test, expect, devices } from '@playwright/test';

const uniq = (base) => `${base}${Math.floor(Math.random() * 9000 + 1000)}`;
const app = (page, fn, arg) => page.evaluate(fn, arg);

async function home(page, errors = []) {
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto('/');
  await page.waitForFunction(() => window.__app?.screen === 'menu', null, { timeout: 30000 });
  return errors;
}
async function waitRunning(page, timeout = 20000) {
  await page.waitForFunction(() => window.__app.phase === 'running' && window.__app.game, null, { timeout });
  return app(page, () => window.__app.game.text);
}
const typeText = (page, text, delay = 110) => page.keyboard.type(text, { delay });
async function practice(page, { bots = 0, difficulty = 'easy' } = {}) {
  await page.click('.btn-practice');
  await page.waitForFunction(() => window.__app.screen === 'practice');
  await page.click(`.diff-${difficulty}`);
  for (let i = 0; i < 3; i++) await page.click('[aria-label="Fewer computer horses"]');
  for (let i = 0; i < bots; i++) await page.click('[aria-label="More computer horses"]');
  await page.click('.btn-go');
  return waitRunning(page);
}
async function createFriendRace(page, name, difficulty = 'easy') {
  await page.fill('.nick', name);
  await page.click('.btn-friends');
  await page.click(`.diff-${difficulty}`);
  await page.click('text=Create race');
  await page.waitForFunction(() => window.__app.screen === 'lobby');
  return page.locator('.share-link').innerText();
}

test('home page loads with no errors and shows the four buttons', async ({ page }) => {
  const errors = await home(page);
  for (const b of ['Quick race', 'Race with friends', 'Practice', 'Leaderboard']) await expect(page.getByRole('button', { name: new RegExp(b) })).toBeVisible();
  await page.waitForTimeout(800);
  expect(errors).toEqual([]);
});

test('friend race: create, copy link, second browser joins by link, host starts, both see both horses and both finish; results match', async ({ browser }) => {
  test.setTimeout(180000);
  const ctxA = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] }), ctxB = await browser.newContext();
  const a = await ctxA.newPage(), b = await ctxB.newPage();
  await home(a);
  const link = await createFriendRace(a, uniq('Host'));
  expect(link).toMatch(/\/race\/[A-Z2-9]{4}$/);
  await a.click('.btn-copy');
  await expect(a.locator('.btn-copy')).toHaveText(/Copied/);
  expect(await a.evaluate(() => navigator.clipboard.readText())).toBe(link);
  expect(a.url()).toBe(link);

  await b.goto(link);
  await b.waitForFunction(() => window.__app?.screen === 'join', null, { timeout: 30000 });
  await b.fill('.nick', uniq('Guest'));
  await b.click('text=Join race');
  await b.waitForFunction(() => window.__app.screen === 'lobby');
  await expect(b.getByText('Waiting for the host…')).toBeVisible();
  await expect(a.locator('.players li:not(.empty)')).toHaveCount(2);
  await a.click('.btn-start');
  const [ta, tb] = await Promise.all([waitRunning(a), waitRunning(b)]);
  expect(ta).toBe(tb);
  // both screens draw both horses, and each sees the other's horse move
  await Promise.all([typeText(a, ta.slice(0, 20)), typeText(b, tb.slice(0, 10))]);
  await a.waitForTimeout(400);
  const otherX = await app(a, () => { const S = window.__app; const id = [...S.game.remote.keys()][0]; return S.game.remote.get(id).sample(performance.now())?.find(p => p.name === 'torso').position[0]; });
  expect(otherX).toBeGreaterThan(3);
  await Promise.all([typeText(a, ta.slice(20)), typeText(b, tb.slice(10), 140)]);
  await Promise.all([a.waitForFunction(() => window.__app.screen === 'results', null, { timeout: 30000 }), b.waitForFunction(() => window.__app.screen === 'results', null, { timeout: 30000 })]);
  const rowsOf = (p) => p.locator('.results-table tbody tr').evaluateAll(trs => trs.map(tr => [...tr.querySelectorAll('td')].map(td => td.textContent)));
  const [ra, rb] = await Promise.all([rowsOf(a), rowsOf(b)]);
  expect(ra).toHaveLength(2);
  expect(ra).toEqual(rb);
  expect(ra[0][1]).toContain('Host');
  await ctxA.close(); await ctxB.close();
});

test('a typo flops, letters are ignored until Backspace, then the horse is up at once', async ({ page }) => {
  await home(page);
  await page.fill('.nick', 'Flopper');
  const text = await practice(page);
  await typeText(page, text.slice(0, 5));
  await page.keyboard.type('#');
  expect(await app(page, () => window.__app.race.horses[0].fallen)).toBe(true);
  await page.waitForFunction(() => window.__app.race.horses[0].upDot < 0.6, null, { timeout: 4000 });
  await expect(page.getByText('Oops! Backspace to get up!')).toBeVisible();
  await typeText(page, text.slice(5, 8));
  expect(await app(page, () => window.__app.game.typing.correct)).toBe(5);
  expect(await app(page, () => window.__app.game.typing.wrong)).toBe('#' + text.slice(5, 8));
  for (let i = 0; i < 4; i++) await page.keyboard.press('Backspace');
  expect(await app(page, () => window.__app.game.typing.phase)).toBe('ok');      // no waiting to get up
  await typeText(page, text.slice(5, 9));                                       // keys count straight away
  expect(await app(page, () => window.__app.game.typing.correct)).toBe(9);
  await page.waitForFunction(() => !window.__app.race.horses[0].fallen, null, { timeout: 2000 });
  expect(await app(page, () => window.__app.race.horses[0].upDot)).toBeGreaterThan(0.9);
});

test('quick race alone starts within 15 s with computer horses', async ({ page }) => {
  test.setTimeout(60000);
  await home(page);
  await page.fill('.nick', uniq('Quick'));
  await page.click('.btn-quick');
  await page.waitForFunction(() => window.__app.screen === 'lobby');
  await expect(page.getByText(/Starting in/)).toBeVisible();
  await waitRunning(page, 22000);
  const racers = await app(page, () => window.__app.game.standings());
  expect(racers).toHaveLength(6);
  expect(racers.filter(r => r.bot)).toHaveLength(5);
  await page.waitForTimeout(3000);
  const botMoved = await app(page, () => window.__app.game.standings().some(r => r.bot && r.distance > 0));
  expect(botMoved).toBe(true);
});

test('practice works with the server stopped', async ({ page }) => {
  await home(page);
  let ws = 0;
  await page.routeWebSocket(/.*/, (w) => { ws++; w.close(); });
  await page.route('**/api/**', r => r.abort());
  await page.fill('.nick', 'Solo');
  const text = await practice(page, { bots: 2 });
  await typeText(page, text, 40);
  await page.waitForFunction(() => window.__app.screen === 'results', null, { timeout: 20000 });
  await expect(page.locator('.results-table tbody tr')).toHaveCount(3);
  expect(ws).toBe(0);
});

test('leaderboard shows an online result and not a practice result', async ({ page }) => {
  test.setTimeout(90000);
  await home(page);
  const online = uniq('Online'), solo = uniq('Prac');
  await createFriendRace(page, online);
  await page.click('.btn-start');
  const text = await waitRunning(page);
  await typeText(page, text, 120);
  await page.waitForFunction(() => window.__app.screen === 'results', null, { timeout: 30000 });
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await page.waitForFunction(() => window.__app.screen === 'menu');
  await page.fill('.nick', solo);
  const t2 = await practice(page);
  await typeText(page, t2, 120);
  await page.waitForFunction(() => window.__app.screen === 'results', null, { timeout: 30000 });
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await page.click('.btn-board');
  await page.click('.tab:has-text("Easy")');
  await expect(page.locator('.board-table')).toContainText(online);
  await expect(page.locator('.board-table')).not.toContainText(solo);
  await page.click('.tab:has-text("All time")');
  await expect(page.locator('.board-table')).toContainText(online);
});

test('personal best is shown and remembered after reload', async ({ page }) => {
  test.setTimeout(120000);
  await home(page);
  await page.fill('.nick', 'Bestie');
  const text = await practice(page);
  await typeText(page, text, 50);
  await page.waitForFunction(() => window.__app.screen === 'results', null, { timeout: 20000 });
  await expect(page.getByText('New personal best!')).toBeVisible();
  await page.reload();
  await page.waitForFunction(() => window.__app?.screen === 'practice', null, { timeout: 30000 });
  await page.click('.diff-easy');
  await expect(page.locator('.pb-line')).toContainText(/Your best on Easy: \d+ WPM/);
  await page.getByRole('button', { name: '← Menu' }).click();
  await page.waitForFunction(() => window.__app.screen === 'menu');
  await expect(page.locator('.pb-strip')).toContainText(/Easy \d+ WPM/);
  await expect(page.locator('.nick')).toHaveValue('Bestie');
});

test('opening a link to a dead room shows "This race has ended — start a new one"', async ({ page }) => {
  await page.goto('/race/ZZZZ');
  await page.waitForFunction(() => window.__app?.screen === 'join', null, { timeout: 30000 });
  await page.fill('.nick', 'Late');
  await page.click('text=Join race');
  await expect(page.getByText('This race has ended — start a new one')).toBeVisible();
});

test('killing the server mid-race shows "Connection lost — back to menu" within 5 s', async ({ page }) => {
  let server = null;
  await page.routeWebSocket(/\/ws$/, (ws) => { server = ws.connectToServer(); });
  await home(page);
  await createFriendRace(page, uniq('Doomed'));
  await page.click('.btn-start');
  const text = await waitRunning(page);
  await typeText(page, text.slice(0, 5));
  const t0 = Date.now();
  await server.close();
  await expect(page.getByText('Connection lost — back to menu')).toBeVisible({ timeout: 5000 });
  expect(Date.now() - t0).toBeLessThan(5000);
  await page.getByRole('button', { name: 'Back to menu' }).click();
  await page.waitForFunction(() => window.__app.screen === 'menu');
});

test('a server that cannot be reached says so and offers practice', async ({ page }) => {
  await page.routeWebSocket(/.*/, (w) => w.close());
  await home(page);
  await page.fill('.nick', 'Lonely');
  await page.click('.btn-quick');
  await expect(page.getByText("Can't reach the game server — try Practice")).toBeVisible({ timeout: 8000 });
  await page.getByRole('button', { name: 'Try Practice' }).click();
  await page.waitForFunction(() => window.__app.screen === 'practice');
});

test('a nickname with <b>tags</b> is refused, and no leaderboard text is rendered as HTML', async ({ page }) => {
  await home(page);
  await page.fill('.nick', '<b>tags</b>');
  await page.click('.btn-quick');
  await expect(page.locator('.nick-note')).toHaveText(/Letters, numbers/);
  expect(await app(page, () => window.__app.screen)).toBe('menu');
  await page.click('.btn-board');
  await page.waitForTimeout(500);
  expect(await page.locator('.board-body b, .board-body script, .board-body img').count()).toBe(0);
});

test('phone-sized touch device sees the keyboard message', async ({ browser }) => {
  const ctx = await browser.newContext({ ...devices['iPhone 13'] });
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.getByText('Please play on a computer with a keyboard')).toBeVisible({ timeout: 30000 });
  await ctx.close();
});
