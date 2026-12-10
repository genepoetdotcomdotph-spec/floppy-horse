// One race room: a lobby, a countdown, the race itself, and the results.
// The server is the referee: it replays every player's keys with the shared typing rules on its own clock.
import { createTyping } from '../shared/typing.js';
import { pickText } from '../shared/texts.js';
import { createBot, BOT_NAMES } from '../shared/bots.js';
import { wpm, accuracy, looksPasted } from '../shared/stats.js';
import {
  MSG, MAX_PLAYERS, COUNTDOWN_MS, AFTER_WINNER_MS, GETUP_MS, EMPTY_ROOM_MS, EMPTY_LOBBY_MS, MAX_RACE_MS, MAX_WPM,
} from '../shared/protocol.js';

const POSE_GAP_MS = 50;
const MAX_POSE_PARTS = 16;
const round1 = (n) => Math.round(n * 10) / 10;
// How much later than the player's own clock the keys may reach us (network delay) before the result is
// treated as having faked fast timestamps.
const lagAllowed = (ms) => Math.max(3000, ms * 0.15);

export function createRoom({ code, difficulty, kind, now = Date.now, rnd = Math.random, send, onResult = () => {}, onEmpty = () => {} }) {
  const players = new Map();      // id -> racer (people and computer horses), in join order
  const waiting = new Map();      // id -> name: joined a friend race mid-race, in the next round
  let emptySince = now(), emptied = false;
  let lastResults = null, everRaced = false;

  const room = {
    code, kind, difficulty, players,
    phase: 'lobby', hostId: null, goAt: null, text: null, firstFinishAt: null,

    join(id, name, style = null) {
      if (players.has(id) && !players.get(id).left) return { ok: true };
      if (waiting.has(id)) return { ok: true, waiting: true };
      const racing = room.phase !== 'lobby';
      if (racing && kind !== 'friend') return { ok: false, reason: 'racing' };
      if (seats() >= MAX_PLAYERS) return { ok: false, reason: 'full' };
      emptySince = null;
      if (racing) {
        waiting.set(id, { name, style });
        if (room.hostId === null) room.hostId = id;
        broadcastRoom();
        if (room.phase === 'finished' && lastResults) send(id, lastResults);
        return { ok: true, waiting: true };
      }
      addRacer(id, name, false, style);
      if (room.hostId === null) room.hostId = id;
      broadcastRoom();
      return { ok: true };
    },

    leave(id) {
      if (waiting.delete(id)) {
        // nothing else to do
      } else {
        const p = players.get(id);
        if (!p || p.left) return;
        if (room.phase === 'countdown' || room.phase === 'running') p.left = true;
        else players.delete(id);
      }
      if (room.hostId === id) room.hostId = nextHost();
      // the racers all left after the finish: whoever was waiting gets a fresh lobby to start from
      if (room.phase === 'finished' && people().length === 0 && waiting.size > 0) {
        players.clear();
        for (const [wid, w] of waiting) addRacer(wid, w.name, false, w.style);
        waiting.clear();
        room.phase = 'lobby';
        room.hostId = nextHost();
      }
      if (people().length === 0 && waiting.size === 0) emptySince = now();
      broadcastRoom();
      if ((room.phase === 'running' || room.phase === 'countdown') && people().length === 0) end();
      else if (room.phase === 'running') checkDone();
    },

    // A friend race is started by its host; a quick race by the matchmaker (by = null).
    start(by) {
      if (kind === 'friend' && by !== room.hostId) return refuse(by);
      if (room.phase !== 'lobby' || people().length === 0) return;
      begin();
    },

    again(by) {
      if (by !== room.hostId) return refuse(by);
      if (room.phase !== 'finished') return;
      for (const [id, p] of players) if (p.left) players.delete(id);
      for (const [id, w] of waiting) if (players.size < MAX_PLAYERS) addRacer(id, w.name, false, w.style);
      waiting.clear();
      begin();
    },

    addBots(n) {
      if (room.phase !== 'lobby') return;
      const used = new Set([...players.values()].map(p => p.name));
      for (let i = 0; i < n && players.size < MAX_PLAYERS; i++) {
        const free = BOT_NAMES.filter(b => !used.has(b));
        const name = free[Math.floor(rnd() * free.length)] ?? `Horse ${players.size + 1}`;
        used.add(name);
        addRacer(`bot-${code}-${players.size}-${Math.floor(rnd() * 1e6)}`, name, true);
      }
      broadcastRoom();
    },

    // n = the player's own key number, echoed back so their screen can check it against what it showed
    key(id, k, clientT, n = null) {
      room.tick();
      const p = players.get(id);
      if (!p || p.bot || p.left || room.phase !== 'running') return;
      const num = Number.isSafeInteger(n) ? n : null;
      const valid = typeof clientT === 'number' && Number.isFinite(clientT) &&
        (k === 'Backspace' || (typeof k === 'string' && k.length === 1));
      if (!valid) return answer(p, num);
      // the client's own timing, but never ahead of the server's clock and never before its last key;
      // a key that reached us after GO counts no earlier than GO, even if the player's clock thought it was early
      const t = Math.max(p.lastKeyT, room.goAt, Math.min(now(), room.goAt + clientT));
      p.lastKeyT = t;
      if (apply(p, k, t, num) === 'ignored') answer(p, num);
    },

    pose(id, parts) {
      const p = players.get(id);
      if (!p || p.left || p.bot || room.phase === 'lobby') return;
      if (!Array.isArray(parts) || parts.length === 0 || parts.length > MAX_POSE_PARTS) return;
      const t = now();
      if (p.lastPoseAt !== null && t - p.lastPoseAt < POSE_GAP_MS) return;
      p.lastPoseAt = t;
      for (const to of audience()) if (to !== id) send(to, { type: MSG.POSE, id, parts });
    },

    tick(t = now()) {
      if (room.phase === 'countdown' && t >= room.goAt) {
        room.phase = 'running';
        for (const to of audience()) send(to, { type: MSG.GO, text: room.text });
        broadcastRoom();
      }
      if (room.phase === 'running') {
        for (const p of players.values()) {
          if (!p.bot || p.finishAt !== null) continue;
          for (let k = p.brain.peek(); k && room.goAt + k.t <= t; k = p.brain.peek()) {
            p.brain.next();
            apply(p, k.k, room.goAt + k.t);
          }
        }
        if (room.firstFinishAt !== null && t >= room.firstFinishAt + AFTER_WINNER_MS) end();
        else if (t >= room.goAt + MAX_RACE_MS) end();
      }
      const keepFor = everRaced ? EMPTY_ROOM_MS : EMPTY_LOBBY_MS;
      if (emptySince !== null && !emptied && t - emptySince >= keepFor) { emptied = true; onEmpty(); }
    },
  };

  function seats() { return people().length + bots().length + waiting.size; }
  function people() { return [...players.values()].filter(p => !p.bot && !p.left); }
  function bots() { return [...players.values()].filter(p => p.bot); }
  function audience() { return [...people().map(p => p.id), ...waiting.keys()]; }
  function nextHost() { return people()[0]?.id ?? waiting.keys().next().value ?? null; }
  function refuse(id) { if (id) send(id, { type: MSG.ERROR, reason: 'not-host' }); }

  function addRacer(id, name, bot, style = null) {
    const taken = new Set([...players.values()].map(p => p.lane));
    let lane = 0;
    while (taken.has(lane)) lane++;
    players.set(id, { id, name, style, lane, bot, left: false, typing: null, brain: null, lastKeyT: 0, finishAt: null, finishHeardAt: null, lastPoseAt: null });
  }

  function begin() {
    room.text = pickText(difficulty, rnd);
    room.goAt = now() + COUNTDOWN_MS;
    room.firstFinishAt = null;
    lastResults = null;
    room.phase = 'countdown';
    everRaced = true;
    for (const p of players.values()) {
      p.typing = createTyping(room.text, { getUpMs: GETUP_MS });
      p.brain = p.bot ? createBot(room.text, { rnd, name: p.name }) : null;
      p.lastKeyT = room.goAt; p.finishAt = null; p.finishHeardAt = null; p.lastPoseAt = null;
    }
    for (const to of audience()) send(to, { type: MSG.COUNTDOWN, goIn: COUNTDOWN_MS });
    broadcastRoom();
  }

  // One key at server time t (ms since epoch). Typing times are kept as ms since GO.
  function progress(p, n) {
    const ty = p.typing;
    const riseIn = ty.phase === 'rising' ? Math.max(0, room.goAt + ty.riseUntil - now()) : 0;
    return { type: MSG.PROGRESS, id: p.id, correct: ty.correct, wrongCount: ty.wrong.length, phase: ty.phase,
      riseIn, riseAt: ty.phase === 'rising' ? ty.riseUntil : null, flops: ty.flops, n };
  }
  // tell only the player that a key of theirs changed nothing
  function answer(p, n) { if (n !== null) send(p.id, progress(p, n)); }

  function apply(p, k, t, n = null) {
    const result = p.typing.key(k, t - room.goAt);
    if (result === 'ignored') return result;
    const msg = progress(p, null);
    for (const to of audience()) send(to, to === p.id ? { ...msg, n } : msg);
    if (result === 'finished') {
      p.finishAt = t;
      p.finishHeardAt = p.bot ? t : now();
      if (room.firstFinishAt === null) room.firstFinishAt = t;
      checkDone();
    }
    return result;
  }

  function checkDone() {
    if (room.phase !== 'running') return;
    const racing = [...players.values()].filter(p => !p.left);
    if (racing.every(p => p.finishAt !== null)) end();
  }

  function end() {
    if (room.phase === 'finished') return;
    const endAt = now();
    room.phase = 'finished';
    const all = [...players.values()].filter(p => p.typing);
    const finished = all.filter(p => p.finishAt !== null && !p.left)
      .sort((a, b) => a.finishAt - b.finishAt || a.lane - b.lane);
    const rest = all.filter(p => !finished.includes(p))
      .sort((a, b) => b.typing.correct - a.typing.correct || a.lane - b.lane);
    const rows = [...finished, ...rest].map((p, i) => {
      const ty = p.typing, dnf = !finished.includes(p);
      const ms = (dnf ? (p.left ? p.lastKeyT : endAt) : p.finishAt) - room.goAt;
      return {
        id: p.id, name: p.name, lane: p.lane, place: i + 1,
        wpm: round1(wpm(ty.correct, ms)), accuracy: Math.round(accuracy(ty.correctKeystrokes, ty.keystrokes) * 1000) / 1000,
        flops: ty.flops, dnf, distance: ty.progress(), bot: p.bot, left: p.left,
        raw: {
          wpm: wpm(ty.correct, ms), pasted: looksPasted(ty.charTimes),
          // the keys reached us much later than the player's clock claims: the timestamps were faked
          lagged: !dnf && p.finishHeardAt - p.finishAt > lagAllowed(p.finishHeardAt - room.goAt),
        },
      };
    });
    for (const r of rows) {
      const { raw } = r;
      delete r.raw;
      if (!r.bot && !r.dnf && !r.left && raw.wpm <= MAX_WPM && !raw.pasted && !raw.lagged) {
        onResult({ name: r.name, difficulty, wpm: r.wpm, accuracy: r.accuracy, at: endAt });
      }
    }
    lastResults = { type: MSG.RESULTS, rows };
    for (const to of audience()) send(to, lastResults);
    broadcastRoom();
  }

  function broadcastRoom() {
    const list = [...players.values()].map(p => ({ id: p.id, name: p.name, style: p.style, lane: p.lane, bot: p.bot, left: p.left }));
    for (const to of audience()) {
      send(to, { type: MSG.ROOM, code, kind, difficulty, phase: room.phase, hostId: room.hostId, you: to, waiting: waiting.has(to), players: list });
    }
  }

  return room;
}
