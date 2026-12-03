// All live race rooms, and the quick-race matchmaker.
import { createRoom } from './room.js';
import { CODE_ALPHABET, MAX_PLAYERS, QUICK_WAIT_MS } from '../shared/protocol.js';

// More rooms than this at once and new ones are refused (protects the server from floods).
export const MAX_ROOMS = 2000;

export function createLobby({ now = Date.now, rnd = Math.random, send, onResult = () => {} }) {
  const rooms = new Map();
  let quickCode = null, quickSince = null;

  function newCode() {
    for (let tries = 0; tries < 100; tries++) {
      let code = '';
      for (let i = 0; i < 4; i++) code += CODE_ALPHABET[Math.floor(rnd() * CODE_ALPHABET.length)];
      if (!rooms.has(code)) return code;
    }
    return null;
  }
  // a new room's code, or null when the server is too busy
  function open(kind, difficulty) {
    const code = rooms.size < MAX_ROOMS ? newCode() : null;
    if (code === null) return null;
    rooms.set(code, createRoom({
      code, kind, difficulty, now, rnd, send, onResult,
      onEmpty: () => { rooms.delete(code); if (quickCode === code) quickCode = null; },
    }));
    return code;
  }
  const realCount = (room) => [...room.players.values()].filter(p => !p.bot && !p.left).length;

  const lobby = {
    rooms,
    create(difficulty) { return open('friend', difficulty); },
    get(code) { return typeof code === 'string' ? rooms.get(code.trim().toUpperCase()) ?? null : null; },
    // Put a player in the open quick race, opening a new one if needed. Null when too busy.
    quick(id, name) {
      let room = quickCode && rooms.get(quickCode);
      if (!room || room.phase !== 'lobby' || room.players.size >= MAX_PLAYERS) {
        const code = open('quick', 'medium');
        if (code === null) return null;
        quickCode = code;
        room = rooms.get(quickCode);
      }
      if (realCount(room) === 0) quickSince = now();
      room.join(id, name);
      if (room.players.size >= MAX_PLAYERS) { room.start(null); quickCode = null; }
      return room.code;
    },
    tick(t = now()) {
      const quick = quickCode && rooms.get(quickCode);
      if (quick && quick.phase === 'lobby' && realCount(quick) > 0 && t - quickSince >= QUICK_WAIT_MS) {
        quick.addBots(MAX_PLAYERS - quick.players.size);
        quick.start(null);
        quickCode = null;
      }
      for (const room of [...rooms.values()]) room.tick(t);
    },
  };
  return lobby;
}
