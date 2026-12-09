# 🐴 Floppy Horse Typing Race — Google Apps Script edition

A silly 3D typing race. Every correct letter moves your horse down the track. Make a typo and
your horse **flops over** — press **Backspace** to fix it and it scrambles back up.

**Play:** <https://genepoetdotcomdotph-spec.github.io/floppy-horse/>

This repository holds two things:

| Folder | What it is |
|---|---|
| `index.html`, `practice.html` | The pages GitHub shows. `practice.html` is the game itself. `index.html` is the front door: it shows the Apps Script game (with the shared leaderboard) once you paste its link in, and the plain practice game until then. |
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

## Show the Apps Script game on your GitHub address

Open [`index.html`](index.html) on GitHub, click the ✏️ pencil, and paste your Web app URL
between the quotes on the line

```js
const APPS_SCRIPT_URL = "";
```

Click **Commit changes**. About a minute later, <https://genepoetdotcomdotph-spec.github.io/floppy-horse/>
shows the Apps Script game, leaderboard included, while the address bar keeps showing this site.
(Google always adds a thin grey bar at the top of a public Apps Script app; it can't be turned off.)

## Good to know

- The practice-only game is always at `…/floppy-horse/practice.html`.
- If you ever want Apps Script to work without this site, set `GAME_URL = ''` in `Code.gs` and also
  add the other files in `apps-script/` to the project (**+ → HTML**, same names, without `.html`).
- The full website version — with live races against friends and strangers, a Node.js server and all
  the source code and tests — is on the [`full-website`](../../tree/full-website) branch.
