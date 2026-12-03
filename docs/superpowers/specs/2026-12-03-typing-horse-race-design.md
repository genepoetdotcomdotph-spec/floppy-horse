# Floppy Horse Typing Race — Design (Version 2)

Date: 2026-12-03
Replaces: the 16-key leg-control controls of Version 1 and the planned
"12 keys per horse online" Version 2. Version 1's 3D world, ragdoll horse,
get-up move and look are kept and reused.

## Intent and why

Version 1 had two people sharing one keyboard and pressing leg keys. The
requester now wants the game to be about **typing**. Each player sits at
their own computer, types a sentence, and every correct letter moves their
floppy 3D horse down a 100 m track. A typo makes the horse trip and flop
over. The player must press **Backspace** to delete the mistake before the
horse gets back up.

The game will be launched soon as a **public website** with **shareable
links**, so people can race friends, race strangers, or practise alone. The
fun is still the laughing: panic-typing turns your horse into a flopping
mess. A leaderboard and personal bests give a reason to come back.

The requester is not a programmer ("vibe coder"). They will judge it by
playing it and by how impressive it looks, and they will deploy it
themselves following written steps.

## Goals

### Three ways to play

1. **Race with friends.** Click **Create race**, pick a difficulty, and get
   a link like `<site>/race/7KQ2`. Anyone who opens the link types a
   nickname and joins (no account). The creator presses **Start**. Up to 6
   horses.
2. **Quick race.** Click **Quick race** to join a shared waiting room with
   strangers. The race starts when 6 players are in, or 15 seconds after the
   first player joined, whichever comes first. Empty lanes are filled with
   **computer horses**. A quick race is always Medium difficulty.
3. **Solo practice.** Just the player, any difficulty, no waiting. It can
   optionally add computer horses. It does not need the server once the page
   has loaded, and still works if the game server is unreachable.

### Typing

- Everyone in a race types the **same text**, picked at random from a
  built-in collection for the chosen difficulty:
  - **Easy:** short common words, lower case, no punctuation.
  - **Medium:** fun, silly sentences with normal capitals and punctuation.
  - **Hard:** tricky spellings, capitals, numbers and punctuation.
- Each correct letter moves the horse forward. Finishing the text means
  reaching 100 m. Progress = correct characters typed ÷ total characters ×
  100 m.
- A **wrong letter** makes the horse trip and flop (real physics). The
  wrong letter shows in red.
- While there are wrong letters, typing more letters adds more red letters,
  and each one needs its own Backspace. New letters never count as progress
  while any mistake is still showing.
- **A typo is a real time penalty (decided by the requester).** The horse
  flops immediately on the wrong letter, with no 1-second "is it really
  down?" wait as in Version 1.
  - When every wrong letter has been deleted with Backspace, the horse
    scrambles back up (the Version 1 get-up move).
  - This takes a **fixed 1.2 seconds**, the same for everyone.
  - Letters typed during those 1.2 seconds are ignored: not counted, not
    shown.
  - The server enforces the 1.2 s using its own clock, so the penalty is
    identical on every machine and on the leaderboard.
  - The typing panel shows "Getting up…" with a short bar during it.
  - So every typo costs the keystrokes to fix it plus 1.2 s. Accuracy beats
    panic-typing, and the horse always matches the text.
  - A typo deleted instantly still means a full flop and the full 1.2 s.
- Backspace on correct text does nothing. Progress never goes backwards.
- Typing fast and clean makes the horse gallop smoothly. Panic-typing makes
  it flop around.

### After the race

- The results screen shows place, **words per minute** (WPM; 5 characters =
  1 word), **accuracy** (correct keystrokes ÷ all typed keystrokes),
  **number of flops**, and **Race again** and **Back to menu** buttons.
- **Personal best:** the best WPM and accuracy for each difficulty, kept in
  the player's own browser. No account is needed. Beating it shows "New
  personal best!". It is lost if they clear their browser or switch device;
  that is accepted.
- **Leaderboard:** a public Top 20 per difficulty, with **Today** and **All
  time** tabs. It shows nickname, WPM, accuracy and date. Only results from
  online races (friend races and quick races) count. Solo practice never
  counts.

### Shareable links

- Each friend race has its own link. Opening the link goes straight to that
  race's join screen.
- The home page link is the site itself.

## Non-goals (this version)

- Accounts, logins, passwords, email.
- Chat between players.
- Phones and tablets with on-screen keyboards. Desktop browsers with a
  physical keyboard only. On a phone, the home page says so politely.
- Languages other than English.
- Spectating a race you're not in.
- Custom text written by the race creator.
- Prizes, payments, ads.
- An admin page or any tool to remove leaderboard entries after launch. The
  requester said "not yet". Only the built-in rude-word list protects the
  board for now.
- The old leg-key controls. They are removed from the game. The 3D world and
  physics horse stay.

## Anti-goals (these would make it a failure even if it "works")

- **Laggy or jerky horses.** Your own horse must never wait on the network.
  Other players' horses must move smoothly, not teleport.
- **Unfair results.** Whoever really finished first must be shown as first
  on every screen. The leaderboard must not be easy to fake by editing the
  page or pasting text.
- **Stuck forever.** No state where a player can't finish or leave: a
  disconnected friend, a race creator who never presses Start, a server that
  restarts mid-race, or a horse wedged on the track.
- **Waiting alone forever.** Quick race always starts within 15 seconds.
- **Too clumsy to be fun.** One typo means one flop, and Backspace always
  gets you up. A good typist should see a mostly clean gallop.
- **Hard to deploy.** The requester must be able to put it online following
  a short README, with one app on one hosting service.
- **Rude or offensive nicknames** shown on the public leaderboard.

## Constraints

- **Client:** three.js for the 3D and Rapier for the physics, reusing
  Version 1's `src/sim` and `src/render` code where it fits. Runs in current
  desktop Chrome, Edge, Firefox and Safari.
- **Server:** one Node.js app (Approach A below). It serves the website, runs
  the race rooms over WebSockets, and stores the leaderboard in a SQLite file.
- **Hosting:** one service such as Render, Railway or Fly.io, deployed from
  GitHub. The leaderboard file needs **persistent storage** (a disk or
  volume), because free tiers that wipe their disk on restart would empty
  the leaderboard. The README must say this plainly.
- **Scale target at launch:** comfortably handle about 200 players online at
  once on the smallest paid plan.
- **Cheat limits:** the server receives every keystroke as it happens and
  computes progress and results itself. A result over 250 WPM, or text that
  arrives faster than a human could type it (pasting), is thrown out. The
  page's own claims about its score are never trusted.
- 1 unit = 1 metre. The track is 100 m. These are carried over from
  Version 1.

## Approaches considered

1. **A: one Node.js app (chosen by the requester).** One program serves
   the page, runs race rooms over WebSockets, and keeps the leaderboard in
   SQLite. It is hosted on Render, Railway or Fly.io for about $5 a month.
   Fewest moving parts, and solid cheat protection because the server sees
   every letter. Very large crowds would eventually need a bigger plan.
2. **B: static website plus a ready-made realtime service** (Netlify or
   Vercel plus Supabase or Firebase). No server program of your own, and
   generous free tiers. But it means several accounts to juggle, and cheat
   protection is weaker or more fiddly because the logic lives in browsers.
3. **C: Cloudflare Workers + Durable Objects.** Cheap, fast and scales
   globally. But it is specialised and harder for the requester to change
   or hand over, and it is overkill for launch.

The designer recommended A, and the requester chose A. It fits "launch
soon" with the fewest parts and keeps the leaderboard trustworthy. Moving
to C later would only replace the server, not the game.

## The how, as decided with the requester

- Approach A, as above.
- The three ways to play, the 6-horse limit, the 15-second quick-race fill
  with computer horses, and Medium difficulty for quick races.
- The three difficulties and random built-in texts.
- Wrong letter → flop. Backspace each wrong letter → get up. No progress
  while mistakes are showing, and a fixed 1.2 s get-up penalty that the
  server enforces.
- No admin tool for the leaderboard yet.
- The results screen contents, personal best in the browser, and a public
  Top 20 per difficulty (Today / All time), from online races only.
- The server sees every letter (cheat protection). Over 250 WPM and pasted
  text are rejected.
- Free nickname choice, no accounts, rude words blocked.

## Designer's calls (not discussed with the requester; open to change)

- **The horse and the typing.** The typed progress is the official
  position. The 3D horse is still a real physics ragdoll. While the text is
  clean, every correct letter triggers the next leg step, and the horse is
  **led along** toward its official spot as if on a lead rope, so it always
  arrives at 100 m exactly when the text is finished.
  - On a typo the lead rope is let go and the horse genuinely trips and
    flops.
  - When the mistakes are deleted, the Version 1 get-up move stands it up at
    its official spot.
  - The "led along" pull is an assist that Version 1's rules did not allow.
    It is needed now because the typing, not the legs, decides where the
    horse is.
- **Other players' horses.** Each player's computer simulates only its own
  horse and sends its body pose about 15 times a second through the server.
  The others' horses are drawn from those poses, smoothed so they don't
  jitter. A horse whose updates stop is drawn standing at its last known
  spot.
- **Camera.** It follows your own horse, side-on, with the other lanes
  visible beside you, like Version 1. Your horse is always in the nearest
  lane on your own screen.
- **Typing panel.** A large panel across the bottom of the screen shows the
  text with done letters dimmed, the next letter underlined, and mistakes in
  red. It also shows live WPM and a small "Backspace to get up!" prompt
  while flopped.
- **Text length.** About 90 to 140 characters for Easy and Medium, and 110
  to 160 for Hard. At 40 WPM that is a race of about 30 to 45 seconds. At
  least 40 texts per difficulty at launch.
- **Computer horses.** They have names like "Hay Hay", "Sir Gallops" and
  "Neigh-thaniel", type at a random 25 to 75 WPM, make a mistake about
  every 40 to 80 letters, and take 0.5 to 1.5 seconds to fix it. They never
  appear on the leaderboard.
- **Race rules.**
  - 3-2-1-GO countdown.
  - Keys before GO are ignored.
  - The race ends when everyone has finished, or 60 seconds after the
    winner finishes. Unfinished players are shown as "DNF" with their
    distance.
  - Order is decided by the server's clock.
- **Friend race lobby.**
  - Shows everyone's nickname and horse colour.
  - If the creator leaves, the next player becomes the creator.
  - A lobby with nobody in it is deleted after 10 minutes.
  - People who open the link after the race has started wait for the next
    round. Pressing "Race again" keeps the same link and the same group.
- **Disconnects.** A player who drops out mid-race is shown as "left" and
  the race carries on. If the server restarts mid-race, every page shows
  "Connection lost — back to menu" rather than freezing.
- **Room codes.** Four characters, with no easily confused letters (no
  0/O or 1/I/L).
- **Nickname.**
  - 2 to 16 characters: letters, numbers, spaces, `_` and `-`.
  - Rude words are blocked with a built-in list.
  - Remembered in the browser for next time.
- **Leaderboard "Today"** means today in UTC. Each nickname appears once per
  board, with its best result.
- **Look.** The home page uses the same sunny racecourse as the 3D
  background, with big friendly buttons (Quick race, Race with friends,
  Practice, Leaderboard) in the style of Version 1's on-screen display.
- **Sound.** Version 1's sounds, plus a soft click per correct letter and a
  "bonk" on a typo.

## Left to the builder

- Exact WebSocket message formats, update rates and smoothing.
- How "led along" is tuned so it looks natural, and how a step is triggered
  per letter.
- The SQLite layout and the hosting-specific config files.
- The writing of the texts and the rude-word list.
- How "too fast to be human" is measured beyond the 250 WPM ceiling.

## How we know it is done

- `npm start` runs the site locally. Two browser windows can make and join
  a friend race by link, and both see both horses race.
- Quick race with one real player starts within 15 seconds with computer
  horses.
- Solo practice works with the server stopped.
- A typo flops the horse. Further letters do nothing except add red
  letters. Backspacing all red letters gets the horse up.
- Finishing the text puts the horse over the 100 m line, and the results
  match on every player's screen.
- Leaderboard shows online results only. A scripted "player" that sends
  text at 400 WPM, or a whole sentence at once, is rejected.
- The README walks through deploying to one hosting service, including
  persistent storage for the leaderboard.
- The requester plays a race against a friend and laughs.
