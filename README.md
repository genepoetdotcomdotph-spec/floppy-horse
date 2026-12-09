# 🐴 Floppy Horse Typing Race

A silly 3D typing race in the browser. Every correct letter moves your horse down a
100 m track. Make a typo and your horse **flops over** — press **Backspace** to delete
the mistake and it scrambles back up (that costs you 1.2 seconds).

- **Race with friends** — get a link like `yoursite.com/race/7KQ2` and send it to up to 5 friends.
- **Quick race** — race strangers. Starts within 15 seconds; empty lanes get computer horses.
- **Practice** — just you and some computer horses. Works even if the server is down.
- **Leaderboard** — Top 20 per difficulty, today and all time (online races only).
- **Personal best** — remembered in each player's own browser.

It is one small Node.js program: it serves the website, runs the races live, and keeps the
leaderboard in one file.

**▶ Try the demo:** <https://genepoetdotcomdotph-spec.github.io/floppy-horse/> (practice only, no leaderboard).
Three ways to host it, from free to full:

| | Practice | Shared leaderboard | Live races with friends & strangers | Cost |
|---|:-:|:-:|:-:|---|
| **GitHub Pages** (the demo above) | ✅ | — | — | free |
| **Google Apps Script** (see below) | ✅ | ✅ Google Sheet | — | free |
| **Render** (full website, see below) | ✅ | ✅ | ✅ | ~$7/month |

## Play it on your own computer

You need [Node.js](https://nodejs.org) version 22.13 or newer.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. To race yourself, open a second browser window (or a private
window) and paste the race link into it.

`npm run dev` restarts the server whenever you change the server code. `npm start` does the
same thing without the restarting.

## Put it on the internet (Render — recommended)

> **Important: the leaderboard needs a persistent disk.** The leaderboard is saved in a file.
> Free hosting plans wipe their files every time the app restarts, which would empty your
> leaderboard. On Render that means using a paid plan (the "Starter" plan, about $7 a month)
> with a small **persistent disk** attached. Everything else works on any plan.

1. Put this folder on GitHub (a new repository with all these files in it).
2. Sign up at [render.com](https://render.com) and connect your GitHub account.
3. In Render, click **New → Blueprint** and pick your repository. Render reads the
   `render.yaml` file in this folder and sets everything up for you:
   - the build (`npm ci && npm run build`),
   - the start command,
   - a 1 GB disk mounted at `/var/data`,
   - the setting `DB_PATH=/var/data/leaderboard.db`, which tells the game to keep the
     leaderboard on that disk.
4. Click **Apply**. After a few minutes Render shows your site's address, something like
   `https://floppy-horse-race.onrender.com`. That's your game — share it!

Every time you push a change to GitHub, Render rebuilds and restarts the site by itself.
The leaderboard survives restarts because it lives on the disk.

**Your own domain name:** in Render, open the service → **Settings → Custom Domains** and follow
the steps there.

### Railway

Create a new project from your GitHub repository; Railway uses the `Dockerfile`. Then add a
**Volume** to the service, mount it at `/data`, and set the variable `DB_PATH=/data/leaderboard.db`.
Railway sets `PORT` for you.

### Fly.io

Run `fly launch` in this folder (it finds the `Dockerfile`), then create a volume with
`fly volumes create leaderboard --size 1` and mount it at `/data` in `fly.toml`
(`[mounts] source = "leaderboard"`, `destination = "/data"`). Keep one machine running, and set
`DB_PATH=/data/leaderboard.db`.

## Put it on Google Apps Script (free, practice + leaderboard)

The `apps-script/` folder is a ready-made Google Apps Script web app. It has the same 3D game and
**Practice**, and a **shared leaderboard kept in a Google Sheet** in your Google Drive (made for you
the first time someone finishes a race). Live races with friends or strangers are not in this
version: they need a server that stays connected, which Apps Script can't do.

**The easy way, with `clasp` (Google's command-line tool):**

```bash
npm install -g @google/clasp
clasp login
clasp create --type webapp --title "Floppy Horse Race" --rootDir apps-script
clasp push
```

Then open the project (`clasp open`), click **Deploy → New deployment → Web app**, set
**Execute as: Me** and **Who has access: Anyone**, and click **Deploy**. Allow the permission it asks
for (it only needs Google Sheets, for the leaderboard). The **Web app URL** it shows is your game link.

> First time with clasp? Turn on the Apps Script API once at
> <https://script.google.com/home/usersettings>.

**Without installing anything:** at <https://script.google.com> make a **New project**, then copy each
file from `apps-script/` into it with the same name: `Code.gs`, then **+ → HTML** for `Index`,
`Styles`, `Game1` … `Game6`. Turn on **Project Settings → Show "appsscript.json"** and paste that
file too. Then deploy as above. (The `Game` files are big — about 900 KB each — so pasting takes a
moment.)

**After changing the game**, run `npm run build:gas` to remake the `apps-script/` files, then
`clasp push` (and **Deploy → Manage deployments → Edit → New version** to update the live link).

## Play the Apps Script game behind your GitHub address

You can keep the long `script.google.com/macros/…` link hidden. Open `GAS_URL.txt`, paste your
Apps Script **Web app URL** (the one ending in `/exec`) on its own line, and push. From then on
your GitHub Pages address shows the Apps Script game, Google Sheet leaderboard included, inside
a full-screen window, while the address bar keeps showing `…github.io/floppy-horse/`.

Things to know:

- Google always puts a thin grey bar at the top of a public Apps Script app ("This application was
  created by another user…"). It cannot be turned off; the game sits under it.
- The practice-only page is still there at `…github.io/floppy-horse/practice.html`.
- To go back to the plain demo, empty `GAS_URL.txt` and push.

## A demo on GitHub Pages

Every push to `main` also builds a practice-only demo page. Turn it on once: repository
**Settings → Pages → Source: GitHub Actions**. The link then shows under **Actions** and in
Settings → Pages. (On GitHub Pages the leaderboard is offline — it's just the game.)

## Settings

| Setting   | What it does                                  | Default                    |
|-----------|-----------------------------------------------|----------------------------|
| `PORT`    | which port the website listens on             | `3000`                     |
| `DB_PATH` | where the leaderboard file is kept            | `./data/leaderboard.db`    |

## Change the game

- **The sentences** live in `shared/texts.js`, in three lists: `easy`, `medium` and `hard`.
  Add or change lines there. Easy texts use only lower-case letters and spaces. Keep each
  text about 90–160 characters long.
- **Computer horse names** are the `BOT_NAMES` list in `shared/bots.js`.
- **Blocked nicknames**: the word lists at the top of `shared/names.js`.
- **Rules** such as the 1.2 s get-up time, 6 horses per race and the 15 s quick-race wait are
  in `shared/protocol.js`.

After changing anything, run the tests:

```bash
npm test
```

## How it works (for the curious)

- `client/` — the 3D game in the browser (three.js for the picture, Rapier for the floppy physics).
- `server/` — the race rooms, the matchmaker for quick races, and the leaderboard (SQLite).
- `shared/` — the typing rules, texts and computer horses, used by both.
- `apps-script/` — the Google Apps Script version (`Code.gs` keeps the leaderboard in a Google Sheet;
  the other files are made by `npm run build:gas`).

The server sees every key as it is typed and replays it with the same rules, so results
can't be faked by editing the page. Results faster than 250 words per minute, or text that
arrives faster than a human can type (pasting), never reach the leaderboard.
