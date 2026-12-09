import { createGame } from '../../client/game.js';
import { createBot } from '../../shared/bots.js';
import { MSG, GETUP_MS, POSE_MS, RISE_ANIM_MS } from '../../shared/protocol.js';
import { mulberry32 } from '../helpers/gait.js';

const TEXT = 'the quick brown fox';

function fakeHorse() {
  const h = {
    calls: [], fallen: false, gettingUp: false,
    parts: [{ name: 'torso', size: [1, 1, 1], position: [1.23456, 1, 2.5], quaternion: [0, 0, 0, 1] }],
    setLead(x) { h.calls.push(['lead', x]); },
    step() { h.calls.push(['step']); return true; },
    flop() { h.calls.push(['flop']); h.fallen = true; },
    rise(ms) { h.calls.push(['rise', ms]); h.fallen = false; },
  };
  return h;
}
function setup({ net = true, bots = [], racers } = {}) {
  const clock = { t: 0 };
  const sent = [], events = [];
  const me = { id: 'me', name: 'Me', lane: 0 };
  const horses = { me: fakeHorse() };
  for (const b of bots) horses[b.id] = fakeHorse();
  const game = createGame({
    text: TEXT, me, ownZ: 2,
    racers: racers ?? [me, ...bots.map(b => ({ id: b.id, name: b.brain.name, lane: b.lane, bot: true }))],
    horses, bots, clock: () => clock.t,
    net: net ? { send: (m) => sent.push(m) } : null,
    onEvent: (e) => events.push(e),
  });
  return { game, clock, sent, events, horse: horses.me, horses };
}
const typeStr = (s, str, gap = 100) => { for (const c of str) { s.clock.t += gap; s.game.onKey(c); } };

test('correct letters lead the horse forward one step each', () => {
  const s = setup();
  typeStr(s, 'the');
  expect(s.horse.calls.filter(c => c[0] === 'step')).toHaveLength(3);
  expect(s.horse.calls.at(-2)).toEqual(['lead', (3 / TEXT.length) * 100]);
  expect(s.events).toEqual(['key', 'key', 'key']);
});

test('game: a typo flops the own horse and fixing it stands it up at once', () => {
  const s = setup();
  typeStr(s, 'th');
  typeStr(s, 'xy');                       // typo, then another red letter
  expect(s.horse.calls.filter(c => c[0] === 'flop')).toHaveLength(1);
  expect(s.game.typing.wrong).toBe('xy');
  s.clock.t += 100; s.game.onKey('Backspace');
  expect(s.horse.calls.some(c => c[0] === 'rise')).toBe(false);
  s.clock.t += 100; s.game.onKey('Backspace');
  expect(s.horse.calls.at(-1)).toEqual(['rise', Math.max(GETUP_MS, RISE_ANIM_MS)]);
  expect(s.events).toEqual(['key', 'key', 'typo', 'wrong', 'back', 'fixed']);
  typeStr(s, 'e', 10);                    // straight away: counts
  expect(s.game.typing.correct).toBe(3);
});

test('game: keys are sent with ms since GO and a key number', () => {
  const s = setup();
  s.clock.t = 1234; s.game.onKey('t');
  s.clock.t = 1300; s.game.onKey('Backspace');
  expect(s.sent).toEqual([{ type: MSG.KEY, k: 't', t: 1234, n: 1 }, { type: MSG.KEY, k: 'Backspace', t: 1300, n: 2 }]);
});

test('game: poses are sent about every 66 ms, relative to the own lane, rounded', () => {
  const s = setup();
  for (let t = 0; t <= 1000; t += 16) { s.clock.t = t; s.game.frame(); }
  const poses = s.sent.filter(m => m.type === MSG.POSE);
  expect(poses.length).toBeGreaterThanOrEqual(13);
  expect(poses.length).toBeLessThanOrEqual(16);
  expect(poses[0].parts).toEqual([{ name: 'torso', position: [1.235, 1, 0.5], quaternion: [0, 0, 0, 1] }]);
  expect(POSE_MS).toBe(66);
});

test('game: server progress that agrees changes nothing', () => {
  const s = setup();
  typeStr(s, 'th');
  s.game.onServerProgress({ id: 'me', correct: 1, wrongCount: 0, phase: 'ok', riseIn: 0, flops: 0, n: 1 });
  s.game.onServerProgress({ id: 'me', correct: 2, wrongCount: 0, phase: 'ok', riseIn: 0, flops: 0, n: 2 });
  expect(s.game.typing.correct).toBe(2);
  expect(s.game.resyncs).toBe(0);
});

test('game: server progress that disagrees resets local typing to the server state', () => {
  const s = setup();
  typeStr(s, 'the');
  s.horse.calls.length = 0;
  // the server says key 3 was a typo and the horse is down
  s.game.onServerProgress({ id: 'me', correct: 1, wrongCount: 0, phase: 'ok', riseIn: 0, flops: 0, n: 1 });
  s.game.onServerProgress({ id: 'me', correct: 2, wrongCount: 0, phase: 'ok', riseIn: 0, flops: 0, n: 2 });
  s.game.onServerProgress({ id: 'me', correct: 2, wrongCount: 1, phase: 'flopped', riseIn: 0, flops: 1, n: 3 });
  expect(s.game.resyncs).toBe(1);
  expect(s.game.typing.correct).toBe(2);
  expect(s.game.typing.phase).toBe('flopped');
  expect(s.game.typing.wrong).toHaveLength(1);
  expect(s.horse.calls).toContainEqual(['flop']);
  s.clock.t += 100; s.game.onKey('Backspace');
  expect(s.horse.calls.at(-1)).toEqual(['rise', Math.max(GETUP_MS, RISE_ANIM_MS)]);
});

test('game: a network stall and a pause never roll your own typing back', () => {
  const s = setup();
  typeStr(s, 'the q');
  for (let i = 0; i < 40; i++) { s.clock.t += 100; s.game.frame(); }   // 4 s, no answers at all
  expect(s.game.typing.correct).toBe(5);
  s.clock.t += 100;
  expect(s.game.onKey('u')).toBe('correct');
  // the delayed answers arrive and agree
  for (let n = 1; n <= 6; n++) s.game.onServerProgress({ id: 'me', correct: n, wrongCount: 0, phase: 'ok', riseIn: 0, flops: 0, n });
  expect(s.game.resyncs).toBe(0);
  expect(s.game.typing.correct).toBe(6);
});

test('game: when the server disagrees about an early key, the keys typed since are replayed on top', () => {
  const s = setup();
  typeStr(s, 'th');
  s.clock.t += 100; s.game.onKey('Backspace');   // locally ignored (nothing to delete)
  typeStr(s, 'e q');                              // keys 4..6
  expect(s.game.typing.correct).toBe(5);
  // the server ignored key 1 (say it arrived as junk): it has 0 correct after key 1
  s.game.onServerProgress({ id: 'me', correct: 0, wrongCount: 0, phase: 'ok', riseIn: 0, flops: 0, n: 1 });
  expect(s.game.resyncs).toBe(1);
  // replaying 'h', Backspace, 'e', ' ', 'q' on 0 correct: 'h' is a typo, Backspace fixes it at once,
  // then 'e' is another typo (the text starts with 't') and ' ', 'q' pile up as red letters
  expect(s.game.typing.correct).toBe(0);
  expect(s.game.typing.flops).toBe(2);
  expect(s.game.typing.phase).toBe('flopped');
});

test('game: answers for keys ignored locally match and cause no resync', () => {
  const s = setup();
  s.clock.t += 100; s.game.onKey('Backspace');
  s.game.onServerProgress({ id: 'me', correct: 0, wrongCount: 0, phase: 'ok', riseIn: 0, flops: 0, n: 1 });
  expect(s.game.resyncs).toBe(0);
});

test('game: progress for others updates standings and drives server bots', () => {
  const brain = createBot(TEXT, { rnd: mulberry32(2) });
  const s = setup({ racers: [{ id: 'me', name: 'Me', lane: 0 }, { id: 'b1', name: 'Hay Hay', lane: 1, bot: true }, { id: 'p2', name: 'Pal', lane: 2 }] });
  s.horses.b1 = fakeHorse();
  // re-create with the bot horse present
  const g = createGame({ text: TEXT, me: { id: 'me', name: 'Me', lane: 0 }, racers: [{ id: 'me', name: 'Me', lane: 0 }, { id: 'b1', name: 'Hay Hay', lane: 1, bot: true }, { id: 'p2', name: 'Pal', lane: 2 }],
    horses: s.horses, bots: [], clock: () => s.clock.t, net: { send() {} } });
  g.onServerProgress({ id: 'b1', correct: 2, wrongCount: 0, phase: 'ok', riseIn: 0, flops: 0 });
  g.onServerProgress({ id: 'b1', correct: 2, wrongCount: 1, phase: 'flopped', riseIn: 0, flops: 1 });
  g.onServerProgress({ id: 'b1', correct: 2, wrongCount: 0, phase: 'rising', riseIn: 1100, flops: 1 });
  g.onServerProgress({ id: 'p2', correct: 5, wrongCount: 0, phase: 'ok', riseIn: 0, flops: 0 });
  const calls = s.horses.b1.calls.map(c => c[0]);
  expect(calls).toEqual(['lead', 'step', 'flop', 'rise']);
  expect(s.horses.b1.calls.at(-1)).toEqual(['rise', 1100]);
  const st = Object.fromEntries(g.standings().map(r => [r.id, r]));
  expect(st.p2.distance).toBeCloseTo((5 / TEXT.length) * 100);
  expect(st.b1.distance).toBeCloseTo((2 / TEXT.length) * 100);
  expect(brain).toBeDefined();
});

test('game: solo bots finish and appear in results', () => {
  const rnd = mulberry32(5);
  const bots = [1, 2].map(i => ({ id: `bot${i}`, lane: i, brain: createBot(TEXT, { rnd }) }));
  const s = setup({ net: false, bots });
  for (let t = 0; t < 60000; t += 50) { s.clock.t = t; s.game.frame(); }
  for (const b of bots) expect(s.horses[b.id].calls.filter(c => c[0] === 'step').length).toBe(TEXT.length);
  typeStr(s, TEXT, 100);
  expect(s.game.finished).toBe(true);
  const res = s.game.result();
  expect(res.finishedAt).toBe(s.clock.t);
  expect(res.accuracy).toBe(1);
  const rows = s.game.results();
  expect(rows.map(r => r.place)).toEqual([1, 2, 3]);
  expect(rows.slice(0, 2).map(r => r.id).sort()).toEqual(['bot1', 'bot2']);
  expect(rows.find(r => r.id === 'me').place).toBe(3);
  expect(rows.every(r => !r.dnf)).toBe(true);
  expect(s.sent).toEqual([]);
});

test('game: solo results while bots are still running show them as DNF with distance', () => {
  const rnd = mulberry32(5);
  const bots = [{ id: 'slow', lane: 1, brain: createBot(TEXT, { rnd }) }];
  const s = setup({ net: false, bots });
  typeStr(s, TEXT, 60);
  const rows = s.game.results();
  expect(rows[0]).toMatchObject({ id: 'me', place: 1, dnf: false, distance: 100 });
  expect(rows[1]).toMatchObject({ id: 'slow', place: 2, dnf: true });
  expect(rows[1].distance).toBeLessThan(100);
});

test('keys after finishing do nothing', () => {
  const s = setup();
  typeStr(s, TEXT, 100);
  const n = s.sent.length;
  s.game.onKey('x');
  expect(s.sent.length).toBe(n);
  expect(s.events.at(-1)).toBe('finish');
});
