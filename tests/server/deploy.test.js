import { readFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execSync } from 'node:child_process';

beforeAll(() => { if (!existsSync('dist/index.html')) execSync('node build.mjs', { stdio: 'ignore' }); });

test('render.yaml has a disk and DB_PATH on it', () => {
  const y = readFileSync('render.yaml', 'utf8');
  expect(y).toMatch(/mountPath:\s*\/var\/data/);
  expect(y).toMatch(/key:\s*DB_PATH\s*\n\s*value:\s*\/var\/data\/leaderboard\.db/);
  expect(y).toMatch(/healthCheckPath:\s*\/healthz/);
  expect(y).toMatch(/buildCommand:\s*npm ci && npm run build/);
});

test('Dockerfile builds the page and starts the server', () => {
  const d = readFileSync('Dockerfile', 'utf8');
  expect(d).toMatch(/FROM node:22/);
  expect(d).toMatch(/npm ci/);
  expect(d).toMatch(/npm run build/);
  expect(d).toMatch(/CMD \["node", "server\/index\.js"\]/);
  expect(readFileSync('.dockerignore', 'utf8')).toMatch(/node_modules/);
});

test('server starts from a clean checkout layout with only PORT and DB_PATH set', async () => {
  expect(existsSync('dist/index.html')).toBe(true);
  const dir = mkdtempSync(join(tmpdir(), 'deploy-'));
  const port = 4300 + Math.floor(Math.random() * 500);
  const child = spawn(process.execPath, ['server/index.js'], {
    env: { PATH: process.env.PATH, PORT: String(port), DB_PATH: join(dir, 'sub', 'lb.db') }, stdio: 'pipe',
  });
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  try {
    let ok = false;
    for (let i = 0; i < 50 && !ok; i++) {
      await new Promise(r => setTimeout(r, 100));
      try { ok = (await (await fetch(`http://127.0.0.1:${port}/healthz`)).text()) === 'ok'; } catch { /* not up yet */ }
    }
    expect(ok).toBe(true);
    expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(200);
    expect(existsSync(join(dir, 'sub', 'lb.db'))).toBe(true);
    expect(out).not.toMatch(/ExperimentalWarning/);
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => child.once('exit', r));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('README mentions the disk requirement', () => {
  const r = readFileSync('README.md', 'utf8');
  expect(r).toMatch(/persistent disk|volume/i);
  expect(r).toMatch(/DB_PATH/);
  expect(r).toMatch(/npm run dev/);
});
