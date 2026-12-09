import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLeaderboard } from '../../server/leaderboard.js';

const NOW = Date.UTC(2026, 11, 3, 12, 0, 0);
let dir, boards = [];
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'lb-')); });
afterEach(() => { for (const b of boards) b.close(); boards = []; rmSync(dir, { recursive: true, force: true }); });
const open = (p = join(dir, 'nested', 'deeper', 'lb.db')) => { const b = openLeaderboard(p); boards.push(b); return b; };
const e = (name, wpm, extra = {}) => ({ name, difficulty: 'medium', wpm, accuracy: 0.95, at: NOW - 1000, ...extra });

test('top 20, best per name, sorted', () => {
  const lb = open();
  for (let i = 0; i < 25; i++) lb.add(e(`P${i}`, 30 + i));
  lb.add(e('P0', 99));               // P0's best beats everyone
  lb.add(e('P24', 10));              // a worse run never replaces a best
  lb.add(e('Tie', 50, { accuracy: 0.99 }));   // same wpm as P20, better accuracy
  const rows = lb.top('medium', 'all', NOW);
  expect(rows).toHaveLength(20);
  expect(rows[0]).toMatchObject({ name: 'P0', wpm: 99 });
  expect(rows.filter(r => r.name === 'P0')).toHaveLength(1);
  expect(rows[1]).toMatchObject({ name: 'P24', wpm: 54 });
  const i20 = rows.findIndex(r => r.name === 'P20');
  expect(rows[i20 - 1].name).toBe('Tie');
  for (let i = 1; i < rows.length; i++) expect(rows[i - 1].wpm).toBeGreaterThanOrEqual(rows[i].wpm);
  expect(Object.keys(rows[0]).sort()).toEqual(['accuracy', 'at', 'name', 'wpm']);
});

test('ties on wpm and accuracy go to the earlier result', () => {
  const lb = open();
  lb.add(e('Later', 60, { at: NOW - 10 }));
  lb.add(e('Sooner', 60, { at: NOW - 20 }));
  expect(lb.top('medium', 'all', NOW).map(r => r.name)).toEqual(['Sooner', 'Later']);
});

test('today means the UTC date of now', () => {
  const lb = open();
  const midnight = Date.UTC(2026, 11, 3);
  lb.add(e('Yesterday', 90, { at: midnight - 60000 }));   // 23:59 UTC the day before
  lb.add(e('Today', 40, { at: midnight + 1000 }));
  expect(lb.top('medium', 'today', NOW).map(r => r.name)).toEqual(['Today']);
  expect(lb.top('medium', 'all', NOW).map(r => r.name)).toEqual(['Yesterday', 'Today']);
  // the best run today, not the best ever
  lb.add(e('Yesterday', 20, { at: midnight + 5000 }));
  expect(lb.top('medium', 'today', NOW)).toEqual([
    expect.objectContaining({ name: 'Today', wpm: 40 }), expect.objectContaining({ name: 'Yesterday', wpm: 20 })]);
});

test('rows survive closing and reopening the file', () => {
  const p = join(dir, 'lb.db');
  const a = openLeaderboard(p);
  a.add(e('Keeper', 70));
  a.close();
  const b = open(p);
  expect(b.top('medium', 'all', NOW)).toEqual([expect.objectContaining({ name: 'Keeper', wpm: 70 })]);
});

test('difficulty boards are separate', () => {
  const lb = open();
  lb.add(e('Easy', 80, { difficulty: 'easy' }));
  lb.add(e('Hard', 50, { difficulty: 'hard' }));
  expect(lb.top('easy', 'all', NOW).map(r => r.name)).toEqual(['Easy']);
  expect(lb.top('hard', 'all', NOW).map(r => r.name)).toEqual(['Hard']);
  expect(lb.top('medium', 'all', NOW)).toEqual([]);
});

test('rejects bad input', () => {
  const lb = open();
  expect(() => lb.add(e('X', 50, { difficulty: 'insane' }))).toThrow();
  expect(() => lb.add(e('X', NaN))).toThrow();
  expect(() => lb.add(e('X', -1))).toThrow();
  expect(() => lb.add(e('X', 50, { accuracy: 1.5 }))).toThrow();
  expect(() => lb.add(e('', 50))).toThrow();
  expect(() => lb.add(e('X', 50, { at: 'soon' }))).toThrow();
  expect(() => lb.top('insane', 'all', NOW)).toThrow();
  expect(() => lb.top('easy', 'forever', NOW)).toThrow();
  expect(lb.top('medium', 'all', NOW)).toEqual([]);
});

test('a name with quotes is stored safely', () => {
  const lb = open();
  lb.add(e("Robert'); DROP TABLE results;--", 40));
  expect(lb.top('medium', 'all', NOW)[0].name).toBe("Robert'); DROP TABLE results;--");
});
