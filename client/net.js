// The live connection to the game server. No auto-reconnect: if it drops, the page says so.
import { MSG, PING_MS, LOST_MS } from '../shared/protocol.js';

export function createNet(url, { WebSocketImpl = globalThis.WebSocket, pingMs = PING_MS, lostMs = LOST_MS } = {}) {
  const handlers = new Map();   // type -> Set of fns
  const lostFns = [];
  const queue = [];
  let lost = false, closedByUs = false, heardAt = Date.now();
  const ws = new WebSocketImpl(url);

  function fireLost() {
    if (lost || closedByUs) return;
    lost = true;
    clearInterval(beat);
    for (const fn of lostFns) { try { fn(); } catch (e) { console.error(e); } }
    try { ws.close(); } catch { /* already gone */ }
  }
  const beat = setInterval(() => {
    if (Date.now() - heardAt > lostMs) return fireLost();
    if (ws.readyState === 1) ws.send(JSON.stringify({ type: MSG.PING }));
  }, pingMs);

  ws.onopen = () => { heardAt = Date.now(); while (queue.length) ws.send(queue.shift()); };
  ws.onmessage = (ev) => {
    heardAt = Date.now();
    let m;
    try { m = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString()); } catch { return; }
    for (const fn of [...(handlers.get(m.type) ?? [])]) fn(m);
    for (const fn of [...(handlers.get('*') ?? [])]) fn(m);
  };
  ws.onclose = () => fireLost();
  ws.onerror = () => {};

  return {
    send(msg) {
      if (lost || closedByUs) return;
      const s = JSON.stringify(msg);
      if (ws.readyState === 1) ws.send(s); else queue.push(s);
    },
    // returns a function that removes the handler
    on(type, fn) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type).add(fn);
      return () => handlers.get(type).delete(fn);
    },
    onLost(fn) { if (lost) fn(); else lostFns.push(fn); },
    get lost() { return lost; },
    close() {
      closedByUs = true;
      clearInterval(beat);
      try { ws.close(); } catch { /* fine */ }
    },
  };
}
