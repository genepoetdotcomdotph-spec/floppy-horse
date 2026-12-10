# 🐴 Floppy Horse Typing Race — Google Apps Script edition

A silly 3D typing race. Every correct letter moves your horse down the track. Make a typo and
your horse **flops over** — press **Backspace** to fix it and it scrambles back up.

**Play:** <https://genepoetdotcomdotph-spec.github.io/floppy-horse/>

This repository holds two things:

| Folder | What it is |
|---|---|
| `index.html`, `game.js`, `practice.html` | The pages GitHub shows. `index.html` is the front door: it loads `game.js` and keeps the leaderboard in your Apps Script project. `practice.html` is the whole game in one file (Apps Script fetches it when someone opens the `/exec` link). |
| `apps-script/` | The Google Apps Script project. `Code.gs` serves the game and keeps the leaderboard in a Google Sheet in your Drive. |

## Set up the Apps Script game (about 5 minutes)

1. Go to <https://script.google.com> and click **New project**.
2. Click the ⚙️ **Project Settings** on the left and tick **Show "appsscript.json" manifest file in editor**.
3. Back in the **Editor**: open `Code.gs`, delete what's there, and paste in the contents of
   [`apps-script/Code.gs`](apps-script/Code.gs). Do the same for `appsscript.json` with
   [`apps-script/appsscript.json`](apps-script/appsscript.json). Press **Ctrl+S** (or ⌘S) to save.
4. Click **Deploy → New deployment**. Click the ⚙️ next to "Select type" and choose **Web app**.
   Set **Execute as: Me** and **Who has access: Anyone**. Click **Deploy**.
5. Google asks for permission. Click **Authorize access**, choose your account, click **Advanced →
   Go to … (unsafe)** if it warns you (it's your own script), then **Allow**. It needs Google Sheets
   (for the leaderboard) and "connect to an external service" (to load the game page from this site).
6. Copy the **Web app URL** (it ends in `/exec`). Open it in a new tab — the game should load.

That's it. Apps Script fetches the game page from `practice.html` on this GitHub site, so there
is nothing big to paste. The leaderboard Sheet ("Floppy Horse Race — Leaderboard") appears in your
Google Drive after the first finished race.

## How the GitHub page works (fast loading)

<https://genepoetdotcomdotph-spec.github.io/floppy-horse/> loads the game straight from GitHub
(`index.html` + `game.js`, which the browser keeps, so the next visit opens almost at once) and shows
a download percentage while it loads. Only the leaderboard talks to Apps Script, as small JSON calls
(`doPost` in `Code.gs`) to the Web app URL written in `index.html` as `window.FH_API`.

After changing `Code.gs` in your Apps Script project, publish it with **Deploy → Manage deployments →
✏️ Edit → Version: New version → Deploy**. The `/exec` link stays the same.

To point the page at a different Apps Script project, change the `window.FH_API = "…";` line in
`index.html` (or put the link in `GAS_URL.txt` on the `full-website` branch and run `npm run build:gas`).

## Race with friends (share a link)

On the GitHub page, type a nickname and click **Race with friends** → pick a difficulty → **Create race**.
You get a link like `…/floppy-horse/#race-K7Q2XM`; send it to up to 5 friends. They open it, type a
nickname, click **Join race**, and appear in your lobby. You click **Start race!**

There is no game server: your browser (the host) runs the race, and your friends' browsers connect to
it directly. PeerJS's free public service only helps the browsers find each other.

- Keep your tab open while racing; if you close it or go back to the menu, the race ends for everyone.
- A few strict office or school networks block direct connections; then the friend sees
  "Can't reach that race".
- Friend races are just for fun. Finished Practice races go on the leaderboard.

## The Stable (dress up your horse)

Click **The Stable** on the menu. Pick a **horse, pegasus, unicorn or alicorn** (wings and a horn),
a coat and mane colour (rainbow included), a saddle colour, a hat (cowboy, crown, party, top hat,
racing cap) and an accessory (tail bow, bandana, sunglasses, flower, neck bell). Your horse behind
the card changes as you click; **Save** keeps the look on this device, and friends see it in a race.

## Good to know

- The practice-only game is always at `…/floppy-horse/practice.html`.
- Opening the `/exec` link directly still works (Apps Script then serves the whole game itself), but
  it is slower than the GitHub page.
- If you ever want Apps Script to work without this site, set `GAME_URLS = []` in `Code.gs` and also
  add the other files in `apps-script/` to the project (**+ → HTML**, same names, without `.html`).
- The full website version — with live races against friends and strangers, a Node.js server and all
  the source code and tests — is on the [`full-website`](../../tree/full-website) branch.
