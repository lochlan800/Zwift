import { createRider } from './src/ride/rider.js';
createRider({ tier: 'medium' });
const t0 = performance.now(); const r = createRider({ tier: process.argv[2] || 'high' }); console.log('create', (performance.now() - t0).toFixed(0));
let T = {}; r.root.traverse((o) => { if (o.isMesh) { const g = o.geometry; T[o.name || o.type] = (T[o.name || o.type] || 0) + (g.index ? g.index.count : g.attributes.position.count) / 3; } });
console.log(JSON.stringify(T), Object.values(T).reduce((a, b) => a + b));
