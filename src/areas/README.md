World data for each ride area outside the original Horbury and Wakefield map (which lives in `src/data`).

One folder per area ("bundle"), named in a course's `world.bundle`, holding `meta.json`, `height.bin`, `landcover.bin`
and `features.json`. Every folder here goes into the game build, so an area only lands here once its course has been
approved; drafts are built under `data/areas/<id>/out` (not committed) and previewed with `HORBURY_AREAS`.
See docs/course-pipeline.md.

Areas (EA LiDAR Composite 2022): `middleton` (Middleton Park, Leeds; approved 2026-12-22) and `rothwell` (Springhead Park,
Rothwell, Leeds; approved 2026-12-22).

Each area's map is a file of its own beside the page, `data/map-<bundle>.<fingerprint>.json` (vite.config.js writes it, src/files.js
fetches it once a ride there is picked), so a new area adds nothing to `index.html` but its `meta.json`. With its course spec that is
under 2 KB. The page itself may be at most 16 MiB when published and is about 3.3 MB; a file beside it may be up to 32 MiB, and one
publish may send up to 256 files and 64 MiB (more go in further publishes).
