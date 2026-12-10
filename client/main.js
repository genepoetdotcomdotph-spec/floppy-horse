// The whole website: menu, lobby, race, results and leaderboard, over one 3D racecourse.
import { createRace, laneZ } from './sim/race.js';
import { DT } from './sim/config.js';
import { createScene } from './render/scene.js';
import { createCamera } from './render/camera.js';
import { createAudio } from './audio.js';
import { createGame } from './game.js';
import { createNet } from './net.js';
import { attachTypingKeys } from './input/typing-keys.js';
import { createTypingPanel } from './ui/typing-panel.js';
import { createRaceHud } from './ui/race-hud.js';
import { menuScreen, friendsScreen, practiceScreen, joinScreen, messageScreen } from './ui/menu.js';
import { lobbyScreen } from './ui/lobby.js';
import { resultsScreen } from './ui/results.js';
import { leaderboardScreen } from './ui/leaderboard.js';
import { h, saveBest, setNick, getNick } from './ui/dom.js';
import { stableScreen, getStyle, setStyle, randomStyle } from './ui/stable.js';
import { pickText } from '../shared/texts.js';
import { createBot, BOT_NAMES } from '../shared/bots.js';
import { checkNickname } from '../shared/names.js';
import { MSG, COUNTDOWN_MS } from '../shared/protocol.js';
import { GAS, gasCall } from './platform.js';
import { P2P, P2P_LOST_MS, createHost, peerSocketClass, newCode, raceLink, codeFromHash } from './p2p.js';

const MAX_STEPS_PER_FRAME = 15;   // physics keeps real time down to ~4 frames a second; a hidden tab never fast-forwards
const MSGS = {
  ended: 'This race has ended — start a new one',
  racing: "Race in progress — you'll join the next round",
  lost: P2P ? 'The race connection was lost' : 'Connection lost — back to menu',
  unreachable: P2P ? "Can't reach that race" : "Can't reach the game server — try Practice",
  phone: 'Please play on a computer with a keyboard',
};

const ui = document.getElementById('ui');
const S = {
  screen: 'loading', race: null, game: null, mode: null, phase: null, goAt: null, text: null,
  difficulty: null, room: null, roundKey: null, meId: null, net: null, welcomed: null, name: null,
  practice: null, quickSince: 0, quickCode: null, lastCount: null, resultsShown: false,
};
window.__app = S;

function show(name, el) {
  S.screen = name;
  ui.replaceChildren(...(el ? [el] : []));
  ui.classList.toggle('empty', !el);
  document.body.dataset.screen = name;
}
// On Apps Script the page lives inside Google's frame, so the address bar is never changed there.
let gasPath = '/';
// The GitHub Pages copy keeps a friend race in the address as #race-CODE (GitHub can't serve /race/CODE).
if (P2P && codeFromHash()) gasPath = `/race/${codeFromHash()}`;
function syncHash(path) {
  if (!P2P) return;
  const code = path.match(/^\/race\/([A-Za-z0-9]{1,8})\/?$/)?.[1];
  const want = code ? `#race-${code}` : '';
  if (location.hash !== want) history.replaceState(null, '', want || location.pathname + location.search);
}
const currentPath = () => (GAS ? gasPath : location.pathname);
function go(path, replace = false) {
  if (GAS) { gasPath = path; syncHash(path); return; }
  if (location.pathname !== path) history[replace ? 'replaceState' : 'pushState'](null, '', path);
}
const isPhone = () => matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;

async function boot() {
  if (isPhone()) {
    document.getElementById('loading').classList.add('gone');
    show('phone', messageScreen({ emoji: '⌨️', title: MSGS.phone, text: 'Floppy Horse Race is a typing game — it needs a real keyboard.', buttons: [] }));
    return;
  }
  const canvas = document.getElementById('game');
  const scene = createScene(canvas, { lanes: 4 });
  const cam = createCamera();
  const audio = createAudio();
  S.audio = audio;   // for tests
  const hud = createRaceHud(document.getElementById('hud'));
  const panel = createTypingPanel(document.getElementById('hud'));
  hud.show(false);
  const resize = () => { const w = innerWidth, hh = innerHeight; scene.resize(w, hh); cam.resize(w, hh); };
  addEventListener('resize', resize); resize();

  // ---------- the 3D course ----------
  async function useRace({ locals, remotes = [], lanes }) {
    // locals: [{ id, name, color, lane (display) , me }] simulated here; remotes: drawn from poses
    const race = await createRace({ horseCount: locals.length, laneOf: (i) => locals[i].lane, lanes });
    S.race = race;
    const ownZ = laneZ(locals[0].lane, lanes);
    const template = race.horses[0].parts;
    const rel = template.map(p => ({ ...p, position: [p.position[0], p.position[1], p.position[2] - ownZ] }));
    scene.setLanes(lanes);
    scene.setHorses([
      ...locals.map((l, i) => ({ key: l.id, color: l.color, name: l.name, me: l.me, style: l.style, parts: () => S.race === race ? race.horses[i].partsAt(blend) : null })),
      ...remotes.map(r => ({ key: r.id, color: r.color, name: r.name, style: r.style, offsetZ: laneZ(r.lane, lanes),
        parts: () => S.game?.remote.get(r.id)?.sample(performance.now()) ?? rel })),
    ], template);
    cam.snap();
    return { race, ownZ };
  }
  // a proxy so the game always talks to the current body, even if the safety net rebuilt it
  const horseOf = (race, i) => ({
    setLead: (x) => race.horses[i].setLead(x), step: () => race.horses[i].step(),
    flop: () => race.horses[i].flop(), rise: (ms) => race.horses[i].rise(ms),
    get parts() { return race.horses[i].parts; }, get fallen() { return race.horses[i].fallen; }, get gettingUp() { return race.horses[i].gettingUp; },
  });

  // display lanes: you are always lane 0, nearest the camera; everyone else fills in after you
  function layout(players, meId) {
    const me = players.find(p => p.id === meId);
    const others = players.filter(p => p.id !== meId).sort((a, b) => a.lane - b.lane);
    return [me, ...others].map((p, i) => ({ ...p, color: p.lane, display: i, me: p.id === meId }));
  }

  const idleStyles = [null, ...Array.from({ length: 3 }, () => randomStyle())];
  async function menuBackdrop(style = getStyle()) {
    S.mode = null; S.game = null; S.phase = null;
    hud.show(false); panel.hide();
    await useRace({ lanes: 4, locals: [0, 1, 2, 3].map(i => ({ id: `idle${i}`, name: '', color: i, lane: i, style: i === 0 ? style : idleStyles[i] })) });
  }

  // ---------- a race (solo or online) ----------
  async function setupRound({ players, meId, difficulty, mode }) {
    const lanes = Math.max(1, players.length);
    const order = layout(players, meId);
    const locals = order.filter(p => p.me || p.bot);
    const remotes = order.filter(p => !p.me && !p.bot);
    const { race, ownZ } = await useRace({ lanes, locals: locals.map(p => ({ id: p.id, name: p.name, color: p.color, lane: p.display, me: p.me, style: p.me ? getStyle() : p.style })),
      remotes: remotes.map(p => ({ id: p.id, name: p.name, color: p.color, lane: p.display, style: p.style })) });
    Object.assign(S, { mode, difficulty, phase: 'countdown', game: null, text: null, resultsShown: false, lastCount: null });
    S.round = { race, ownZ, order, locals, players, meId };
    hud.setRacers(order.map(p => ({ id: p.id, name: p.name, lane: p.lane, me: p.me })));
    hud.update(order.map(p => ({ id: p.id, distance: 0 })));
    hud.status('');
    hud.show(true);
    panel.hide();
    show('race', null);
    document.activeElement?.blur?.();
  }

  function startGo(text, bots = []) {
    const { race, ownZ, order, locals, meId } = S.round;
    const horses = {};
    locals.forEach((p, i) => { horses[p.id] = horseOf(race, i); });
    const me = order.find(p => p.me);
    const goAt = S.goAt;
    S.text = text;
    S.game = createGame({
      text, me: { id: meId, name: me.name, lane: me.lane },
      racers: order.map(p => ({ id: p.id, name: p.name, lane: p.lane, bot: !!p.bot })),
      horses, bots, net: S.mode === 'online' ? S.net : null, ownZ,
      clock: () => performance.now() - goAt,
      onEvent: (e) => { audio.play(e); if (e === 'typo') scene.puff(meId); },
    });
    S.phase = 'running';
    if (S.lastCount !== 0) { S.lastCount = 0; hud.countdown(0); audio.play('go'); }
    panel.show(text);
    document.activeElement?.blur?.();
  }

  // ---------- solo practice ----------
  async function startPractice(opts) {
    S.practice = opts;
    const meId = 'me';
    const players = [{ id: meId, name: opts.name, lane: 0, bot: false },
      ...Array.from({ length: opts.bots }, (_, i) => ({ id: `bot${i}`, name: '', lane: i + 1, bot: true }))];
    const text = pickText(opts.difficulty);
    const names = [...BOT_NAMES].sort(() => Math.random() - 0.5);
    const brains = players.filter(p => p.bot).map((p, i) => { const brain = createBot(text, { startAt: 0, name: names[i] }); p.name = brain.name; p.style = randomStyle(); return { id: p.id, lane: p.lane, brain }; });
    await setupRound({ players, meId, difficulty: opts.difficulty, mode: 'solo' });
    S.goAt = performance.now() + COUNTDOWN_MS;
    S.soloPending = { text, brains };
  }

  function showResults(rows, { online }) {
    if (S.resultsShown) return;
    S.resultsShown = true;
    const mine = rows.find(r => r.id === S.round.meId);
    const pb = mine && !mine.dnf ? saveBest(S.difficulty, mine.wpm, mine.accuracy) : null;
    S.phase = 'results';
    panel.hide(); hud.show(false);
    const room = S.room;
    let again = { label: 'Race again', can: true };
    if (online && room?.kind === 'friend' && room.hostId !== S.meId) again = { label: 'Waiting for the host…', can: false };
    if (online && room?.waiting) again = { label: 'Waiting for the next round…', can: false };
    const note = GAS ? (online ? 'Friend races are just for fun — finished Practice races go on the leaderboard.' : submitGas(mine)) : undefined;
    show('results', resultsScreen({
      rows, meId: S.round.meId, difficulty: S.difficulty, pb, online, note, againLabel: again.label, canAgain: again.can,
      onAgain: () => {
        if (!online) return startPractice(S.practice);
        if (room.kind === 'quick') { S.quickSince = performance.now(); S.net.send({ type: MSG.QUICK }); return; }
        S.net.send({ type: MSG.AGAIN });
      },
      onMenu: () => toMenu(),
    }));
    if (pb?.isNew) confetti();
  }

  // Apps Script: a finished practice race goes on the Google Sheet leaderboard. Returns the line shown under the results.
  function submitGas(mine) {
    const line = h('span', {}, '');
    const name = S.practice?.name;
    if (!mine || mine.dnf) { line.textContent = 'Finish the race to get on the leaderboard.'; return line; }
    if (!name || name === 'You') { line.textContent = 'Pick a nickname on the menu to get on the leaderboard.'; return line; }
    line.textContent = 'Saving to the leaderboard…';
    gasCall('submitScore', {
      name, difficulty: S.difficulty, wpm: mine.wpm, accuracy: mine.accuracy, flops: mine.flops,
      chars: S.game?.text?.length ?? 0, charTimes: S.game?.typing?.charTimes ?? [],
    }).then(
      (r) => { line.textContent = r?.ok ? '🏆 Saved to the leaderboard!' : `Not saved: ${r?.reason ?? 'refused'}`; },
      () => { line.textContent = "Couldn't reach the leaderboard right now."; },
    );
    return line;
  }

  // ---------- online ----------
  function message(key, extra = {}) {
    hud.show(false); panel.hide();
    S.phase = null; S.game = null;
    if (P2P && key === 'unreachable' && !extra.text) extra = { ...extra, text: 'The host may have closed the race, or this network blocks direct connections. Ask the host for a new link, or try Practice.' };
    if (P2P && key === 'lost' && !extra.text) extra = { ...extra, text: 'The host may have left or lost their internet. Ask them for a new link.' };
    const buttons = key === 'unreachable'
      ? [{ label: 'Back to menu', onClick: () => toMenu() }, { label: 'Try Practice', primary: true, onClick: () => { go('/practice'); route(); } }]
      : [{ label: key === 'ended' ? 'Start a new race' : 'Back to menu', primary: true, onClick: () => toMenu() }];
    show(`msg-${key}`, messageScreen({ emoji: extra.emoji ?? '🐴', title: extra.title ?? MSGS[key], text: extra.text, buttons }));
  }

  function connect(name) {
    const key = P2P ? `${S.p2p?.code}:${S.p2p?.host ? 'host' : 'join'}` : 'ws';
    if (S.net && !S.net.lost && S.welcomed && S.name === name && S.netKey === key) return S.welcomed;
    S.net?.close();
    let net;
    if (P2P) {
      // host: a loop back into the room this tab runs; friend: a direct line to the host's browser
      net = createNet(S.p2p.code, { WebSocketImpl: S.p2p.host ? S.p2p.host.Socket : peerSocketClass(), lostMs: P2P_LOST_MS });
    } else {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      net = createNet(`${proto}//${location.host}/ws`);
    }
    S.netKey = key;
    S.net = net; S.name = name;
    let welcomed = false;
    S.welcomed = new Promise((ok, fail) => {
      net.on(MSG.WELCOME, (m) => { welcomed = true; S.meId = m.id; ok(m); });
      net.on(MSG.ERROR, (m) => { if (!welcomed && m.reason === 'bad-name') fail(new Error('bad-name')); });
      net.onLost(() => {
        if (S.net !== net) return;
        S.net = null; S.welcomed = null;
        if (!welcomed) { fail(new Error('unreachable')); return; }
        if (S.mode === 'online' || S.screen === 'lobby' || S.screen.startsWith('race') || S.room) { S.room = null; message('lost'); }
      });
    });
    S.welcomed.catch(() => {});
    net.on(MSG.ROOM, onRoom);
    // a countdown always means a new round for us (a waiting player is moved into it just before)
    net.on(MSG.COUNTDOWN, (m) => { S.goAt = performance.now() + m.goIn; });
    net.on(MSG.GO, (m) => {
      if (!(S.round && S.mode === 'online' && S.phase === 'countdown')) return;
      S.goAt = Math.min(S.goAt ?? Infinity, performance.now());   // GO can't be later than when we hear it
      startGo(m.text);
    });
    net.on(MSG.PROGRESS, (m) => S.game?.onServerProgress(m));
    net.on(MSG.POSE, (m) => S.game?.onPose(m, performance.now()));
    net.on(MSG.RESULTS, (m) => { if (S.round && S.mode === 'online' && !S.room?.waiting) showResults(m.rows, { online: true }); });
    net.on(MSG.ERROR, (m) => {
      if (m.reason === 'no-room') { S.room = null; message('ended', { emoji: '🏁' }); }
      else if (m.reason === 'full') message('full', { title: 'This race is full', text: 'Six horses already — ask for a new link, or try a Quick race.' });
      else if (m.reason === 'racing') message('racing', { emoji: '⏳' });
      else if (m.reason === 'busy') message('busy', { emoji: '🐎', title: 'The stables are busy', text: 'Too many races are starting right now — try again in a moment.' });
    });
    net.send({ type: MSG.HELLO, name, style: getStyle() });
    S.welcomed.then(() => setNick(name), () => {});
    return S.welcomed;
  }

  async function online(name, action) {
    show('connecting', messageScreen({ emoji: '🐎', title: 'Saddling up…', buttons: [] }));
    try { await connect(name); } catch (e) {
      if (e.message === 'bad-name') return message('bad-name', { title: 'That nickname is not allowed', text: 'Please pick another one.' });
      return message('unreachable', { emoji: '📡' });
    }
    S.room = null;
    action();
  }

  function onRoom(m) {
    const was = S.room;
    S.room = m;
    if (m.kind === 'friend') go(`/race/${m.code}`, true);
    if (m.kind === 'quick' && S.quickCode !== m.code) { S.quickCode = m.code; S.quickSince = was?.kind === 'quick' ? S.quickSince : performance.now(); }
    const round = `${m.code}`;
    if (m.waiting) {
      if (S.screen !== 'results') show('lobby', lobbyScreen({ room: m, link: P2P ? raceLink(m.code) : location.href, onStart() {}, onLeave: leaveRoom }));
      return;
    }
    if (m.phase === 'lobby') {
      S.mode = null; S.game = null; S.phase = null; hud.show(false); panel.hide();
      show('lobby', lobbyScreen({ room: m, link: P2P ? raceLink(m.code) : `${location.origin}/race/${m.code}`, quickSince: S.quickSince,
        onStart: () => S.net?.send({ type: MSG.START }), onLeave: leaveRoom }));
      return;
    }
    if (m.phase === 'countdown' && S.roundKey !== round + S.goAt) {
      S.roundKey = round + S.goAt;
      const players = m.players.filter(p => !p.left);
      setupRound({ players, meId: m.you, difficulty: m.difficulty, mode: 'online' });
    }
  }

  function leaveRoom() {
    S.net?.send({ type: MSG.LEAVE });
    S.room = null;
    toMenu();
  }

  // peer-to-peer: the host's tab is the race, so leaving it ends the race for everyone
  function stopP2P() {
    if (!P2P || !S.p2p) return;
    const p = S.p2p;
    S.p2p = null;
    if (S.net) { const n = S.net; S.net = null; S.welcomed = null; n.close(); }
    p.host?.destroy();
  }

  function toMenu() {
    if (S.room) { S.net?.send({ type: MSG.LEAVE }); S.room = null; }
    stopP2P();
    go('/');
    route();
  }

  // Start hosting a friend race in this tab, then join it like anyone else.
  async function hostRace(name, difficulty) {
    show('connecting', messageScreen({ emoji: '🐎', title: 'Opening the stables…', buttons: [] }));
    stopP2P();
    for (let tries = 0; tries < 3; tries++) {
      const host = createHost(newCode());
      try { await host.ready; } catch (e) {
        host.destroy();
        if (e.type === 'unavailable-id') continue;   // that code is taken: pick another
        return message('unreachable', { emoji: '📡', title: "Can't open a friend race right now",
          text: 'The free service that connects the players could not be reached. Check your internet, or try Practice.' });
      }
      S.p2p = { code: host.code, host };
      return online(name, () => S.net.send({ type: MSG.CREATE, difficulty }));
    }
    message('unreachable', { emoji: '📡', title: "Can't open a friend race right now", text: 'Please try again in a moment.' });
  }

  async function fetchBoard(difficulty, period) {
    if (GAS) return gasCall('getLeaderboard', difficulty, period);
    const r = await fetch(`/api/leaderboard?difficulty=${difficulty}&period=${period}`);
    if (!r.ok) throw new Error('bad');
    return r.json();
  }

  // ---------- pages ----------
  async function route() {
    const path = currentPath();
    const code = path.match(/^\/race\/([A-Za-z0-9]{1,8})\/?$/)?.[1]?.toUpperCase();
    if (S.mode !== null || S.race === null) await menuBackdrop();
    if (path === '/practice' || path === '/practice/') {
      const nick = checkNickname(getNick());
      show('practice', practiceScreen({ name: nick.ok ? nick.name : 'You', onGo: startPractice, onBack: () => toMenu() }));
    } else if (code) {
      if (S.room?.code === code) return;
      show('join', joinScreen({ code, onBack: () => toMenu(), onJoin: (name) => {
        if (P2P && !(S.p2p?.code === code)) { stopP2P(); S.p2p = { code, host: null }; }
        online(name, () => S.net.send({ type: MSG.JOIN, code }));
      } }));
    } else {
      go('/', true);
      show('menu', menuScreen({
        online: !GAS, friends: !GAS || P2P,
        onQuick: (name) => online(name, () => { S.quickSince = performance.now(); S.net.send({ type: MSG.QUICK }); }),
        onFriends: (name) => { setNick(name); show('friends', friendsScreen({ onBack: () => route(), onCreate: (d) => (P2P ? hostRace(name, d) : online(name, () => S.net.send({ type: MSG.CREATE, difficulty: d }))) })); },
        onPractice: (name) => { if (name !== 'You') setNick(name); go('/practice'); route(); },
        onStable: () => {
          // the horse nearest the camera is the preview; changes show as you click
          let live = getStyle();
          const open = () => show('stable', stableScreen({ style: live,
            onChange: (st) => { live = st; menuBackdrop(st); },
            onBack: () => { menuBackdrop(); route(); },
            onSave: (st) => { setStyle(st); route(); } }));
          open();
        },
        onBoard: () => show('leaderboard', leaderboardScreen({ onBack: () => route(), fetchBoard,
          note: GAS ? 'Top 20 finished practice races. "Today" is by UTC time.' : undefined })),
      }));
    }
  }
  addEventListener('popstate', () => { if (S.room) { S.net?.send({ type: MSG.LEAVE }); S.room = null; } route(); });
  // someone pastes a different race link into the address bar of an open tab
  if (P2P) addEventListener('hashchange', () => {
    const code = codeFromHash();
    if (code && S.room?.code !== code) { if (S.room) { S.net?.send({ type: MSG.LEAVE }); S.room = null; } stopP2P(); gasPath = `/race/${code}`; route(); }
  });

  // ---------- keys ----------
  addEventListener('keydown', () => audio.start(), { capture: true });
  addEventListener('pointerdown', () => audio.start(), { capture: true });

  // music on/off, top right; the choice is remembered on this computer
  const musicBtn = h('button.music-btn', { type: 'button', title: 'Background music on or off' });
  const drawMusic = (on) => {
    musicBtn.replaceChildren(h('span.music-ic', {}, on ? '♫' : '✕'), h('span', {}, on ? 'Music on' : 'Music off'));
    musicBtn.classList.toggle('off', !on);
    musicBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
  };
  drawMusic(audio.music);
  musicBtn.addEventListener('click', () => { audio.start(); audio.setMusic(!audio.music); musicBtn.blur(); });
  audio.onMusicChange(drawMusic);
  document.body.append(musicBtn);
  attachTypingKeys(window, (k) => {
    if (S.screen !== 'race' || !S.game || S.phase !== 'running') return;
    S.game.onKey(k);
  });

  function confetti() {
    const colors = ['#ffd166', '#06d6a0', '#ef476f', '#118ab2', '#f78c6b'];
    for (let i = 0; i < 80; i++) {
      const c = h('div.confetti', { style: { left: `${Math.random() * 100}vw`, background: colors[i % colors.length], animationDuration: `${1.8 + Math.random() * 1.8}s`, animationDelay: `${Math.random() * 0.6}s` } });
      document.body.append(c);
      setTimeout(() => c.remove(), 4500);
    }
  }

  // ---------- the frame loop ----------
  let acc = 0, last = performance.now(), pan = 0, finishSeen = false, slow = 0, quality = 2;
  let blend = 1;   // how far this frame sits between the last two physics ticks (0..1)
  const plan = (seconds) => {
    acc += Math.max(0, seconds);
    const n = Math.min(MAX_STEPS_PER_FRAME, Math.floor(acc / DT + 1e-6));
    acc = n === MAX_STEPS_PER_FRAME ? 0 : acc - n * DT;
    return n;
  };
  function frame(now) {
    const dt = (now - last) / 1000; last = now;
    const race = S.race;
    if (race) {
      const n = plan(dt);
      for (let i = 0; i < n; i++) race.step();
      for (const e of race.drainEvents()) {
        const key = S.round?.locals?.[e.horse]?.id;
        if (e.type === 'stomp' && S.mode && e.horse === 0) { scene.puff(key); audio.play('stomp'); }
        if (e.type === 'fall' && S.mode) scene.puff(key);
      }
    }
    if (S.phase === 'countdown' && S.goAt !== null) {
      const left = S.goAt - now;
      const sec = left > 0 ? Math.ceil(left / 1000) : 0;
      if (sec !== S.lastCount) { S.lastCount = sec; hud.countdown(sec); audio.play(sec > 0 ? 'beep' : 'go'); }
      if (left <= 0 && S.mode === 'solo' && S.soloPending) { const p = S.soloPending; S.soloPending = null; finishSeen = false; startGo(p.text, p.brains); }
    }
    audio.setRacing(S.phase === 'running' || S.phase === 'countdown');
    if (S.game && (S.phase === 'running')) {
      const g = S.game;
      g.frame();
      panel.update(g.typing, now - S.goAt);
      hud.update(g.standings());
      if (g.finished && !finishSeen) {
        finishSeen = true;
        if (S.mode === 'solo') setTimeout(() => { if (S.game === g) showResults(g.results(), { online: false }); }, 1500);
        else hud.status('🏁 Finished! Waiting for the others…');
      }
      if (!g.finished) finishSeen = false;
    }
    const visDt = Math.min(dt, 0.1);
    // a struggling computer gets simpler graphics
    slow = slow * 0.97 + (dt > 0.045 && dt < 1 ? 1 : 0) * 0.03;
    if (slow > 0.6 && quality > 0) { quality--; scene.setQuality(quality); slow = 0; }
    blend = race ? Math.min(1, acc / DT) : 1;
    scene.sync(visDt);
    cam.setLookY(S.mode ? -0.9 : S.screen === 'stable' ? 0.9 : 1.0);
    if (S.mode && S.race) cam.update([S.race.horses[0]], visDt);
    else if (S.screen === 'stable' && S.race) { const t = S.race.horses[0].parts.find(p => p.name === 'torso'); cam.pose(t.position[0], t.position[2], visDt); }   // the Stable: your horse, left of the card
    else { pan += visDt * 2.2; cam.update([{ distance: 45 + Math.sin(pan / 25) * 50 }], visDt); }
    scene.render(cam.camera);
    requestAnimationFrame(frame);
  }

  await route();
  requestAnimationFrame(frame);
  document.getElementById('loading').classList.add('gone');
}

boot().catch((err) => {
  const el = document.getElementById('loading');
  el.textContent = 'Oops, the horses escaped: ' + err.message;
  console.error(err);
});
