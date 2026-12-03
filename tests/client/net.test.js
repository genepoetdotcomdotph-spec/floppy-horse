import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { createApp } from '../../server/app.js';
import { createNet } from '../../client/net.js';
import { MSG } from '../../shared/protocol.js';

let dir, app, port;
beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'net-'));
  app = createApp({ dbPath: join(dir, 'lb.db'), staticDir: dir });
  port = await app.listen(0);
});
afterEach(async () => { await app?.close(); rmSync(dir, { recursive: true, force: true }); });

const open = (opts) => createNet(`ws://127.0.0.1:${port}/ws`, { WebSocketImpl: WebSocket, ...opts });
const once = (net, type) => new Promise(ok => { const off = net.on(type, (m) => { off(); ok(m); }); });

test('messages sent before the socket opens are delivered in order', async () => {
  const net = open();
  net.send({ type: MSG.HELLO, name: 'Alice' });
  net.send({ type: MSG.CREATE, difficulty: 'easy' });
  const welcome = once(net, MSG.WELCOME), room = once(net, MSG.ROOM);
  expect((await welcome).name).toBe('Alice');
  expect((await room).difficulty).toBe('easy');
  net.close();
});

test('onLost fires once, within 5 s, when the server goes away', async () => {
  const net = open({ pingMs: 200, lostMs: 1000 });
  net.send({ type: MSG.HELLO, name: 'Alice' });
  await once(net, MSG.WELCOME);
  let lost = 0;
  net.onLost(() => { lost++; });
  const t0 = Date.now();
  await app.close(); app = null;
  while (!lost && Date.now() - t0 < 5000) await new Promise(r => setTimeout(r, 50));
  expect(lost).toBe(1);
  expect(Date.now() - t0).toBeLessThan(5000);
  await new Promise(r => setTimeout(r, 400));
  expect(lost).toBe(1);
});

test('a server that stops answering is reported lost by the heartbeat', async () => {
  // a socket that opens but never answers anything
  const { WebSocketServer } = await import('ws');
  const mute = new WebSocketServer({ port: 0 });
  await new Promise(r => mute.once('listening', r));
  const net = createNet(`ws://127.0.0.1:${mute.address().port}`, { WebSocketImpl: WebSocket, pingMs: 100, lostMs: 600 });
  const t0 = Date.now();
  await new Promise(r => net.onLost(r));
  expect(Date.now() - t0).toBeGreaterThanOrEqual(500);
  expect(Date.now() - t0).toBeLessThan(2000);
  net.close();
  mute.close();
});

test('a server that cannot be reached is reported lost', async () => {
  const net = createNet('ws://127.0.0.1:1/ws', { WebSocketImpl: WebSocket });
  await new Promise(r => net.onLost(r));
});

test('closing on purpose is not reported as lost', async () => {
  const net = open({ pingMs: 100, lostMs: 300 });
  let lost = false;
  net.onLost(() => { lost = true; });
  net.send({ type: MSG.HELLO, name: 'Alice' });
  await once(net, MSG.WELCOME);
  net.close();
  await new Promise(r => setTimeout(r, 600));
  expect(lost).toBe(false);
});
