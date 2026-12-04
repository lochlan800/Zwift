import { createRider } from './src/ride/rider.js';
createRider({ tier: 'medium' });
const t0 = performance.now(); const r = createRider({ tier: process.argv[2] || 'high' }); console.log('create', (performance.now() - t0).toFixed(0));
for (const d of r.stats.dbg) console.log(' ', d.join(' '));
