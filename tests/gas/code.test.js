import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { loadGas } from '../helpers/fake-gas.js';

// the page files come from the build, which a fresh checkout has not run yet
beforeAll(() => { execSync('node build.mjs --gas', { stdio: 'ignore' }); });

const steady = (n, gap = 150) => Array.from({ length: n }, (_, i) => i * gap);
const result = (over = {}) => ({ name: 'Neigh Sayer', difficulty: 'easy', wpm: 62.4, accuracy: 0.97, flops: 1, chars: 120, charTimes: steady(120), ...over });

test('by default the web page is fetched from the GitHub site', () => {
  const asked = [];
  const { gas } = loadGas({ fetch: (url) => { asked.push(url); return { code: 200, body: '<!DOCTYPE html><title>Floppy Horse Typing Race</title><canvas id="game"></canvas>game' }; } });
  const out = gas.doGet();
  expect(asked).toEqual(['https://genepoetdotcomdotph-spec.github.io/floppy-horse/practice.html']);
  expect(out.html).toContain('game');
  expect(out.xfo).toBe('ALLOWALL');
  expect(out.meta.viewport).toContain('width=device-width');
});

test('if the GitHub site is down, the raw GitHub copy is used', () => {
  const asked = [];
  const { gas } = loadGas({ fetch: (url) => { asked.push(url); return url.includes('raw.githubusercontent') ? { code: 200, body: '<canvas id="game"></canvas>raw copy' } : { code: 503, body: '' }; } });
  expect(gas.doGet().html).toContain('raw copy');
  expect(asked).toHaveLength(2);
});

test('if the game cannot be reached anywhere, the page says so instead of breaking', () => {
  const { gas } = loadGas({ fetch: () => ({ code: 404, body: '' }) });
  const out = gas.doGet();
  expect(out.html).toContain('could not be loaded');
  expect(out.html).toContain('HTTP 404');
});

test('with GAME_URLS empty, the web page is the built-in game with every piece pulled in, and can be embedded', () => {
  const { gas } = loadGas();
  gas.GAME_URLS = [];
  const out = gas.doGet();
  expect(out.title).toBe('Floppy Horse Typing Race');
  expect(out.meta.viewport).toContain('width=device-width');
  expect(out.xfo).toBe('ALLOWALL');
  expect(out.html).not.toContain('<?');
  // identical to the one-file build, apart from the two Apps Script lines
  const single = readFileSync(new URL('../../dist-gas/practice.html', import.meta.url), 'utf8');
  const cleaned = out.html.replace(/^<!--.*-->\n/, '').replace('<base target="_top">\n', '');
  expect(cleaned).toBe(single);
});

test('a finished race is saved and the leaderboard keeps each nickname\'s best, fastest first', () => {
  const { gas, books } = loadGas();
  expect(gas.submitScore(result({ wpm: 50 }))).toEqual({ ok: true });
  expect(gas.submitScore(result({ name: 'neigh sayer', wpm: 70 }))).toEqual({ ok: true });
  expect(gas.submitScore(result({ name: 'Gallop Gal', wpm: 60 }))).toEqual({ ok: true });
  expect(gas.submitScore(result({ name: 'Hard One', difficulty: 'hard', wpm: 90 }))).toEqual({ ok: true });
  const board = gas.getLeaderboard('easy', 'all');
  expect(board.map(r => [r.name, r.wpm])).toEqual([['neigh sayer', 70], ['Gallop Gal', 60]]);
  expect(books.size).toBe(1);
  expect(books.get('book1').sheet.rows[0]).toEqual(['at', 'name', 'difficulty', 'wpm', 'accuracy', 'flops']);
});

test('"today" only shows results from today (UTC)', () => {
  let t = Date.UTC(2026, 11, 8, 23, 0);
  const { gas } = loadGas({ now: () => t });
  gas.submitScore(result({ name: 'Yesterday', wpm: 99 }));
  t = Date.UTC(2026, 11, 9, 1, 0);
  gas.submitScore(result({ name: 'Today', wpm: 40 }));
  expect(gas.getLeaderboard('easy', 'today').map(r => r.name)).toEqual(['Today']);
  expect(gas.getLeaderboard('easy', 'all').map(r => r.name)).toEqual(['Yesterday', 'Today']);
});

test('impossible, pasted or badly named results are refused', () => {
  const { gas } = loadGas();
  expect(gas.submitScore(result({ wpm: 400 }))).toMatchObject({ ok: false, reason: 'too fast to be human' });
  expect(gas.submitScore(result({ charTimes: steady(120, 5) }))).toMatchObject({ ok: false, reason: 'looks pasted' });
  expect(gas.submitScore(result({ name: '<b>x</b>' }))).toMatchObject({ ok: false });
  expect(gas.submitScore(result({ difficulty: 'insane' }))).toMatchObject({ ok: false });
  expect(gas.submitScore(null)).toMatchObject({ ok: false });
  expect(gas.getLeaderboard('easy', 'all')).toEqual([]);
});

test('if the leaderboard sheet was deleted, a new one is made', () => {
  const { gas, books } = loadGas();
  gas.submitScore(result());
  books.delete('book1');
  expect(gas.submitScore(result())).toEqual({ ok: true });
  expect(books.has('book2')).toBe(true);
});

// ---- the GitHub Pages window page (same file, so the builds never overlap) ----
const EXEC = 'https://script.google.com/macros/s/AKfycbTEST_abc-123/exec';
const build = () => execSync('node build.mjs --gas', { stdio: 'ignore' });
let saved = null;
beforeAll(() => { saved = existsSync('GAS_URL.txt') ? readFileSync('GAS_URL.txt', 'utf8') : null; });
afterAll(() => { if (saved !== null) writeFileSync('GAS_URL.txt', saved); build(); });

test('with an Apps Script link in GAS_URL.txt, the GitHub page is a small loader for game.js that sends leaderboard calls there', () => {
  writeFileSync('GAS_URL.txt', `# the link\n\n${EXEC}\n`);
  build();
  const html = readFileSync('dist-gas/index.html', 'utf8');
  expect(html).toContain(`window.FH_API = "${EXEC}";`);
  expect(html).toMatch(/game\.js\?v=[0-9a-f]{10}/);
  expect(html).not.toContain('<iframe');
  expect(html).toContain('<title>Floppy Horse Typing Race</title>');
  expect(html.length).toBeLessThan(40000);
  expect(readFileSync('dist-gas/game.js', 'utf8').length).toBeGreaterThan(1_000_000);
  expect(readFileSync('dist-gas/practice.html', 'utf8').length).toBeGreaterThan(1_000_000);
});

test('with no link, or a link that is not an Apps Script web app, the loader has no leaderboard address', () => {
  for (const content of ['# nothing yet\n', 'https://evil.example.com/exec\n', 'https://script.google.com/home\n']) {
    writeFileSync('GAS_URL.txt', content);
    build();
    const html = readFileSync('dist-gas/index.html', 'utf8');
    expect(html).toContain('window.FH_API = "";');
    expect(html).not.toContain('evil.example.com');
  }
});

test('the JSON API answers leaderboard calls from the GitHub page and refuses anything else', () => {
  const { gas } = loadGas();
  const post = (body) => JSON.parse(gas.doPost({ postData: { contents: body } }).getContent());
  expect(post(JSON.stringify({ fn: 'submitScore', args: [result({ wpm: 55 })] }))).toEqual({ ok: true, result: { ok: true } });
  expect(post(JSON.stringify({ fn: 'getLeaderboard', args: ['easy', 'all'] })).result.map(r => [r.name, r.wpm])).toEqual([['Neigh Sayer', 55]]);
  expect(post(JSON.stringify({ fn: 'sheet_', args: [] }))).toMatchObject({ ok: false });
  expect(post(JSON.stringify({ fn: 'constructor', args: [] }))).toMatchObject({ ok: false });
  expect(post('not json')).toMatchObject({ ok: false });
  const get = JSON.parse(gas.doGet({ parameter: { fn: 'getLeaderboard', args: '["easy","all"]' } }).getContent());
  expect(get.ok).toBe(true);
  expect(gas.doGet({ parameter: { fn: 'getLeaderboard', args: '["easy","all"]' } }).mime).toBe('JSON');
});
