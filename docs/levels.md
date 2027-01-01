# The levels: ten made-up worlds, each one harder

A level is a race from a start to a finish against 19 made-up riders on a made-up road. Whoever comes in among the first ten passes, and the next world opens. The
third place gives two stars, a win three. The four real rides and the heart rate ride are not touched by any of this.

## What decides whether you pass

- The first `GOES` (10) of `OF` (20) pass: `src/race/levels.js`.
- With a trainer the riders are set to the strength of your own legs: your best 20 minutes of earlier rides, or what you say when the game asks ("How strong are your
  legs?"). Level 1 asks for about 62 % of that from the tenth rider, level 10 for all of it. The watts of the tenth are worked out when you ride a level for the first
  time and then stay as they are, and the card says them openly. Nothing is made easier or harder in secret while you ride.
- Without a trainer you hold the PUSH button (or the space bar) until the breath runs out (`src/race/push.js`). Those results are kept apart and their stars are silver.
- The riders' times come from the same physics as yours; they do not wait for you and do not hurry because of you (`src/race/race.js`, `rivals.js`).

## What happens along the road (`src/race/moments.js`, `level.js`)

A part of the world that wakes up when you push; something to catch (a paper crane, a glass butterfly: `crane.js`, `butterfly.js`; it gives a tail wind for 15
seconds); animals that join you one by one when you ride evenly, whatever your pace (white swans, swallows: `company.js`; all of them together give a tail wind too); a
sprint and a climb where everybody gets a time; a view; the last kilometre and the last 200 metres. Riding behind somebody saves a part of the wind. Help only ever helps: nothing slows you down.

## A world (`src/worlds/`)

`lay.js` lays the land, the lake and the road from a plan; `blossom.js` is the plan of Blossom Valley with its light (`mood`), its trees (`dress.js`), its things
(`blossom-things.js`) and its film and moments (`blossom-story.js`). Lavender Evening has the same files (`lavender*.js`) and four of its own: fields that stand in rows
(`rows.js`), balloons (`balloons.js`), butterflies (`flutter.js`) and its sounds, built from the kit in `sounds.js` (insects, bells, water, fire, bees). `index.js` says
which world belongs to which level. A new world needs: its own plan file, an entry
in `index.js`, `src/courses/level-<n>.json` and a small picture in `src/race/pictures/`. `"hidden": true` in the course file keeps it off the home page (it can still be
opened with `?dev=1&drafts=1`).

## Saved on the device

`hb.levels.v1`: what you told the game about your strength, and for every level the tries, the watts of the tenth and your best result, with the legs and by hand. Every race
is also an ordinary ride with its own page.

## Tests

- `node --test tests/race.test.js`: the rules, the riders' times, the button, the moments.
- `node --test tests/worlds.test.js`: lays out every world that is finished and rides along it: length and climb as it says, no step and no tight bend, nothing on the road,
  never more than half a kilometre without something to do, the same land every time.
- `node page/test/levels.cjs <address> hand lite phone` and `xvfb-run node page/test/levels.cjs <address> trainer low laptop`: the whole way through on the page, with
  pausing, leaving, a trainer that drops out, and the pages after the ride.
