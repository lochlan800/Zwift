# Making a new course: the process

You send a course map and say which course. Claude builds the ride, checks it, shows you **one** approval pack, and publishes once you say yes.

This document is the playbook Claude follows each time. It was put together from a review of how Horbury Loop and Thornes Park XC were actually built (four reviewers: corrections, app, data pipeline, tracing). Each section names the lesson behind it.

---

## 1. What you send

| You send | Example | Needed? |
|---|---|---|
| The course map: race flyer, event map, screenshot with the route drawn on it, or a GPX file | the Thornes Park flyer | yes |
| Which course on it, if it shows more than one | "the large lap", "the 3-lap race" | if there's a choice |
| Where it is: place name or postcode | "Thornes Park, WF2 8TY" | yes, if it's not printed on the map |
| Anything a map can't show | "the climb goes up along the tree line, not straight across" | optional, but it saves a round |

That's all. Claude doesn't need corner coordinates, control points or LiDAR tile names from you.

**Your map stays reference only.** It is kept in a private working folder and never copied into the game, its pictures or its code. This applies to flyers, your photos and screenshots alike.

---

## 2. The stages

```
 intake ─► area data ─► trace ─► build ─► gates ─► approval pack ─► (your one check) ─► publish
             │                     ▲         │
             └─ LiDAR you download │         └─ any fail: Claude fixes and re-runs before you see anything
                (only if needed)   └─ your corrections come back as "overrides" and re-run from here
```

### 2.1 Intake
1. Claude makes a course id (`^[a-z][a-z0-9-]{1,31}$`, for example `pontefract-xc`). It is permanent, because ghosts and stats are stored under it.
2. Claude saves every input to `courses/<id>/inputs/`. That folder is git-ignored and never shipped.
   - *Lesson: the Thornes flyer and the screenshots were scattered across scratch folders.*
3. Claude reads the map's legend and records what it says in the course spec as **claims**:
   - the letter sequence for each lap;
   - the stated distances;
   - the lap count;
   - the route colours;
   - start and finish;
   - arrows, if there are any.

   The geometry is then checked against these claims, so they aren't trusted blindly.

### 2.2 Area data
1. **LiDAR** (1 m DTM and First Return DSM, Defra composite 2022).
   - `python3 -I tools/osgrid.py --points courses/<id>/trace.json --have <zip dir>` lists the 5 km OS tiles the course needs and the exact zip names.
   - **`python3 -I tools/fetch_lidar_zip.py` downloads them** (with `HORBURY_AREA` set): the plain public links behind the tile names on https://environment.data.gov.uk/survey, one at a time. Nothing is needed from you. First used at Rothwell: four zips in under a minute.
   - The coverage service that `fetch_lidar.py` talks to has been refusing requests (HTTP 429), so the zips come first.
   - Fallback, if the site refuses the zips too: you get the list of names and download them yourself.
   - For that fallback: the zips are 60-75 MB each and the chat takes files up to 30 MB. So Claude makes a private drop-box page for the area (`tools/course/lidarbox/make.py --features … --out page.html`, declared with `db`). You choose the zips there; the page cuts out just the area on your phone and saves about 3-5 MB a file. It carries on where it stopped if the signal drops, and says which files are still missing. Claude saves its `parts` and `chunks` collections to files, then `lidarbox/unpack.py --out DIR <saved files>` checks them and writes GeoTIFFs for `import_lidar_zip.py`. Heights are kept to 1 cm.
   - If the fallback is needed, Claude asks for it straight after intake, so it isn't left until the end.
   - *Lesson: getting the data was the biggest cost last time.*
2. **Map data.** Buildings, roads, paths, water and land use come from Overture Maps, or OpenStreetMap through Overpass if Overture is unreachable. No action from you.
3. **Area bundle.** The world is cut to a **corridor** round the course (about ±600 m of detail, with a wider low-detail backdrop) rather than a big rectangle.
   - A 2 km lap needs roughly 3 × 3 km.
   - Size budget: about 213 KB per km² of world.
   - Courses close together share one area bundle. Horbury and Thornes share `wakefield`.
4. **A new area** is one small file, `tools/areas/<id>.json`: the box on the OS grid, the local origin, where to put the files, how many trees, and a height to check. Then, with `HORBURY_AREA=<id>` in front of each:
   ```
   python3 -I tools/fetch_overture.py        # buildings, roads, land use
   python3 -I tools/fetch_lidar_zip.py       # the LiDAR zips -> data/areas/<id>/zips
   python3 -I tools/import_lidar_zip.py data/areas/<id>/zips/*.zip
   python3 -I tools/fetch_lidar.py
   python3 -I tools/build_features.py
   ```
   Drafts go to `data/areas/<id>/out` (not committed). They move to `src/areas/<id>` only when the course is approved.
   - `fetch_lidar.py --stand-in` can draft an area from coarser heights so the tracing can start. It must never be the ground the user approves: at Middleton the stand-in had a false 5 m step across the course, which the grade gate caught.

### 2.3 Trace: the map becomes a line on the ground
1. **Extract.** Find the map panel, the route colours (from the legend), the dashes, the letter discs, the start/finish markers and any arrows. Join them into a route graph in map pixels.
   - Prototype on the real Thornes flyer: median **1.8 m** from hand-read corners, with no manual input.
2. **Order of travel.** List every way round that visits the letters in order and uses each drawn line once.
   - Rule out any that **cross themselves** at a junction visited twice.
   - Rank the rest by how close they come to the stated lap length.
   - If two are within 2 %, that becomes a question in the approval pack.
   - *Lesson: this would have caught Thornes correction #1, "turn right at B", automatically.*
3. **Georeference.** Match the map against the LiDAR tree canopy (for photo maps) or against roads and paths (for drawn maps), with no hand-picked points.
   - Accept only if the local residual is ≤ 6 m, the scale differs by ≤ 2 % between x and y, and rotation is within ±1°.
   - Fallback: three or more named landmarks with a least-squares fit and residuals shown. **Never two points silently.**
   - *Lesson: the two-point hand fit put the Thornes course area about 15 m too far west. That error caused correction #3, "far side of the avenue".*
4. **Snap to rideable ground.** Use mapped paths, tracks and roads, plus an open-ground lattice for cross-country, kept close to the drawn line.
   - Buildings, water and walls are forbidden except at mapped crossings.
   - The line may not jump to the other side of a tree row or hedge from the side it was drawn on.
   - Road courses follow the road graph in the direction of travel, keep left, and respect one-way streets.
   - Letters are hard via points. At a junction visited twice, a pass that goes straight over stays on the point; a pass that turns there rounds its bend at the corner radius, so it can sit a few metres off (two passes turning at opposite corners of a crossroads never share a point).
   - Corners are eased to 7 m (XC) or 10 m (road), measured the way the game measures them: heading change over 5 m either side.
   - *Lesson: B was stored as two points 15 m apart, which was never checked.*

7. **Straight-edged flyers.** When the route is drawn as straight lines between corners, `corners.py` fits each edge to the ink from roughly read corner positions, which is tighter than following dashes. With `--georef` it writes the order files `snap.py` reads, and `snap.py` then visits every drawn corner.
8. **Park paths** (Springhead Park): `snap.py --kind gravel` keeps to the mapped paths and drives and settles on their centre lines. `build.py` then draws the real path along the line, tarmac or crushed stone as the map data says for each stretch, instead of a grass trail, and the game tapes only the start area.
9. **A drawn map** (a screenshot of an online map): `georef_roads.py` matches every mapped road to the picture's road colour, scale and shift only, since those maps are north-up. At Rothwell the roads landed within 1.4 px (1.3 m) for 90 % of their length. Mask anything private in the picture, such as the blue dot for where the person is, before making anything from it.
10. **A start section ridden once, then a lap that repeats** (Middleton): trace both, snap the start section with `--open`, and give it to `build.py --lead`. The lap line sits about 25 m past the point where they meet, so the arch leaves the way in clear.

### 2.4 Build
- **The line.** Fillets the corners to the surface's minimum radius, resamples every 2 m and takes heights from the DTM. When the course loads, the game takes the traced line's wander from side to side out of it (`src/ride/smoothline.js`: at most 0.85 m off the road and 0.5 m on it), moves the painted trail with it, and keeps the traced distances, so best times and ghosts don't change.
- **Clearing.**
  - Trees standing on the riding line are removed and overhanging crowns trimmed.
  - Walls get gaps where the course goes through them.
  - Bridges stay level decks.
- **Dressing.**
  - Cross-country courses get tape, start/finish arches and checkpoint marks.
  - Road courses get traffic, and the rider swings round it. Traffic never slows the rider.
  - Sponsor boards and banners use only made-up brands.
- **App spec.** Writes `src/courses/<id>.json` (section 3.1) with `"picker": {"hidden": true}`. Until approval the course appears only with `?dev=1`.

### 2.5 Gates: automatic checks before you see anything
Every gate runs on the built line exactly as the game sees it. A **fail** is fixed and re-run by Claude. A **warn** is listed in the approval pack with the reason.

| Gate | Pass | Warn | Fail |
|---|---|---|---|
| Sustained grade (50 m) | XC ≤ 15 %, road ≤ 10 % | XC ≤ 20 %, road ≤ 15 % | above |
| Peak grade (10 m) | XC ≤ 22 %, road ≤ 15 % | XC ≤ 28 % | above |
| Self-crossing (not at a declared junction) | 0 | – | any |
| Junction visited twice: how far each visit strays beyond what its own bend needs (a turning pass rounds the corner, so it sits R(1/cos(turn/2) − 1) off the point) | ≤ 1 trail width | ≤ 4 widths (turned off early: asked in the approval pack) | above (missed the junction) |
| Close parallel passes (different parts of the lap side by side) | none | taped apart | – |
| Distance from the drawn line (p95 / max) | ≤ 10 m / ≤ 25 m | ≤ 40 m with a reason | above, unless overridden |
| Side of trees/hedges, compared with the map | ≥ 60 % agree | 40–60 % | < 40 % |
| Obstacles: buildings, water without a bridge | 0 | – | any |
| Trees removed | ≤ 2 per 100 m | ≤ 5 | above |
| Corner radius (heading change over 5 m either side, as the game's cornering speed uses) | XC ≥ 6 m, road ≥ 10 m | XC ≥ 4 m; any road corner (roads follow mapped junctions) | XC below 4 m |
| Length vs the map's stated length | ≤ 5 % | ≤ 10 % | above |
| Georeference residual | ≤ 6 m | ≤ 10 m | above |
| World conflicts: buildings on the road, trees on bridges, chalk off the road | 0 | – | any |
| Lap test | every rider ≥ 4 km/h, no stalls | a low-power rider under 4 km/h on a real climb | any stall, or a 350 W rider under 6 km/h |

**Lap test riders.** The lap test never assumes a body weight. It sweeps a grid of test riders: 50, 75 and 100 kg, each at 150, 250 and 350 W. This is test-only and never written to anyone's settings. It reports the worst case, so a 350 W rider never crawls and a light rider never stalls.
- *Lesson: Thornes stalled at 1.8 km/h on Lowe Hill, and that was only found after publishing.*

### 2.6 The approval pack: your one check
A single private page with:
1. **Your own map with the traced line drawn back onto it:**
   - numbered dots every 250 m;
   - arrows showing the direction of travel;
   - the map's letters circled;
   - any stretch more than 10 m from the drawn line highlighted, with the reason.
2. **A top-down hillshade and tree-canopy map** of the course, coloured by gradient.
3. **Ride-along screenshots** every ~150 m, plus one at each letter, each junction, and anywhere the line leaves the drawing by more than 20 m. Each one is captioned with the distance and gradient.
   - *Lesson: this view is what showed the Lowe Hill climb was wrong. No map can show that; only someone who knows the course can.*
4. **The lap-test results** across the test riders, with the elevation profile.
5. **At most three questions**, each tied to one picture. For example: "At B, the loop is anticlockwise (chosen) or clockwise?"

You reply **yes**, or mark what's wrong: draw on a screenshot, or say it in words. Corrections are stored as **overrides with reasons** (via points, a side of the trees, allow a steep bit), so they survive re-runs. Claude re-runs from the trace stage and the gates, then publishes. A second pack is shown only if a correction changed something the first one didn't cover.

### 2.7 Publish
- Set `picker.hidden` to false.
- Bump the course's `layout` if its riding line changed since the last publish, so old best laps and ghosts stop counting.
- Build, run the regression tests (`npm test`, the lap tests and the pick-flow test), then publish.
- The new area's map is a file beside the page (`data/map-<bundle>.<fingerprint>.json`), published with it. The page fetches it only when that ride is picked.
- Publish `index.html` together with every file in `dist/data/`, in one go, and take the old `data/` files with other fingerprints away in the same go: the page asks for exactly the names it was built with.

---

### 2.8 The commands, in order
Draft files live in `courses/<id>/` (inputs gitignored) or a scratch folder; nothing touches `src/` until approval.
```
python3 -I tools/course/extract.py  flyer.jpg --out route_px.json --debug route_extract.png
python3 -I tools/course/georef.py   flyer.jpg --route-px route_px.json --centre <E> <N> --out georef.json
python3 -I tools/course/order.py    --route-px route_px.json --georef georef.json --sequence Start,A,B,C,D \
                                    --letters "A:x,y B:x,y ..." --stated-m 2000 --out order.json
python3 -I tools/course/snap.py     --order order.json --georef georef.json --kind xc [--via "E,N:reason" ...] --out trace.json
python3 -I tools/course/build.py    --trace trace.json --id <id> --name "<name>" --region "<town, county>" \
                                    --out draft/features.json --report build.json --spec-out draft/<id>.json
node tools/qa/laptest.mjs           --spec draft/<id>.json --features draft/features.json --json laptest.json
python3 -I tools/course/gates.py    --features draft/features.json --line <id> --kind xc --stated-m 2000 --junction B \
                                    --lap-test laptest.json --json gates.json
```
Then the approval pack:
```
python3 -I tools/course/preview.py  --spec draft/<id>.json --data draft/data --out draft/preview     # new area: --data draft/<area id>
node tools/qa/rideshots.cjs         --page draft/preview/index.html --course <id> --every 150 --out draft/shots
python3 -I tools/course/pack.py     --flyer flyer.jpg --georef georef.json --order order.json --trace trace.json \
                                    --data draft/data --line <id> --build build.json --gates gates.json \
                                    --laptest laptest.json --shots draft/shots --title "<place> course check" --out draft/pack
```
`draft/pack/index.html` is published as a private page (with `files.json` as its files and the `db` capability). The page saves to three collections: `answers/<question id>` (`choice` yes/no, `note`), `fixes/<id>` (a pin: `e`, `n` OS grid metres, `note`, `map`) and `verdict/main` (`choice` publish/changes, `note`). Claude reads them back; each pin becomes `--via "E,N:note"` and the chain re-runs from `snap.py`, then a new pack goes out. A "publish" verdict with no open pins means: copy the draft line into `src/data/features.json`, set `picker.hidden` to false in the spec, move it into `src/courses/`, run the regression rides and publish the game.

## 3. File formats

### 3.1 App course spec: `src/courses/<id>.json` (built into the game)
```json
{
  "id": "thornes", "name": "Thornes Park XC", "region": "Wakefield, West Yorkshire",
  "kind": "xc",                    // road | xc | mtb | gravel
  "topology": "loop",              // loop | p2p
  "laps": 0,                       // 0 = lap repeats while you ride; n = an n-lap race with a finish
  "surface": { "crr": 0.022, "cornerMu": 0.35 },        // rolling resistance; tyre grip for corner speed (null = no limit)
  "world": { "bundle": "wakefield", "line": "xc" },      // area bundle + line in it; optional from/to (metres) for part of a line
  "layout": 4,                     // bump when the riding line changes
  "storage": null,                 // legacy key override (Horbury only)
  "dressing": { "riderAvoidsTraffic": false, "xcCourse": true },
  "hud": { "lapCounter": true },
  "picker": { "label": "Thornes Park XC", "blurb": "a cross-country lap round Thornes Park", "sub": "Grass",
              "badge": "Cross country", "icon": "xc", "order": 2, "hidden": false, "desc": "…" },
  "stats": { "lengthM": 2041 },
  "source": { "flyer": "race flyer (reference only, never shipped)", "approved": "2026-12-16" }
}
```
Storage keys come from the id and layout: ghost `hb.ghost.<id>.v<layout>` locally and `ghost-<id>-<layout>` in your private store. `src/courses/registry.js` validates every spec and refuses duplicate ids or keys. Unit tests: `npm test`.

### 3.2 Pipeline course record: `courses/<id>/course.json` (in git; inputs beside it are not)
```json
{
  "id": "thornes", "kind": "xc", "topology": "loop",
  "area": { "name": "wakefield", "place": "Thornes Park, Wakefield", "postcode": "WF2 8TY" },
  "inputs": ["inputs/flyer.jpeg"],                       // reference only, never copied
  "legend": { "laps": [ { "name": "large", "sequence": ["Start","A","B","C","D","E"], "colours": ["white","orange"], "stated_m": 2000 } ],
              "chosen_lap": "large", "arrows": false },
  "georef": { "method": "canopy", "affine": [[1.5422, -0.0087, 431901.7], [0.0013, -1.5332, 420190.0]],
              "residual_median_m": 5.2, "anisotropy": 0.006, "control_points": [] },
  "line": { "mode": "trace", "snap": "open_ground", "width_m": 5, "corner_radius_m": 7 },
  "overrides": [ { "type": "via", "points": [[432470, 419760]], "reason": "climbs Lowe Hill along the tree line", "source": "user" } ],
  "trace": { "points_en": "trace.json", "len_m": 2041, "junctions": [ { "name": "B", "visits": 2 } ] },
  "gates": "gates.json",
  "approval": { "status": "approved", "date": "2026-12-16" }
}
```
`line.mode` is `trace` (from a map or GPX), `waypoints` (road routing between points) or `corners` (a hand-placed polyline, the Thornes v1–v4 method kept as a fallback).

---

## 4. What's built and what isn't
| Piece | Status |
|---|---|
| Course registry in the app (specs, picker, keys, stats per course) | **done** (`src/courses/`) |
| Point-to-point rides, fixed-lap races, finish screen | **done** |
| LiDAR tile list and exact zip names for anywhere in England | **done** (`tools/osgrid.py`) |
| LiDAR zips over the chat's size limit | **done** (`tools/course/lidarbox/`, tested with the four real Wakefield zips: every height within 5 mm) |
| Gates on a built line (grades, crossings, junctions, corners, length, lap-test grid) | **done** (`tools/course/gates.py`, `tools/qa/laptest.mjs`) |
| Map line extraction, order of travel, canopy georeferencing | **done** (`tools/course/extract.py`, `order.py`, `georef.py`) |
| Snapping to rideable ground, corner easing, user corrections as via points | **done** (`tools/course/snap.py`); the side-of-trees comparison is still to add |
| Builder: line, heights, tree and wall clearing, draft spec | **done** (`tools/course/build.py`) |
| End-to-end dry run on the Thornes flyer (draft `thornes-auto`, never shipped) | **done**: 2047 m, no gate fails; warns for the 17.6 % Lowe Hill climb, the early right turn at B (15 m off, like the approved line) and a 100 kg / 150 W test rider at 2.7 km/h |
| Approval pack page | **done** (`tools/course/preview.py`, `tools/qa/rideshots.cjs`, `tools/course/pack.py` + `pack.html`): your map with the line, the ground from above, ride-along shots, checks, test riders, up to three questions; answers, map pins and the verdict save to the page's database |
| Area build for anywhere in England (no Wakefield constants) | **done** (`tools/areas/*.json`, `tools/area.py`); the Wakefield output is byte-identical to before |
| Separate world data per area in the game | **done** (`src/areas/<id>`, built into the page, about 1 MB each); fetching on pick and corridor cropping are only worth adding once there are several |
| Horbury-only scenery (town centre, Storrs Hill, Quarry Hill, café, fan signs) only in its own area | **done** |
| Start section ridden once, then a repeating lap | **done** (app, builder, gates, lap test, approval pack) |
| Race-day crowd at the start, lap line and sharp corners | **done** (`dressing.crowd`) |

## 5. Open question from the review (for the user)
Drawn back onto the flyer through the new automatic fit, the east half of Thornes (the C–D loop, which you haven't corrected) sits about **10–15 m west of the flyer's dashes**. It was traced with the old two-point fit that drifted west. It may be worth a look next time you ride it. Nothing has been changed.
