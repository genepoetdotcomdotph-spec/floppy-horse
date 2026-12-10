// Friend races on the GitHub Pages copy: no game server, the host's browser runs the race and the
// friend connects to it directly. A local PeerJS server stands in for PeerJS's free public one.
import { test, expect, chromium } from '@playwright/test';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { PeerServer } from 'peer';

// the test page reaches a PeerJS server on this machine, which Chrome's local-network check would block
test.use({ launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'] } });

const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests'];
const SITE = 'http://localhost:4999/floppy-horse/';
let peerServer, index, gameJs;

test.beforeAll(async () => {
  execSync('node build.mjs --gas', { stdio: 'ignore' });
  index = readFileSync('dist-gas/index.html', 'utf8');
  gameJs = readFileSync('dist-gas/game.js', 'utf8');
  peerServer = PeerServer({ port: 9123, host: '127.0.0.1', path: '/fh' });
  await new Promise(r => setTimeout(r, 500));
});
test.afterAll(() => { peerServer?.close?.(); peerServer?._server?.close?.(); });

async function open(browser, name) {
  const ctx = await browser.newContext({ viewport: { width: 800, height: 480 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(() => {
    window.FH_PEER = { host: '127.0.0.1', port: 9123, path: '/fh', secure: false, config: { iceServers: [] } };
  });
  await page.route(/^http:\/\/localhost:4999\/floppy-horse\/(#.*)?$/, r => r.fulfill({ contentType: 'text/html', body: index }));
  await page.route(/game\.js\?v=\w+/, r => r.fulfill({ contentType: 'text/javascript', body: gameJs }));
  await page.route(/script\.google\.com/, r => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"ok":true,"result":[]}' }));
  page.errors = errors;
  page.nick = name;
  return { ctx, page };
}
const app = (page, fn) => page.evaluate(fn);
async function typeAll(page, text) { for (const ch of text) await page.keyboard.type(ch, { delay: 55 }); }

test('friend race: host makes a link, a friend opens it, both race and both see the same results', async ({ browser }) => {
  test.setTimeout(240000);
  // two separate browsers, like two people on two computers (one shared software GPU would stall both)
  const other = await chromium.launch({ args: ARGS });
  const host = await open(browser, 'Host Horse');
  const friend = await open(other, 'Friend Horse');

  await host.page.goto(SITE);
  await host.page.waitForFunction(() => window.__app?.screen === 'menu', null, { timeout: 30000 });
  await expect(host.page.locator('.btn-friends')).toBeVisible();
  await expect(host.page.locator('.btn-quick')).toHaveCount(0);
  await host.page.locator('.nick').click(); await host.page.keyboard.type(host.page.nick, { delay: 40 });   // real key presses
  // the host dresses up first: a unicorn with a crown; the friend must see it
  await host.page.locator('.btn-stable').click();
  await host.page.locator('.kind-unicorn').click();
  await host.page.locator('.chip-row').nth(0).locator('.chip', { hasText: /crown/i }).click();
  await host.page.locator('.btn-save').click();
  await host.page.waitForFunction(() => window.__app?.screen === 'menu');
  expect(JSON.parse(await host.page.evaluate(() => localStorage.getItem('fhr.style')))).toMatchObject({ kind: 'unicorn', hat: 'crown' });
  await host.page.locator('.btn-friends').click();
  await host.page.locator('.diff-easy').click();
  await host.page.locator('.btn-go').click();
  await host.page.waitForFunction(() => window.__app?.screen === 'lobby', null, { timeout: 30000 });
  const link = (await host.page.locator('.share-link').textContent()).trim();
  expect(link).toMatch(/^http:\/\/localhost:4999\/floppy-horse\/#race-[A-Z0-9]{6}$/);
  expect(host.page.url()).toBe(link);

  await friend.page.goto(link);
  await friend.page.waitForFunction(() => window.__app?.screen === 'join', null, { timeout: 30000 });
  await friend.page.locator('.nick').click(); await friend.page.keyboard.type(friend.page.nick, { delay: 40 });
  await friend.page.locator('.btn-go').click();
  await friend.page.waitForFunction(() => window.__app?.screen === 'lobby', null, { timeout: 30000 });
  // both lobbies list both horses
  for (const p of [host.page, friend.page]) {
    await expect(p.locator('ul.players li:not(.empty)')).toHaveCount(2, { timeout: 15000 });
    await expect(p.locator('ul.players')).toContainText('Host Horse');
    await expect(p.locator('ul.players')).toContainText('Friend Horse');
  }
  await expect(friend.page.locator('.btn-start')).toHaveCount(0);   // only the host starts
  // the room told the friend what the host's horse looks like
  expect(await app(friend.page, () => window.__app.room.players.find(p => p.name === 'Host Horse').style)).toMatchObject({ kind: 'unicorn', hat: 'crown' });

  await host.page.locator('.btn-start').click();
  for (const p of [host.page, friend.page]) await p.waitForFunction(() => window.__app.phase === 'running' && window.__app.game, null, { timeout: 20000 });
  const text = await app(host.page, () => window.__app.game.text);
  expect(await app(friend.page, () => window.__app.game.text)).toBe(text);

  // the friend makes a typo and fixes it on the way
  await Promise.all([
    typeAll(host.page, text),
    (async () => { await typeAll(friend.page, text.slice(0, 4)); await friend.page.keyboard.type('#'); await friend.page.keyboard.press('Backspace'); await typeAll(friend.page, text.slice(4)); })(),
  ]);
  for (const p of [host.page, friend.page]) await p.waitForFunction(() => window.__app.screen === 'results', null, { timeout: 30000 });
  const rows = async (p) => (await p.locator('table tbody tr').allTextContents()).map(s => s.replace(/\s+/g, ' ').trim());
  const hr = await rows(host.page), fr = await rows(friend.page);
  expect(hr).toHaveLength(2);
  expect(hr.join(' ')).toContain('Host Horse');
  expect(hr.join(' ')).toContain('Friend Horse');
  expect(fr.map(r => r.replace(/WPM.*$/, ''))).toEqual(hr.map(r => r.replace(/WPM.*$/, '')));
  // the server-side referee counted the friend's flop
  expect(await app(host.page, () => [...window.__app.round.players].length)).toBe(2);

  // the host leaves: the friend is told the race is over
  await host.page.locator('button', { hasText: 'Back to menu' }).click();
  await friend.page.waitForFunction(() => window.__app.screen === 'msg-lost', null, { timeout: 45000 });
  await expect(friend.page.getByText('The race connection was lost')).toBeVisible();

  expect(host.page.errors).toEqual([]);
  expect(friend.page.errors).toEqual([]);
  await host.ctx.close(); await friend.ctx.close(); await other.close();
});

test('a link to a race that no longer exists says so and offers Practice', async ({ browser }) => {
  test.setTimeout(60000);
  const friend = await open(browser, 'Lonely Horse');
  await friend.page.goto(SITE + '#race-ZZZZZZ');
  await friend.page.waitForFunction(() => window.__app?.screen === 'join', null, { timeout: 30000 });
  await friend.page.locator('.nick').click(); await friend.page.keyboard.type(friend.page.nick, { delay: 40 });
  await friend.page.locator('.btn-go').click();
  await friend.page.waitForFunction(() => window.__app?.screen === 'msg-unreachable', null, { timeout: 30000 });
  await expect(friend.page.getByText("Can't reach that race")).toBeVisible();
  await expect(friend.page.getByRole('button', { name: 'Try Practice' })).toBeVisible();
  await friend.ctx.close();
});
