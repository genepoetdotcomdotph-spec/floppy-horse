# Floppy Horse Typing Race (Version 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the Version 1 floppy-horse race into a public, online typing race: friend races by link, quick races with strangers and computer horses, solo practice, results, personal bests and a leaderboard, served by one Node.js app.

**Architecture:**
- **`shared/`** holds the pure rules (typing state machine, texts, stats, nickname check, computer horses, message names). Server and browser both import it, so they can never disagree.
- **`server/`** is one Node.js app: HTTP for the page and the leaderboard API, a WebSocket for race rooms, and SQLite for the leaderboard. It replays every keystroke through `shared/typing.js` on its own clock, and that is the official result.
- **`client/`** holds Version 1's `src/` (moved). The browser simulates only its own physics horse and draws other players' horses from the body poses they send.

**Tech Stack:** Node ≥ 22.13 (`node:sqlite`, `node:http`), `ws` 8.x, three.js, `@dimforge/rapier3d-compat`, esbuild, vitest, Playwright 1.63.

**Spec:** `docs/superpowers/specs/2026-12-03-typing-horse-race-design.md`. The Version 1 spec, `docs/superpowers/specs/2026-12-03-floppy-horse-race-design.md`, describes the reused horse.

## Global Constraints

- Track 100 m, 1 unit = 1 m. Progress (m) = correctChars ÷ text.length × 100.
- Up to 6 horses per race.
- Quick race starts at 6 players or 15 s after the first player joined. Empty lanes get computer horses. Quick races are Medium.
- Difficulties: `'easy' | 'medium' | 'hard'`. Lengths: easy and medium 90 to 140 characters, hard 110 to 160. At least 40 texts each.
  - Easy: lower case and spaces only.
  - Hard: every text has at least one digit, at least one capital and at least one of `.,!?;:'"-`.
- A typo makes the horse flop at once. Further letters only add red letters. Each red letter needs one Backspace.
- When the last red letter is deleted, a fixed **1200 ms** get-up starts. Letters during it are ignored (neither counted nor shown). Backspace on correct text does nothing, so progress never goes backwards.
- WPM = (correctChars ÷ 5) ÷ minutes. Accuracy = correct keystrokes ÷ all character keystrokes (Backspace not counted).
- Results are rejected from the leaderboard if WPM > 250, or if any 8 consecutive character keystrokes span under 120 ms (pasting or scripting).
- The race ends when all finish, or 60 s after the first finisher. The rest are `DNF`.
- 3-2-1 countdown (3000 ms). Keys before GO are ignored.
- Room codes: 4 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789`.
- Nickname: 2 to 16 characters matching `/^[A-Za-z0-9 _-]+$/`, trimmed, rude list blocked.
- Lobby deleted 10 minutes after it becomes empty.
- Leaderboard: Top 20 per difficulty. Periods `today` (UTC date) and `all`. Each nickname appears once, with its best WPM. Only online races count; never solo, never computer horses.
- Personal best is kept in `localStorage` key `fhr.pb.<difficulty>` = `{wpm, accuracy, at}`. Nickname is kept in `fhr.nick`.
- Own horse never waits on the network. Poses are sent about every 66 ms (15 per second). Remote horses are interpolated about 100 ms behind.
- Desktop only. A touch-only device sees "Please play on a computer with a keyboard".
- Solo practice must work when the server cannot be reached.
- No accounts, no admin tool, no chat.
- Server listens on `process.env.PORT || 3000`. Database at `process.env.DB_PATH || './data/leaderboard.db'`.

## Review Focus

1. **A browser tab is hidden mid-race, or the network stalls for a few seconds.** Your own race carries on locally. The server still receives keys in order, and other players see that horse freeze in place, not vanish or warp. Test in Task 6 (server queues late keys with their client timestamps clamped) and Task 8 (a remote horse with stale poses holds its last pose).
2. **A player types before GO, or during the get-up, then the network delivers it late.** The server must rule on its own clock and match what the client showed. When the server disagrees, the client snaps to the server's progress without double-counting. Test in Task 6.
3. **Someone opens a friend link for a room that no longer exists, or that is already racing.** They see "This race has ended — start a new one" or "Race in progress — you'll join the next round", not a blank page. Test in Task 9.
4. **IME and dead keys, accented characters, and Caps Lock.** Only `event.key` values of length 1, plus `Backspace`, are sent. Composition events are ignored. A Caps Lock typo is a normal typo. Test in Task 7.
5. **The server restarts or crashes mid-race.** Every page shows "Connection lost — back to menu" within 5 s, and the leaderboard database survives the restart. Test in Task 9 (e2e kills the server) and Task 4 (reopening the database file keeps rows).

---

## File Structure

| Path | Responsibility |
|------|----------------|
| `shared/typing.js` | typing state machine (time injected) |
| `shared/texts.js` | texts per difficulty, `pickText` |
| `shared/stats.js` | WPM, accuracy, paste/speed check |
| `shared/names.js` | nickname check and rude list |
| `shared/bots.js` | computer horse keystroke schedules |
| `shared/protocol.js` | message type names, constants |
| `server/leaderboard.js` | SQLite store |
| `server/room.js` | one race room (lobby → countdown → running → finished) |
| `server/lobby.js` | room registry, codes, quick-race matchmaking |
| `server/app.js` | HTTP + WebSocket wiring, static files, API |
| `server/index.js` | entry: `createApp().listen()` |
| `client/sim/*` | Version 1 sim, moved; horse gains `setLead`, `flop`, `step` |
| `client/render/*` | Version 1 scene and camera; N lanes, remote horses |
| `client/net.js` | WebSocket client with reconnect-free fail-to-menu |
| `client/game.js` | one race on screen: own horse, typing, remote horses |
| `client/ui/*` | menu, lobby, typing panel, results, leaderboard (DOM) |
| `client/main.js` | routes `/`, `/race/CODE`, `/practice` |
| `build.mjs` | bundles `client/main.js` and writes `dist/index.html` |
| `README.md` | play locally, deploy to Render with a disk |
| `render.yaml` | Render blueprint |

Version 1's `src/` is moved to `client/` with `git mv`. Its keyboard file and leg-key HUD are deleted.

---

### Task 1: Shared rules — typing, texts, stats, names

**Files:**
- Create: `shared/typing.js`, `shared/texts.js`, `shared/stats.js`, `shared/names.js`, `shared/protocol.js`
- Move: `src/` → `client/` (`git mv`). Update imports, `build.mjs` and `vitest.config.js` (include `tests/**/*.test.js`).
- Delete: `client/input/keyboard.js`, `tests/input/keyboard.test.js`
- Test: `tests/shared/typing.test.js`, `tests/shared/texts.test.js`, `tests/shared/stats.test.js`, `tests/shared/names.test.js`

**Interfaces:**
- Produces:
  - `createTyping(text: string, { getUpMs = 1200 } = {}) -> Typing`
  - `Typing.key(k: string, t: number) -> 'correct' | 'wrong' | 'ignored' | 'fixed' | 'finished'`, where `t` is in ms. `k` is one character or `'Backspace'`.
    - `'fixed'` means the last red letter was removed and the get-up started.
    - `'finished'` means this key completed the text.
  - `Typing` read-only fields:
    - `correct: number`
    - `wrong: string` (the red letters)
    - `phase: 'ok' | 'flopped' | 'rising' | 'done'`
    - `riseUntil: number | null`
    - `keystrokes: number`
    - `correctKeystrokes: number`
    - `flops: number`
    - `progress(): number` (0 to 100 m)
    - `charTimes: number[]` (time of each character keystroke)
  - `Typing.update(t)` moves `'rising'` → `'ok'` once `t >= riseUntil`. `key()` calls it first.
  - `TEXTS: { easy: string[], medium: string[], hard: string[] }`; `pickText(difficulty, rnd = Math.random) -> string`.
  - `wpm(correctChars, ms) -> number`; `accuracy(correctKeys, allKeys) -> number` (0 to 1; 1 when allKeys is 0); `looksPasted(charTimes: number[]) -> boolean` (true if any 8 consecutive span under 120 ms).
  - `checkNickname(raw: string) -> { ok: true, name: string } | { ok: false, reason: string }`
  - `protocol.js`: `export const MSG = { HELLO, CREATE, JOIN, QUICK, START, KEY, POSE, LEAVE, ROOM, COUNTDOWN, GO, PROGRESS, RESULTS, ERROR }` (string values equal to their lower-case names); `MAX_PLAYERS = 6`, `QUICK_WAIT_MS = 15000`, `COUNTDOWN_MS = 3000`, `AFTER_WINNER_MS = 60000`, `GETUP_MS = 1200`, `POSE_MS = 66`, `EMPTY_ROOM_MS = 600000`, `CODE_ALPHABET`.

- [ ] **Step 1: Write the failing tests**

```js
// typing.test.js
test('correct letters advance progress', () => {
  const ty = createTyping('abcd');
  expect(ty.key('a', 0)).toBe('correct');
  expect(ty.progress()).toBe(25);
});
test('a wrong letter flops; more letters only add red letters', () => {
  const ty = createTyping('abcd');
  ty.key('a', 0);
  expect(ty.key('x', 10)).toBe('wrong');
  expect(ty.phase).toBe('flopped');
  expect(ty.key('b', 20)).toBe('wrong');      // 'b' is right, but a mistake is showing
  expect(ty.wrong).toBe('xb');
  expect(ty.correct).toBe(1);
  expect(ty.flops).toBe(1);                   // still one flop
});
test('each red letter needs a Backspace; the last one starts a 1200 ms get-up', () => {
  const ty = createTyping('abcd');
  ty.key('x', 0); ty.key('y', 5);
  expect(ty.key('Backspace', 10)).toBe('wrong');   // one red letter still left
  expect(ty.key('Backspace', 20)).toBe('fixed');
  expect(ty.phase).toBe('rising');
  expect(ty.riseUntil).toBe(1220);
  expect(ty.key('a', 1000)).toBe('ignored');
  expect(ty.keystrokes).toBe(2);              // ignored keys are not counted
  expect(ty.key('a', 1220)).toBe('correct');
});
test('Backspace on clean text does nothing', () => {
  const ty = createTyping('abcd'); ty.key('a', 0);
  expect(ty.key('Backspace', 5)).toBe('ignored');
  expect(ty.correct).toBe(1);
});
test('the last correct letter finishes; later keys are ignored', () => {
  const ty = createTyping('ab'); ty.key('a', 0);
  expect(ty.key('b', 5)).toBe('finished');
  expect(ty.phase).toBe('done'); expect(ty.progress()).toBe(100);
  expect(ty.key('c', 6)).toBe('ignored');
});
test('case matters: Caps Lock typos are typos', () => {
  expect(createTyping('Ab').key('a', 0)).toBe('wrong');
});
test('accuracy counts every character keystroke, not Backspace', () => {
  const ty = createTyping('ab');
  ty.key('x', 0); ty.key('Backspace', 1); ty.key('a', 2000); ty.key('b', 2001);
  expect(ty.keystrokes).toBe(3); expect(ty.correctKeystrokes).toBe(2);
});

// texts.test.js
test.each(['easy', 'medium', 'hard'])('%s has 40+ texts of the right length and charset', (d) => { /* lengths and rules per Global Constraints; all printable ASCII; no double spaces; no leading or trailing space */ });
test('pickText uses the random source', () => { expect(pickText('easy', () => 0)).toBe(TEXTS.easy[0]); });

// stats.test.js
test('wpm', () => expect(wpm(250, 60000)).toBe(50));
test('accuracy', () => { expect(accuracy(9, 10)).toBe(0.9); expect(accuracy(0, 0)).toBe(1); });
test('looksPasted flags 8 keys within 120 ms, not steady 150 WPM typing', () => {
  expect(looksPasted([0, 10, 20, 30, 40, 50, 60, 70])).toBe(true);
  expect(looksPasted(Array.from({ length: 50 }, (_, i) => i * 80))).toBe(false);
});

// names.test.js
test('trims and accepts good names', () => expect(checkNickname('  Speedy_1 ')).toEqual({ ok: true, name: 'Speedy_1' }));
test.each(['a', 'x'.repeat(17), 'bad<b>', '', '   '])('rejects %j', (n) => expect(checkNickname(n).ok).toBe(false));
test('rejects rude words, including simple disguises', () => {
  for (const n of ['fuck', 'FuCk99', 'f_u_c_k', 'sh1t']) expect(checkNickname(n).ok).toBe(false);
  expect(checkNickname('Scunthorpe').ok).toBe(true);  // whole-word and disguise matching, not raw substring
});
```

- [ ] **Step 2: Run** `npx vitest run tests/shared`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** the five files.
  - Write the texts by hand, family-friendly.
  - The rude check normalises (lower case; strip `_- `; map `0→o 1→i 3→e 4→a 5→s 7→t @→a $→s`), then matches a list of whole-word roots plus a short list of roots that are always bad. Keep it under 200 entries.
- [ ] **Step 4: Run** `npx vitest run`. Expected: all PASS. The Version 1 sim tests still pass after the move. Delete the keyboard tests along with the file.
- [ ] **Step 5: Commit** `feat: shared typing rules, texts, stats and nickname check`

---

### Task 2: Computer horses

**Files:**
- Create: `shared/bots.js`
- Test: `tests/shared/bots.test.js`

**Interfaces:**
- Consumes: `createTyping`, `wpm`.
- Produces:
  - `BOT_NAMES: string[]`. At least 12, including "Hay Hay", "Sir Gallops" and "Neigh-thaniel".
  - `createBot(text, { rnd = Math.random, startAt = 0 } = {}) -> { name, targetWpm, next(): { k: string, t: number } | null }`.
    - `targetWpm` is uniform in 25 to 75.
    - A mistake comes every 40 to 80 letters: a random wrong letter, then one Backspace after 500 to 1500 ms. The bot waits for its own get-up (1200 ms) before typing on.
    - `next()` yields keystrokes in time order and returns `null` after the last.

- [ ] **Step 1: Write the failing tests**

```js
test('a bot finishes its text and its WPM is within 15% of its target', () => {
  // feed every key from next() into createTyping; expect phase 'done';
  // wpm(text.length, lastT) within 0.85..1.15 of targetWpm once error and get-up time is removed
});
test('a bot makes between 1 and 4 mistakes on a 120-letter text', ...);   // ty.flops in 1..4, for seeds 1..10
test('bot keys never fall inside its own get-up window', ...);           // createTyping never returns 'ignored'
test('bots never look pasted', ...);                                      // looksPasted(ty.charTimes) === false for seeds 1..20
test('same seed, same keystrokes', ...);
```

- [ ] **Step 2: Run** `npx vitest run tests/shared/bots.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `createBot`. Gaps between keys = 60000 ÷ (targetWpm × 5) ± 30% jitter.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: computer horses`

---

### Task 3: Horse driven by typing

**Files:**
- Modify: `client/sim/horse.js`, `client/sim/race.js`, `client/sim/config.js`
- Test: `tests/sim/typed-horse.test.js` (and update the Version 1 sim tests that relied on leg keys only where the API changes)

**Interfaces:**
- Consumes: Version 1 `createRace`, `Horse`.
- Produces:
  - `createRace({ horseCount = 1, countdown = 0, laneOf = (i) => i, lanes = horseCount })`. Only locally simulated horses are created. `laneOf` puts them in lanes among `lanes` lanes.
  - `Horse.setLead(x: number)`: the official distance. While not flopped, a horizontal spring-damper on the torso pulls its x toward `x` (`HORSE.leadStiffness`, `HORSE.leadDamping`). Lateral drift is pulled back to the lane centre the same way.
  - `Horse.step()`: advances the gait by one leg action (BL, FL, BR, FR, each lift then stomp). Called once per correct letter.
  - `Horse.flop()`: lead off and all leg motors limp (stiffness 0) for 0.4 s, with a forward-down trip impulse at the head. It sets `fallen = true` at once, with no `fallenDelay`.
  - `Horse.rise(ms = 1200)`: runs the Version 1 kinematic get-up over `ms`, ending at the current lead x. Lead back on afterwards.
  - The Version 1 mash-to-get-up (`getUpTap`, meter) is removed.
  - `Race.command` and `Race.getUpTap` are removed.
  - `Race.horses[i].parts` is unchanged (renderer contract).
- Ruling recorded in the spec: the lead pull is an allowed assist in Version 2.

- [ ] **Step 1: Write the failing tests** (Node, headless, as in Version 1)

```js
test('typing steps plus lead carry the horse to 100 m without falling', async () => {
  // feed 120 letters at 8 per second: setLead(i/120*100) then step(); after the last, step 2 s;
  // distance within 100 ± 1.5, upDot > 0.9 throughout
});
test('flop topples the horse within 1 s', ...);   // after 30 m of typing, flop() -> min upDot < 0.5 within 1 s, fallen true
test('rise(1200) stands it at the lead spot in 1.2 s', ...);   // after 1.25 s: upDot > 0.9, |distance - lead| < 0.5, fallen false
test('lead is off while flopped', ...);   // setLead(+20) during a flop moves distance < 1 m before rise()
test('a horse is never pulled past its lead', ...);   // max distance over a run <= lead + 0.6
test('standing still with no typing stays put for 30 s', ...);
test('horseCount 1 in lane 4 of 6 sits at the right z', ...);   // laneOf: () => 4, lanes: 6 -> lateral === laneZ(4, 6)
```

- [ ] **Step 2: Run** `npx vitest run tests/sim/typed-horse.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** Tune `leadStiffness` and `leadDamping` so the gait still looks like stepping, not sliding: the legs carry most of the motion.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: horse driven by typing with lead, flop and rise`

---

### Task 4: Leaderboard store

**Files:**
- Create: `server/leaderboard.js`
- Modify: `package.json` (`"engines": { "node": ">=22.13" }`, dependency `ws`, scripts `start`, `dev`)
- Test: `tests/server/leaderboard.test.js`

**Interfaces:**
- Produces:
  - `openLeaderboard(path: string) -> { add(entry), top(difficulty, period, now = Date.now()) -> Entry[], close() }`
  - `Entry = { name, difficulty, wpm, accuracy, at }`. `at` is ms since epoch.
  - `top` returns at most 20 rows, the best WPM per name, sorted by WPM (then accuracy, then earlier `at`). `period 'today'` means the same UTC date as `now`.
  - Creates parent directories and the table if missing.
  - Silences node:sqlite's experimental warning.

- [ ] **Step 1: Write the failing tests**

```js
test('top 20, best per name, sorted', ...);
test('today means the UTC date of now', ...);   // an entry at 23:59 UTC yesterday is excluded
test('rows survive closing and reopening the file', ...);   // tmp file path
test('difficulty boards are separate', ...);
test('rejects bad input', ...);   // unknown difficulty or NaN wpm -> throws
```

- [ ] **Step 2: Run** `npx vitest run tests/server/leaderboard.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** with `DatabaseSync`, a table `results(name, difficulty, wpm, accuracy, at)`, an index on `(difficulty, at)`, and prepared statements.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: SQLite leaderboard`

---

### Task 5: Race room

**Files:**
- Create: `server/room.js`
- Test: `tests/server/room.test.js`

**Interfaces:**
- Consumes: `createTyping`, `pickText`, `createBot`, `wpm`, `accuracy`, `looksPasted`, `MSG` and constants.
- Produces:
  - `createRoom({ code, difficulty, kind: 'friend' | 'quick', now, rnd, send(playerId, msg), onResult(entry), onEmpty() }) -> Room`
  - `Room` methods:
    - `join(playerId, name) -> { ok } | { ok: false, reason: 'full' | 'racing' }`
      - A friend room that is racing queues the player for the next round and returns `{ ok: true, waiting: true }`.
    - `leave(playerId)`
    - `start(playerId)`: host only (friend), with at least 1 player.
    - `key(playerId, k, clientT)`
    - `pose(playerId, data)`
    - `addBots(n)`
    - `tick(t)`: drives countdown, bots, the 60 s limit and finishing.
    - `again(playerId)`: host, after finished. Same code, same players, new text.
  - `Room` state: `phase: 'lobby' | 'countdown' | 'running' | 'finished'`, `hostId`, `players: Map`.
  - Messages it sends, shapes in `shared/protocol.js` comments:
    - `ROOM {code, kind, difficulty, phase, hostId, players: [{id, name, lane, bot}]}`, on every change.
    - `COUNTDOWN {goAt}` and `GO {text, goAt}`.
    - `PROGRESS {id, correct, wrongCount, phase, riseUntil}`, broadcast when a player's typing state changes.
    - `POSE {id, parts}`, relayed to the others only, rate-limited to one per 50 ms per player.
    - `RESULTS {rows: [{id, name, place, wpm, accuracy, flops, dnf, distance, bot}]}`.
  - Timing rules:
    - Keys are applied with server time `max(lastKeyT, min(now, goAt + clientT))`. `clientT` is ms since GO on the client; it is clamped so it can't run ahead of the server clock or behind the last key.
    - The race ends when all real players and bots finish, or `AFTER_WINNER_MS` after the first finish.
    - Results go to `onResult` only when the race is not solo, the player is not a bot, not DNF, `wpm <= 250` and `!looksPasted`.

- [ ] **Step 1: Write the failing tests.** Use a fake clock and a fake `send` that records messages.

```js
test('friend room: host starts, 3 s countdown, GO carries the text', ...);
test('non-host start is refused', ...);
test('keys before GO are ignored', ...);
test('server applies the 1200 ms get-up on its own clock', ...);   // client claims to type 'a' 100 ms after fixing -> ignored
test('a client timestamp from the future is clamped to now', ...);
test('late keys keep their order', ...);   // KEYs delivered after a 3 s stall still produce the same Typing as on time
test('first to finish is first in RESULTS on every player', ...);
test('race ends 60 s after the winner; others DNF with distance', ...);
test('400 WPM and pasted text are not sent to onResult; normal results are', ...);
test('bots never reach onResult', ...);
test('host leaves -> next player becomes host', ...);
test('7th player is refused as full', ...);
test('joining mid-race waits for the next round and is in it after again()', ...);
test('POSE is relayed to others, not echoed, at most every 50 ms', ...);
test('onEmpty fires 10 minutes after the last player leaves, and not if someone rejoins', ...);
test('a player who leaves mid-race shows as left (DNF) and the race continues', ...);
```

- [ ] **Step 2: Run** `npx vitest run tests/server/room.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** `room.js`.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: authoritative race room`

---

### Task 6: Server app — HTTP, WebSocket, matchmaking

**Files:**
- Create: `server/lobby.js`, `server/app.js`, `server/index.js`
- Test: `tests/server/app.test.js` (a real server on port 0, using the `ws` client)

**Interfaces:**
- Consumes: `createRoom`, `openLeaderboard`, `checkNickname`, `MSG`.
- Produces:
  - `createLobby({ now, rnd, onResult }) -> { create(difficulty) -> code, get(code), quick(playerId) -> code, tick(t) }`.
    - Quick: there is one open quick room at a time. It starts at 6 players, or `QUICK_WAIT_MS` after its first player joined, after filling the empty lanes with bots.
    - Codes are unique among live rooms.
  - `createApp({ dbPath, staticDir = 'dist', now = Date.now }) -> { server: http.Server, listen(port) -> Promise<port>, close() }`.
  - HTTP:
    - `GET /`, `/race/:code` and `/practice` → `dist/index.html`.
    - `GET /api/leaderboard?difficulty=&period=` → JSON `Entry[]`.
    - `GET /healthz` → `ok`.
    - Anything else under `dist/` is served statically, and a 404 otherwise.
  - WebSocket at `/ws`. The client sends `HELLO {name}` first; a bad nickname gets `ERROR {reason}`. Then `CREATE {difficulty}`, `JOIN {code}`, `QUICK {}`, `START`, `KEY {k, t}`, `POSE {parts}`, `LEAVE`, `AGAIN`.
    - The server answers `ERROR {reason: 'no-room' | 'full' | 'bad-name' | 'bad-message'}` where needed.
    - Malformed JSON or messages over 8 KB close the socket.
  - A 100 ms interval calls `lobby.tick(now())`.

- [ ] **Step 1: Write the failing tests**

```js
test('serves the page at /, /race/ABCD and /practice, and /healthz', ...);
test('two sockets create and join a friend race and both get GO with the same text', ...);
test('typing over the socket produces RESULTS and a leaderboard row', ...);   // ~40 WPM scripted typist, then GET /api/leaderboard
test('a scripted 400 WPM typist gets RESULTS but no leaderboard row', ...);
test('quick race with one player starts within 15 s with 5 bots', ...);   // injected clock
test('JOIN to an unknown code gets ERROR no-room', ...);
test('bad nickname gets ERROR bad-name', ...);
test('malformed and oversized messages close only that socket', ...);
test('closing a socket mid-race marks that player left for the others', ...);
```

- [ ] **Step 2: Run** `npx vitest run tests/server/app.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: game server with rooms, quick race and leaderboard API`

---

### Task 7: Typing input and typing panel

**Files:**
- Create: `client/input/typing-keys.js`, `client/ui/typing-panel.js`, `client/ui/typing-panel.css`
- Test: `tests/client/typing-keys.test.js`

**Interfaces:**
- Produces:
  - `attachTypingKeys(target: EventTarget, onKey: (k: string) => void) -> detach`.
    - Sends `event.key` when its length is 1, or `'Backspace'`.
    - Ignores events with `ctrlKey`, `metaKey` or `altKey`, and events with `isComposing` or `keyCode === 229`.
    - Ignores auto-repeat for characters, but not for Backspace.
    - Calls `preventDefault` on everything it sends, plus `'` `/` and Space (Firefox quick find, scroll).
  - `createTypingPanel(root) -> { show(text), update(typing, t), hide() }`.
    - Done letters are dimmed, the next letter underlined, red letters shown after the done text.
    - Shows live WPM and a "Backspace to get up!" banner while flopped.
    - While rising, shows "Getting up…" with a bar of `(t - fixT) / 1200`.
    - Long text wraps. The current line stays in view.

- [ ] **Step 1: Write the failing tests**

```js
test('letters, spaces and punctuation are sent; Backspace too', ...);
test('auto-repeat letters are ignored but repeated Backspace is sent', ...);
test('IME composition and dead keys are ignored', ...);   // isComposing true; key 'Dead'; keyCode 229
test('shortcuts with ctrl/meta/alt are left alone', ...);
test("Space, ' and / are prevented from scrolling or opening quick find", ...);
```

- [ ] **Step 2: Run** `npx vitest run tests/client`. Expected: FAIL.
- [ ] **Step 3: Implement** both files. The panel is covered in Task 9's e2e and screenshots.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: typing input and panel`

---

### Task 8: Race screen, solo practice and remote horses

**Files:**
- Create: `client/game.js`, `client/net.js`, `client/render/remote-horse.js`
- Modify: `client/render/scene.js` (N lanes; own horse plus remote pose sources), `client/render/camera.js` (follow own horse), `client/audio.js` (`key`, `typo`, `fixed` sounds; drop leg sounds)
- Test: `tests/client/remote-horse.test.js`, `tests/client/game.test.js` (Node, no DOM: game logic with a fake scene)

**Interfaces:**
- Consumes: Tasks 1, 2, 3 and 7.
- Produces:
  - `createRemoteHorse() -> { push(parts, t), sample(t) -> parts | null }`. It interpolates 100 ms behind using lerp and slerp. If there is no new pose for 1 s, it holds the last one. It returns `null` before the first pose.
  - `createGame({ text, lane, lanes, others: [{id, name, lane, bot}], net | null, bots: Bot[], clock }) -> Game`:
    - `Game.onKey(k)` runs `createTyping` locally at once.
      - It drives the own horse: correct → `setLead(progress)` and `step()`; wrong (first) → `flop()`; fixed → `rise(1200)`.
      - It sends `KEY {k, t: msSinceGo}` when `net` is set.
    - `Game.onServerProgress(msg)`: for your own id, if the server's `correct` differs from the local one, the local typing is rebuilt from the server state. For others, it updates their name tags and progress bar.
    - `Game.frame(dt)` steps physics, sends `POSE` every 66 ms, and moves bots in solo.
    - `Game.result()` returns `{ wpm, accuracy, flops, finishedAt }`.
  - `createNet(url) -> { send(msg), on(type, fn), close(), onLost(fn) }`. `onLost` fires once, 0 to 5 s after the socket closes or a heartbeat is missed. There is no auto-reconnect.
  - Solo practice runs `createGame` with `net = null` and bots from `shared/bots.js` running locally.

- [ ] **Step 1: Write the failing tests**

```js
test('remote horse interpolates between poses 100 ms behind', ...);
test('remote horse holds its last pose when updates stop', ...);
test('remote horse returns null before any pose', ...);
test('game: a typo flops the own horse and fixing it rises it after 1200 ms', ...);   // fake horse records calls
test('game: keys are sent with ms since GO', ...);
test('game: server progress that disagrees resets local typing to the server count', ...);
test('game: solo bots finish and appear in results', ...);
```

- [ ] **Step 2: Run** `npx vitest run tests/client`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Scene: lane count = `lanes`.
  - Own horse colour from its lane, remote horses drawn from `sample(t).parts`, and a name tag sprite above each horse.
  - Camera follows the own horse.
  - Your own lane is always lane 0, the nearest to the camera, on your own screen. The others are shifted to fill the rest.
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: race screen, solo practice and remote horses`

---

### Task 9: Menus, lobby, results, leaderboard — the playable site

**Files:**
- Create: `client/ui/menu.js`, `client/ui/lobby.js`, `client/ui/results.js`, `client/ui/leaderboard.js`, `client/ui/screens.css`
- Modify: `client/main.js`, `client/index.template.html`, `build.mjs`, `playwright.config.js` (`webServer: { command: 'npm run build && PORT=4173 DB_PATH=./test-results/e2e.db node server/index.js', port: 4173 }`)
- Delete: `client/ui/hud.js` and its CSS, if unused.
- Test: `tests/e2e/site.spec.js` (replaces `smoke.spec.js`)

**Interfaces:**
- Consumes: everything above.
- Produces:
  - Routes:
    - `/`: the menu, with Quick race, Race with friends, Practice and Leaderboard, plus a nickname box. The 3D course pans slowly behind it.
    - `/race/CODE`: nickname, then join that room.
    - `/practice`: a difficulty picker and computer horses (0 to 5), then a race.
  - Friend lobby: the share link with a **Copy link** button, players with colours, and the difficulty. The host sees **Start**; the others see "Waiting for the host…".
  - Results screen: place, WPM, accuracy and flops; "🎉 New personal best!" when beaten; **Race again** and **Back to menu**.
  - Leaderboard screen: difficulty tabs and Today / All time tabs. Nicknames are set with `textContent` only.
  - Error screens, with this exact wording:
    - "This race has ended — start a new one"
    - "Race in progress — you'll join the next round"
    - "Connection lost — back to menu"
    - "Can't reach the game server — try Practice"
  - Touch-only device (`matchMedia('(pointer: coarse)')` and no `(any-pointer: fine)`): "Please play on a computer with a keyboard".
  - `window.__app` exposes `{ screen, game }` for tests.

- [ ] **Step 1: Write the failing tests** (Playwright, two browser contexts for two players)

```js
test('home page loads with no errors and shows the four buttons', ...);
test('friend race: create, copy link, second browser joins by link, host starts, both see both horses and both finish', ...);
test('a typo flops, letters are ignored until Backspace, then the horse gets up', ...);
test('results match on both screens', ...);   // same places and WPM for each player
test('quick race alone starts within 15 s with computer horses', ...);   // 20 s timeout
test('practice works with the server stopped', ...);   // route ws to abort; finish a race; results show
test('leaderboard shows an online result and not a practice result', ...);
test('personal best is shown and remembered after reload', ...);
test('opening a link to a dead room shows "This race has ended — start a new one"', ...);
test('killing the server mid-race shows "Connection lost — back to menu" within 5 s', ...);
test('a nickname with <b>tags</b> is refused, and no leaderboard text is rendered as HTML', ...);
test('phone-sized touch device sees the keyboard message', ...);   // devices['iPhone 13']
```

- [ ] **Step 2: Run** `npm run e2e`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run && npm run e2e`. Expected: all PASS.
- [ ] **Step 5: Look at it.** Take screenshots at `deviceScaleFactor: 1` of the menu, the lobby, mid-race with a flop, results and the leaderboard. Fix anything unreadable, overlapping or off-screen.
- [ ] **Step 6: Commit** `feat: playable online typing race site`

---

### Task 10: Deployment kit

**Files:**
- Create: `README.md`, `render.yaml`, `Dockerfile`, `.dockerignore`
- Modify: `package.json` (`"build"` runs in `postinstall` or the Render build command)
- Test: `tests/server/deploy.test.js`

**Interfaces:**
- Produces:
  - `render.yaml`: one web service, `buildCommand: npm ci && npm run build`, `startCommand: npm start`, `healthCheckPath: /healthz`, a disk mounted at `/var/data` (1 GB), env `DB_PATH=/var/data/leaderboard.db`.
  - `Dockerfile`: node:22-slim, `npm ci`, `npm run build`, `CMD ["node", "server/index.js"]`. This is for Railway or Fly.io users.
  - `README.md`, in plain language:
    - what the game is;
    - play locally (`npm install`, `npm run dev`);
    - deploy to Render step by step, including the paid disk and why;
    - Railway and Fly.io in one paragraph each (volume mount + `DB_PATH`);
    - how to change texts and bot names.

- [ ] **Step 1: Write the failing tests**

```js
test('render.yaml has a disk and DB_PATH on it', ...);   // parse YAML by regex: 'mountPath: /var/data' and 'DB_PATH' value under it
test('server starts from a clean checkout layout with only PORT and DB_PATH set', ...);   // spawn node server/index.js, GET /healthz
test('README mentions the disk requirement', ...);   // /persistent disk|volume/i and 'DB_PATH'
```

- [ ] **Step 2: Run** `npx vitest run tests/server/deploy.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** If Docker is available, also run `docker build`.
- [ ] **Step 4: Run** `npx vitest run && npm run e2e`. Expected: all PASS.
- [ ] **Step 5: Commit** `docs: deployment kit and README`

---

## Done When

- `npx vitest run` and `npm run e2e` pass.
- `npm start` serves a site where two browsers race by link, quick race fills with computer horses within 15 s, and practice works offline.
- Every line under "How we know it is done" in the spec is met, except the last, which belongs to the requester.
