// Start the game server: `npm start`. Settings come from environment variables.
import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 3000);
const dbPath = process.env.DB_PATH ?? './data/leaderboard.db';
const app = createApp({ dbPath, staticDir: process.env.STATIC_DIR ?? 'dist', log: (m) => console.log(m) });
const actual = await app.listen(port);
console.log(`Floppy Horse Race is running at http://localhost:${actual} (leaderboard: ${dbPath})`);

let closing = false;
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    if (closing) return;
    closing = true;
    await app.close();
    process.exit(0);
  });
}
