World data for each ride area outside the original Horbury and Wakefield map (which lives in `src/data`).

One folder per area ("bundle"), named in a course's `world.bundle`, holding `meta.json`, `height.bin`, `landcover.bin`
and `features.json`. Every folder here goes into the game build, so an area only lands here once its course has been
approved; drafts are built under `data/areas/<id>/out` (not committed) and previewed with `HORBURY_AREAS`.
See docs/course-pipeline.md.
