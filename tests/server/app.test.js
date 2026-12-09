import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { createApp } from '../../server/app.js';
import { MSG, COUNTDOWN_MS, QUICK_WAIT_MS } from '../../shared/protocol.js';

let dir, app, port, clock, sockets;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'app-'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>Floppy</title>');
  writeFileSync(join(dir, 'app.css'), 'body{}');
  clock = { t: Date.UTC(2026, 11, 3, 12) };
  app = createApp({ dbPath: join(dir, 'db', 'lb.db'), staticDir: dir, now: () => clock.t });
  port = await app.listen(0);
  sockets = [];
});
afterEach(async () => {
  for (const s of sockets) s.ws.terminate();
  await app.close();
  rmSync(dir, { recursive: true, force: true });
});

const get = (path) => fetch(`http://127.0.0.1:${port}${path}`);
const wait = (ms) => new Promise(r => setTimeout(r, ms));

function client() {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  const inbox = [];
  const waiters = [];
  let closed = false;
  ws.on('message', (d) => {
    const m = JSON.parse(d.toString());
    inbox.push(m);
    for (const w of [...waiters]) if (w.test(m)) { waiters.splice(waiters.indexOf(w), 1); w.ok(m); }
  });
  ws.on('close', () => { closed = true; });
  const c = {
    ws, inbox,
    get closed() { return closed; },
    ready: new Promise((ok, fail) => { ws.once('open', ok); ws.once('error', fail); }),
    send: (m) => ws.send(JSON.stringify(m)),
    next(type, pred = () => true, ms = 3000) {
      const test = (m) => m.type === type && pred(m);
      const found = inbox.find(test);
      if (found) { inbox.splice(inbox.indexOf(found), 1); return Promise.resolve(found); }
      return new Promise((ok, fail) => {
        const w = { test: (m) => { if (!test(m)) return false; inbox.splice(inbox.indexOf(m), 1); return true; }, ok };
        waiters.push(w);
        setTimeout(() => fail(new Error(`no ${type} within ${ms} ms`)), ms);
      });
    },
  };
  sockets.push(c);
  return c;
}
async function hello(name) {
  const c = client();
  await c.ready;
  c.send({ type: MSG.HELLO, name });
  await c.next(MSG.WELCOME);
  return c;
}
async function toGo(...cs) {
  await Promise.all(cs.map(c => c.next(MSG.COUNTDOWN)));
  clock.t += COUNTDOWN_MS + 50;
  return Promise.all(cs.map(c => c.next(MSG.GO)));
}
// send the whole text with honest timestamps `gap` ms apart, then move the server clock past the last one
async function typeAll(c, text, gap, start = 100) {
  clock.t += start + gap * text.length + 1000;
  [...text].forEach((ch, i) => c.send({ type: MSG.KEY, k: ch, t: start + gap * i }));
}

test('serves the page at /, /race/ABCD and /practice, and /healthz', async () => {
  for (const p of ['/', '/race/ABCD', '/practice']) {
    const r = await get(p);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toMatch(/text\/html/);
    expect(await r.text()).toContain('Floppy');
  }
  expect(await (await get('/healthz')).text()).toBe('ok');
  expect((await get('/app.css')).status).toBe(200);
  expect((await get('/nope.js')).status).toBe(404);
  expect((await get('/..%2f..%2fetc/passwd')).status).toBe(404);
  expect((await get('/api/leaderboard?difficulty=easy&period=today')).status).toBe(200);
  expect((await get('/api/leaderboard?difficulty=insane')).status).toBe(400);
});

test('two sockets create and join a friend race and both get GO with the same text', async () => {
  const a = await hello('Alice'), b = await hello('Bob');
  a.send({ type: MSG.CREATE, difficulty: 'easy' });
  const room = await a.next(MSG.ROOM);
  expect(room.code).toMatch(/^[A-Z2-9]{4}$/);
  b.send({ type: MSG.JOIN, code: room.code.toLowerCase() });
  await a.next(MSG.ROOM, m => m.players.length === 2);
  b.send({ type: MSG.START });                       // not the host
  expect((await b.next(MSG.ERROR)).reason).toBe('not-host');
  a.send({ type: MSG.START });
  const [ga, gb] = await toGo(a, b);
  expect(ga.text).toBe(gb.text);
  expect(ga.text.length).toBeGreaterThan(50);
});

test('typing over the socket produces RESULTS and a leaderboard row', async () => {
  const a = await hello('Alice');
  a.send({ type: MSG.CREATE, difficulty: 'easy' });
  await a.next(MSG.ROOM);
  a.send({ type: MSG.START });
  const [{ text }] = await toGo(a);
  await typeAll(a, text, 300);                       // 40 WPM
  const res = await a.next(MSG.RESULTS);
  expect(res.rows[0]).toMatchObject({ name: 'Alice', place: 1, dnf: false });
  expect(res.rows[0].wpm).toBeGreaterThan(38);
  expect(res.rows[0].wpm).toBeLessThan(41);
  const board = await (await get('/api/leaderboard?difficulty=easy&period=today')).json();
  expect(board).toEqual([expect.objectContaining({ name: 'Alice', wpm: res.rows[0].wpm, accuracy: 1 })]);
});

test('a scripted 400 WPM typist gets RESULTS but no leaderboard row', async () => {
  const a = await hello('Speedy');
  a.send({ type: MSG.CREATE, difficulty: 'easy' });
  await a.next(MSG.ROOM);
  a.send({ type: MSG.START });
  const [{ text }] = await toGo(a);
  await typeAll(a, text, 30);
  expect((await a.next(MSG.RESULTS)).rows[0].wpm).toBeGreaterThan(300);
  expect(await (await get('/api/leaderboard?difficulty=easy&period=all')).json()).toEqual([]);
});

test('quick race with one player starts within 15 s with 5 bots', async () => {
  const a = await hello('Alice');
  a.send({ type: MSG.QUICK });
  const room = await a.next(MSG.ROOM);
  expect(room).toMatchObject({ kind: 'quick', difficulty: 'medium', phase: 'lobby' });
  clock.t += QUICK_WAIT_MS - 1000;
  await wait(250);
  expect(a.inbox.some(m => m.type === MSG.COUNTDOWN)).toBe(false);
  clock.t += 1100;
  await a.next(MSG.COUNTDOWN);
  const full = await a.next(MSG.ROOM, m => m.phase === 'countdown');
  expect(full.players).toHaveLength(6);
  expect(full.players.filter(p => p.bot)).toHaveLength(5);
  // a second quick player now gets a fresh room
  const b = await hello('Bob');
  b.send({ type: MSG.QUICK });
  const other = await b.next(MSG.ROOM);
  expect(other.code).not.toBe(room.code);
});

test('six quick players start at once', async () => {
  const cs = [];
  for (let i = 0; i < 6; i++) { const c = await hello(`Player ${i}`); c.send({ type: MSG.QUICK }); cs.push(c); }
  const counts = await Promise.all(cs.map(c => c.next(MSG.COUNTDOWN)));
  expect(counts).toHaveLength(6);
});

test('JOIN to an unknown code gets ERROR no-room', async () => {
  const a = await hello('Alice');
  a.send({ type: MSG.JOIN, code: 'ZZZZ' });
  expect((await a.next(MSG.ERROR)).reason).toBe('no-room');
});

test('bad nickname gets ERROR bad-name, and nothing works before a good one', async () => {
  const a = client();
  await a.ready;
  a.send({ type: MSG.HELLO, name: 'x' });
  expect((await a.next(MSG.ERROR)).reason).toBe('bad-name');
  a.send({ type: MSG.CREATE, difficulty: 'easy' });
  expect((await a.next(MSG.ERROR)).reason).toBe('bad-name');
  a.send({ type: MSG.HELLO, name: 'Good Name' });
  expect((await a.next(MSG.WELCOME)).name).toBe('Good Name');
  a.send({ type: 'fly' });
  expect((await a.next(MSG.ERROR)).reason).toBe('bad-message');
});

test('malformed and oversized messages close only that socket', async () => {
  const a = await hello('Alice'), b = await hello('Bob'), ok = await hello('Carol');
  a.ws.send('{not json');
  b.send({ type: MSG.POSE, parts: 'x'.repeat(9000) });
  await wait(300);
  expect(a.closed).toBe(true);
  expect(b.closed).toBe(true);
  expect(ok.closed).toBe(false);
  ok.send({ type: MSG.CREATE, difficulty: 'hard' });
  expect((await ok.next(MSG.ROOM)).difficulty).toBe('hard');
});

test('closing a socket mid-race marks that player left for the others', async () => {
  const a = await hello('Alice'), b = await hello('Bob');
  a.send({ type: MSG.CREATE, difficulty: 'easy' });
  const { code } = await a.next(MSG.ROOM);
  b.send({ type: MSG.JOIN, code });
  await a.next(MSG.ROOM, m => m.players.length === 2);
  a.send({ type: MSG.START });
  await toGo(a, b);
  b.ws.close();
  const room = await a.next(MSG.ROOM, m => m.players.some(p => p.id !== m.you && p.left));
  expect(room.phase).toBe('running');
});

// ---- review fixes ----
test('a WebSocket upgrade to a strange path like // does not crash the server', async () => {
  const net = await import('node:net');
  await new Promise((ok) => {
    const sock = net.connect(port, '127.0.0.1', () => {
      sock.write('GET // HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n');
    });
    sock.on('close', ok); sock.on('error', ok);
  });
  expect((await get('/healthz')).status).toBe(200);
});

test('one socket sending a flood of CREATEs is told to slow down and makes only a few rooms', async () => {
  const c = await hello('Flood');
  for (let i = 0; i < 200; i++) c.send({ type: MSG.CREATE, difficulty: 'easy' });
  await c.next(MSG.ERROR, (m) => m.reason === 'busy');
  await wait(200);
  expect(app.lobby.rooms.size).toBeLessThanOrEqual(10);
});

test('a flood of messages from one socket is dropped beyond the limit', async () => {
  const c = await hello('Spammer');
  for (let i = 0; i < 2000; i++) c.send({ type: MSG.PING });
  await wait(400);
  const pongs = c.inbox.filter(m => m.type === MSG.PONG).length;
  expect(pongs).toBeGreaterThan(20);
  expect(pongs).toBeLessThan(400);
});
