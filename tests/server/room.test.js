import { createRoom } from '../../server/room.js';
import { MSG, COUNTDOWN_MS, GETUP_MS, AFTER_WINNER_MS, EMPTY_ROOM_MS, MAX_PLAYERS } from '../../shared/protocol.js';
import { mulberry32 } from '../helpers/gait.js';

function setup({ kind = 'friend', difficulty = 'easy' } = {}) {
  const clock = { t: 1_000_000 };
  const sent = [], results = [];
  let empties = 0;
  const room = createRoom({
    code: 'ABCD', difficulty, kind, now: () => clock.t, rnd: mulberry32(7),
    send: (to, msg) => sent.push({ to, ...msg }),
    onResult: (e) => results.push(e),
    onEmpty: () => { empties++; },
  });
  const advance = (ms) => { for (let left = ms; left > 0; left -= 50) { clock.t += Math.min(50, left); room.tick(clock.t); } };
  const to = (id, type) => sent.filter(m => m.to === id && m.type === type);
  const last = (id, type) => to(id, type).at(-1);
  const go = () => { advance(COUNTDOWN_MS + 50); return sent.findLast(m => m.type === MSG.GO); };
  const sinceGo = () => clock.t - room.goAt;
  // type `chars` one by one, `gap` ms apart, each stamped with the true time since GO
  const type = (id, chars, gap = 200) => { for (const c of chars) { advance(gap); room.key(id, c, sinceGo()); } };
  return { clock, sent, results, room, advance, to, last, go, sinceGo, type, empties: () => empties };
}

test('friend room: host starts, 3 s countdown, GO carries the text', () => {
  const s = setup();
  expect(s.room.join('a', 'Alice')).toEqual({ ok: true });
  expect(s.room.join('b', 'Bob')).toEqual({ ok: true });
  expect(s.room.hostId).toBe('a');
  expect(s.last('b', MSG.ROOM)).toMatchObject({ code: 'ABCD', kind: 'friend', difficulty: 'easy', phase: 'lobby', hostId: 'a', you: 'b',
    players: [{ id: 'a', name: 'Alice', lane: 0, bot: false, left: false }, { id: 'b', name: 'Bob', lane: 1, bot: false, left: false }] });
  s.room.start('a');
  expect(s.room.phase).toBe('countdown');
  expect(s.last('b', MSG.COUNTDOWN)).toMatchObject({ goIn: COUNTDOWN_MS });
  s.advance(COUNTDOWN_MS - 100);
  expect(s.to('a', MSG.GO)).toHaveLength(0);
  s.advance(150);
  expect(s.room.phase).toBe('running');
  const goA = s.last('a', MSG.GO), goB = s.last('b', MSG.GO);
  expect(goA.text).toMatch(/^[a-z ]+$/);
  expect(goB.text).toBe(goA.text);
});

test('non-host start is refused', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.join('b', 'Bob');
  s.room.start('b');
  expect(s.room.phase).toBe('lobby');
  expect(s.last('b', MSG.ERROR)).toMatchObject({ reason: 'not-host' });
});

test('keys before GO are ignored', () => {
  const s = setup();
  s.room.join('a', 'Alice');
  s.room.start('a');
  s.advance(1000);
  s.room.key('a', 'x', -500);
  const text = s.go().text;
  expect(s.room.players.get('a').typing.correct).toBe(0);
  // arrived after GO but stamped a little before it (the player's clock ran late): counts, at GO
  s.room.key('a', text[0], -200);
  expect(s.room.players.get('a').typing.correct).toBe(1);
  expect(s.room.players.get('a').typing.charTimes).toEqual([0]);
});

test('a key arriving just before the server tick that starts the race still counts', () => {
  const s = setup();
  s.room.join('a', 'Alice');
  s.room.start('a');
  s.clock.t += COUNTDOWN_MS + 20;         // no tick yet
  const text = s.room.text;
  s.room.key('a', text[0], 10);
  expect(s.room.players.get('a').typing.correct).toBe(1);
});

test('server applies the 1200 ms get-up on its own clock', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.start('a');
  const text = s.go().text;
  s.type('a', text.slice(0, 3));
  s.type('a', '#');                                     // typo: flop
  expect(s.last('a', MSG.PROGRESS)).toMatchObject({ id: 'a', correct: 3, wrongCount: 1, phase: 'flopped', flops: 1 });
  s.type('a', ['Backspace']);
  expect(s.last('a', MSG.PROGRESS)).toMatchObject({ phase: 'rising', wrongCount: 0, riseIn: GETUP_MS });
  s.type('a', text[3], 100);                            // too soon: ignored
  expect(s.room.players.get('a').typing.correct).toBe(3);
  s.advance(GETUP_MS);
  s.room.key('a', text[3], s.sinceGo());
  expect(s.room.players.get('a').typing.correct).toBe(4);
});

test('a client timestamp from the future is clamped to now', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.start('a');
  const text = s.go().text;
  s.type('a', '#');
  s.room.key('a', 'Backspace', s.sinceGo() + 5000);   // claims it fixed it 5 s from now
  s.room.key('a', text[0], s.sinceGo() + 5000);       // ...and typed on after the get-up
  expect(s.room.players.get('a').typing.correct).toBe(0);
  expect(s.room.players.get('a').lastKeyT).toBeLessThanOrEqual(s.clock.t);
});

test('late keys keep their order', () => {
  const run = (stall) => {
    const s = setup();
    s.room.join('a', 'Alice'); s.room.start('a');
    const text = s.go().text;
    const keys = [...text.slice(0, 10), 'q', 'Backspace', ...text.slice(10, 20)];
    const stamps = keys.map((_, i) => 200 * (i + 1) + (i >= 12 ? GETUP_MS : 0));
    if (stall) {
      s.advance(stamps.at(-1) + 3000);                  // everything arrives in one burst, 3 s late
      keys.forEach((k, i) => s.room.key('a', k, stamps[i]));
    } else {
      keys.forEach((k, i) => { s.advance(stamps[i] - s.sinceGo()); s.room.key('a', k, stamps[i]); });
    }
    const ty = s.room.players.get('a').typing;
    return { correct: ty.correct, flops: ty.flops, wrong: ty.wrong, times: ty.charTimes };
  };
  expect(run(true)).toEqual(run(false));
  expect(run(true).correct).toBe(20);
});

test('first to finish is first in RESULTS on every player', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.join('b', 'Bob'); s.room.start('a');
  const text = s.go().text;
  for (let i = 0; i < text.length; i++) {
    s.advance(150);
    s.room.key('b', text[i], s.sinceGo());
    if (i % 2 === 0) s.room.key('a', text[i / 2], s.sinceGo());
  }
  s.type('a', text.slice(Math.ceil(text.length / 2)), 150);
  expect(s.room.phase).toBe('finished');
  const ra = s.last('a', MSG.RESULTS), rb = s.last('b', MSG.RESULTS);
  expect(ra).toEqual({ ...rb, to: 'a' });
  expect(ra.rows.map(r => [r.id, r.place, r.dnf])).toEqual([['b', 1, false], ['a', 2, false]]);
  expect(ra.rows[0].wpm).toBeGreaterThan(70);
  expect(ra.rows[0].wpm).toBeLessThan(90);           // 150 ms a letter = 80 WPM
  expect(ra.rows[0]).toMatchObject({ accuracy: 1, flops: 0, distance: 100, bot: false, left: false, lane: 1, name: 'Bob' });
});

test('race ends 60 s after the winner; others DNF with distance', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.join('b', 'Bob'); s.room.start('a');
  const text = s.go().text;
  s.type('b', text.slice(0, 10));
  s.type('a', text, 100);
  expect(s.room.phase).toBe('running');
  s.advance(AFTER_WINNER_MS - 200);
  expect(s.room.phase).toBe('running');
  s.advance(300);
  expect(s.room.phase).toBe('finished');
  const rows = s.last('b', MSG.RESULTS).rows;
  expect(rows[0]).toMatchObject({ id: 'a', place: 1, dnf: false, distance: 100 });
  expect(rows[1]).toMatchObject({ id: 'b', place: 2, dnf: true });
  expect(rows[1].distance).toBeCloseTo((10 / text.length) * 100, 5);
});

test('400 WPM and pasted text are not sent to onResult; normal results are', () => {
  const race = (gap, stampsAll) => {
    const s = setup();
    s.room.join('a', 'Alice'); s.room.start('a');
    const text = s.go().text;
    if (stampsAll) { s.advance(20000); for (const c of text) s.room.key('a', c, s.sinceGo()); }
    else s.type('a', text, gap);
    expect(s.room.phase).toBe('finished');
    return s.results;
  };
  expect(race(30)).toEqual([]);                        // 400 WPM
  expect(race(0, true)).toEqual([]);                   // the whole text at once
  const ok = race(200);                                // 60 WPM
  expect(ok).toHaveLength(1);
  expect(ok[0]).toMatchObject({ name: 'Alice', difficulty: 'easy', accuracy: 1 });
  expect(ok[0].wpm).toBeCloseTo(60, 0);
  expect(Number.isFinite(ok[0].at)).toBe(true);
});

test('bots never reach onResult', () => {
  const s = setup({ kind: 'quick', difficulty: 'medium' });
  s.room.join('a', 'Alice');
  s.room.addBots(5);
  expect(s.room.players.size).toBe(6);
  s.room.start(null);
  const text = s.go().text;
  s.advance(5000);
  expect([...s.room.players.values()].some(p => p.bot && p.typing.correct > 0)).toBe(true);
  expect(s.to('a', MSG.PROGRESS).some(m => s.room.players.get(m.id).bot)).toBe(true);
  s.type('a', text, 150);
  s.advance(AFTER_WINNER_MS + 1000);
  expect(s.room.phase).toBe('finished');
  expect(s.results.map(r => r.name)).toEqual(['Alice']);
  const rows = s.last('a', MSG.RESULTS).rows;
  expect(rows).toHaveLength(6);
  expect(rows.filter(r => r.bot)).toHaveLength(5);
});

test('host leaves -> next player becomes host', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.join('b', 'Bob'); s.room.join('c', 'Cat');
  s.room.leave('a');
  expect(s.room.hostId).toBe('b');
  expect(s.last('c', MSG.ROOM)).toMatchObject({ hostId: 'b' });
  expect(s.last('c', MSG.ROOM).players.map(p => p.id)).toEqual(['b', 'c']);
  s.room.join('d', 'Dan');
  expect(s.last('d', MSG.ROOM).players.find(p => p.id === 'd').lane).toBe(0);   // reuses the free lane
});

test(`player ${MAX_PLAYERS + 1} is refused as full`, () => {
  const s = setup();
  for (let i = 0; i < MAX_PLAYERS; i++) expect(s.room.join(`p${i}`, `P${i}`).ok).toBe(true);
  expect(s.room.join('late', 'Late')).toEqual({ ok: false, reason: 'full' });
});

test('joining a quick room mid-race is refused', () => {
  const s = setup({ kind: 'quick' });
  s.room.join('a', 'Alice'); s.room.start(null);
  expect(s.room.join('b', 'Bob')).toEqual({ ok: false, reason: 'racing' });
});

test('joining mid-race waits for the next round and is in it after again()', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.start('a');
  const text = s.go().text;
  expect(s.room.join('w', 'Wendy')).toEqual({ ok: true, waiting: true });
  expect(s.last('w', MSG.ROOM)).toMatchObject({ waiting: true, phase: 'running' });
  s.room.key('w', text[0], s.sinceGo());                // a waiting player cannot type
  s.type('a', text, 150);
  expect(s.room.phase).toBe('finished');
  expect(s.last('w', MSG.RESULTS)).toBeDefined();
  expect(s.last('w', MSG.RESULTS).rows.map(r => r.id)).toEqual(['a']);
  s.room.again('w');                                    // not the host
  expect(s.last('w', MSG.ERROR)).toMatchObject({ reason: 'not-host' });
  s.room.again('a');
  expect(s.room.phase).toBe('countdown');
  expect(s.last('w', MSG.ROOM)).toMatchObject({ waiting: false });
  expect(s.last('w', MSG.ROOM).players.map(p => p.id)).toEqual(['a', 'w']);
  const text2 = s.go().text;
  s.room.key('w', text2[0], s.sinceGo());
  expect(s.room.players.get('w').typing.correct).toBe(1);
  expect(s.room.players.get('a').typing.correct).toBe(0);
});

test('POSE is relayed to others, not echoed, at most every 50 ms', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.join('b', 'Bob'); s.room.start('a');
  s.go();
  const parts = [{ name: 'torso', position: [0, 1, 0], quaternion: [0, 0, 0, 1] }];
  s.room.pose('a', parts);
  s.room.pose('a', parts);              // same instant: dropped
  s.clock.t += 30; s.room.pose('a', parts);   // 30 ms later: dropped
  s.clock.t += 30; s.room.pose('a', parts);   // 60 ms after the first: relayed
  expect(s.to('b', MSG.POSE)).toEqual([{ to: 'b', type: MSG.POSE, id: 'a', parts }, { to: 'b', type: MSG.POSE, id: 'a', parts }]);
  expect(s.to('a', MSG.POSE)).toEqual([]);
  s.room.pose('a', 'not parts');
  s.room.pose('zzz', parts);
  expect(s.to('b', MSG.POSE)).toHaveLength(2);
});

test('onEmpty fires 10 minutes after the last player of a room that raced leaves, and not if someone rejoins', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.start('a');
  s.go();
  s.room.leave('a');
  expect(s.room.phase).toBe('finished');
  s.advance(EMPTY_ROOM_MS - 1000);
  s.room.join('b', 'Bob');
  s.advance(EMPTY_ROOM_MS + 1000);
  expect(s.empties()).toBe(0);
  s.room.leave('b');
  s.advance(EMPTY_ROOM_MS + 1000);
  expect(s.empties()).toBe(1);
  s.advance(EMPTY_ROOM_MS + 1000);
  expect(s.empties()).toBe(1);
});

test('a player who leaves mid-race shows as left (DNF) and the race continues', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.join('b', 'Bob'); s.room.start('a');
  const text = s.go().text;
  s.type('b', text.slice(0, 5));
  s.room.leave('b');
  expect(s.room.phase).toBe('running');
  expect(s.last('a', MSG.ROOM).players.find(p => p.id === 'b')).toMatchObject({ left: true });
  s.type('a', text, 150);
  expect(s.room.phase).toBe('finished');               // does not wait 60 s for someone who left
  const rows = s.last('a', MSG.RESULTS).rows;
  expect(rows.find(r => r.id === 'b')).toMatchObject({ left: true, dnf: true });
  expect(s.to('b', MSG.RESULTS)).toEqual([]);
});

test('if every real player leaves mid-race, the race ends', () => {
  const s = setup({ kind: 'quick' });
  s.room.join('a', 'Alice'); s.room.addBots(2); s.room.start(null);
  s.go();
  s.room.leave('a');
  expect(s.room.phase).toBe('finished');
  expect(s.results).toEqual([]);
});

test('unknown keys and junk timestamps are ignored', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.start('a');
  const text = s.go().text;
  s.advance(200);
  for (const [k, t] of [['ab', 100], [5, 100], [text[0], NaN], [text[0], 'soon'], ['Enter', 100]]) s.room.key('a', k, t);
  expect(s.room.players.get('a').typing.keystrokes).toBe(0);
  s.room.key('nobody', text[0], 100);
});

// ---- review fixes ----
test('every key is answered to its sender with its number, even one the rules ignore', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.start('a');
  s.go();
  s.advance(100);
  s.room.key('a', 'Backspace', s.sinceGo(), 1);          // nothing to delete: ignored by the rules
  expect(s.last('a', MSG.PROGRESS)).toMatchObject({ id: 'a', n: 1, correct: 0, phase: 'ok' });
  s.advance(100);
  s.room.key('a', s.room.text[0], s.sinceGo(), 2);
  expect(s.last('a', MSG.PROGRESS)).toMatchObject({ n: 2, correct: 1 });
});

test('a flopped horse keeps at most 20 red letters', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.start('a');
  s.go();
  s.type('a', '#'.repeat(500), 5);
  const ty = s.room.players.get('a').typing;
  expect(ty.wrong).toHaveLength(20);
  expect(ty.charTimes.length).toBeLessThanOrEqual(20);
});

test('keys stamped with fake fast times but sent slowly never reach the leaderboard', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.start('a');
  const text = s.go().text;
  // really sent 400 ms apart (~30 WPM), but stamped as if 50 ms apart (~240 WPM)
  [...text].forEach((c, i) => { s.advance(400); s.room.key('a', c, 50 * (i + 1)); });
  expect(s.room.phase).toBe('finished');
  expect(s.results).toEqual([]);
});

test('honest keys that arrive with a steady 300 ms network delay still reach the leaderboard', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.start('a');
  const text = s.go().text;
  s.advance(300);
  [...text].forEach((c, i) => { s.advance(200); s.room.key('a', c, s.sinceGo() - 300); });
  expect(s.results).toHaveLength(1);
});

test('if every racer leaves after the finish, a waiting player becomes host of a fresh lobby', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.join('b', 'Bob'); s.room.start('a');
  const text = s.go().text;
  s.room.join('c', 'Cleo');                                // joins mid-race: waits
  s.type('a', text, 30); s.type('b', text, 30);
  expect(s.room.phase).toBe('finished');
  s.room.leave('a'); s.room.leave('b');
  expect(s.room.phase).toBe('lobby');
  expect(s.room.hostId).toBe('c');
  expect(s.last('c', MSG.ROOM)).toMatchObject({ phase: 'lobby', hostId: 'c', waiting: false, players: [{ id: 'c' }] });
  s.room.start('c');
  expect(s.room.phase).toBe('countdown');
});

test('a friend race where nobody finishes ends after 5 minutes', () => {
  const s = setup();
  s.room.join('a', 'Alice'); s.room.start('a');
  s.go();
  s.advance(5 * 60000 + 200);
  expect(s.room.phase).toBe('finished');
});
