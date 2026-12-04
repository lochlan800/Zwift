import { createRider } from './src/ride/rider.js';
for (const tier of (process.argv[2]||'high').split(',')) {
  const t0 = performance.now();
  const r = createRider({ tier });
  const t1 = performance.now();
  let tris = 0, verts = 0; r.root.traverse(o => { if (o.isMesh) { const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; verts += g.attributes.position.count; } });
  console.log(tier, "create", (t1 - t0).toFixed(0), "ms tris", tris, "verts", verts); for (const d of r.stats.dbg) console.log(" ", d.join(" ")); console.log(r.stats.buildMs, r.stats.tris);
}
