# Floppy Horse Race (Version 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A single self-contained web page where two players on one keyboard race real-physics ragdoll horses over 100 m by tapping Lift and Stomp keys for each leg.

**Architecture:** The game is split into a headless simulation (`src/sim`, Rapier only, no three.js and no DOM) and a browser shell (`src/render`, `src/ui`, `src/input`, `src/main.js`). The simulation accepts abstract leg commands and exposes plain state, so it is tested in Node at faster than real time and can later be driven over a network. esbuild bundles everything, including the Rapier WASM, into one `dist/index.html`.

**Tech Stack:** three.js, `@dimforge/rapier3d-compat` (WASM embedded as base64), esbuild, vitest (simulation and input tests), Playwright (one browser smoke test; Chromium is pre-installed, do not run `playwright install`).

**Spec:** `docs/superpowers/specs/2026-12-03-floppy-horse-race-design.md`

## Global Constraints

- 1 unit = 1 metre. +X is forward along the track, +Y is up, Z is across the lanes.
- Start line at x = 0, finish line at x = 100. A horse's `distance` is its torso centre x. Torso centre starts at x = 0.
- Horse is about 2.4 m long and about 1.6 m at the shoulder.
- Lane centres: horse `i` of `n` sits at z = `(i - (n - 1) / 2) * 4`. No wall between lanes. Low rails 1.5 m outside the outermost lane centres. Ground runs from x = -10 to x = 115.
- Legs are named `'FL' | 'FR' | 'BL' | 'BR'`. Actions are `'lift' | 'stomp'`. Both lists live in `src/sim/config.js` as arrays (`LEGS`, `ACTIONS`) and nothing may assume `ACTIONS.length === 2` or exactly two horses.
- Leg control is by taps only. Key auto-repeat is ignored.
- No force or torque may hold or stand the horse up while it is racing. No scripted falls. Stability comes only from: low ballast, stiff joint motors, body angular damping, legs settling back under the body, joint targets reacting to lean, hoof friction. The only righting assist is the get-up move.
- Forward motion comes from leg joints pushing on the ground. No impulse or velocity is applied to the torso on stomp.
- A clean careful run of 100 m takes about 500 taps (400 to 650 accepted).
- Physics runs at a fixed step of 1/60 s. All tuning numbers live in `src/sim/config.js`.
- Final deliverable `dist/index.html` makes zero network requests at play time.
- Keys (by `KeyboardEvent.code`):

  | Leg | P1 lift / stomp | P2 lift / stomp |
  |-----|-----------------|-----------------|
  | FL | KeyQ / KeyW | KeyU / KeyI |
  | FR | KeyE / KeyR | KeyO / KeyP |
  | BL | KeyA / KeyS | KeyJ / KeyK |
  | BR | KeyD / KeyF | KeyL / Semicolon |

  Get up: P1 `Space`, P2 `Enter`. Restart: `Escape`.

## Review Focus

1. **Holding a key down** (OS auto-repeat fires dozens of keydowns): must count as one tap. Test in Task 5.
2. **Game keys that the browser also uses** (Space scrolls, Enter activates, `;`/`'` open Firefox quick find) and **non-QWERTY layouts**: page must not scroll or lose input; mapping uses `event.code`. Test in Task 5.
3. **Tab hidden or a long frame** (dt of several seconds on return): the simulation must not explode or fast-forward; at most 5 physics steps per frame. Test in Task 6.
4. **A horse launched off the track, under the ground, or into NaN** by a physics blow-up: it is put back standing at its last good x (never further forward), so no one is stuck. Test in Task 4.
5. **Escape pressed at an awkward moment** (during countdown, mid get-up, after one horse finished): a clean new race with the same number of bodies in the world as a fresh one. Test in Task 4.

---

## File Structure

| File | Responsibility |
|------|----------------|
| `package.json`, `vitest.config.js`, `playwright.config.js`, `.gitignore` | tooling |
| `build.mjs` | esbuild bundle of `src/main.js`, inlined into `src/index.template.html`, written to `dist/index.html` |
| `src/sim/config.js` | `LEGS`, `ACTIONS`, track dimensions, every tuning constant |
| `src/sim/horse.js` | one ragdoll horse: bodies, joints, leg controller, fall detection, get-up |
| `src/sim/race.js` | world, ground, rails, horses, countdown, finish, winner, reset, events |
| `src/input/keyboard.js` | key codes to race calls |
| `src/render/scene.js` | three.js scene, track, horse meshes synced from sim state |
| `src/render/camera.js` | shared side camera that frames all horses |
| `src/ui/hud.js` | DOM overlay: distances, timer, progress bar, key guide, prompts, banners |
| `src/audio.js` | WebAudio blips driven by race events |
| `src/main.js` | boot, fixed-step loop, wiring |
| `tests/helpers/gait.js` | scripted tap sequences and a seeded random generator for tests |
| `tests/sim/*.test.js`, `tests/input/keyboard.test.js`, `tests/e2e/smoke.spec.js` | tests |

---

### Task 1: Project scaffold and a horse that stands

**Files:**
- Create: `package.json`, `vitest.config.js`, `.gitignore`, `src/sim/config.js`, `src/sim/horse.js`, `src/sim/race.js`
- Test: `tests/sim/stand.test.js`

**Interfaces:**
- Produces:
  - `config.js`: `export const LEGS = ['FL','FR','BL','BR']`, `ACTIONS = ['lift','stomp']`, `DT = 1/60`, `TRACK = { length: 100, laneWidth: 4, startX: -10, endX: 115, railOffset: 1.5 }`, `HORSE = { ...tuning }`.
  - `race.js`: `export async function createRace({ horseCount = 2 } = {}) -> Race`. It imports and initialises `@dimforge/rapier3d-compat` itself.
  - `Race`: `step()` advances exactly one `DT`; `horses: Horse[]`; `world` (Rapier world, for tests).
  - `Horse` (read-only state): `index`, `distance` (number), `lateral` (torso z), `upDot` (torso up axis dotted with world up, 1 = upright), `parts: Array<{ name: string, size: [x,y,z], position: [x,y,z], quaternion: [x,y,z,w] }>` covering torso, neck, head and upper and lower segment of each leg (`'FL_upper'`, `'FL_lower'`, ...). `parts` is the only thing the renderer reads.
- In this task `createRace` starts with the race already running (no countdown yet; Task 4 adds phases).

- [ ] **Step 1: Init**

`git init` in `/home/user/horse-race`. `package.json` with `"type": "module"`, deps `three`, `@dimforge/rapier3d-compat`, dev deps `esbuild`, `vitest`. Scripts: `"test": "vitest run"`, `"build": "node build.mjs"`, `"e2e": "playwright test --trace off"`. `.gitignore`: `node_modules`, `dist`, `test-results`.

- [ ] **Step 2: Write the failing test** `tests/sim/stand.test.js`

```js
import { createRace } from '../../src/sim/race.js';
import { DT } from '../../src/sim/config.js';

test('untouched horses are still standing after 30 s', async () => {
  const race = await createRace();
  for (let i = 0; i < 30 / DT; i++) race.step();
  for (const h of race.horses) {
    expect(h.upDot).toBeGreaterThan(0.95);
    expect(Math.abs(h.distance)).toBeLessThan(0.2);
    expect(h.parts.find(p => p.name === 'torso').position[1]).toBeGreaterThan(1.0);
  }
});

test('horses start side by side in their lanes', async () => {
  const race = await createRace();
  expect(race.horses.map(h => h.lateral)).toEqual([-2, 2]);
  const three = await createRace({ horseCount: 3 });
  expect(three.horses.map(h => h.lateral)).toEqual([-4, 0, 4]);
});

test('parts list covers body and all leg segments', async () => {
  const race = await createRace();
  const names = race.horses[0].parts.map(p => p.name);
  for (const n of ['torso','neck','head','FL_upper','FL_lower','FR_upper','FR_lower','BL_upper','BL_lower','BR_upper','BR_lower'])
    expect(names).toContain(n);
});
```

- [ ] **Step 3: Run** `npx vitest run tests/sim/stand.test.js`. Expected: FAIL, cannot find `race.js`.

- [ ] **Step 4: Implement**

`race.js`: world with gravity `-9.81`, fixed ground cuboid, rails, `horseCount` horses. `horse.js`: `export function createHorse(RAPIER, world, { index, z }) -> Horse`. Dynamic torso cuboid, neck and head fixed to it, each leg an upper and lower segment with a revolute hip (axis Z) and revolute knee (axis Z), both with position motors holding the "down" pose. Collision groups so a horse's own parts do not collide with each other but do collide with the ground, rails and other horses. Stability by the allowed means only (see Global Constraints).

- [ ] **Step 5: Run** the test again. Expected: PASS.

- [ ] **Step 6: Commit** `feat: physics world with standing ragdoll horses`

---

### Task 2: Leg commands and walking

**Files:**
- Modify: `src/sim/horse.js`, `src/sim/race.js`, `src/sim/config.js`
- Create: `tests/helpers/gait.js`
- Test: `tests/sim/walk.test.js`

**Interfaces:**
- Consumes: `createRace`, `Race.step`, `Horse` from Task 1.
- Produces:
  - `Race.command(horseIndex: number, leg: Leg, action: Action): void`. Unknown leg or action is ignored.
  - `Horse.legState: Record<Leg, 'down' | 'lifted'>`.
  - `Horse.taps: number` (count of accepted commands, for tests and tuning).
  - `tests/helpers/gait.js`: `export function carefulWalk(race, horseIndex, { until, maxSeconds }) -> { taps, seconds, fell }` which loops legs in the order BL, FL, BR, FR, sending `lift`, stepping 0.15 s, sending `stomp`, stepping 0.15 s, until `distance >= until`; `fell` is true if `upDot < 0.5` at any step. `export function mulberry32(seed) -> () => number`.

Behaviour: `lift` sets the leg's hip and knee motor targets to a raised, forward-swung pose and `legState` to `'lifted'`. `stomp` on a lifted leg drives the leg down and backward hard, then lets it settle to the down pose, and sets `legState` to `'down'`. `stomp` on a leg that is already down changes nothing.

- [ ] **Step 1: Write the failing tests** `tests/sim/walk.test.js`

```js
test('lift raises the hoof and marks the leg lifted', ...)
// after command(0,'FL','lift') and 0.3 s: legState.FL === 'lifted',
// FL_lower position y is at least 0.15 higher than before.

test('stomp without lift does not move the horse', ...)
// 20 x (command(0,'FL','stomp'); step 0.1 s): |distance| < 0.05, legState.FL === 'down'.

test('one full careful cycle moves the horse forward 1.0 to 2.2 m', ...)
// 8 taps via carefulWalk pattern; distance between 1.0 and 2.2; upDot > 0.9.

test('careful walking covers 100 m in 400 to 650 taps without falling', ...)
// const r = carefulWalk(race, 0, { until: 100, maxSeconds: 400 });
// r.fell === false; r.taps between 400 and 650; |lateral - (-2)| < 1.5 at the end.

test('mashing random leg keys makes the horse fall within 10 s', ...)
// for seeds 1..5: every 0.05 s send a random leg and random action;
// minimum upDot over 10 s is < 0.5 for at least 4 of the 5 seeds.

test('commands to one horse do not move the other', ...)
// walk horse 0 for 5 m; horse 1 |distance| < 0.2.
```

Write each as real vitest code with exactly those numbers.

- [ ] **Step 2: Run** `npx vitest run tests/sim/walk.test.js`. Expected: FAIL, `race.command is not a function`.

- [ ] **Step 3: Implement `command` and the leg controller.** Then tune `HORSE` values in `config.js` until all six tests and Task 1's tests pass together. If the 100 m test cannot be met without breaking a Global Constraint, stop and report rather than adding a forbidden assist.

- [ ] **Step 4: Run** `npx vitest run`. Expected: all PASS.

- [ ] **Step 5: Commit** `feat: lift and stomp leg control with tuned walking`

---

### Task 3: Falling and getting back up

**Files:**
- Modify: `src/sim/horse.js`, `src/sim/race.js`, `src/sim/config.js`
- Test: `tests/sim/getup.test.js`

**Interfaces:**
- Consumes: Task 2.
- Produces:
  - `Horse.fallen: boolean` — true once the horse has been down (not upright and not recovering) continuously for `HORSE.fallenDelay = 1.0` s.
  - `Horse.getUpMeter: number` in 0..1.
  - `Horse.gettingUp: boolean` — true during the righting move.
  - `Race.getUpTap(horseIndex: number): void` — ignored unless `fallen`. Each tap adds `1 / 15` to the meter and gives the legs a visible kick. The meter drains at `0.15` per second. At 1 the righting move runs for about 1 s: the torso is lifted and rotated upright at its current x and z, legs return to the down pose, then `fallen` is false, meter is 0, all `legState` are `'down'`.
  - `Horse.debugTopple(): void` — test hook that flips the horse onto its back in place.
- Leg commands are ignored while `gettingUp`.

- [ ] **Step 1: Write the failing tests** `tests/sim/getup.test.js`

```js
test('a toppled horse reports fallen after about 1 s', ...)
// debugTopple; step 0.5 s -> fallen false; step to 2.5 s -> fallen true.

test('getUpTap does nothing to a standing horse', ...)
// 30 taps; getUpMeter === 0; upDot > 0.95.

test('15 taps at 5 per second stand the horse up where it fell', ...)
// walk to 5 m, record x; debugTopple; wait until fallen; tap every 0.2 s;
// within 6 s: fallen false, upDot > 0.9, distance <= x + 0.3, distance >= x - 1.5,
// all legState 'down'. Then step 10 s untouched: upDot still > 0.9.

test('meter drains if the player stops mashing', ...)
// 7 taps quickly, then step 5 s: getUpMeter === 0, fallen still true.

test('get-up works from every resting pose', ...)
// for each of: on back, on left side, on right side, nose down (set via rotations
// passed to debugTopple({ roll, pitch })): mash -> standing within 6 s.

test('a horse can walk again after getting up', ...)
// after get-up, carefulWalk another 3 m: fell === false.
```

`debugTopple` therefore takes optional `{ roll, pitch }` in radians, default `{ roll: Math.PI, pitch: 0 }`.

- [ ] **Step 2: Run** `npx vitest run tests/sim/getup.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement** fall detection and the get-up move.
- [ ] **Step 4: Run** `npx vitest run`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat: fall detection and mash-to-get-up`

---

### Task 4: Race rules

**Files:**
- Modify: `src/sim/race.js`, `src/sim/horse.js`
- Test: `tests/sim/race.test.js`

**Interfaces:**
- Consumes: Tasks 1 to 3.
- Produces:
  - `createRace({ horseCount = 2, countdown = 3 } = {})`. Earlier tests pass `countdown: 0` (update them) to start running at once.
  - `Race.phase: 'countdown' | 'running' | 'finished'`; `Race.countdownLeft: number` (seconds, 3 down to 0); `Race.time: number` (seconds since GO, stops when the last horse finishes).
  - `Horse.finishTime: number | null`; `Race.winner: number | null` (index of first horse with `distance >= 100`); `phase` becomes `'finished'` when every horse has a `finishTime`.
  - `Race.reset(): void` — back to a fresh countdown with fresh horses.
  - `Race.drainEvents(): Array<{ type: 'go' | 'lift' | 'stomp' | 'fall' | 'getup' | 'finish', horse?: number }>` — returns and clears events since the last call.
  - `Horse.debugTeleport(x: number): void` — test hook, moves the standing horse to x.
- `command` and `getUpTap` are ignored during `'countdown'` and for a horse that has a `finishTime`. Horses that have finished keep simulating.
- Out-of-world recovery: if any horse part is NaN, below y = -5, above y = 30, or outside the ground in x, that horse is rebuilt standing at its last good `distance` (clamped to 0..100, never greater than before) in its own lane.

- [ ] **Step 1: Write the failing tests** `tests/sim/race.test.js`

```js
test('commands are ignored during the 3 s countdown, then accepted', ...)
// phase 'countdown'; command lift -> legState.FL 'down'; step 3.1 s ->
// phase 'running', events include {type:'go'}; command lift -> 'lifted'.

test('time starts at GO', ...)
// after 3 s countdown + 2 s: time between 1.9 and 2.1.

test('first horse over 100 m wins; race finishes when both are over', ...)
// countdown 0; horses[1].debugTeleport(99.5); carefulWalk horse 1 until 100 ->
// winner === 1, finishTime not null, phase 'running';
// horses[0].debugTeleport(99.5); walk -> phase 'finished'; time stops increasing.

test('a horse can finish upside down', ...)
// debugTeleport(99.9), debugTopple, then apply a forward linear velocity via
// race.world to slide the torso past 100 -> finishTime not null.

test('winner does not change after the second horse finishes', ...)

test('reset gives a clean race', ...)
// record world.bodies.len() on a fresh race; play 5 s, topple one, start get-up;
// reset() mid get-up -> phase 'countdown', countdownLeft === 3, all distances ~0,
// fallen false, winner null, world.bodies.len() equals the fresh count.
// Also reset during countdown and reset after 'finished'.

test('a horse thrown out of the world is put back standing, not ahead', ...)
// walk to 10 m; set torso translation to y = -50 via world; step 1 s ->
// upDot > 0.9, distance between 8 and 10.3. Same with translation x = NaN.

test('horses can bump each other', ...)
// set horse 0 torso lateral velocity toward horse 1; within 3 s horse 1 lateral changes by > 0.1.

test('rails keep horses on the track', ...)
// push horse 0 outward at 5 m/s; after 3 s its lateral > -2 - 1.5 - 1.0.

test('three horses race', ...)
// horseCount 3, countdown 0; step 5 s; no throw; 3 horses standing.
```

- [ ] **Step 2: Run** `npx vitest run tests/sim/race.test.js`. Expected: FAIL.
- [ ] **Step 3: Implement.** Update Task 1 to 3 tests to pass `countdown: 0`.
- [ ] **Step 4: Run** `npx vitest run`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat: countdown, finish, winner, reset and recovery`

---

### Task 5: Keyboard input

**Files:**
- Create: `src/input/keyboard.js`
- Test: `tests/input/keyboard.test.js`

**Interfaces:**
- Consumes: `Race.command`, `Race.getUpTap`, `Race.reset`.
- Produces:
  - `export const KEYMAP: Record<string, { horse: number, leg: Leg, action: Action }>` with exactly the 16 codes in Global Constraints.
  - `export const GETUP_KEYS = { Space: 0, Enter: 1 }`, `export const RESTART_KEY = 'Escape'`.
  - `export function attachKeyboard(target: EventTarget, race, { onTap } = {}) -> () => void` (returns a detach function). `onTap(code)` is called for every accepted game key, for the HUD.

- [ ] **Step 1: Write the failing tests** `tests/input/keyboard.test.js` using a plain `EventTarget`, fake events `{ type: 'keydown', code, repeat, preventDefault: vi.fn() }` and a fake race with `vi.fn()` methods.

```js
test('each of the 16 leg keys sends the right command', ...)   // table-driven over the Global Constraints table
test('Space and Enter send getUpTap(0) and getUpTap(1)', ...)
test('Escape calls reset once', ...)
test('auto-repeat keydowns are ignored', ...)                  // repeat: true -> no call
test('game keys call preventDefault, other keys do not', ...)  // KeyQ, Space, Enter, Semicolon yes; KeyZ, F5 no
test('two different keys in the same tick both register', ...) // KeyQ then KeyU -> 2 commands
test('keys with ctrl, meta or alt held are left alone', ...)   // no command, no preventDefault
test('detach stops further commands', ...)
```

- [ ] **Step 2: Run** `npx vitest run tests/input`. Expected: FAIL.
- [ ] **Step 3: Implement** `keyboard.js`.
- [ ] **Step 4: Run** `npx vitest run`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat: keyboard mapping for two players`

---

### Task 6: The playable page

**Files:**
- Create: `build.mjs`, `playwright.config.js`, `src/index.template.html`, `src/main.js`, `src/render/scene.js`, `src/render/camera.js`, `src/ui/hud.js`
- Test: `tests/e2e/smoke.spec.js`

**Interfaces:**
- Consumes: everything above. The renderer reads only `Horse.parts`; the HUD reads only public `Race` and `Horse` state and `KEYMAP`.
- Produces:
  - `scene.js`: `export function createScene(canvas, race) -> { sync(), render(camera), resize(w, h), rebuild(race) }`. One box mesh per part. Horse 0 is chestnut brown (`#b5651d`), horse 1 is blue-grey (`#4a6fa5`), further horses get distinct hues. Track with lane lines, a start line, a chequered finish line at x = 100, distance markers every 10 m, rails, sky, a sun with shadows.
  - `camera.js`: `export function createCamera() -> { camera, update(horses, dt) }`. Side-on from -Z, slightly above, looks at the midpoint of the horses' x, pulls back so all horses stay in frame with margin, smoothed.
  - `hud.js`: `export function createHud(root, race) -> { update(), flashKey(code) }`. Shows per player: name, colour swatch, distance in metres to one decimal (clamped 0 to 100), finish time; a shared timer `m:ss.s`; a 100 m progress bar with one marker per horse; a key guide per player laid out like the keyboard, each leg labelled, keys flash on tap and show lifted or down; countdown `3 2 1 GO!`; per player `MASH SPACE TO GET UP!` / `MASH ENTER TO GET UP!` with the meter when `fallen`; winner banner `PLAYER N WINS!`, both times, `Press Esc to race again`.
  - `main.js`: `await createRace()`, `attachKeyboard(window, race, { onTap: hud.flashKey })`, a `requestAnimationFrame` loop with a time accumulator stepping `race.step()` at `DT`, at most 5 steps per frame (extra time is dropped), then `scene.sync()`, `camera.update`, `hud.update`, render. Exposes `window.__race = race` and `window.__advance = (seconds) => number` (the number of physics steps the loop would run for one frame of that length) for the smoke test. Handles window resize.
  - `build.mjs`: esbuild bundles `src/main.js` (format `iife`, minified) and writes `dist/index.html` with the script and all CSS inline. No `<script src>`, `<link href>` or remote URL in the output.

- [ ] **Step 1: Write the failing test** `tests/e2e/smoke.spec.js`. `playwright.config.js` uses `testDir: 'tests/e2e'` and opens `file://` + absolute path of `dist/index.html`.

```js
test('loads from a file with no errors and no network', ...)
// collect console errors and page.on('request') for non-file URLs; goto;
// wait for window.__race; expect zero errors, zero non-file requests,
// a visible canvas, text 'PLAYER 1' and 'PLAYER 2'.

test('keys are ignored before GO and work after', ...)
// press KeyQ during countdown -> __race.horses[0].legState.FL 'down';
// wait for phase 'running'; press KeyQ -> 'lifted'; press KeyW -> 'down'.

test('both players can press at the same moment', ...)
// keyboard.down('KeyQ'); keyboard.down('KeyU') before releasing either ->
// horses[0].legState.FL and horses[1].legState.FL both 'lifted'.

test('holding a key is one tap', ...)
// keyboard.down('KeyA') held 1 s -> horses[0].taps === 1.

test('Space does not scroll the page', ...)          // window.scrollY === 0 after presses

test('get-up prompt appears and mashing stands the horse', ...)
// evaluate horses[0].debugTopple(); expect text 'MASH SPACE TO GET UP!';
// press Space 20 times 150 ms apart; expect horses[0].fallen false and prompt gone.

test('finish shows the winner and Esc restarts', ...)
// evaluate horses[1].debugTeleport(100.5) then horses[0].debugTeleport(100.5);
// expect 'PLAYER 2 WINS!' and 'Press Esc to race again';
// press Escape -> phase 'countdown', banner gone.

test('a long frame does not fast-forward the game', ...)
// page.evaluate(() => window.__advance(10)) <= 5.

test('canvas follows window resize', ...)
// setViewportSize 800x500 -> canvas client size matches.
```

- [ ] **Step 2: Run** `npm run build && npm run e2e`. Expected: FAIL, no `build.mjs`.
- [ ] **Step 3: Implement** build, scene, camera, HUD and main loop.
- [ ] **Step 4: Run** `npx vitest run && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 5: Look at it.** Take a Playwright screenshot at `deviceScaleFactor: 1` at the start line, mid-race with one horse fallen, and on the winner banner. Fix anything unreadable, overlapping or off-screen.
- [ ] **Step 6: Commit** `feat: playable single-page 3D race`

---

### Task 7: Sound

**Files:**
- Create: `src/audio.js`
- Modify: `src/main.js`
- Test: `tests/e2e/smoke.spec.js` (one added test)

**Interfaces:**
- Consumes: `Race.drainEvents()`.
- Produces: `export function createAudio() -> { handle(events) }`. WebAudio oscillators and noise only, no audio files. Sounds: short thud on `stomp`, soft tick on `lift`, low thump on `fall`, rising blip on `getup`, beeps for countdown and `go`, a short fanfare on `finish`. The `AudioContext` is created on the first keydown. If WebAudio is missing or creation throws, `handle` is a no-op.

- [ ] **Step 1: Add the failing test**

```js
test('game runs with audio unavailable', ...)
// addInitScript deleting window.AudioContext and webkitAudioContext; load;
// press keys through GO; zero console errors.
```

- [ ] **Step 2: Run** `npm run build && npm run e2e`. Expected: the new test fails once `main.js` imports a missing `audio.js`.
- [ ] **Step 3: Implement** `audio.js` and call `audio.handle(race.drainEvents())` once per frame in `main.js`.
- [ ] **Step 4: Run** `npx vitest run && npm run build && npm run e2e`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat: generated sound effects`

---

## Done When

- `npx vitest run` and `npm run e2e` pass.
- `dist/index.html` opened from disk plays a full two-player race with no network.
- Every line under "How we know it is done" in the spec is met, apart from the last one, which belongs to the requester.
