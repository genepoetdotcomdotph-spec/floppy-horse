import { test, expect } from '@playwright/test';
import path from 'node:path';

const URL = 'file://' + path.resolve('dist/index.html');

async function open(page, { errors = [], requests = [] } = {}) {
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) requests.push(r.url()); });
  await page.goto(URL);
  await page.waitForFunction(() => window.__race);
}
const race = (page, fn, arg) => page.evaluate(fn, arg);
const waitRunning = (page) => page.waitForFunction(() => window.__race.phase === 'running', null, { timeout: 10000 });

test('loads from a file with no errors and no network', async ({ page }) => {
  const errors = [], requests = [];
  await open(page, { errors, requests });
  await page.waitForTimeout(1000);
  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.getByText('PLAYER 1', { exact: true })).toBeVisible();
  await expect(page.getByText('PLAYER 2', { exact: true })).toBeVisible();
});

test('keys are ignored before GO and work after', async ({ page }) => {
  await open(page);
  await page.keyboard.press('KeyQ');
  expect(await race(page, () => window.__race.horses[0].legState.FL)).toBe('down');
  await waitRunning(page);
  await page.keyboard.press('KeyQ');
  expect(await race(page, () => window.__race.horses[0].legState.FL)).toBe('lifted');
  await page.keyboard.press('KeyW');
  expect(await race(page, () => window.__race.horses[0].legState.FL)).toBe('down');
});

test('both players can press at the same moment', async ({ page }) => {
  await open(page);
  await waitRunning(page);
  await page.keyboard.down('KeyQ');
  await page.keyboard.down('KeyU');
  expect(await race(page, () => window.__race.horses.map(h => h.legState.FL))).toEqual(['lifted', 'lifted']);
  await page.keyboard.up('KeyQ'); await page.keyboard.up('KeyU');
});

test('holding a key is one tap', async ({ page }) => {
  await open(page);
  await waitRunning(page);
  await page.keyboard.down('KeyA');
  for (let i = 0; i < 10; i++) await page.keyboard.down('KeyA'); // what auto-repeat sends
  await page.waitForTimeout(300);
  await page.keyboard.up('KeyA');
  expect(await race(page, () => window.__race.horses[0].taps)).toBe(1);
});

test('Space does not scroll the page', async ({ page }) => {
  await open(page);
  for (let i = 0; i < 5; i++) await page.keyboard.press('Space');
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test('get-up prompt appears and mashing stands the horse', async ({ page }) => {
  await open(page);
  await waitRunning(page);
  await race(page, () => window.__race.horses[0].debugTopple());
  await expect(page.getByText('MASH SPACE TO GET UP!')).toBeVisible({ timeout: 5000 });
  for (let i = 0; i < 25 && await race(page, () => window.__race.horses[0].fallen); i++) {
    await page.keyboard.press('Space'); await page.waitForTimeout(150);
  }
  await page.waitForFunction(() => !window.__race.horses[0].fallen && !window.__race.horses[0].gettingUp);
  await expect(page.getByText('MASH SPACE TO GET UP!')).toBeHidden();
});

test('finish shows the winner and Esc restarts', async ({ page }) => {
  await open(page);
  await waitRunning(page);
  await race(page, () => window.__race.horses[1].debugTeleport(100.5));
  await page.waitForTimeout(200);
  await race(page, () => window.__race.horses[0].debugTeleport(100.5));
  await expect(page.getByText('PLAYER 2 WINS!')).toBeVisible();
  await expect(page.getByText('Press Esc to race again')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(await race(page, () => window.__race.phase)).toBe('countdown');
  await expect(page.getByText('PLAYER 2 WINS!')).toBeHidden();
});

test('a long frame does not fast-forward the game', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => window.__advance(10))).toBeLessThanOrEqual(5);
});

test('canvas follows window resize', async ({ page }) => {
  await open(page);
  await page.setViewportSize({ width: 800, height: 500 });
  await page.waitForTimeout(300);
  const size = await page.evaluate(() => { const c = document.querySelector('canvas'); return [c.clientWidth, c.clientHeight]; });
  expect(size).toEqual([800, 500]);
});

test('game runs with audio unavailable', async ({ page }) => {
  await page.addInitScript(() => { delete window.AudioContext; delete window.webkitAudioContext; });
  const errors = [];
  await open(page, { errors });
  await page.keyboard.press('KeyQ');
  await waitRunning(page);
  for (const k of ['KeyQ', 'KeyW', 'KeyU', 'KeyI', 'Space']) await page.keyboard.press(k);
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
  expect(await page.evaluate(() => window.__audio?.ready)).toBe(false);
});

test('audio starts on the first key press', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => window.__audio?.ready)).toBe(false);
  await page.keyboard.press('KeyQ');
  expect(await page.evaluate(() => window.__audio?.ready)).toBe(true);
});

test('the winner is announced as soon as the first horse finishes', async ({ page }) => {
  await open(page);
  await waitRunning(page);
  await race(page, () => window.__race.horses[0].debugTeleport(100.5));
  await expect(page.getByText('PLAYER 1 WINS!')).toBeVisible();
  expect(await race(page, () => window.__race.phase)).toBe('running');
});

test('a Race again button restarts after the finish', async ({ page }) => {
  await open(page);
  await waitRunning(page);
  await race(page, () => { window.__race.horses[0].debugTeleport(100.5); window.__race.horses[1].debugTeleport(100.5); });
  await page.getByRole('button', { name: 'Race again' }).click();
  expect(await race(page, () => window.__race.phase)).toBe('countdown');
});

test('losing keyboard focus shows a click-to-play cover, clicking removes it', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.getByText('Click to play')).toBeVisible();
  await page.mouse.click(640, 360);
  await expect(page.getByText('Click to play')).toBeHidden();
  await waitRunning(page);
  await page.keyboard.press('KeyQ');
  expect(await race(page, () => window.__race.horses[0].legState.FL)).toBe('lifted');
});
