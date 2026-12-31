# The other riders and the leaderboards

Sixty made-up riders, from about 80 to about 400 watts, ride along on every real course (forty of them in the parks, where the lap is short). Everybody has a
name, a town, a kit, a bike and a weight of their own and rides by the same rules as you: the same hills, bends and air. They are never sent home to let you win, and
nothing about them depends on how strong you are.

| File | What it does |
|---|---|
| `src/ride/club.js` | Who they are: name, usual watts, weight, build, kit, bike. All made up |
| `src/ride/field.js` | How they ride: watts over hills and bends, tired legs, who goes past whom on which side, the gaps in seconds, your place. No drawing in here, so it runs in the tests |
| `src/ride/room.js` | How much room there is beside the line of a ride |
| `src/ride/others.js` | The two together for the game: who takes part, what they see of the cars, best laps, the switch (`hb.others` in the browser's store, on by default) |
| `src/ride/fieldview.js` | How they are drawn: one call each for bodies, bikes and wheels, three levels of detail, shadows |
| `src/ride/field.bin` | Lighter versions of your own rider's body, made by `tools/rider/field_levels.mjs` from `rider.bin` |
| `src/ui/board.js` | The board while riding (your place, who is in front and behind) and the names over the riders |
| `src/ui/placing.js` | Places, gaps, and what is kept of them with a ride |
| `src/ui/leaders.js` | The result after the ride and the course's leaderboard (everybody's best lap with yours among them) |

Rules that must stay:

* Your own ride is never touched: not your speed, not your line. The others go round you, wait behind you or make room (at least 70 cm beside you).
* Your place counts the metres since the start, not the laps, so it also holds after turning round and in a ride with a start section.
* They ride on while they are switched off. Whoever is switched on again is where they would have been.
* On roads the cars keep off the side that is being ridden (`closed()` in `src/world/traffic.js`), as at a race, and brake for everybody. If a touch cannot be avoided, the made-up
  rider fades for a moment (`thin`).
* Whoever the camera is about to go through is not drawn, and whoever rides between the camera and you is only hinted at (light graphics: left out).
* A ride keeps `place` and `of` in its short record and the whole order in its tape (`field`: number of the rider, metres, seconds from you).
* The heart rate ride has no other riders: its road is made up for one person.

Numbers (December 2026): at most 8 parts more to draw, 130 thousand triangles more with everybody at the start and 10 to 70 thousand later, less than half a millisecond of sums.

Tests: `tests/field.test.js` (25 minutes of riding with a beginner, a middling and a strong rider: nobody ever touches you), `tests/leaders.test.js`. `?dev=1&seed=7` gives the same
order at the start every time.
