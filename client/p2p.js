// Friend races with no game server: the host's own browser runs the race room (the same referee code
// the Node server uses) and the other players connect to it directly, browser to browser, with PeerJS.
// PeerJS's free public service is only used so the browsers can find each other.
//
// Both sides talk to the race through a small WebSocket look-alike, so client/net.js and the rest of
// the game work unchanged:
//   host:   createHost(code) -> host.Socket  (loops straight back into the room in this tab)
//   joiner: PeerSocket                        (a direct data channel to the host's browser)
import { Peer } from 'peerjs';
import { createRoom } from '../server/room.js';
import { checkNickname } from '../shared/names.js';
import { checkStyle } from '../shared/style.js';
import { MSG, DIFFICULTIES, CODE_ALPHABET } from '../shared/protocol.js';
import { GAS } from './platform.js';

// The GitHub Pages copy of the game sets FH_API; that is the page where friend races work.
export const P2P = GAS && typeof globalThis.FH_API === 'string';

const PREFIX = 'floppy-horse-race-';
const MAX_MESSAGE = 8 * 1024;
const CONNECT_MS = 15000;          // a joiner who can't reach the host by then gives up
// Home Wi-Fi and busy laptops hiccup more than a data centre: allow longer silences than the server does.
export const P2P_LOST_MS = 12000;
// tests point this at a local PeerJS server; on the real site PeerJS's own free service is used
const peerOptions = () => ({ debug: 0, ...(globalThis.FH_PEER ?? {}) });

export function newCode(rnd = Math.random) {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[Math.floor(rnd() * CODE_ALPHABET.length)];
  return code;
}

export const raceLink = (code) => `${location.origin}${location.pathname}#race-${code}`;
export const codeFromHash = (hash = location.hash) => hash.match(/^#race-([A-Za-z0-9]{4,8})$/)?.[1]?.toUpperCase() ?? null;

// ---------- the host: one race room, served from this tab ----------

// opts.peer = false skips PeerJS (unit tests drive the room through host.Socket only)
export function createHost(code, { now = Date.now, rnd = Math.random, peer: usePeer = true, PeerImpl = Peer } = {}) {
  const conns = new Map();   // player id -> { deliver(string), close(), heardAt }
  const names = new Map();   // player id -> nickname once said hello
  const styles = new Map();  // player id -> horse look
  let room = null, ids = 0, destroyed = false;

  const send = (id, msg) => conns.get(id)?.deliver(JSON.stringify(msg));
  const error = (id, reason) => send(id, { type: MSG.ERROR, reason });

  function openRoom(difficulty) {
    room = createRoom({ code, difficulty, kind: 'friend', now, rnd, send, onEmpty: () => {} });
  }

  function receive(id, data) {
    const c = conns.get(id);
    if (!c) return;
    c.heardAt = now();
    let msg;
    try {
      if (typeof data !== 'string' || data.length > MAX_MESSAGE) throw new Error('size');
      msg = JSON.parse(data);
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') throw new Error('shape');
    } catch { return drop(id); }
    if (msg.type === MSG.PING) return send(id, { type: MSG.PONG });
    if (msg.type === MSG.HELLO) {
      const check = checkNickname(msg.name);
      if (!check.ok) return error(id, 'bad-name');
      names.set(id, check.name);
      styles.set(id, checkStyle(msg.style));
      return send(id, { type: MSG.WELCOME, id, name: check.name });
    }
    const name = names.get(id);
    if (!name) return error(id, 'bad-name');
    switch (msg.type) {
      case MSG.CREATE: {
        // only the host's own tab may open the room, and only once
        if (!c.local || !DIFFICULTIES.includes(msg.difficulty)) return error(id, 'bad-message');
        if (!room) openRoom(msg.difficulty);
        return enter(id, name);
      }
      case MSG.JOIN: return room ? enter(id, name) : error(id, 'no-room');
      case MSG.START: return room?.start(id);
      case MSG.AGAIN: return room?.again(id);
      case MSG.KEY: return room?.key(id, msg.k, msg.t, msg.n);
      case MSG.POSE: return room?.pose(id, msg.parts);
      case MSG.LEAVE: return room?.leave(id);
      case MSG.QUICK: return error(id, 'bad-message');
      default: return error(id, 'bad-message');
    }
  }
  function enter(id, name) {
    const r = room.join(id, name, styles.get(id) ?? null);
    if (!r.ok) error(id, r.reason);
  }
  function drop(id) {
    const c = conns.get(id);
    if (!c) return;
    conns.delete(id);
    names.delete(id);
    styles.delete(id);
    room?.leave(id);
    try { c.close(); } catch { /* already closed */ }
  }
  function attach({ local, deliver, close }) {
    const id = local ? 'host' : `p${++ids}`;
    conns.set(id, { local, deliver, close, heardAt: now() });
    return id;
  }

  // the room's clock, and a check for players whose browser has gone quiet
  const ticker = setInterval(() => {
    if (destroyed) return;
    const t = now();
    room?.tick(t);
    for (const [id, c] of [...conns]) if (!c.local && t - c.heardAt > P2P_LOST_MS * 2) drop(id);
  }, 100);

  // the host's own player: a socket that loops straight back into the room
  class Socket {
    constructor() {
      this.readyState = 0;
      this.onopen = this.onmessage = this.onclose = this.onerror = null;
      this.id = attach({ local: true, deliver: (s) => setTimeout(() => this.onmessage?.({ data: s })), close: () => this.close() });
      setTimeout(() => { if (this.readyState === 0) { this.readyState = 1; this.onopen?.(); } });
    }
    send(s) { if (this.readyState === 1) setTimeout(() => receive(this.id, s)); }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      drop(this.id);
      setTimeout(() => this.onclose?.());
    }
  }

  // the other players: direct connections from their browsers
  let peer = null;
  const ready = usePeer ? new Promise((ok, fail) => {
    peer = new PeerImpl(PREFIX + code, peerOptions());
    peer.on('open', () => ok(code));
    peer.on('error', (e) => fail(Object.assign(new Error(e?.type ?? 'peer-error'), { type: e?.type })));
    peer.on('connection', (dc) => {
      let id = null;
      dc.on('open', () => {
        if (destroyed) return dc.close();
        id = attach({ local: false, deliver: (s) => { if (dc.open) dc.send(s); }, close: () => dc.close() });
      });
      dc.on('data', (d) => { if (id) receive(id, typeof d === 'string' ? d : String(d)); });
      dc.on('close', () => { if (id) drop(id); });
      dc.on('error', () => { if (id) drop(id); });
    });
  }) : Promise.resolve(code);

  return {
    code, Socket, ready,
    get room() { return room; },
    get players() { return conns.size; },
    // the host leaves: the race ends for everyone
    destroy() {
      if (destroyed) return;
      destroyed = true;
      clearInterval(ticker);
      for (const id of [...conns.keys()]) drop(id);
      try { peer?.destroy(); } catch { /* fine */ }
    },
  };
}

// ---------- a joiner: a WebSocket look-alike over a direct connection to the host ----------
export function peerSocketClass({ PeerImpl = Peer } = {}) {
  return class PeerSocket {
    constructor(code) {
      this.readyState = 0;
      this.onopen = this.onmessage = this.onclose = this.onerror = null;
      this.peer = new PeerImpl(peerOptions());
      const fail = () => this.close();
      this.timer = setTimeout(fail, CONNECT_MS);
      this.peer.on('error', fail);
      this.peer.on('open', () => {
        const dc = this.peer.connect(PREFIX + code, { reliable: true, serialization: 'raw' });
        this.dc = dc;
        dc.on('open', () => { clearTimeout(this.timer); if (this.readyState === 0) { this.readyState = 1; this.onopen?.(); } });
        dc.on('data', (d) => this.onmessage?.({ data: typeof d === 'string' ? d : String(d) }));
        dc.on('close', fail);
        dc.on('error', fail);
      });
    }
    send(s) { if (this.readyState === 1 && this.dc?.open) this.dc.send(s); }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      clearTimeout(this.timer);
      try { this.dc?.close(); } catch { /* fine */ }
      try { this.peer.destroy(); } catch { /* fine */ }
      setTimeout(() => this.onclose?.());
    }
  };
}
