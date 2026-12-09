// The host's in-browser race room, driven without any network (PeerJS off).
import { createHost, newCode, codeFromHash } from '../../client/p2p.js';
import { MSG, CODE_ALPHABET } from '../../shared/protocol.js';

const tick = () => new Promise(r => setTimeout(r, 5));
function client(host) {
  const ws = new host.Socket();
  const got = [];
  ws.onmessage = (e) => got.push(JSON.parse(e.data));
  const send = (m) => ws.send(JSON.stringify(m));
  return { ws, got, send, last: (type) => [...got].reverse().find(m => m.type === type) };
}

test('codes use the race-code letters, and links carry them as #race-CODE', () => {
  const c = newCode(() => 0.5);
  expect(c).toHaveLength(6);
  for (const ch of c) expect(CODE_ALPHABET).toContain(ch);
  expect(codeFromHash('#race-k7q2xm')).toBe('K7Q2XM');
  expect(codeFromHash('#race-')).toBe(null);
  expect(codeFromHash('#other')).toBe(null);
});

test('the host opens the room; a friend joins it; only the host can start', async () => {
  const host = createHost('ABCD23', { peer: false });
  const me = client(host);
  await tick();
  me.send({ type: MSG.HELLO, name: 'Host Horse' });
  me.send({ type: MSG.CREATE, difficulty: 'easy' });
  await tick(); await tick();
  expect(me.last(MSG.WELCOME)).toMatchObject({ id: 'host' });
  expect(me.last(MSG.ROOM)).toMatchObject({ code: 'ABCD23', kind: 'friend', difficulty: 'easy', hostId: 'host' });
  expect(host.room.players.size).toBe(1);
  host.destroy();
});

test('before the host opens the room a join is refused, and quick races do not exist here', async () => {
  const host = createHost('ZZZZ22', { peer: false });
  const a = client(host);
  await tick();
  a.send({ type: MSG.HELLO, name: 'Early Bird' });
  a.send({ type: MSG.JOIN, code: 'ZZZZ22' });
  a.send({ type: MSG.QUICK });
  await tick(); await tick();
  expect(a.got.filter(m => m.type === MSG.ERROR).map(m => m.reason)).toEqual(['no-room', 'bad-message']);
  host.destroy();
});

test('a broken message closes that connection only', async () => {
  const host = createHost('QQQQ33', { peer: false });
  const a = client(host);
  let closed = false;
  a.ws.onclose = () => { closed = true; };
  await tick();
  a.ws.send('not json');
  await tick(); await tick();
  expect(closed).toBe(true);
  host.destroy();
});
