# The heart rate ride

The rider connects a heart rate strap or watch, picks a number of beats a minute, and rides on a road that is made up on the spot: it goes up
when the heart is too slow and gets flat or drops when it is too fast. "Go faster", "Go slower" and "Perfect" stand at the top of the picture
and are spoken aloud. A trainer feels the hills too.

| File | What it does |
|---|---|
| `src/courses/heart.json` | The ride in the list (`made: true`: no map file, no laps, no ghost, no turning round) |
| `src/made/land.js` | A new land for every visit, from a number (the seed): a level ring road of about 7.6 km, fields, walls, woods, farms, animals |
| `src/made/hills.js` | How steep the road is, metre by metre. What is right in front of the wheel stays; further on it moves towards the slope that is wanted |
| `src/made/lift.js` | Puts the hills into the picture: a few lines are added to every corner program of this ride, the land itself stays as built. The rider is always at height zero, so one can climb for ever |
| `src/made/steer.js` | The steering: where the heart is going to be in 22 seconds, the slope this rider needs (learnt while riding), limits (+9 %, −5 %, a gentle first minute), what to say. And the pretend heart |
| `src/made/coach.js` | The words, the voice (the browser's own), and the strip with the road that is being made |
| `src/made/setup.js` | The card on the home page: strap or watch, the number, help for each make of watch |
| `src/made/aim.js` | What is kept of a ride: the number and the seconds each word stood there |

A watch that broadcasts is often held by its maker's own app on the phone as well, and some refuse the first order on every connection.
`src/devices/sensor.js` therefore asks several times, on each new connection in another way (at once; the battery first; after longer rests), remembers
what worked, and when a connected watch stays silent asks more and more seldom. Every step can be copied ("Copy a report", see docs/page.md).

Rules: nobody's heart rate or age is guessed or kept without being entered; without a heartbeat for 8 seconds the road goes level; more than 8 beats
too fast and it never goes uphill; the pretend heart never counts for badges or records and is never written into a ride file. The ride file for
Strava has no places in it, because the road is nowhere on earth (`src/ride/fitfile.js`).

Cars: this ride has one road and nothing else, so `createTraffic(…, { quiet: true })` keeps it lonely: five cars at most, at the road's own `pace`, which appear out
of sight and pass the rider only when they can see far enough. The rider never has to leave their side of the road.

Tests: `tests/made.test.js` (land, hills, steering with different kinds of riders, cars), `page/test/heart.cjs <address> pretend <quality> laptop|phone`, and
`xvfb-run node page/test/heart.cjs <address> strap <quality> laptop` with a made-up strap and trainer over Bluetooth. `?dev=1&seed=22` gives a certain land.
