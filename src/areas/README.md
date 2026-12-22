World data for each ride area outside the original Horbury and Wakefield map (which lives in `src/data`).

One folder per area ("bundle"), named in a course's `world.bundle`, holding `meta.json`, `height.bin`, `landcover.bin`
and `features.json`. Every folder here goes into the game build, so an area only lands here once its course has been
approved; drafts are built under `data/areas/<id>/out` (not committed) and previewed with `HORBURY_AREAS`.
See docs/course-pipeline.md.

Areas (EA LiDAR Composite 2022): `middleton` (Middleton Park, Leeds; approved 2026-12-22) and `rothwell` (Springhead Park,
Rothwell, Leeds; approved 2026-12-22). The game is one file and may be at most 16 MiB when published; each area adds about
1.5 MB, so after about one more the bundles need to be files of their own.
