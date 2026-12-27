// Ride-along screenshots for the approval pack: the rider placed every N metres round a course in the real game (a
// preview build from tools/course/preview.py, or dist/), the camera settled, the frame captured. Writes JPEGs and a
// shots.json manifest (metres, gradient, file).
//
//   node tools/qa/rideshots.cjs --page draft/preview/index.html --course <id> --every 150 --out draft/shots
//        [--size 960x540] [--scale 2] [--at 120,560,900] [--q high]
//
// The game asks for a body weight before a ride; this throwaway browser profile is given a test-only 75 kg so the
// ride can start (the shots don't depend on it, and it never reaches anyone's settings).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const page0 = arg('page'), id = arg('course'), outDir = arg('out');
if (!page0 || !id || !outDir) { console.error('usage: node tools/qa/rideshots.cjs --page index.html --course <id> --out <dir> [--every 150]'); process.exit(2); }
const every = +arg('every', 150), [W, H] = arg('size', '960x540').split('x').map(Number), scale = +arg('scale', 2);

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: scale });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem('hb.weight', '75'); } catch (e) { /* test profile only */ } });
  const root = path.dirname(path.resolve(page0)), srv = require('node:http').createServer((q, r) => {   // the page fetches its map from beside itself, which browsers don't allow from file://
    const f = path.join(root, path.normalize(decodeURIComponent(q.url.split('?')[0]))); if (!f.startsWith(root + path.sep) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': { '.html': 'text/html', '.json': 'application/json', '.webp': 'image/webp' }[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  await page.goto(`http://127.0.0.1:${srv.address().port}/${path.basename(page0)}?course=${encodeURIComponent(id)}&dev=1${arg('q') ? '&q=' + arg('q') : ''}`);
  await page.waitForFunction(() => !document.getElementById('rideBtn').disabled, null, { timeout: 600000 });
  await page.evaluate(() => document.getElementById('rideBtn').click());
  await page.waitForTimeout(1000);
  const L = await page.evaluate(() => window.__hb.world.route.length);
  const at = arg('at') ? arg('at').split(',').map(Number) : Array.from({ length: Math.ceil((L - 20) / every) }, (_, i) => 20 + i * every);
  const shots = [], save = () => fs.writeFileSync(path.join(outDir, 'shots.json'), JSON.stringify({ course: id, length: L, every, shots, errors }, null, 1));   // after every shot, so a run cut short keeps what it has
  for (const s of at) {
    const info = await page.evaluate(({ s }) => {
      const hb = window.__hb; hb.state.mode = 'ride'; hb.setS(s); hb.world.physics.v = 4; hb.sim(90, 33); hb.setS(s); hb.sim(45, 33);
      hb.state.mode = 'frozen';
      return { s: +hb.state.s.toFixed(1), grade: +(hb.world.route.gradient(hb.state.s) * 100).toFixed(1) };
    }, { s });
    await page.waitForTimeout(800);
    const file = `${id}_${String(Math.round(s)).padStart(5, '0')}.jpg`;
    await page.screenshot({ path: path.join(outDir, file), type: 'jpeg', quality: 82, timeout: 600000 });
    shots.push({ ...info, file }); save();
    console.log(`shot ${Math.round(s)} m  ${info.grade} %`);
  }
  save();
  if (errors.length) console.log('page errors:\n' + errors.join('\n'));
  await browser.close();
  process.exit(errors.length ? 1 : 0);
})();
