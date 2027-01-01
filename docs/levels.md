# The levels: ten made-up worlds, each one harder

A level is a race from a start to a finish against 19 made-up riders on a made-up road. Whoever comes in among the first ten passes, and the next world opens. The
third place gives two stars, a win three. The four real rides and the heart rate ride are not touched by any of this.

## What decides whether you pass

- The first `GOES` (10) of `OF` (20) pass: `src/race/levels.js`.
- With a trainer the riders are set to the strength of your own legs: your best 20 minutes of earlier rides, or what you say when the game asks ("How strong are your
  legs?"). Level 1 asks for about 62 % of that from the tenth rider, level 10 for all of it. The watts of the tenth are worked out when you ride a level for the first
  time and then stay as they are, and the card says them openly. Nothing is made easier or harder in secret while you ride.
- Without a trainer nobody has to do anything: the rider pedals on their own, a little harder than the tenth, and harder where something asks for it
  (`src/race/alone.js`), so everything along the road happens. That is looking round: no stars, nothing opens, and every world that is finished can be looked at. (There
  used to be a PUSH button. What was won with it is kept, with silver stars, and still opens the next level.)
- The film before the start ends with the goal: what you have to do, what opens then, what the stars are for, and the watts of the tenth.
- The riders' times come from the same physics as yours; they do not wait for you and do not hurry because of you (`src/race/race.js`, `rivals.js`).

## What happens along the road (`src/race/moments.js`, `level.js`)

A part of the world that wakes up when you push; something to catch (a paper crane, a glass butterfly: `crane.js`, `butterfly.js`; it gives a tail wind for 15
seconds); animals that join you one by one when you ride evenly, whatever your pace (white swans, swallows: `company.js`; all of them together give a tail wind too); a
sprint and a climb where everybody gets a time; a view; the last kilometre and the last 200 metres. Riding behind somebody saves a part of the wind. Help only ever helps: nothing slows you down.

## On the screen while you ride (`strip.js`, `race.css`)

One slim row at the top: your place, everybody as a dot, and how far it is to the next thing that matters. A sentence appears under it only when something changes, and goes
away by itself. What there is to do stands at the left edge, under the numbers of the ride: big for a few seconds, then small. The middle of the picture stays free.

## What the road is made of (`src/worlds/ways.js`)

A world lists its surfaces in `ways(G)`: from where to where, and which kind (stone slabs, sand, crushed shells, cobbles, gravel, boards, glass). Every kind looks different,
has its own soft knocks under the tyres (never a hiss) and, from level 3 on, rolls a little easier or harder for everybody; the trainer feels it as a small slope. In levels 1
and 2 it only looks and sounds different, because their times are on the leaderboards already. `own: 1`: the world draws that piece itself (a bridge, the glass road).

## The top of a climb

Every hard climb ends with a view. A `view` moment with `out: { turn, up, back, secs, dip }` lets the camera rise and look round for a few seconds (`lookOut` in
`src/ride/camera.js`), calmly, and come back by itself. `W.crowd(G)` says where people stand besides the climbs, `W.quiet(G)` which climbs have none.

## Calm patterns

Nothing on the road may flicker. At 35 km/h the wheels pass ten metres a second, so a line across the road every 30 cm is a flash 33 times a second. Patterns across the road
fade with speed (`calm()` in `src/world/shared.js`: it knows how many metres of road pass per drawn picture), lines along the road may stay; planks lie along the road, stones are of
all shapes (`flagsAt()`), and posts in a row beside the road throw no shadows across it.

Shade of leaves on the road is drawn out along the way you go, as a film camera would (`GO_GLSL` in `src/world/shared.js`), all but the rider's own shadow. Finely cut leaves beside
the road (palms) throw the shadow of a simpler shape: `many(kit, places, { shadow: 'only' })` draws nothing but its shadow.

In the light way of drawing, things high above the land (a bridge over a gorge and who rides across it) ask for the sun over the land itself: a world says `export const tall = true`.
Look at every new world in the light way too (`?q=lite`), not only in the full one.

## A world (`src/worlds/`)

`lay.js` lays the land, the lake and the road from a plan; `blossom.js` is the plan of Blossom Valley with its light (`mood`), its trees (`dress.js`), its things
(`blossom-things.js`) and its film and moments (`blossom-story.js`). Lavender Evening has the same files (`lavender*.js`) and four of its own: fields that stand in rows
(`rows.js`), balloons (`balloons.js`), butterflies (`flutter.js`) and its sounds, built from the kit in `sounds.js` (insects, bells, water, fire, bees). Turquoise Coast (`coast*.js`) has cliffs (`rocks.js`),
a sea (`sea.js`) and the road of glass under it: `tube.js` (where it runs), `under.js` (the glass and the light), `deep.js`, `reef.js` and `sealife.js` (what lives
there). While the eye is under water the world says `works.wet`, and the mist of the land is switched off. `index.js` says
which world belongs to which level. A new world needs: its own plan file, an entry
in `index.js`, `src/courses/level-<n>.json` and a small picture in `src/race/pictures/`. `"hidden": true` in the course file keeps it off the home page (it can still be
opened with `?dev=1&drafts=1`).

## Saved on the device

`hb.levels.v1`: what you told the game about your strength, and for every level the tries, the watts of the tenth and your best result (`legs`; `hand` is only read, see above). Every race
is also an ordinary ride with its own page.

## Tests

- `node --test tests/race.test.js`: the rules, the riders' times, riding without a trainer, the moments.
- `node --test tests/worlds.test.js`: lays out every world that is finished and rides along it: length and climb as it says, no step and no tight bend, nothing on the road,
  never more than half a kilometre without something to do, the same land every time. (`DRAFTS=1`: also those that are still hidden.)
- `node page/test/levels.cjs <address> round lite phone` (looking round without a trainer), `… <number of the level> lite phone` (a race with made-up legs) and
  `xvfb-run node page/test/levels.cjs <address> trainer low laptop`: the whole way through on the page, with pausing, leaving, a trainer that drops out, and the pages after
  the ride.
