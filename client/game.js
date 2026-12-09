// One race, as seen from this player's computer.
// Your own typing runs here at once (no waiting on the network); the server replays the same keys
// with the same rules and is the referee. If the two ever disagree, the server wins.
import { createTyping } from '../shared/typing.js';
import { wpm, accuracy } from '../shared/stats.js';
import { MSG, GETUP_MS, POSE_MS, RISE_ANIM_MS } from '../shared/protocol.js';
import { createRemoteHorse } from './render/remote-horse.js';

const r3 = (v) => Math.round(v * 1000) / 1000;
const r4 = (v) => Math.round(v * 10000) / 10000;

// Moves a physics horse to match a typing state change.
function drive(horse, text, ty, result, riseMs = Math.max(GETUP_MS, RISE_ANIM_MS)) {
  if (!horse) return;
  const lead = (ty.correct / text.length) * 100;
  if (result === 'correct' || result === 'finished') { horse.setLead(lead); horse.step(); }
  else if (result === 'typo') horse.flop();
  else if (result === 'fixed') horse.rise(riseMs);
}

export function createGame({ text, me, racers, horses = {}, bots = [], net = null, clock, ownZ = 0, onEvent = () => {} }) {
  let typing = createTyping(text, { getUpMs: GETUP_MS });
  let finishedAt = null;
  // keeping step with the server: every key gets a number, and the server answers each one with its state
  // after that key. Keys not yet answered wait in `pending`, with what this screen showed after each.
  let sent = 0;
  const pending = [];           // [{ n, k, t, snap }] oldest first
  const others = new Map();     // id -> { correct, phase, flops, finishedAt }
  const remote = new Map();     // id -> remote horse (other people)
  const solo = bots.map(b => ({ ...b, typing: createTyping(text, { getUpMs: GETUP_MS }), finishedAt: null }));
  let nextPose = -Infinity;

  const snap = (ty) => ({ correct: ty.correct, wrong: ty.wrong.length, phase: ty.phase });
  const same = (a, m) => a.correct === m.correct && a.wrong === m.wrongCount && a.phase === m.phase;

  // The server ruled differently: take its state after key m.n, then replay the keys typed since on top.
  function resync(m) {
    const old = typing;
    typing = createTyping(text, { getUpMs: GETUP_MS });
    Object.assign(typing, {
      correct: m.correct,
      wrong: old.wrong.length === m.wrongCount ? old.wrong : '?'.repeat(m.wrongCount),
      phase: m.phase, flops: m.flops,
      riseUntil: m.phase === 'rising' ? (m.riseAt ?? clock() + m.riseIn) : null,
    });
    for (const p of pending) { typing.key(p.k, p.t); p.snap = snap(typing); }
    // the replay must not count keystrokes twice: keep this screen's own tally
    Object.assign(typing, { keystrokes: old.keystrokes, correctKeystrokes: old.correctKeystrokes, charTimes: old.charTimes });
    game.resyncs++;
    const horse = horses[me.id];
    if (!horse) return;
    horse.setLead((typing.correct / text.length) * 100);
    const riseIn = typing.phase === 'rising' ? Math.max(100, typing.riseUntil - clock()) : 300;
    if (typing.phase === 'flopped' && !horse.fallen) horse.flop();
    else if (typing.phase !== 'flopped' && horse.fallen && !horse.gettingUp) horse.rise(riseIn);
    if (typing.phase === 'done' && finishedAt === null) finishedAt = clock();
  }

  const game = {
    text, me, remote, resyncs: 0,
    get typing() { return typing; },
    get finished() { return typing.phase === 'done'; },

    onKey(k) {
      if (typing.phase === 'done') return 'ignored';
      const t = Math.max(0, clock());
      const before = typing.phase;
      let result = typing.key(k, t);
      if (net) {
        const n = ++sent;
        net.send({ type: MSG.KEY, k, t, n });
        pending.push({ n, k, t, snap: snap(typing) });
      }
      if (result === 'ignored') return result;
      if (result === 'wrong') result = before === 'flopped' ? (k === 'Backspace' ? 'back' : 'wrong') : 'typo';
      drive(horses[me.id], text, typing, result);
      if (result === 'finished') finishedAt = t;
      onEvent(result === 'correct' ? 'key' : result === 'finished' ? 'finish' : result);
      return result;
    },

    onServerProgress(m) {
      if (m.id === me.id) {
        if (!Number.isSafeInteger(m.n)) return;
        // answers come in order; anything older than this answer is settled
        while (pending.length && pending[0].n < m.n) pending.shift();
        if (pending[0]?.n !== m.n) return;
        const mine = pending.shift();
        if (!same(mine.snap, m)) resync(m);
        return;
      }
      const prev = others.get(m.id) ?? { correct: 0, phase: 'ok', flops: 0, finishedAt: null };
      const next = { correct: m.correct, phase: m.phase, flops: m.flops, finishedAt: prev.finishedAt };
      if (m.phase === 'done' && prev.phase !== 'done') next.finishedAt = clock();
      others.set(m.id, next);
      // a computer horse from the server: simulated here, following what the server says it typed
      const horse = horses[m.id];
      if (!horse) return;
      if (m.correct > prev.correct) drive(horse, text, m, 'correct');
      if (m.phase === 'flopped' && prev.phase !== 'flopped') horse.flop();
      if (m.phase === 'rising' && prev.phase !== 'rising') horse.rise(Math.max(100, m.riseIn));
    },

    onPose(m, now) {
      if (m.id === me.id) return;
      let r = remote.get(m.id);
      if (!r) { r = createRemoteHorse(); remote.set(m.id, r); }
      r.push(m.parts, now);
    },

    frame() {
      const t = clock();
      typing.update(t);
      for (const b of solo) {
        for (let k = b.brain.peek(); k && k.t <= t && b.finishedAt === null; k = b.brain.peek()) {
          b.brain.next();
          const before = b.typing.phase;
          let result = b.typing.key(k.k, k.t);
          if (result === 'wrong' && before !== 'flopped') result = 'typo';
          drive(horses[b.id], text, b.typing, result);
          if (result === 'finished') b.finishedAt = k.t;
        }
      }
      if (net) {
        const horse = horses[me.id];
        if (horse && t >= nextPose) {
          nextPose = Number.isFinite(nextPose) ? Math.max(nextPose + POSE_MS, t) : t + POSE_MS;
          net.send({ type: MSG.POSE, parts: horse.parts.map(p => ({
            name: p.name,
            position: [r3(p.position[0]), r3(p.position[1]), r3(p.position[2] - ownZ)],
            quaternion: p.quaternion.map(r4),
          })) });
        }
      }
    },

    result() {
      const end = finishedAt ?? clock();
      return { wpm: wpm(typing.correct, end), accuracy: accuracy(typing.correctKeystrokes, typing.keystrokes), flops: typing.flops, finishedAt };
    },

    // Everyone's progress for the on-screen bar and name tags.
    standings() {
      return racers.map(r => {
        const b = solo.find(s => s.id === r.id);
        const o = others.get(r.id);
        const correct = r.id === me.id ? typing.correct : b ? b.typing.correct : o?.correct ?? 0;
        const done = r.id === me.id ? typing.phase === 'done' : b ? b.typing.phase === 'done' : o?.phase === 'done';
        return { ...r, me: r.id === me.id, distance: (correct / text.length) * 100, finished: done };
      });
    },

    // Solo practice results (online races get theirs from the server).
    results() {
      const rows = [
        { id: me.id, name: me.name, lane: me.lane, bot: false, ty: typing, at: finishedAt },
        ...solo.map(b => ({ id: b.id, name: b.brain.name, lane: b.lane, bot: true, ty: b.typing, at: b.finishedAt })),
      ];
      const done = rows.filter(r => r.at !== null).sort((a, b) => a.at - b.at);
      const rest = rows.filter(r => r.at === null).sort((a, b) => b.ty.correct - a.ty.correct);
      const now = clock();
      return [...done, ...rest].map((r, i) => ({
        id: r.id, name: r.name, lane: r.lane, bot: r.bot, place: i + 1, dnf: r.at === null,
        wpm: Math.round(wpm(r.ty.correct, r.at ?? now) * 10) / 10,
        accuracy: Math.round(accuracy(r.ty.correctKeystrokes, r.ty.keystrokes) * 1000) / 1000,
        flops: r.ty.flops, distance: r.ty.progress(), left: false,
      }));
    },
  };
  return game;
}
