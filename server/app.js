// The whole game server: the web page, the live race connection (WebSocket) and the leaderboard API.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, join, extname, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import { createLobby } from './lobby.js';
import { openLeaderboard } from './leaderboard.js';
import { checkNickname } from '../shared/names.js';
import { checkStyle } from '../shared/style.js';
import { MSG, DIFFICULTIES } from '../shared/protocol.js';

const MAX_MESSAGE = 8 * 1024;
// Per-connection speed limits (token buckets): plenty for a 250 WPM typist sending poses, not for a flood.
const MSG_BURST = 200, MSG_PER_SEC = 60;
const ROOM_BURST = 5, ROOM_PER_SEC = 0.5;   // create / join / quick
const PAGE_ROUTES = [/^\/$/, /^\/practice\/?$/, /^\/race\/[A-Za-z0-9]{1,8}\/?$/];
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8',
};

// A token bucket on the real clock: returns a function that says whether one more message is allowed.
function bucket(burst, perSec) {
  let tokens = burst, at = performance.now();
  return () => {
    const t = performance.now();
    tokens = Math.min(burst, tokens + ((t - at) / 1000) * perSec);
    at = t;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

export function createApp({ dbPath, staticDir = 'dist', now = Date.now, rnd = Math.random, log = () => {} }) {
  const root = resolve(staticDir);
  const board = openLeaderboard(dbPath);
  const sockets = new Map();   // player id -> socket
  const where = new Map();     // player id -> room code

  const send = (id, msg) => {
    const ws = sockets.get(id);
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  };
  const lobby = createLobby({
    now, rnd, send,
    onResult: (entry) => { try { board.add(entry); } catch (e) { log(`leaderboard: ${e.message}`); } },
  });

  // --- web pages and the leaderboard API ---
  async function serveFile(res, file, cache) {
    try {
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': cache });
      res.end(body);
    } catch {
      notFound(res);
    }
  }
  function notFound(res) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found'); }
  function json(res, code, body) {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  const server = http.createServer(async (req, res) => {
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { return notFound(res); }
    const path = url.pathname;
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
    if (path === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
    if (path === '/api/leaderboard') {
      const difficulty = url.searchParams.get('difficulty') ?? 'medium';
      const period = url.searchParams.get('period') ?? 'all';
      if (!DIFFICULTIES.includes(difficulty) || !['today', 'all'].includes(period)) return json(res, 400, { error: 'bad-request' });
      return json(res, 200, board.top(difficulty, period, now()));
    }
    if (PAGE_ROUTES.some(r => r.test(path))) return serveFile(res, join(root, 'index.html'), 'no-cache');
    let file;
    try { file = resolve(root, '.' + decodeURIComponent(path)); } catch { return notFound(res); }
    if (!file.startsWith(root + sep)) return notFound(res);
    return serveFile(res, file, 'public, max-age=3600');
  });

  // --- live races ---
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });
  server.on('upgrade', (req, socket, head) => {
    let path;
    try { path = new URL(req.url, 'http://x').pathname; } catch { return socket.destroy(); }
    if (path !== '/ws') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws) => {
    const id = randomUUID().slice(0, 8);
    let name = null, style = null;
    ws.alive = true;
    const msgBudget = bucket(MSG_BURST, MSG_PER_SEC), roomBudget = bucket(ROOM_BURST, ROOM_PER_SEC);
    ws.on('pong', () => { ws.alive = true; });
    sockets.set(id, ws);
    const error = (reason) => send(id, { type: MSG.ERROR, reason });
    const room = () => lobby.get(where.get(id));
    const leaveRoom = () => { room()?.leave(id); where.delete(id); };
    const enter = (r) => {
      const result = r.join(id, name, style);
      if (result.ok) where.set(id, r.code);
      else error(result.reason);
    };

    ws.on('message', (data, isBinary) => {
      let msg;
      try {
        if (isBinary) throw new Error('binary');
        msg = JSON.parse(data.toString());
        if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') throw new Error('shape');
      } catch {
        return ws.close(1003, 'bad message');
      }
      if (!msgBudget()) return;   // too fast: dropped
      if (msg.type === MSG.PING) return send(id, { type: MSG.PONG });
      if (msg.type === MSG.HELLO) {
        const check = checkNickname(msg.name);
        if (!check.ok) return error('bad-name');
        name = check.name;
        style = checkStyle(msg.style);
        return send(id, { type: MSG.WELCOME, id, name });
      }
      if (name === null) return error('bad-name');
      if ((msg.type === MSG.CREATE || msg.type === MSG.JOIN || msg.type === MSG.QUICK) && !roomBudget()) return error('busy');
      switch (msg.type) {
        case MSG.CREATE: {
          if (!DIFFICULTIES.includes(msg.difficulty)) return error('bad-message');
          leaveRoom();
          const code = lobby.create(msg.difficulty);
          return code === null ? error('busy') : enter(lobby.get(code));
        }
        case MSG.JOIN: {
          const r = lobby.get(msg.code);
          if (!r) return error('no-room');
          if (where.get(id) === r.code) return;
          leaveRoom();
          return enter(r);
        }
        case MSG.QUICK: {
          leaveRoom();
          const code = lobby.quick(id, name);
          if (code === null) return error('busy');
          where.set(id, code);
          return;
        }
        case MSG.START: return room()?.start(id);
        case MSG.AGAIN: return room()?.again(id);
        case MSG.KEY: return room()?.key(id, msg.k, msg.t, msg.n);
        case MSG.POSE: return room()?.pose(id, msg.parts);
        case MSG.LEAVE: return leaveRoom();
        default: return error('bad-message');
      }
    });
    ws.on('close', () => { leaveRoom(); sockets.delete(id); });
    ws.on('error', () => {});
  });

  // the clock that drives countdowns, computer horses and time limits
  const ticker = setInterval(() => lobby.tick(now()), 100);
  // drop connections that have silently died
  const pinger = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false; ws.ping();
    }
  }, 10000);

  return {
    server, lobby, board,
    listen(port = 0) {
      return new Promise((ok, fail) => {
        server.once('error', fail);
        server.listen(port, () => ok(server.address().port));
      });
    },
    close() {
      clearInterval(ticker); clearInterval(pinger);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
      board.close();
      return new Promise((ok) => server.close(() => ok()));
    },
  };
}
