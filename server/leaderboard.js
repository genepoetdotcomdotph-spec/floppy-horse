// The public leaderboard, kept in one SQLite file.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DIFFICULTIES } from '../shared/protocol.js';

// node:sqlite prints an "experimental" warning when it loads; keep the server log clean.
const emit = process.emitWarning;
process.emitWarning = function (warning, ...rest) {
  const text = String(warning?.message ?? warning);
  if (/SQLite/i.test(text)) return;
  return emit.call(this, warning, ...rest);
};
const { DatabaseSync } = await import('node:sqlite');
process.emitWarning = emit;

const PERIODS = ['today', 'all'];
const DAY = 24 * 60 * 60 * 1000;

function check(entry) {
  const { name, difficulty, wpm, accuracy, at } = entry ?? {};
  if (typeof name !== 'string' || !name.trim() || name.length > 32) throw new Error('bad name');
  if (!DIFFICULTIES.includes(difficulty)) throw new Error('bad difficulty');
  if (!Number.isFinite(wpm) || wpm < 0) throw new Error('bad wpm');
  if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > 1) throw new Error('bad accuracy');
  if (!Number.isFinite(at)) throw new Error('bad time');
}

export function openLeaderboard(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS results (
      name TEXT NOT NULL, difficulty TEXT NOT NULL,
      wpm REAL NOT NULL, accuracy REAL NOT NULL, at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS results_by_board ON results (difficulty, at);
  `);
  const insert = db.prepare('INSERT INTO results (name, difficulty, wpm, accuracy, at) VALUES (?, ?, ?, ?, ?)');
  // each name once (ignoring capitals), with its best run in the period
  const best = db.prepare(`
    SELECT name, wpm, accuracy, at FROM (
      SELECT name, wpm, accuracy, at, ROW_NUMBER() OVER (
        PARTITION BY lower(name) ORDER BY wpm DESC, accuracy DESC, at ASC) AS rank
      FROM results WHERE difficulty = ? AND at >= ? AND at < ?)
    WHERE rank = 1
    ORDER BY wpm DESC, accuracy DESC, at ASC
    LIMIT 20`);

  return {
    add(entry) {
      check(entry);
      insert.run(entry.name.trim(), entry.difficulty, entry.wpm, entry.accuracy, Math.round(entry.at));
    },
    top(difficulty, period, now = Date.now()) {
      if (!DIFFICULTIES.includes(difficulty)) throw new Error('bad difficulty');
      if (!PERIODS.includes(period)) throw new Error('bad period');
      const from = period === 'today' ? Math.floor(now / DAY) * DAY : -Number.MAX_SAFE_INTEGER;
      const to = period === 'today' ? from + DAY : Number.MAX_SAFE_INTEGER;
      return best.all(difficulty, from, to).map(r => ({ name: r.name, wpm: r.wpm, accuracy: r.accuracy, at: r.at }));
    },
    close() { if (db.isOpen) db.close(); },
  };
}
