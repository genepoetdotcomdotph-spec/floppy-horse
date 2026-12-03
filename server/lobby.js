// All live race rooms, and the quick-race matchmaker.
import { createRoom } from './room.js';
import { CODE_ALPHABET, MAX_PLAYERS, QUICK_WAIT_MS } from '../shared/protocol.js';

export function createLobby({ now = Date.now, rnd = Math.random, send, onResult = () => {} }) {
  const rooms = new Map();
  let quickCode = null, quickSince = null;

  function newCode() {
    for (;;) {
      let code = '';
      for (let i = 0; i < 4; i++) code += CODE_ALPHABET[Math.floor(rnd() * CODE_ALPHABET.length)];
      if (!rooms.has(code)) return code;
    }
  }
  function open(kind, difficulty) {
    const code = newCode();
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
    // Put a player in the open quick race, opening a new one if needed.
    quick(id, name) {
      let room = quickCode && rooms.get(quickCode);
      if (!room || room.phase !== 'lobby' || room.players.size >= MAX_PLAYERS) {
        quickCode = open('quick', 'medium');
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
