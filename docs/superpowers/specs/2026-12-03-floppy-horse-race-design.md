# Floppy Horse Race — Design (Version 1)

Date: 2026-12-03

## Intent and why

A 3D browser mini game where two people race horses over 100 m, but nobody
"drives" the horse. Each player moves their horse's four legs one at a time
by tapping keys. The horse is a real physics ragdoll, so bad leg timing makes
it stumble, do the splits, or roll onto its back.

The point is laughter. The players should be laughing at how clumsy their
horses are. Surviving the track matters more than racing well: getting to the
finish line at all is an achievement, and beating the other player is the
bonus.

## Who it is for

Two friends sitting at one computer, sharing one keyboard. The person asking
for this is not a programmer; they will judge it by playing it.

## Goals

- Two horses side by side on a straight 100 m track, one per player.
- Each leg is controlled by two keys: **Lift** and **Stomp** (8 keys per
  player, 16 in total).
- Flopping comes from real physics, not from pre-made fall animations. Every
  fall should be able to look different.
- A horse that has fallen over can always get back up, at a cost of a few
  seconds.
- First horse across the 100 m line wins. Show both players' times.
- Opens as a web page with nothing to install.

## Non-goals (Version 1)

- Online play. (Planned as Version 2, see below.)
- The third key per leg (12-key horse). (Version 2.)
- Computer-controlled horses.
- Obstacles, curves, or anything on the track other than the two horses.
- Phones, tablets, touch controls, gamepads.
- Menus, settings, horse customisation, saved high scores.

## Anti-goals (these would make it a failure even if it "works")

- **Too clumsy.** A horse left alone must stand still without falling over.
  A horse stepped carefully, one leg at a time, must be able to walk the
  whole 100 m without falling. Falls should come from rushing or from
  mistakes.
- **Stuck forever.** No state where a player cannot recover and has to
  reload the page.
- **Canned falls.** Falls that are scripted or look the same every time.
- **Jammed keyboard.** A design that needs many keys held down at once, so
  that one player's keys stop the other's from registering.
- **Unfair lanes.** One player having an advantage from their lane or their
  key layout.

## Constraints

- Uses three.js for the 3D (the requester asked for this by name).
- Runs in a current desktop browser (Chrome, Edge, Firefox, Safari) with a
  physical keyboard.
- All leg control is by key **taps**. Holding a key does nothing extra.
- Real-world scale: 1 unit = 1 metre. The track is 100 m from start line to
  finish line. The horse is roughly real horse size (about 2.4 m long,
  about 1.6 m at the shoulder).

## Approaches considered

1. **Real physics (chosen).** The horse is a true ragdoll in a physics
   engine: real weight, joints, gravity, friction. Falls are unscripted and
   surprising. The risk is that it is hard to tame and becomes too clumsy.
2. **Faked physics.** Hand-written tipping rules and pre-made fall
   animations. Easy to control, but falls repeat and stop being funny.
3. **Real physics with a hidden balance helper.** A real ragdoll plus an
   invisible force that keeps it upright until the player really messes up.
   Recommended by the designer as the safest route to "not too clumsy".

The requester picked **1, real physics**. That means no hidden force holding
the horse upright during play. "Not too clumsy" therefore has to come from
how the horse is built: a wide stance, a low centre of weight, legs that
hold their pose firmly, and grippy hooves. These are the tuning dials. The
one place a physics assist is allowed is the get-up move (below), because
the requester asked for a guaranteed way to stand up again.

**Where the line is (decided by the requester: the "loose" reading).**
Not allowed: any force that stands the horse up or holds it upright during
play, and any scripted or pre-made fall. Allowed: building the horse to be
naturally stable, like a toy that is hard to knock over. That includes a
heavy belly or ballast placed low, stiff joints, damping on the body's
wobble, legs that settle back under the body after a step, and joint
targets that react to how the body is leaning.

## The how, as decided with the requester

### Controls (approved)

Each leg has two keys. Lift then Stomp is one step.

| Leg | Player 1 Lift / Stomp | Player 2 Lift / Stomp |
|-----|----------------------|----------------------|
| Front left  | Q / W | U / I |
| Front right | E / R | O / P |
| Back left   | A / S | J / K |
| Back right  | D / F | L / ; |

- **Lift:** the leg pulls up off the ground and swings forward.
- **Stomp:** the leg drives down and backward, pushing the horse forward.
- Stomp on a leg that has not been lifted does nothing useful.
- Lifting too many legs at once leaves the horse with too little support,
  and it tips. That is physics, not a rule.

### Getting back up (approved)

- When a horse is on its side or back and not recovering by itself, a large
  prompt appears for that player telling them to mash their get-up key.
- Mashing makes the horse kick and heave and fills a meter. When the meter
  is full, the horse is pushed back onto its feet, standing, at the spot
  where it fell (never moved forward).
- This should cost roughly 3 to 5 seconds.
- Designer's call: get-up key is **Space** for Player 1 and **Enter** for
  Player 2.

### The race (approved)

- Straight 100 m track, two lanes, horses start side by side.
- 3-2-1-GO countdown. Leg keys do nothing before GO.
- A horse finishes when its body crosses the finish line, in any position,
  including sliding over it upside down.
- First across wins. The race keeps going until the second horse finishes
  or the players restart.

## Designer's calls (not discussed with the requester; open to change)

- **Physics engine:** Rapier (the 3D build that runs in the browser).
- **Delivery:** one web page. It must work when opened from a plain file or
  hosted as a single page, so the libraries are bundled into the page
  rather than fetched from another site at play time.
- **Horse body:** a blocky, toy-like horse. One body, a neck and head, and
  four legs, each with a hip joint and a knee joint driven by motors.
  Simple shapes, clearly a horse, two clearly different colours so each
  player knows which is theirs.
- **Horses can bump each other.** Lanes are next to each other with no wall
  between them, so a flailing horse can knock into its rival. Low rails on
  the outer edges stop horses leaving the track.
- **Camera:** one shared camera from the side and slightly above, showing
  both horses, pulling back as they get further apart.
- **On screen:** each player's distance (metres), a race timer, a progress
  bar of the 100 m with both horses marked, and a key guide per player
  where each leg's keys light up when tapped and show whether the leg is
  currently lifted or down.
- **End of race:** winner banner, both times, and "press Esc to race
  again". Esc restarts at any time. (Not R, because R is one of Player 1's
  leg keys.)
- **Pace target (decided by the requester):** a clean run of 100 m takes
  about **500 taps** per player, not 1,000. That is about 62 full four-leg
  cycles, so each cycle moves the horse about 1.6 m and each stomp about
  0.4 m. The legs are therefore stronger than a real horse's walk: a stomp
  is a firm kick. The push must come from the leg itself through the
  physics, not from an added shove on the body. At a comfortable 5 to 8
  taps per second this is a race of roughly 1 to 2 minutes, plus time lost
  to falls.
- **Sound:** a few simple generated sound effects (hoof thuds, a thump on
  falling, a finish fanfare) if cheap to add. No music. Not required.

## Getting ready for Version 2 (do not build now)

Version 2 will be online, two or more players, each on their own computer
with their own horse and the full 12 keys (pull up, stretch forward, stomp
per leg). To avoid a rebuild later:

- The horse takes "leg commands" (which leg, which action) and does not
  know they came from a keyboard. Later those commands can arrive over the
  internet.
- The set of leg actions is a list that can grow from two to three.
- The number of horses and lanes is not hard-wired to two.

## Left to the builder

- Exact sizes, weights, joint limits, motor strengths and friction values.
  Tune until the anti-goals are met.
- How "fallen and not recovering" is detected.
- The look of the track, sky, lighting and the on-screen text.
- How libraries are bundled into the page.

## How we know it is done

- Page loads with no errors and shows two horses at the start line.
- Left untouched for 30 seconds after GO, both horses are still standing.
- A slow, careful, scripted key sequence (one leg at a time) moves a horse
  forward 100 m without falling, in roughly 500 taps (400 to 650 is fine).
- Mashing random leg keys quickly makes a horse fall within a few seconds.
- A horse placed on its back shows the get-up prompt, and mashing the
  get-up key stands it up again every time.
- Both players can tap keys at the same moment and both register.
- Crossing 100 m shows the winner and times; Esc starts a fresh race.
- The requester plays it and laughs.
