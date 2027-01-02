import { setShadeTaps } from './render/sunshade.js';
import './style.css';
import * as THREE from 'three';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { loadData, mapFile } from './data.js';
import { createFiles } from './files.js';
import { HeightField, PolygonIndex, Slicer, nextFrame } from './world/heightfield.js';
import { U, makeNoiseTexture } from './world/shared.js';
import { createSky, setMood, SUN_INTENSITY } from './world/sky.js';
import { hdImage, hdPanels, keepTrying } from './render/hd.js';
import { createTerrain, makeHeightTexture, makeNormalTexture, makeSplatTextures } from './world/terrain.js';
import { annotateRoads, buildRoadIndex, conformTerrain, createRoads, layWorn, roadInfo, wornPaths, loadAsphalt, ASPHALT, LINES } from './world/roads.js';
import { createBuildings, shopUnits, pubFronts, BLD } from './world/buildings.js';
import { settleHouses, planRows } from './world/rows.js';
import { roomPictures } from './world/glass.js';
import { createTrees } from './world/trees.js';
import { leafAtlas, barkTexture } from './world/leaves.js';
import { createWater, carveWater } from './world/water.js';
import { createGrass } from './world/grass.js';
import { GROUND, groundTextures, landOf } from './world/ground.js';
import { createTrailside, treeGrid, woodBeside } from './world/trailside.js';
import { layGardens } from './world/gardens.js';
import { masonryTextures } from './world/masonry.js';
import { createWalls } from './world/walls.js';
import { bakeShadows } from './world/shadowbake.js';
import { generateHedgerows, createStreetLife, NearSet } from './world/streetlife.js';
import { createPosts } from './world/posts.js';
import { backSlopes } from './world/backslope.js';
import { markTownCentre, townYards, markQuarryHill, quarryTrees, quarryPub, markStorrs, storrsTrees, storrsThicket, storrsVerge, classifyAges, schoolGrounds } from './world/towncentre.js';
import { SegmentIndex, distanceCull } from './world/heightfield.js';
import { createRider } from './ride/rider.js';
import { createGhost } from './ride/ghost.js';
import { createOthers } from './ride/others.js'; // made-up riders of all strengths
import { ghostDist, ghostTime, LapTrace } from './ride/trace.js';
import { createAudio } from './audio/audio.js'; // [audio hook] procedural sound, see src/audio
import { createPeople, WALKERS, DOGS } from './world/people.js';
import { createFootways } from './world/footways.js';
import { createFurniture } from './world/furniture.js'; // benches, post boxes, bins, grit boxes, cabinets
import { createStartBanner } from './world/startline.js'; // the cloth banner across the street at the start
import { kerbside } from './world/kerbside.js';
import { createBunting } from './world/bunting.js'; // flags on strings across the High Street
import { createCafes, SEATS } from './world/cafe.js'; // sitting outside: sunshades, tables, a coffee trailer, strings of bulbs
import { createHumans } from './people/humans.js'; // PEOPLE: photo-real bodies for the crowd and the pavements
import { createCrowd } from './people/crowd.js';
import peopleFile from './people/cast.bin?file=people';
import { createDogs } from './people/dogs.js';
import dogsFile from './people/dogs.bin?file=dogs';
import { createFleet } from './cars/cars.js';
import carsFile from './cars/cars.bin?file=cars';
import { loadFigure } from './ride/figure.js';
import riderFile from './ride/rider.bin?file=rider';
import { createBirds } from './world/birds.js';
import { createAnimals, openFields } from './world/animals.js';
import { createRange } from './worlds/range.js'; // the mountains round a made-up world
import { createFarLand } from './world/farland.js'; // the real hills beyond the edge of the map, with their towns and landmarks
import { createSpray } from './world/spray.js';
import { createSigns } from './world/signs.js';
import { createMotes } from './world/motes.js';
import { createTraffic } from './world/traffic.js'; // street life (traffic / people / birds): sky-lighting agent hook

import { Route, Physics, turnBy } from './ride/route.js';
import { easyCadence, Freewheel, DeadRhythm } from './ride/pedalling.js';
import { ridingLine, moveTrail, smoothCourse } from './ride/smoothline.js';
import { bothWays, otherLane, wayBack } from './ride/wayback.js';
import { UTurn } from './ride/turn.js';
import { RideGround, meetRide, rampEdges, surfaceAt, joinEnds } from './world/crossings.js';
import { Wheels } from './ride/wheels.js';
import { SideTrack } from './ride/sidetrack.js';
import { ChaseCamera, CAM_MODES } from './ride/camera.js';
import { createCamMenu } from './ui/cammenu.js';
import { Hud, fmtTime } from './ui/hud.js';
import { createDevices } from './devices/ble.js';
import { deviceSheet } from './ui/devsheet.js';
import { createStatsStore, renderHome, renderStats, drawRoutePreview, esc, fmtDur, yours } from './ui/stats.js';
import { badgesOf, medal } from './ui/badges.js';
import { readGoals, setGoal } from './ui/goals.js';
import { createNews } from './ui/news.js';
import { Board, Tags } from './ui/board.js';
import { keepStanding, ordinal } from './ui/placing.js';
import { lapLine, lapSheet } from './ui/leaders.js';
import { chocolate, fmtBars, fmtKcal, wattsAt } from './ui/burn.js';
import { wireMove } from './ui/moverides.js';
import { Tape, read as readTape, GAME, MEASURED, FROM_SPEED } from './ride/tape.js';   // every second of the ride, for the page after it
import { digest, legsOf } from './ride/sums.js';
import { streetsAlong, climbsOf, streetsBack } from './ride/places.js';
import { tapes } from './ui/tapes.js';
import { mapData } from './ui/ridemap.js';
import { createReport } from './ui/report.js';
import { ask, undoBar } from './ui/ask.js';
import { opened, closed } from './ui/backkey.js';
import { REG } from './courses/index.js';
import { createWorld } from './worlds/index.js'; // the made-up worlds of the levels
import { createLevel } from './race/level.js'; // the race through one of them
import { createLevels } from './race/card.js';
import { createResult } from './race/result.js';
import { record, WORLDS } from './race/levels.js';
import { soloTime } from './race/race.js';
import { createMade } from './made/made.js'; // the heart rate ride: its land and its hills are made up
import { Steer, Pretend } from './made/steer.js';
import { createCoach, createVoice, HEART, Strip } from './made/coach.js';
import { createSetup } from './made/setup.js';
import { pickerSub } from './courses/registry.js';
import { createPost } from './render/post.js';
import { makePrograms, makeRest, sendShapes } from './render/warmup.js';
import { createAhead, sendPictures } from './render/ahead.js';
import { MOVERS } from './render/temporal.js';
import { partsFor, partsFrom } from './render/parts.js';
import { note, safe, lost, light, lastStep, fullAgain } from './render/safestart.js';
import { slim, allPacked, leanShadow } from './render/diet.js';
import { createShades } from './render/shades.js';
import { firstCorner } from './render/corner.js';
import { dismiss } from './render/bc.js';
import { airMap, airAlong } from './render/air.js';
import { detectTier, AdaptiveQuality } from './render/quality.js';
import { buildPlaceProfile, placeBias } from './render/placetune.js';
import { createWeather, setWeather, getWeather, onWeatherEvent } from './world/weather.js'; // WEATHER
import { createBankBar } from './world/bankbar.js';
import { createClimbFest, SPECTATORS } from './world/climbfest.js'; // CLIMBFEST: chalk, barriers, spectators, confetti
import { createXcCourse } from './world/xccourse.js';
import { keepAwake } from './awake.js';
import { startLite, createLitePost, filmSat } from './render/lite.js';
import { tryOut, tried, goLight, known, wish, setWish, forget, chip } from './render/fit.js';
import { measure } from './render/measure.js';
import { createSpeedCheck } from './ui/speedcheck.js';

const $ = (id) => document.getElementById(id);
const cfg = detectTier(); if (cfg.lite) { startLite(); document.documentElement.classList.add('lite'); }
const NODYN = new URLSearchParams(location.search).has('nodyn');
const SLOW = +(new URLSearchParams(location.search).get('slow') || 0);   // debug: busy-wait N ms per frame to simulate a slow machine
// ---------------------------------------------------------------- course (picked on the home page each visit; switching reloads)
// Courses come from the registry (src/courses/<id>.json): name, surface (crr = rolling resistance, also sent to a
// smart trainer so grass feels heavier), the line in the world data, storage keys and per-course behaviour.
// ?dev=1 also lists courses still waiting for approval (picker.hidden).
const DEV = new URLSearchParams(location.search).has('dev'), DRAFTS = DEV && new URLSearchParams(location.search).has('drafts');   // (drafts: rides that only the tests use)
const NUM = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const HOME_DESC = (() => {
  const list = REG.visible(DRAFTS), n = list.length;
  const towns = [...new Set(list.map((c) => c.region.split(',')[0].trim()).filter(Boolean))];
  const b = list.map((c) => c.picker.blurb || c.name);
  const what = n > 1 ? b.slice(0, -1).join(', ') + ' and ' + b[n - 1] : b[0] || '';
  return `${NUM[n] || n} real ${towns.length === 1 ? towns[0] + ' ' : ''}ride${n === 1 ? '' : 's'} rebuilt in 3D from 1&nbsp;m LiDAR${n && n <= 4 ? ': ' + what : ''}. Choose one to load it${REG.made().length ? ', or take the heart rate ride, where the road makes itself' : ''}.`;
})();
// Nothing loads until a ride is picked. A ?course= in the address, or a pick carried over the reload that switches
// course (one-shot, so a plain refresh comes back to the choice), counts as picked.
let COURSE = (() => {
  try { const q = new URLSearchParams(location.search).get('course'); if (REG.get(q)) return q; } catch (e) { /* ignore */ }
  try { const v = sessionStorage.getItem('hb.go'); sessionStorage.removeItem('hb.go'); if (REG.get(v)) return v; } catch (e) { /* storage blocked */ }
  return null;
})();
let C = REG.get(COURSE);   // the picked course's registry entry (null until picked)
// how the ride ends: a loop with laps = 0 goes on for as long as you ride; a point-to-point finishes at the end of the
// line, a race at the end of its last lap (?dev=1&laps=N tries a loop as an N-lap race)
const raceLaps = () => { const n = DEV ? parseInt(new URLSearchParams(location.search).get('laps'), 10) : NaN; return C.topology === 'loop' && n > 0 ? n : C.laps; };
const isP2P = () => !!C && C.topology === 'p2p';
const lapWord = () => (isP2P() ? 'time' : 'lap');
// the rider's body weight (entered on the home page; see "your weight" below) - never assumed
const BIKE_KG = 9, KG_MIN = 30, KG_MAX = 200;
let bodyKg = (() => { try { const v = parseFloat(localStorage.getItem('hb.weight')); if (v >= KG_MIN && v <= KG_MAX) return v; } catch (e) { /* ignore */ } return null; })();
const riderMass = () => bodyKg + BIKE_KG;
const ui = {
  title: $('title'), hud: $('hud'), pause: $('pause'), ride: $('rideBtn'), fill: $('loadFill'), text: $('loadText'),
  loader: $('loader'), attrib: $('attrib'), routeInfo: $('routeInfo'), glerr: $('glerror'), stats: $('stats'), finish: $('finish'),
};

function fatal(title, msg, word = 'Reload', act = again) {   // word, act: what the button says and does
  $('glErrTitle').textContent = title; $('glErrText').textContent = msg; const m = performance.memory;
  $('glErrInfo').textContent = [cfg.gpu || 'graphics chip unknown', cfg.light ? 'light graphics' : cfg.tier, lastStep(), m ? Math.round(m.usedJSHeapSize / 1048576) + ' MB' : ''].filter(Boolean).join(' · ');
  const b = $('reloadBtn'); b.querySelector('span').textContent = word; b.onclick = () => act();
  ui.glerr.classList.remove('hidden');
}
// loads the page afresh, with the same ride
function again() { try { if (COURSE) sessionStorage.setItem('hb.go', COURSE); } catch (e) { /* the ride has to be picked again */ } location.reload(); }
if (light) { $('lightNote').classList.remove('hidden'); $('lightOff').onclick = () => { fullAgain(); again(); }; } else $('lightOff').classList.add('hidden');
// what stands under the chosen ride about its picture, and the speed check behind it (only with a ride that is ready)
function sayGraphics() {
  $('lightNote').classList.remove('hidden'); if (!light) $('lightText').textContent = wish() ? `${cfg.lite ? 'Light' : 'Full'} graphics, as you chose. ` : cfg.lite ? 'Light graphics, so that the ride runs smoothly on this device. ' : 'Full graphics on this device. ';
  $('speedBtn').classList.remove('hidden');
}
const speedCheck = createSpeedCheck({
  root: $('speed'), wish: light ? 'lite' : wish(), choose(w) { setWish(w); if (!w) forget(); if (w !== 'lite' && light) fullAgain(); again(); },
  about: () => ({ way: cfg.way, look: dynres.look, level: dynres.level, steps: dynres.steps.length - 1, dots: [canvas.width, canvas.height].map((n) => Math.round(n * (cfg.taa ? dynres.current() / renderer.getPixelRatio() : 1))), chip: chip(false).gpu, speed: known().speed || 0 }),
  /** measures the ride (render/measure.js), then lets the ladder choose anew from what the busiest place needs */
  async run(tell) {
    const { route } = world, s0 = state.s, hidden = () => contextLost || document.hidden, logic = () => { state.mode = 'title'; try { const t = performance.now(), d = Math.min(100, Math.max(1, t - lastT)); lastT = t - d; frame(t, true); } finally { state.mode = 'loading'; } };
    const draw = () => { logic(); dynres.applyPending(); renderer.info.reset(); post.composer.render(0.0167); }, at = (k) => { state.s = k * route.length; state.trial = { v: 0 }; world.chase.initialized = false; placeRider(0, 0); };
    if (state.mode !== 'title') throw new Error('not on the home page'); state.mode = 'loading';
    try {
      const r = await measure({ renderer, scene, draw, logic, at, ride: (v) => { state.trial = { v }; }, dots: (k) => { dotsK = k; resize(); }, tell: (k, w) => tell(k * 0.9, w), gone: hidden });
      if (dynres.auto && !hidden()) { tell(0.92, 'Choosing the best setting'); tried(cfg.way, await tryOut({ renderer, q: dynres, rest: nextFrame, gone: hidden, places: [0, 0.22, 0.55], at, draw }) || known().tried); }
      return r;
    } finally { dotsK = 1; resize(); renderer.shadowMap.autoUpdate = true; state.trial = null; state.s = s0; placeRider(0, 0); world.chase.initialized = false; lastT = performance.now(); state.mode = 'title'; }
  },
});
$('speedBtn').onclick = () => { if (state.mode === 'title') speedCheck.start(); };

// the heavy files (files.js): what every ride needs is fetched while the home page is being looked at, the map once a ride is picked.
// When one cannot be had the player is asked; the button, or the connection coming back, carries on where the loading stopped
const SHARED = [peopleFile, riderFile, dogsFile, carsFile];
const files = createFiles({ askAgain: () => new Promise((go) => {
  const on = () => { window.removeEventListener('online', on); if (contextLost) return; ui.glerr.classList.add('hidden'); go(); };
  fatal('The ride could not be fetched', 'Check your internet connection, then press Try again.', 'Try again', on); $('glErrInfo').textContent = '';
  window.addEventListener('online', on);
}) });
setTimeout(() => { if (!COURSE) files.ahead(SHARED); }, 300);   // (with a ride picked already, build() has asked for them itself)

function progress(f, label) {
  ui.fill.style.width = `${Math.round(Math.min(1, f) * 100)}%`;
  if (label) { ui.text.textContent = label; note(label.replace(/ \d+%$/, '')); }
}

// ---------------------------------------------------------------- renderer
const canvas = $('scene');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !!cfg.lite, powerPreference: 'high-performance', stencil: false, depth: true, alpha: false });
} catch (e) {
  fatal('3D is switched off in this browser', 'Close the browser completely (all of its windows), open it again and come back here. If it still says this, try Chrome or Edge in its newest version.');
  throw e;
}
firstCorner(renderer, cfg.mobile); partsFor(renderer);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.info.autoReset = false;
renderer.setClearColor(0x8fb3d9);

setShadeTaps(cfg.tier === 'high' ? 11 : cfg.tier === 'medium' ? 8 : 5);   // softer, smoother shadow edges
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(cfg.mobile ? 62 : 58, 1, 0.35, 9000);
camera.position.set(0, 200, 300);

const world = {};
let post, dynres, dotsK = 1; const shown = new THREE.Vector2();   // dotsK: fewer dots for a moment, while the speed check measures
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  // the canvas has all the pixels it ever gets; how many of them the scene is drawn with changes with the speed of the device (render/quality.js)
  const full = Math.min(window.devicePixelRatio || 1, cfg.outCap), drawn = (dynres ? dynres.current() : Math.min(full, cfg.dprCap)) * dotsK, dpr = cfg.taa ? full : drawn;
  if (renderer.getPixelRatio() !== dpr) renderer.setPixelRatio(dpr); renderer.getSize(shown); if (shown.x !== w || shown.y !== h) renderer.setSize(w, h, false);
  if (post) post.setSize(drawn / dpr);
  camera.aspect = w / h;
  const fov = (w / h < 0.8 ? 70 : cfg.mobile ? 62 : 58);
  if (world.chase) world.chase.baseFov = fov;   // per-mode fov scale is applied by the camera rig
  camera.fov = fov * (world.chase ? world.chase.fovOut : 1);
  camera.updateProjectionMatrix();
}
let later = 0; window.addEventListener('resize', () => { clearTimeout(later); later = setTimeout(resize, 120); });   // (once the window stands still: pulling at its edge must not ask for new pictures on every frame)
resize();

// ---------------------------------------------------------------- world
// ---------------------------------------------------------------- ride history / home page
const homeEl = {
  level: $('pcLevel'), levelSub: $('pcSub'), ring: $('pcRing'), best: $('rcBest'), weekKm: $('hsWeekKm'), weekSub: $('hsWeekSub'),
  weekBars: $('hsWeekBars'), streak: $('hsStreak'), goal: $('hsGoal'), badges: $('hsBadges'), badgeN: $('hsBadgeN'), lifeKm: $('hsLifeKm'), lifeTime: $('hsLifeTime'), lifeElev: $('hsLifeElev'),
  lifeRides: $('hsLifeRides'), last: $('hsLast'), weekBurn: $('hsWeekBurn'), lifeKcal: $('hsLifeKcal'), lifeBars: $('hsLifeBars'),
};
let otherWay = false;   // the course is to be ridden the other way round (chosen on the home page)
let goalOpen = false;   // the goal for the week is being chosen
let homeSums = null;    // what the home page was last filled with (stats.js summarize)
function homeRefresh() { if (rec) return; try { homeSums = renderHome(homeEl, statsStore.all(), REG, COURSE, otherWay, goalOpen); if (!ui.stats.classList.contains('hidden')) openStats(); } catch (e) { console.error('home', e); } leadCard(); }
// the course's leaderboard: everybody's best lap with yours among them, one line on its card and all of it when that is tapped (ui/leaders.js)
let leadTurn = 0; const ownLap = (way) => { const b = homeSums && (way ? homeSums.R.bestBackBy : homeSums.R.bestLapBy)[C.id]; return b ? b.v : null; };
async function leadCard() {
  const b = $('rcLead'), O = world.others, way = otherWay, mine = ++leadTurn; if (!O || !world.route || !world.route.closed) { b.classList.add('hidden'); return; } if (state.mode === 'loading') return;   // (it takes a moment to work out: not while the ride is still being built)
  try { const laps = await O.laps(way); if (mine !== leadTurn) return; if (laps.length) b.innerHTML = lapLine(laps, ownLap(way)); b.classList.toggle('hidden', !laps.length); } catch (e) { console.error('leaderboard', e); b.classList.add('hidden'); }
}
$('rcLead').addEventListener('click', () => { const O = world.others; if (O) lapSheet({ name: C.name, back: otherWay, both: !!world.route.back, get: async (way) => ({ laps: await O.laps(way), own: ownLap(way), need: bodyKg == null ? null : (time) => O.watts(way, riderMass(), time) }) }); });
let rec = null;            // the ride being recorded (the home page is not kept up while it lasts)
const statsStore = createStatsStore(() => homeRefresh());
$('hsGoal').addEventListener('click', (e) => { const n = e.target.closest('[data-goal]'), c = e.target.closest('[data-change]'); if (!n && !c) return; if (n) setGoal(+n.dataset.goal); goalOpen = !n; homeRefresh(); const f = $('hsGoal').querySelector(n ? '[data-change]' : '[aria-pressed="true"], [data-goal]'); if (f && e.detail === 0) f.focus(); });
if (C) statsStore.setCourse(C);
// course picker: you choose the ride each time; the world for it only starts loading once it's picked
// (built from the registry; index.html carries the same buttons for the first paint)
const ICONS = {
  road: '<path d="M4 20c3-9 6-2 8-9s5-4 8-7"/><circle cx="4" cy="20" r="1.6"/>',
  xc: '<path d="M3 19h18M6 19l3-7 3 4 3-6 3 9"/><path d="M15 6v4M15 6l3 1-3 1"/>',
  park: '<path d="M12 21v-6"/><path d="M12 15c-3.3 0-5.5-2.2-5.5-5.2S9 4 12 4s5.5 2.8 5.5 5.8S15.3 15 12 15z"/><path d="M4 21h16"/>',
  p2p: '<path d="M4 19c4-1 3-7 8-8s4-6 8-7"/><circle cx="4" cy="19" r="1.6"/><path d="M20 4v5M20 4l-3 1 3 1"/>',
  heart: `<path d="${HEART}"/>`,
};
const escH = (t) => String(t).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
$('coursePick').innerHTML = REG.visible(DRAFTS).concat(REG.made(), C && C.picker.hidden && !DRAFTS && !C.level ? [C] : []).map((c) => `<button class="cp-opt${c.heart ? ' cp-heart' : ''}" role="radio" aria-checked="false" data-course="${c.id}">`
  + `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[c.topology === 'p2p' ? 'p2p' : c.picker.icon] || ICONS.road}</svg>`
  + `<span><b>${escH(c.picker.label)}</b><small>${escH(pickerSub(c))}${c.picker.hidden ? ' · draft' : ''}</small></span>`
  + '<svg class="cp-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg></button>').join('');
const courseOpts = [...document.querySelectorAll('#coursePick .cp-opt')]; let setup = null, levels = null;   // (setup: the card of the heart rate ride, levels: those of the levels, below)
function showCourse() {
  const c = C;
  ui.title.classList.toggle('nopick', !c); document.documentElement.classList.toggle('made', !!c && c.heart); document.documentElement.classList.toggle('level', !!c && !!c.level); $('hrCard').classList.toggle('hidden', !c || !c.heart); if (levels) levels.show(c && c.level ? c : null);   // (html.made: what the heart rate ride looks like, at the end of style.css)
  $('homeDesc').innerHTML = c ? c.picker.desc : HOME_DESC;
  if (c) { $('rcName').textContent = c.name; $('rcBadge').textContent = c.picker.badge; }
  updateRideBtn();
  courseOpts.forEach((o, i) => { const on = o.dataset.course === COURSE; o.setAttribute('aria-checked', String(on)); o.tabIndex = on || (!c && i === 0) ? 0 : -1; });
  // e.g. cross-country: laps matter more than altitude on a 25 m-high park, so the HUD swaps elevation for a lap counter
  const lc = !!(c && (c.hud.lapCounter || raceLaps() > 0) && !isP2P());
  $('rcEst').nextElementSibling.textContent = isP2P() ? 'est. time' : 'est. lap time';
  $('rcBest').nextElementSibling.textContent = `your best ${lapWord()}`;
  $('mElev').classList.toggle('hidden', lc); $('mLap').classList.toggle('hidden', !lc);
}
const toCard = () => requestAnimationFrame(() => $(C.level ? 'lvCard' : 'hrCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' }));   // (the heart rate ride wants something done in its card: all of it in sight)
function updateRideBtn() {
  const no = C && C.heart && setup ? setup.missing : C && C.level && levels ? levels.missing : null;
  ui.ride.querySelector('span').textContent = !COURSE ? 'Choose a ride' : bodyKg == null ? 'Enter your weight' : no === 'heart' ? 'Connect first' : no === 'number' ? 'Pick a number' : no === 'legs' ? 'How strong are you?' : no === 'level' ? `Pass level ${C.level - 1} first` : 'Ride';
}
function chooseCourse(id) {
  const pick = REG.get(id);
  if (!pick) return;
  if (!COURSE) {                       // first pick: build this ride's world now
    COURSE = id; C = pick;
    statsStore.setCourse(C); showCourse(); homeRefresh(); if (C.heart) toCard();
    ui.loader.classList.remove('hidden'); ui.loader.style.opacity = '1';
    progress(0.02, `Loading ${C.name}…`);
    startBuild();
    return;
  }
  if (id === COURSE || (state.mode !== 'title' && state.mode !== 'loading')) return;
  // the world is built around one course, so switching reloads straight into the other ride
  for (const o of courseOpts) { o.disabled = true; o.setAttribute('aria-checked', String(o.dataset.course === id)); }
  ui.ride.disabled = true; ui.ride.classList.remove('ready'); ui.loader.classList.remove('hidden'); ui.loader.style.opacity = '1';
  progress(0.02, `Loading ${pick.name}…`);
  let viaUrl = false;
  try { viaUrl = new URLSearchParams(location.search).has('course'); } catch (e) { /* ignore */ }
  if (!viaUrl) { try { sessionStorage.setItem('hb.go', id); viaUrl = sessionStorage.getItem('hb.go') !== id; } catch (e) { viaUrl = true; } }
  setTimeout(() => {
    if (!viaUrl) { location.reload(); return; }
    const u = new URL(location.href); u.searchParams.set('course', id); location.replace(u.toString());   // storage blocked: carry it in the URL
  }, 60);
}
courseOpts.forEach((o, i) => {
  o.addEventListener('click', () => chooseCourse(o.dataset.course));
  o.addEventListener('keydown', (e) => {   // arrows move between the rides; Enter or Space picks one
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault(); courseOpts[(i + (e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? courseOpts.length - 1 : 1)) % courseOpts.length].focus();
  });
});
showCourse();
if (COURSE) ui.loader.classList.remove('hidden');
queueMicrotask(() => showWeight());
homeRefresh();
const kept = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const PACER_W = 200; let pacerW = PACER_W;   // (for a rider with a trainer: what they usually ride at)
let pacerTrace = null;
const news = createNews($('hudNews'), () => world.audio?.treat(), () => !$('burnPop').classList.contains('hidden'));
const board = new Board($('board')), tags = new Tags($('tags'), '.hud-top, .minimap, #board, #ghostChip, .hr-speed, #hud > button, #muteBtn'), others = () => (world.others && world.others.on ? world.others : null);
const star = '<svg class="nw-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.500l2.900 6.300 6.800.8-5 4.700 1.300 6.800L12 17.700 6 21.100l1.300-6.800-5-4.700 6.800-.8z"/></svg>';
// badges reached on the way, looked at whenever the ride is kept (every half minute, and at the end)
function badgeNews() {
  const got = badgesOf(statsStore.all(), REG, readGoals()).got; for (const b of got) if (rec._had && !rec._had.has(b.id)) news.tell(`${medal(b)}<div><small>New badge</small><b>${esc(b.name)}</b></div>`); rec._had = new Set(got.map((b) => b.id));
}
try { localStorage.removeItem('hb.play.v1'); } catch (e) { /* ignore */ }   // the scores of a small game that was in here on 31 December 2026 and is gone again
let ghostOn = (() => { try { return localStorage.getItem('hb.ghostOn') !== '0'; } catch (e) { return true; } })();
// the trace the ghost replays this lap: your best lap, or the pacer until you have one
// (a stored lap must end at this lap's length: one ridden on an older line of the course is not raced)
// (the other way round has a best lap and a pacer of its own)
function pickGhost() { if (C.made) return null; statsStore.rider(devices.driving); const g = statsStore.ghost(); return g && world.route && Math.abs(g.pts[g.pts.length - 1] / 10 - world.route.lap) < 2 ? g : pacerTrace && pacerTrace[world.route && world.route.turned ? 1 : 0]; }
function newRide() {
  return { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), course: COURSE, layout: C.layout, start: Date.now(), time: 0, dist: 0, elev: 0, kj: 0, kcal: 0, maxV: 0, avgW: 0,
    laps: 0, bestLap: null, bestBack: null, _lapT: 0, _lastY: null, _saveT: 0, _trace: new LapTrace(), _wx: {}, _had: new Set(badgesOf(statsStore.all(), REG, readGoals()).got.map((b) => b.id)), _ghost: pickGhost(), _line: world.route && world.route.turned, _mine: devices.driving,   // (_mine: this lap is the rider's own, from the lap line on)
    // laps: whether a whole one is being ridden, the metres ridden when it began, and when the lap line comes next (a start section comes before lap 1)
    _onLap: !(C.heart || (world.route && world.route.lead > 0)), _lap0: 0, _next: world.route && !C.heart ? world.route.lead || world.route.lap : Infinity };
}
// the ride second by second (ride/tape.js). It begins once the rider stands at the start
function newTape(r) { const o = world.route, p = world.places || {}; r._tape = new Tape({ id: r.id, course: r.course, layout: r.layout, start: r.start, kg: bodyKg, lap: o.closed && !C.heart ? o.lap : 0, lead: o.there.lead, closed: o.closed && !C.made, streets: p.streets || [], climbs: p.climbs || [] }); if (o.turned) tapeTurn(r, 0, 0, 0); toTape(r, 0); }
function toTape(r, W) {
  world.route.at(state.s, P); const src = devices.source;
  r._tape.add(state.time, { w: W, d: state.dist, y: state.elev, x: P.x, z: P.z, g: state.grade, hr: devices.get('hr', 5000), cad: state.rpm, src: src === 'power' || (src === 'speed' && devices.get('power') != null) ? MEASURED : src === 'speed' ? FROM_SPEED : GAME });
}
// (the calories are the measured work, burn.js; a ride only keeps a number of its own where they are not: a trainer that knows only its speed)
function saveRide() {
  if (!rec || rec._over) return; let more = {}; const O = others(), board = O ? { place: O.field.place, of: O.field.riders.length + 1 } : {}; if (rec._tape) rec._tape.info.field = O ? keepStanding(O.field) : undefined;   // (who was where, for the leaderboard on the page after the ride)
  const t = rec._tape && rec._tape.n > 5 && rec.dist >= 100 ? rec._tape.pack() : null;
  const T = t && readTape(t); if (T) { try { more = digest(T); } catch (e) { console.error(e); } tapes.keep(t); if (!rec._map && world.places && world.places.map) { rec._map = true; tapes.keepMap(`${rec.course}:${rec.layout}`, world.places.map); } }
  const wx = Object.keys(rec._wx).filter((w) => rec._wx[w] >= 45);   // (three quarters of a minute, so that it was really there)
  const aim = heart && heart.steer.t > 0 ? { at: heart.steer.target, ...heart.steer.time, ...(heart.pretend ? { pretend: 1 } : {}) } : null;
  statsStore.save({ ...rec, ...more, ...board, wx, ...(aim ? { aim } : {}), kcal: Math.abs(rec.kcal - rec.kj) > 0.5 ? rec.kcal : 0, avgW: rec.time > 0 ? rec.kj * 1000 / rec.time : 0 });
}
// what has been burnt, for the pause and the finish card
const burnRow = () => { const k = rec ? rec.kcal : 0; return `<div class="burn-card">${chocolate()}<p><b>${fmtBars(k)} chocolate bars</b>${fmtKcal(k)} calories burnt</p></div>`; };
// how fast the legs went round on average, while they did
const placeRow = () => { const O = others(); return O ? `<div>Place<b>${ordinal(O.field.place)} of ${O.field.riders.length + 1}</b></div>` : ''; };
const rpmRow = () => { const l = rec && rec._tape ? legsOf(rec._tape) : null; return `<div>Avg RPM<b>${l ? Math.round(l.avg) : '–'}</b></div>`; };
function trackRide(dt, v, P, W = P) {
  if (!rec) return;
  if (rec._tape) toTape(rec, W); if (!devices.driving) rec._mine = false; { const w = getWeather().name; if (!state.held) rec._wx[w] = (rec._wx[w] || 0) + dt; }
  rec.kcal += W * dt / 1000;
  rec.time = state.time; rec.dist = state.dist; rec.kj += P * dt / 1000; rec.maxV = Math.max(rec.maxV, v);
  const y = state.elev; if (rec._lastY != null && y > rec._lastY) rec.elev += y - rec._lastY; rec._lastY = y;
  // over the lap line, somewhere within this frame: the lap ended (or lap 1 begins) then, not at the end of the frame
  const L = world.route.lap, n = state.dist < rec._next ? 0 : 1 + Math.floor((state.dist - rec._next) / L);
  if (n) {
    const line = rec._next + (n - 1) * L, at = Math.max(rec._lapT, state.time - (v > 0 ? Math.min(dt, Math.max(0, state.dist - line) / v) : 0));
    if (rec._onLap) {
      const lt = at - rec._lapT, pts = n === 1 ? rec._trace.end(lt, L) : null, k = world.route.turned ? 'bestBack' : 'bestLap';
      // a whole lap ridden in one go (not resumed part-way or skipped): offer it as the new ghost
      statsStore.rider(rec._mine); if (pts && statsStore.offerLap(lt, rec._trace.dt, pts)) { rec._newBest = true; news.tell(`${star}<div><small>New best ${lapWord()}</small><b>${fmtTime(lt)}</b></div>`); }
      if (rec._tape) rec._tape.lap(at, lt, line);
      rec.laps += n; if (!rec[k] || lt < rec[k]) rec[k] = lt; rec._saveT = -Infinity;   // (kept at once: a lap may bring a badge)
    } else { rec._onLap = true; if (rec._tape && !rec._tape.from) rec._tape.begin(at, line); }
    rec._lapT = at; rec._lap0 = line; rec._next = line + L; state.from = world.route.turned ? world.route.there.length : null;
    rec._trace.start(n === 1); rec._mine = devices.driving; rec._ghost = pickGhost(); rec._line = world.route.turned;
  }
  // the lap as it is ridden, for the ghost (the clock waits while held, so does this)
  if (rec._onLap) rec._trace.add(state.time - rec._lapT, Math.min(L, state.dist - rec._lap0));
  saveNow();
}
// checkpoint, so a closed tab keeps the ride
function saveNow() { if (state.time - rec._saveT > 30) { rec._saveT = state.time; saveRide(); badgeNews(); } }
// the page of a ride: straight after it (its seconds are still here), or later from the lists
const report = createReport({ root: $('report'), reg: REG, rides: () => statsStore.all(), tapes, on: { again: () => startRide(), remove: async (r) => (await removeRides([r.id])).length > 0,
  close(fresh) { closed(report.close); if (!ui.stats.classList.contains('hidden')) fillStats(); else if (fresh) ui.ride.focus({ preventScroll: true }); else $('lastRide').focus({ preventScroll: true }); } } });
function showReport(r, opt = {}) { opened(report.close); report.open(r, opt).catch((e) => { console.error(e); report.close(); }); }
const openRide = (id) => { const r = statsStore.all().find((x) => x.id === id); if (r) showReport(r); };
async function removeRides(ids) {
  const list = statsStore.all().filter((r) => ids.includes(r.id)), n = list.length; if (!n) return []; const one = list[0], c = REG.get(one.course);
  const yes = await ask({ title: n === 1 ? 'Delete this ride?' : `Delete ${n} rides?`, text: `${n === 1 ? `${c ? c.name : 'Your ride'}, ${(one.dist / 1000).toFixed(1)} km in ${fmtDur(one.time)}. ` : ''}${n === 1 ? 'It goes' : 'They go'} from your list, and ${n === 1 ? 'its' : 'their'} kilometres, calories and records with ${n === 1 ? 'it' : 'them'}.${list.some((r) => r.bestLap) ? ' Your ghost rider keeps your best lap.' : ''}`, yes: 'Delete', no: n === 1 ? 'Keep it' : 'Keep them', bad: true });
  if (!yes) return []; const gone = statsStore.remove(ids); setTimeout(() => tapes.drop(ids.filter((id) => !statsStore.all().some((r) => r.id === id))).catch(() => {}), 20000); undoBar(n === 1 ? 'Ride deleted' : `${n} rides deleted`, () => { statsStore.restore(gone); if (!ui.stats.classList.contains('hidden')) fillStats(); }, 12); if (!ui.stats.classList.contains('hidden')) fillStats(); return gone;
}
for (const e of ['click', 'keydown']) $('lastRide').addEventListener(e, (ev) => { const r = statsStore.all()[0]; if (r && (e === 'click' || ev.key === 'Enter' || ev.key === ' ')) { ev.preventDefault(); showReport(r); } });
function openStats() { ui.stats.classList.remove('hidden'); opened(closeStats); fillStats(); $('statsBack').focus({ preventScroll: true }); }
function fillStats() {
  const at = ui.stats.scrollTop; renderStats(ui.stats, statsStore.all(), REG, { open: openRide, remove: removeRides }); ui.stats.scrollTop = at;
  $('statsBack').addEventListener('click', closeStats);
  wireMove(ui.stats, { give: async () => ({ ...(await statsStore.giveAll(REG)), kg: bodyKg }), take: (got) => { if (bodyKg == null && got.kg >= KG_MIN && got.kg <= KG_MAX) setWeight(got.kg); return statsStore.takeAll(got, REG); } });
}
function closeStats() { closed(closeStats); ui.stats.classList.add('hidden'); $('statsBtn').focus({ preventScroll: true }); }
$('statsBtn').addEventListener('click', openStats);
$('profileChip').addEventListener('click', openStats);
for (const e of ['click', 'keydown']) $('bdCard').addEventListener(e, (ev) => { if (e === 'keydown' && ev.key !== 'Enter' && ev.key !== ' ') return; ev.preventDefault(); ev.stopPropagation(); openStats(); $('stBadges').scrollIntoView(); });
// what the laptop app, or the page around the game in a browser (page/shell.js), can do for it: fill the screen; get an icon and a window of its own
let inFull = false; const around = window.horbury;
if (around && around.full) { const b = $('fullBtn'); b.classList.remove('hidden'); b.addEventListener('click', () => { around.full(); b.blur(); }); }
if (around && around.install) { $('appPut').querySelector('span').textContent = cfg.mobile ? 'Put it on my home screen' : 'Put it on this computer'; $('appPut').addEventListener('click', () => around.install()); }
if (around && around.radio) around.radio.on((what, on) => {
  if (what === 'full') { inFull = !!on; const t = on ? 'Leave full screen' : 'Full screen'; $('fullBtn').querySelector('span').textContent = t; $('fullBtn').title = t; }
  if (what === 'install') $('appCard').classList.toggle('hidden', !on);
  if (what === 'version') { $('newer').classList.toggle('hidden', !on.newer); $('ver').textContent = on.now ? 'Version ' + on.now : ''; }
});
$('newerBtn').addEventListener('click', () => { $('newerBtn').textContent = 'One moment\u2026'; around.radio.send('renew'); });
window.addEventListener('pagehide', () => { if (rec && (state.mode === 'ride' || state.mode === 'paused')) saveRide(); });

// ---------------------------------------------------------------- Bluetooth trainer / power meter / heart rate
const devices = createDevices();

// ---------------------------------------------------------------- your weight (home page)
// Body mass plus the bike is the mass the physics moves: gravity on hills and rolling resistance scale with it, so a
// heavier rider climbs slower and descends faster at the same watts. Nobody's weight is assumed: the rider enters it
// (kept on this device) and can't set off until they have.
function showWeight() {
  const has = bodyKg != null;
  $('wtIn').value = has ? String(Math.round(bodyKg * 10) / 10) : '';
  const lb = has ? Math.round(bodyKg / 0.45359237) : 0, st = Math.floor(lb / 14);
  $('wtSt').textContent = has ? `${st} st ${lb - st * 14} lb` : 'Needed to ride';
  $('wtHint').innerHTML = has
    ? `Heavier riders climb slower and roll faster downhill at the same watts. With the 9&nbsp;kg bike the physics moves <b>${Math.round(riderMass() * 10) / 10} kg</b>. Kept on this device.`
    : 'Enter your body weight in kg before you ride. It sets how hard the hills are: heavier riders climb slower and roll faster downhill at the same watts.';
  $('wtCard').classList.toggle('need', !has);
  updateRideBtn();
}
function setWeight(v) {
  if (Number.isFinite(v)) {
    bodyKg = Math.round(Math.max(KG_MIN, Math.min(KG_MAX, v)) * 10) / 10;
    try { localStorage.setItem('hb.weight', String(bodyKg)); } catch (e) { /* ignore */ }
    if (world.physics) world.physics.m = riderMass();
    if (world.route) routeEstimates();   // lap estimate and the pacer ride at your weight too
  }
  showWeight();
}
// Ride pressed before a weight is in: bring the weight box into view and put the cursor in it
function askWeight() {
  const c = $('wtCard');
  c.scrollIntoView({ behavior: 'smooth', block: 'center' });
  c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash');
  setTimeout(() => $('wtIn').focus({ preventScroll: true }), 350);
}
$('wtIn').addEventListener('change', () => { const v = parseFloat($('wtIn').value); if (Number.isFinite(v)) setWeight(v); else showWeight(); });
// Enter just confirms the number (it must not reach the "Enter starts the ride" shortcut)
$('wtIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); $('wtIn').blur(); } });
for (const b of document.querySelectorAll('.wt-step')) b.addEventListener('click', () => { if (bodyKg == null) $('wtIn').focus(); else setWeight(bodyKg + +b.dataset.d); });
// what somebody with a trainer usually rides at
function usualWatts() { const own = devices.driving ? statsStore.all().filter((r) => yours(r) && r.time > 300 && r.avgW > 30).slice(0, 5) : []; pacerW = own.length ? Math.round(own.reduce((s, r) => s + r.avgW, 0) / own.length / 5) * 5 : PACER_W; }
// home route card lap estimate at the rider's 220 W, and the pacer ghost (a steady PACER_W) for riders with no best
// lap yet - both through the same physics, at your weight
function routeEstimates() {
  if (C.heart) { usualWatts(); pacerTrace = null; return; }   // (no laps on a road that makes itself)
  const both = world.route, route = both.turned ? both.back : both.there, crr = C.surface.crr;
  if (bodyKg == null) { $('rcEst').textContent = '–'; $('rcBurn').classList.add('hidden'); pacerTrace = null; return; }   // shown once you've entered your weight
  const ph = new Physics(); ph.Crr = crr; ph.m = riderMass(); ph.v = 2.5; let s = route.lead, t = 0;   // (one lap: a start section isn't part of it)
  while (s < route.length && t < 7200) { let v = ph.step(0.25, route.gradient(s)); v = ph.v = Math.min(v, route.vmax(s)); s += v * 0.25; t += 0.25; }
  $('rcEst').textContent = fmtDur(t);
  { const k = ph.P * t / 1000, e = $('rcBurn'); e.innerHTML = `${chocolate()}<span>${isP2P() ? 'This ride' : 'One lap'} burns about <b>${fmtBars(k)} chocolate bars</b> (${fmtKcal(k)} calories)</span>`; e.classList.remove('hidden'); }
  usualWatts();
  pacerTrace = [both.there, both.back].map((route) => {
    if (!route) return null; const pp = new Physics(); pp.Crr = crr; pp.m = riderMass(); pp.P = pacerW; pp.v = 2.5; let d = route.lead, tt = 0; const pts = [0];
    while (d < route.length && tt < 7200) { for (let k = 0; k < 2; k++) { let v = pp.step(0.25, route.gradient(d)); v = pp.v = Math.min(v, route.vmax(d)); d += v * 0.25; tt += 0.25; } if (d < route.length) pts.push(Math.round((d - route.lead) * 10)); }
    pts.push(Math.round(route.lap * 10)); return { lapTime: tt, dt: 0.5, pts, pacer: true };
  });
}
const devSheet = deviceSheet({ devices, pause: () => { if (state.mode === 'ride') $('pauseBtn').click(); } });
// ---- the heart rate ride (made/): the heart steers the road
const voice = createVoice({ silent: () => !!(world.audio && world.audio.isMuted()) }), coach = createCoach({ root: $('hud'), voice }); let heart = null;   // heart: while riding, { steer, pretend }
setup = createSetup({ root: $('hrCard'), devices, voice, most: () => { const v = parseFloat(kept('hb.maxhr')); return v >= 100 && v <= 230 ? v : null; }, manage: () => devSheet.open(), changed: () => updateRideBtn() }); updateRideBtn();
// ---- the levels (race/): the door on the home page, the ladder, the card of a level, and the card after a race
const finished = (id) => REG.there(id, DRAFTS);   // (a world that is still being built is hidden: nobody gets there by winning the one before)
levels = createLevels({ there: finished, go: $('lvGo'), card: $('lvCard'), page: $('ladder'), rides: () => statsStore.all(), ftp: () => kept('hb.ftp'), devices, choose: (id) => chooseCourse(id), manage: () => devSheet.open(), changed: () => updateRideBtn() }); $('lvGo').classList.toggle('hidden', !REG.levels(DRAFTS).length); showCourse();
const result = createResult($('lvDone'), { again: () => { toTitle(); startRide(); }, see: () => toTitle(true), home: () => toTitle(), next: () => { const w = WORLDS[C.level]; toTitle(); if (w) chooseCourse(w.id); }, pair: () => { toTitle(); devSheet.open(); } });
if (C && C.made) toCard();
function heartFrom() { const t = setup.target; heart = { steer: new Steer(t), pretend: setup.pretend ? new Pretend(t, devices.driving ? pacerW : PACER_W) : null }; world.made.reset(); coach.show(heart.steer, !!heart.pretend); }
function heartStep(dt) {
  const real = devices.get('hr', 5000), h = heart; if (real != null && h.pretend) { h.pretend = null; h.steer.reset(); coach.show(h.steer); }   // (a real one is there after all)
  world.made.hills.want = h.steer.step(dt, h.pretend ? h.pretend.step(dt, state.grade, devices.driving ? world.physics.P : null) : real, !state.held);
}
// live readouts (home card, sheet, HUD extras) a few times a second
const rpmOf = { mine: false, seen: false };
setInterval(() => {
  const p = devices.get('power'), c = devices.get('cadence'), sp = devices.get('speed'), hr = devices.get('hr', 5000);
  const f = (v, d = 0) => (v == null ? '–' : v.toFixed(d));
  $('dlPower').textContent = f(p); $('dlCad').textContent = f(c); $('dlHr').textContent = f(hr);
  const tr = $('dvTrainer'); tr.querySelector('[data-k="power"]').textContent = f(p); tr.querySelector('[data-k="cad"]').textContent = f(c);
  tr.querySelector('[data-k="speed"]').textContent = sp == null ? '–' : (sp * 3.6).toFixed(1);
  $('dvHrm').querySelector('[data-k="hr"]').textContent = f(hr);
  // a trainer that says nothing of the legs: no number for them. (Without a trainer it is the game rider's legs that count)
  if (devices.driving !== rpmOf.mine) { rpmOf.mine = devices.driving; rpmOf.seen = false; } if (c != null) rpmOf.seen = true; $('mCad').classList.toggle('hidden', devices.driving && !rpmOf.seen);
  $('mHr').classList.toggle('hidden', hr == null); $('hHr').textContent = f(hr);
}, 250);

const state = { mode: 'loading', s: 0, dist: 0, time: 0, speed: 0, grade: 0, elev: 0, lean: 0, heading: 0, groundY: 0, off: 1.2, rpm: null, from: null };   // from: where on the way there this lap began, when it was not at its line (after turning round)

async function build() {
  const slicer = new Slicer(cfg.mobile ? 24 : 30);
  const made = world.made = C.level ? await createWorld(C, cfg, renderer) : C.made ? createMade(renderer, (DEV && +new URLSearchParams(location.search).get('seed')) || undefined) : null;
  const packs = await files.get(made ? SHARED : [mapFile(C.world.bundle), ...SHARED], (k) => progress(0.02 + 0.08 * k, `Fetching the ride ${Math.round(k * 100)}%`));
  const [people, riderPack, dogPack, carPack] = packs.slice(-SHARED.length);
  const skyPhoto = hdPanels(cfg.mobile || cfg.tier === 'low' ? 'sky_s.webp' : 'sky.webp', 3);   // fetched while the rest is being built
  const leaves = leafAtlas(renderer, cfg.mobile || cfg.tier === 'low' ? 1024 : 2048), bark = barkTexture(renderer), smallPics = cfg.mobile || cfg.tier === 'low';
  const plantPic = cfg.tier === 'low' ? null : hdImage(smallPics ? 'plants_s.webp' : 'plants.webp'), groundPics = groundTextures(renderer, smallPics), wallPics = masonryTextures(renderer, smallPics);
  const roomPics = roomPictures(renderer, smallPics);   // the rooms behind the windows
  const castBytes = people.data(), riderBytes = riderPack.data(), dogBytes = dogPack.data(), carBytes = carPack.data(); for (const b of [castBytes, riderBytes, dogBytes, carBytes]) b.catch(() => {});   // unpack while the ground is being built
  const data = made ? made.land : await loadData(C.world.bundle, packs[0], progress);
  const horbury = C.world.bundle === 'wakefield';   // the hand-made Horbury town centre, hills and landmarks only exist there
  const { meta, features } = data;
  ui.attrib.textContent = (meta.attribution || '') + ' Street-level reference: Mapillary contributors (CC BY-SA 4.0). Skies, ground, walls, bark, rooms and plants: made with pictures from Poly Haven (polyhaven.com, CC0). Far hills: Terrain Tiles (Mapzen), with data courtesy of the U.S. Geological Survey (SRTM, GMTED2010), © Environment Agency copyright and/or database right 2015, and Copernicus data funded by the European Union (EU-DEM). Rider and people: Microsoft Rocketbox avatar library, © 2020 Microsoft (MIT License). Dogs: from the dog in dm_control, © 2020 The dm_control Authors (Apache License 2.0), reshaped and repainted. Cars, van, camper and buses: vehicles of the CARLA simulator (carla.org), CC BY 4.0 (creativecommons.org/licenses/by/4.0), changed: badges taken off, moved to the British side, repainted and made lighter.';
  progress(0.13, 'Shaping terrain');
  await nextFrame();
  const hf = new HeightField(meta, data.height);
  // this course's line in the world data (features.courses.<line>, or the older top-level keys route / xc), without the traced
  // line's wander from side to side (smoothline.js). Off the road the painted trail and all that stands along it move with it
  const own = (o) => o && Object.prototype.hasOwnProperty.call(o, C.world.line), lines = own(features.courses) ? features.courses : own(features) ? features : null;
  const traced = lines && lines[C.world.line];
  if (!traced || !Array.isArray(traced.pts) || traced.pts.length < 2) { fatal('Course data missing', `The map data for ${C.name} isn't in this build.`); throw new Error('no line ' + C.world.line); }
  const { whole, ride: routeDef } = ridingLine(traced, C, (x, z) => hf.sample(x, z));
  if (whole !== traced) { moveTrail(features.roads, traced.pts, whole.pts); lines[C.world.line] = whole; }
  // drop duplicate / overlapping footprints (coplanar walls would z-fight)
  {
    const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return Math.abs(a / 2); };
    const list = features.buildings.filter((b) => b.p && b.p.length >= 3).sort((a, b) => area(b.p) - area(a.p));
    const acc = new PolygonIndex(24), keep = [];
    let dropped = 0;
    for (const b of list) {
      const n = b.p.length; let cx = 0, cz = 0; for (const q of b.p) { cx += q[0] / n; cz += q[1] / n; }
      let inside = acc.find(cx, cz) ? 1 : 0;
      for (const q of b.p) if (acc.find(q[0] * 0.9 + cx * 0.1, q[1] * 0.9 + cz * 0.1)) inside++;
      if (inside > n * 0.6) { dropped++; continue; }
      acc.add(b.p, b); keep.push(b);
    }
    features.buildings = keep;
    console.info('duplicate buildings dropped', dropped);
  }
  annotateRoads(features, hf, data.landcover);
  const tc = horbury ? markTownCentre(features, hf, data.landcover) : null;
  console.info('school grounds nodes', schoolGrounds(features, hf, data.landcover));
  const qh = horbury ? markQuarryHill(features) : null;
  const st = horbury ? markStorrs(features) : null;
  if (st) console.info('storrs hill segments', st.roads.length, 'verge nodes', storrsVerge(st, hf, data.landcover));
  if (tc) console.info('town centre', tc.roads.length, 'roads,', tc.fronting, 'fronting buildings, crossings', tc.crossings.map((c) => c.note).join('; '));
  // every road and path the ride passes over comes to the height and the slope of the ride, so that none is drawn over the wheels
  const route = new Route(routeDef, { closed: C.topology === 'loop' }), under = new RideGround(route); if (made) made.ride(route);
  if (!C.surface.cornerMu) under.follow(features.roads);
  console.info('side paths carried on into the path they lead to:', joinEnds(features.roads, (r) => /^(footway|path|cycleway|track|service|stone|xc)$/.test(r.k) && !r._pave));
  { const m = meetRide(features.roads, under, { half: C.surface.cornerMu ? 2.5 : 3.3, lift: liftOf }); console.info('roads that meet the ride', m.roads, 'points added', m.points, 'moved by up to', m.most.toFixed(2)); }
  console.info('steps between surfaces that the ride rolls over', rampEdges(features.roads, route, liftOf));
  // how near the rides somewhere is: only there kerbs go round the corners in full detail (world/pavements.js) and the land comes right up to the paths (roads.js)
  const rideIdx = new SegmentIndex(140); for (const R of [features.route, features.xc, ...Object.values(features.courses || {})]) if (R && R.pts) for (let i = 0; i + 1 < R.pts.length; i++) { const a = R.pts[i], b = R.pts[i + 1]; rideIdx.add(a[0], a[1], a[2], b[0], b[1], b[2], 130, R); }
  const byRide = (x, z) => rideIdx.query(x, z, 0) !== null; console.info('worn paths laid on the land', wornPaths(features.roads, byRide));
  const roadIdx = buildRoadIndex(features);
  // the bar in the old bank (High St / Highfield Rd) gets a hand-built model instead of the generic block
  if (horbury) for (const b of features.buildings) { const c = b.p.reduce((a, q) => [a[0] + q[0] / b.p.length, a[1] + q[1] / b.p.length], [0, 0]); if (Math.hypot(c[0] + 204.7, c[1] - 130.3) < 2.5 && b.p.length >= 6) b.landmarkModel = 'bankbar'; }
  console.info('houses set back from the road', JSON.stringify(settleHouses(features, whole.pts, roadIdx)));
  const tLand = performance.now(); conformTerrain(hf, features, byRide); console.info('land fitted to the roads', Math.round(performance.now() - tLand), 'ms');
  carveWater(hf, features, whole.pts, roadIdx); layWorn(features.roads, hf, roadIdx);
  const bIdx = new PolygonIndex(24);
  for (const b of features.buildings) if (b.p && b.p.length >= 3) bIdx.add(b.p, b);
  backSlopes(features.buildings, bIdx);
  world.hf = hf; world.roadIdx = roadIdx; world.bIdx = bIdx; world.features = features;
  const hedgerows = generateHedgerows(features, hf, data.landcover, roadIdx, bIdx);
  for (const w of hedgerows.walls) features.walls.push(w);
  features.walls = openFields(features.walls, C.id, route);
  for (const t of hedgerows.trees) features.trees.push(t);
  console.info('ages', JSON.stringify(classifyAges(features, bIdx, horbury ? undefined : null))); if (made) made.dress(features);
  if (horbury) {
    const qTrees = quarryTrees(qh, hf, bIdx); for (const t of qTrees) features.trees.push(t);
    for (const t of storrsTrees(st, hf, bIdx)) features.trees.push(t);
    for (const t of storrsThicket(st, hf, bIdx, roadIdx)) features.trees.push(t);
    const qPub = quarryPub(qh, features, tc.tcIdx);
    console.info('quarry hill roads', qh.roads.length, 'trees', qTrees.length, 'pub', qPub ? JSON.stringify(qPub.p[0]) : 'none');
  }
  console.info('rows of houses', JSON.stringify(planRows(features, { roadIdx, bIdx })));
  const yard = tc ? townYards(tc, features, hf, data.landcover) : null; world.yard = yard;
  {
    // keep tree trunks >= 1 m clear of carriageway edges and off pavements
    const q0 = { seg: null, d: 0, t: 0, y: 0 };
    let moved = 0;
    for (const t of features.trees) {
      const q = roadIdx.query(t[0], t[2], 1.2, (s) => s.ref._w >= 2.5, q0);
      if (!q) continue;
      const s = q.seg, need = s.ref._w / 2 + (s.ref._pave || 0) + 1.0;
      if (q.d >= need) continue;
      const px = s.ax + (s.bx - s.ax) * q.t, pz = s.az + (s.bz - s.az) * q.t;
      let dx = t[0] - px, dz = t[2] - pz, l = Math.hypot(dx, dz);
      if (l < 1e-3) { dx = -(s.bz - s.az); dz = s.bx - s.ax; l = Math.hypot(dx, dz) || 1; }
      t[0] = px + dx / l * need; t[2] = pz + dz / l * need; t[1] = Math.min(t[1], hf.sample(t[0], t[2]));
      t[1] = hf.sample(t[0], t[2]);
      if (bIdx.find(t[0], t[2])) t[3] = 0; // would land in a building: drop
      moved++;
    }
    features.trees = features.trees.filter((t) => t[3] > 0);
    console.info('trees moved off roads', moved);
  }
  const gardens = layGardens(features, hf, roadIdx, bIdx); console.info('drives', gardens.drives.length);
  const routeIdx = new SegmentIndex(24);
  for (const R of [features.route, features.xc, ...Object.values(features.courses || {})]) { if (!R || !R.pts) continue; const rp = R.pts; for (let i = 0; i + 1 < rp.length; i++) routeIdx.add(rp[i][0], rp[i][1], rp[i][2], rp[i + 1][0], rp[i + 1][1], rp[i + 1][2], 0, null); }

  progress(0.14, 'Building sky');
  await nextFrame();
  setMood(made?.mood); filmSat(made?.mood?.grade?.sat); U.uEdge.value = made?.mood?.edge ?? 0; const sky = createSky(renderer, await skyPhoto);
  scene.add(sky.dome);
  scene.environment = sky.envMap;
  scene.environmentIntensity = made?.mood?.env ?? 2.5; // sky-lighting hook: open shade reads as shade, never as black
  U.uNoise.value = U.uCloudMap.value = makeNoiseTexture(256);
  world.sky = sky;

  const sun = new SunLight(0xffffff, made?.mood ? made.mood.sun.power : SUN_INTENSITY);
  sun.color.copy(sky.sunColor);
  U.uSunI.value = sun.intensity;
  sun.position.copy(sky.sunDir);
  sun.castShadow = true;
  sun.shadow.mapSize.set(cfg.shadowMap, cfg.shadowMap); leanShadow(sun.shadow);
  sun.shadow.camera.far = cfg.shadowFar;
  sun.shadow.camera.near = 0.5;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = cfg.tier === 'low' ? 1.5 : 3.0;
  // the shadow picture is laid out for the view; a view that widens and narrows with speed would make every shadow crawl, so it is laid out in steps
  { const lay = sun.shadow.updateMatrices.bind(sun.shadow), v = new THREE.PerspectiveCamera(); let step = 0; sun.shadow.updateMatrices = (light, cam) => {
    if (!cam || !cam.isPerspectiveCamera) return lay(light, cam); if (cam.fov > step || cam.fov < step - 9) step = Math.ceil((cam.fov + 1) / 8) * 8;
    if (v.fov !== step || v.aspect !== cam.aspect || v.near !== cam.near || v.far !== cam.far) { v.fov = step; v.aspect = cam.aspect; v.near = cam.near; v.far = cam.far; v.coordinateSystem = cam.coordinateSystem; v._reversedDepth = cam.reversedDepth; v.updateProjectionMatrix(); }
    v.matrixWorld.copy(cam.matrixWorld); return lay(light, v);
  }; }
  scene.add(sun);
  world.sun = sun; world.shades = createShades({ sun, sunDir: sky.sunDir, hf, renderer, scene });
  U.uBakeFade.value.set(cfg.shadowFar * 0.55, cfg.shadowFar * 0.95);

  progress(0.16, 'Baking long shadows');
  const bake = await bakeShadows(hf, features, sky.sunDir, slicer, (f) => progress(0.16 + f * 0.3));
  U.uShadowBake.value = bake.texture;

  progress(0.47, 'Painting land cover');
  await nextFrame();
  const heightTex = makeHeightTexture(hf); if (C.level) made.heights(heightTex);
  const normalTex = makeNormalTexture(hf);
  await slicer.tick();
  const { splatA, splatB } = makeSplatTextures(hf, data.landcover);
  if (!(await groundPics)) keepTrying(() => groundTextures(renderer, smallPics));
  const terrain = createTerrain(hf, { heightTex, normalTex, splatA, splatB });
  terrain.setLodScale(cfg.lod); if (cfg.lite) terrain.paintLand(renderer);
  scene.add(terrain.group);
  world.terrain = terrain;

  progress(0.55, 'Laying roads');
  await nextFrame();
  loadAsphalt(renderer, cfg.tier !== 'low');
  const eachTree = treeGrid(features.trees); for (const r of features.roads) if (r.k === 'xc' || r.k === 'stone' || r.k === 'path' || r.k === 'track') r._wood = woodBeside(r.p, eachTree);
  const roads = await createRoads(features, hf, data.landcover, roadIdx, slicer, bIdx, heightTex, byRide); world.pave = roads.pave;
  scene.add(roads.mesh);


  progress(0.62, 'Raising buildings');
  BLD.lite = cfg.tier === 'low';
  BLD.level = cfg.tier === 'low' ? 2 : cfg.tier === 'medium' ? 1 : 0;
  BLD.uInterior.value = cfg.tier === 'low' ? 0 : 1;
  const buildings = await createBuildings(features, slicer, (f) => progress(0.62 + f * 0.2, `Raising buildings ${Math.round(f * 100)}%`), tc && tc.tcIdx, roadIdx, bIdx, hf, data.landcover);
  scene.add(buildings.group); if (!(await wallPics)) keepTrying(() => masonryTextures(renderer, smallPics), 10); await roomPics;
  if (horbury) { const bb = createBankBar(features, hf, cfg); if (bb) scene.add(bb); }
  world.buildings = buildings;
  try { world.fleet = await createFleet({ scene, cfg, bytes: await carBytes, pause: () => slicer.tick() }); } catch (e) { console.error('cars failed', e); }
  if (C.id === 'horbury') try { world.cafes = createCafes({ route, hf, bIdx, roadIdx, shopUnits, pubFronts, trees: eachTree, cfg, scene }); console.info('cafes', JSON.stringify(world.cafes.count())); } catch (e) { console.error('cafes failed', e); }
  if (world.fleet && route.closed && !C.surface.cornerMu) {   // nobody parks in the lane that the way back takes (wayback.js)
    const o = otherLane(route, roadIdx), lane = new SegmentIndex(24), at = (i) => [route.x[i] - route.tz[i] * o[i], route.y[i], route.z[i] + route.tx[i] * o[i]], q = {}; for (let i = 0; i < route.n; i++) { const j = (i + 1) % route.n; if (o[i] > 0.4 && Math.hypot(route.x[j] - route.x[i], route.z[j] - route.z[i]) < 8) lane.add(...at(i), ...at(j), 2.4, null); }
    world.fleet.free = (v) => ![-1, 0, 1].some((k) => { const l = k * Math.max(0, v.len / 2 - v.half); const hit = lane.query(v.x + Math.sin(v.yaw) * l, v.z + Math.cos(v.yaw) * l, 0, null, q); return hit && hit.d < v.half + 0.8; });
  }
  const street = createStreetLife(features, hf, data.landcover, roadIdx, bIdx, routeIdx, cfg, tc, shopUnits, pubFronts, qh, st, world.fleet, gardens.drives, yard, world.cafes ? world.cafes.taken : null);
  if (world.cafes) street.edges.dots.push(world.cafes.dots);
  // flags and a banner across the street, benches, post boxes and bins, the painted start line (the park rides have their own gates)
  const kerb = kerbside({ route, roadIdx, bIdx, hf, pave: roads.pave, trees: eachTree, edges: street.edges });
  for (const L of LINES.value) L.set(0, 0, 0, 0);
  if (C.level) for (const [i, at] of [[0, 0], [1, route.length - 0.5]]) { const o = kerb.here(at); LINES.value[i].set(o.x, o.z, o.tx, o.tz); }
  if (C.id === 'horbury') {
    const o = kerb.here(0); LINES.value[0].set(o.x, o.z, o.tx, o.tz); if (C.topology !== 'loop') { const e = kerb.here(route.length - 0.5); LINES.value[1].set(e.x, e.z, e.tx, e.tz); }
    try { world.startBanner = createStartBanner({ o, bIdx, cfg, scene, title: 'HORBURY RIDE', sub: C.topology === 'loop' ? 'START  ·  FINISH' : 'START' }); } catch (e) { console.error('start banner failed', e); }
    try { world.bunting = createBunting({ route, bIdx, lamps: street.lamps, trees: eachTree, spans: [[9, 60, 7.5], [8372, 8480, 8.5], [8570, 8730, 8.5]], cfg, scene }); if (world.bunting) console.info('bunting', world.bunting.made, world.bunting.flags); } catch (e) { console.error('bunting failed', e); }
  }
  try { world.furniture = createFurniture({ route, roadIdx, bIdx, hf, pave: roads.pave, trees: eachTree, edges: street.edges, features, drives: horbury ? gardens.drives : [], taken: world.cafes ? world.cafes.taken : null, cfg, scene, course: C.id }); street.edges.dots.push(world.furniture.tall); console.info('furniture', JSON.stringify(world.furniture.count())); } catch (e) { console.error('furniture failed', e); }
  if (tc) console.info('landmarks', JSON.stringify(tc.landmarks), 'street trees', tc.streetTrees);
  scene.add(street.group);
  world.street = street;
  console.info('street life', JSON.stringify(street.counts), 'hedgerows', hedgerows.walls.length, 'hedgerow trees', hedgerows.trees.length);

  progress(0.83, 'Planting trees');
  await nextFrame();
  await leaves;
  for (const b of (made && made.land.solid) || []) bIdx.add(b.p, b, 9);   // (the houses of a made-up world: trees, people and cameras keep out of them)
  const trees = await createTrees(features, hf, { nearRadius: cfg.treeNear, shadowFar: cfg.shadowFar, tier: cfg.tier, mobile: cfg.mobile, renderer, sunDir: sky.sunDir, dsm: bake.dsm, bIdx, roadIdx, line: whole.pts, bark: await bark });
  scene.add(trees.group);
  world.trees = trees;
  try { world.far = made?.range ? await createRange({ renderer, scene, hf, cfg, sunDir: sky.sunDir, R: made.range, slicer }) : await createFarLand({ hf, meta, scene, cfg, trees, sunDir: sky.sunDir, slicer }); } catch (e) { console.error('far land failed', e); }

  const water = createWater(features, hf, { line: whole.pts, roadIdx, bankMat: roads.material, heightTex, Near: NearSet, tier: cfg.tier, lc: data.landcover, mirror: made?.mirror });
  if (water) scene.add(water.mesh);
  world.water = water;
  const walls = await createWalls(features, slicer, cfg.tier !== 'low', roadIdx, cfg.tier);
  world.walls = walls; world.roads = roads;
  if (walls) scene.add(walls.mesh);

  progress(0.9, 'Growing grass');
  await nextFrame();
  const grass = createGrass({ hf, lc: data.landcover, roadIdx, bIdx, features, trees, cfg, renderer, heightTex, gardens, shore: water, feet: () => world.posts && world.posts.feet, yard, corners: roads.pave.corners, plantPic });
  if (grass) scene.add(grass.mesh);
  world.grass = grass;

  if (made?.build) { progress(0.92, 'Building the village'); try { await made.build({ scene, renderer, hf, cfg, bake, sunDir: sky.sunDir, heightTex, rest: nextFrame }); } catch (e) { console.error('world things failed', e); } }

  progress(0.94, 'Fitting the bike');
  world.routeDef = routeDef;
  world.raceLen = isP2P() ? route.length : raceLaps() > 0 ? route.lead + raceLaps() * route.lap : 0;   // 0 = no finish
  const mu = C.surface.cornerMu; if (mu) route.buildCornerLimits(mu);   // e.g. grass: corner speed limited by tyre grip, with braking into each bend
  // the same loop the other way round, on roads in the other lane (a ride with a finish goes one way only). `route` is the way there, by which everything
  // along it was built and is asked for; `ride` is the one being ridden, which changes when the rider turns round (ride.own(s): the same place on the way there)
  const back = route.closed && !world.raceLen && !made ? wayBack(route, mu ? null : otherLane(route, roadIdx), mu ? null : (P) => smoothCourse({ pts: P, lead: 0 }, { closed: true, reach: 0.5, tight: 0.7 }).pts) : null; if (back && mu) back.buildCornerLimits(mu);
  const ride = world.route = bothWays(route, back); world.turn = new UTurn(ride);
  if (!C.level) try { world.traffic = createTraffic(scene, features, hf, cfg, { tc, fleet: world.fleet, quiet: !!made, race: C.dressing.riderAvoidsTraffic && !made ? { line: route, on: () => !!others(), back: () => ride.turned } : null }); } catch (e) { console.error('traffic failed', e); }
  progress(0.95, 'Inviting the crowd');
  await nextFrame();
  try {
    const nCross = world.traffic ? world.traffic.crossings.length * 2 : 0;
    world.humans = await createHumans({ scene, renderer, cfg, bytes: await castBytes, cap: SPECTATORS[cfg.tier] + WALKERS[cfg.tier] + nCross + (world.cafes ? SEATS[cfg.tier] : 0), place: horbury ? 'Horbury' : '' });
    world.crowd = createCrowd(world.humans); world.peopleClock = 0; if (world.cafes) world.cafes.meet(world.humans, world.crowd);
  } catch (e) { console.error('humans failed', e); }
  try { world.dogs = await createDogs({ scene, renderer, cfg, bytes: await dogBytes, cap: DOGS[cfg.tier] }); } catch (e) { console.error('dogs failed', e); }
  // the surface somebody walks on away from the pavements: a road or path if there is one, else the ground
  const pq = { seg: null, d: 0, t: 0, y: 0 }, lift = (r) => roadInfo(r)?.lift ?? 0.06;
  const ground = (x, z, y) => { const c = roads.pave.corner(x, z); if (c != null && Math.abs(c - y) < 1.5) return c; const q = roadIdx.query(x, z, 0, (s) => Math.abs((s.ay + s.by) * 0.5 - y) < 1.5, pq); return q ? q.y + lift(q.seg.ref) : hf.sample(x, z) + 0.02; };
  try { world.foot = createFootways(roads.pave, route); console.info('footways', world.foot.ways.length, 'crossing places', world.foot.crossings.length, 'where the ride goes over them', world.foot.gates); world.people = createPeople(scene, cfg, { traffic: world.traffic, humans: world.humans, crowd: world.crowd, dogs: world.dogs, ground, lift, route: ride, foot: world.foot }); } catch (e) { console.error('people failed', e); }
  try { world.birds = createBirds(scene, hf, data.landcover, features, cfg); } catch (e) { console.error('birds failed', e); }
  try { world.animals = createAnimals({ scene, renderer, cfg, route, hf, roadIdx, bIdx, trees, features, course: C.id, herds: made?.land.herds }); if (world.animals) console.info('animals', world.animals.list.length); } catch (e) { console.error('animals failed', e); }
  const figure = await loadFigure(await riderBytes, cfg.tier, renderer), rider = createRider(cfg, figure);
  scene.add(rider.root);
  world.rider = rider; { const p = rider.root.position; world.shades.only(rider.root, (half) => world.shades.ball(half, p.x, p.y + 0.9, p.z, 1.3, world.shades.fall(p.x, p.z, p.y + 1.9))); }
  try { world.ghost = createGhost(cfg, figure); scene.add(world.ghost.root, world.ghost.mark); } catch (e) { console.error('ghost failed', e); }
  if (!made) try { world.others = await createOthers({ scene, cfg, course: C, route, back, roads: roadIdx, figure, surface: besideLine, leanFor, seed: DEV && +new URLSearchParams(location.search).get('seed') }); } catch (e) { console.error('other riders failed', e); }
  world.audio = createAudio(); // [audio hook]
  if (C.level) { world.level = await createLevel({ C, cfg, scene, hud: $('hud'), route, roads: roadIdx, figure, surface: besideLine, leanFor, made, audio: world.audio, devices, there: finished, seed: DEV && +new URLSearchParams(location.search).get('seed') }); world.others = world.level.others; world.level.off = () => state.mode !== 'ride'; board.cut = 10; }
  setOthersOn(!!world.others && world.others.on);
  world.chase = new ChaseCamera(camera, hf, bIdx, ride);
  if (world.rider) world.chase.eyeLocal = world.rider.eyeLocal;
  world.physics = new Physics(); world.physics.Crr = C.surface.crr; if (bodyKg != null) world.physics.m = riderMass();
  devices.crr = C.surface.crr;
  world.hud = new Hud(route, C.name); world.hud.onBar = () => world.audio?.treat(); if (C.heart) world.hud.strip = new Strip($('profile'), $('routeName'), () => made.hills);
  ui.routeInfo.textContent = `${C.name} · ${(route.lap / 1000).toFixed(1)} km · ${Math.round(route.climb)} m climbing`;
  // home page route card: map, profile, distance, climbing and a physics-simulated lap time at the rider's power
  try {
    $('rcName').textContent = C.name;
    $('rcDist').textContent = (route.lap / 1000).toFixed(1);
    $('rcClimb').textContent = Math.round(route.climb);
    showWay(); if (world.level) levels.road((svg) => drawRoutePreview(document.createElementNS('http://www.w3.org/2000/svg', 'svg'), svg, route), (w) => (bodyKg == null ? null : soloTime(world.others.field.lanes[0], { kg: riderMass(), cda: 0.32, crr: C.surface.crr }, w)));
  } catch (e) { console.error('route preview', e); }
  homeRefresh();

  const airLand = airMap(hf, features.trees), air = cfg.air ? { sun: world.sun, map: airLand } : null; world.air = airAlong(airLand, hf, route);
  post = cfg.lite ? createLitePost(renderer, scene, camera, { sun: world.sun, sky: world.sky }) : createPost(renderer, scene, camera, cfg, heightTex, air);
  // automatic quality: eased effect fades, gradual range changes, location-aware biases (see render/quality.js, placetune.js)
  world.place = buildPlaceProfile(route, features, hf, data.landcover);
  dynres = new AdaptiveQuality(renderer, resize, cfg, {
    setActive(w) { if (post && post.setActive) post.setActive(w); },
    setSharpen(on) { if (post && post.setSharpen) post.setSharpen(on); },
    rebuildPost(m) { if (!post || cfg.lite) return; try { post.composer.dispose(); } catch (e) { /* ignore */ } post = createPost(renderer, scene, camera, cfg, heightTex, air); resize(); if (m) post.setMul(m[0], m[1], m[2]); },
    setMul(a, b, g) { if (post && post.setMul) post.setMul(a, b, g); },
    setRanges(shadowFar, treeNear, lod, props) { cfg.shadowFar = shadowFar; cfg.treeNear = treeNear; cfg.lod = lod; world.propK = props; applyRanges(!!(world.chase && world.chase.high)); },
    setGround(blades, detail) { if (world.grass && world.grass.setRadius) world.grass.setRadius(blades); GROUND.uGFar.value = 0.55 * detail; if (world.motes) world.motes.setAmount(blades); },
    // even the lowest step of the full way is too slow here: the next start is a light one, and the rider hears why
    tooMuch() { const e = $('hudHint'); e.textContent = 'The full graphics are too much for this device. Your next ride starts with lighter ones, which run smoothly.'; e.classList.remove('hidden'); setTimeout(() => e.classList.add('hidden'), 12000); },
  });
  // WEATHER: state machine + rain/splash/leaf/lightning particles; drives sky/fog/light via shared uniforms
  world.weather = createWeather({ scene, camera, renderer, sun: world.sun, sky: world.sky, cfg, hf, heightTex, features, getPost: () => post, mood: made?.mood });
  try { world.spray = createSpray({ scene, cfg, rider, fleet: world.fleet, roadIdx }); } catch (e) { console.error('spray failed', e); }
  try { world.motes = createMotes({ scene, cfg, own: grass.own }); } catch (e) { console.error('dust failed', e); }
  world.audio?.bindWeather({ onWeatherEvent });
  const crowdHandle = { level: 0 };   // (crowd audio removed: it sounded harsh; climbfest still writes the level here)
  if (C.dressing.xcCourse) { try { world.xc = createXcCourse({ scene, route, def: routeDef, hf, cfg, banner: C.dressing.banner, crowd: C.dressing.crowd, tape: C.dressing.tape, bIdx, trees: features.trees, ground: (x, z) => { const h = hf.sample(x, z); return surfaceAt(roadIdx, x, z, h, liftOf) ?? h; } }); } catch (e) { console.error('xc course failed', e); } }
  try { world.climb = createClimbFest({ scene, camera, route, features, hf, roadIdx, bIdx, cfg, crossings: world.traffic && world.traffic.crossings, crowdHandle, stand: world.xc ? world.xc.stand : null, place: horbury ? 'Horbury' : '', sponsors: made ? made.sponsors : null, quiet: made ? made.quiet : null, party: made ? made.party : null, open: made ? made.open : null, humans: world.humans, crowd: world.crowd }); } catch (e) { console.error('climbfest failed', e); } // CLIMBFEST // [audio hook] thunder from lightning events
  if (world.climb && world.climb.spec && world.people) world.people.keepClear(world.climb.spec.x, world.climb.spec.z, world.climb.info.spectators);
  // stretches with people along both sides: the side camera stays above their heads there
  world.crowdSpans = [...(world.climb ? world.climb.spans : []), ...(world.xc ? world.xc.zones.map(([a, b]) => ({ sz: a + 10, s1: b - 40 })) : [])];
  world.chase.climbs = world.crowdSpans; world.chase.hall = made?.works?.hall || null; if (world.level) world.level.vista = (v) => world.chase.lookOut(v);
  // old stone posts along open stretches (a taped course has its own stakes)
  if (!C.level && !(C.dressing.xcCourse && C.dressing.tape === 'all')) { try { world.posts = createPosts({ route, hf, lc: data.landcover, roadIdx, bIdx, features, trees: world.trees, street: world.street, shore: world.water, crowd: (s) => world.chase._crowd(s), Near: NearSet, cfg, sunDir: sky.sunDir }); if (world.posts.mesh) scene.add(world.posts.mesh); console.info('stone posts', world.posts.list.length, 'in', world.posts.runs.length, 'runs'); } catch (e) { console.error('posts failed', e); } }
  if (!C.level) try { world.trailside = createTrailside({ route, hf, lc: data.landcover, cfg, each: eachTree, trees: world.trees, roadIdx, bIdx, shore: world.water, bark: await bark, side: ridesLeft, crowd: (s) => world.chase._crowd(s), land: landOf(hf), Near: NearSet }); scene.add(world.trailside.group); } catch (e) { console.error('trailside failed', e); }
  try { world.signs = createSigns({ features, route, roadIdx, bIdx, hf, pave: roads.pave, giveWays: roads.giveWays, cfg, course: C.id, trees: eachTree, edges: street.edges, renderer, off: C.surface.cornerMu ? () => 3.05 : null, boards: !made, posts: !made || made.posts !== false }); scene.add(world.signs.group); street.edges.dots.push(world.signs.dots); console.info('signs', JSON.stringify(world.signs.count), 'triangles', world.signs.tris, 'picture used', world.signs.used); } catch (e) { console.error('signs failed', e); }
  world.chase.cars = world.traffic ? () => world.traffic.vehicles : null;
  world.chase.track = new SideTrack({ route: ride, hf, bIdx, roadIdx, offset: ridesLeft, crowd: (s) => world.chase._crowd(s), trees: world.trees, features, street: world.street, fleet: world.fleet, posts: world.posts && { list: world.posts.list, side: (s) => (ride.turned ? -world.posts.side(ride.own(s)) : world.posts.side(s)) }, lying: world.trailside?.list, sun: [sky.sunDir.x, sky.sunDir.z], people: () => world.climb && world.climb.spec });
  resize();
  placeRider(0, 0);
  // what the page after the ride tells places by: the streets and climbs along the course, and a light street map of it
  if (made) world.places = { streets: [], climbs: [], climbsBack: [], map: null }; else try { const streets = streetsAlong(route, features.roads); world.places = { streets, climbs: climbsOf(route, streets), climbsBack: back ? climbsOf(back, streetsBack(route, streets)) : [], map: mapData({ route, features, landcover: data.landcover, hf }) }; } catch (e) { console.error('places failed', e); }
  tapes.ready();

  // get the drawing programs ready, for the picture the scene is really drawn into (compiled for the screen, whose colours are worked
  // out differently, every one of them had to be made a second time), side by side where the browser can do that
  await allPacked(); dismiss();   // (every picture is on the chip now)
  console.info('shapes the page lets go of once they are sent', Math.round(slim(scene) / 1048576), 'MB');
  progress(0.95, 'Preparing the graphics'); await nextFrame(); const gone = () => contextLost;
  await makePrograms(renderer, scene, camera, post.composer.inputBuffer, (k) => progress(0.95 + 0.03 * k, `Preparing the graphics ${Math.round(k * 100)}%`), gone);
  if (gone()) return;
  try { await makeRest(renderer, scene, () => { lastT = performance.now(); state.mode = 'title'; try { frame(lastT, true); if (dynres) dynres.applyPending(); post.dry(true); post.composer.render(0); } finally { state.mode = 'loading'; post.dry(false); } }, gone); } catch (e) { console.error(e); }
  if (gone()) return;
  await sendShapes(renderer, scene, camera, (k) => progress(0.98 + 0.01 * k, 'Loading the scenery'), gone, !!cfg.lite);
  if (gone()) return;
  if (post.lite) { post.light(); await world.sky.picture.whole(nextFrame); if (gone()) return; }
  sendPictures(renderer, [scene, ...MOVERS.map((m) => m.mesh)]); world.ahead = createAhead({ renderer, scene, route: ride });
  if (made?.mirror) try { await made.mirror.take({ renderer, scene, cfg, hf, dsm: bake.dsm, trees: world.trees, terrain: world.terrain, far: world.far, hide: [water && water.mesh, world.rider?.root, ...(made.noMirror || [])], rest: nextFrame, sky }); } catch (e) { console.error('mirror failed', e); }
  if (gone()) return;
  // the first picture (it sends everything to the graphics card) while the loading screen is still up, so that nothing stands still once you can ride
  progress(0.99, 'Almost ready'); await nextFrame();
  state.mode = 'title'; try { lastT = performance.now(); frame(lastT, true); if (dynres) dynres.applyPending(); post.composer.render(0); } catch (e) { console.error(e); }
  if (gone()) return;
  // how much this device can do with the ride itself: it is drawn a few times in some places, and the step that runs smoothly is kept (render/fit.js)
  if (dynres.auto) {
    progress(0.995, 'Choosing the picture for this device'); await nextFrame();
    const len = route.length, back = () => { state.trial = null; state.s = 0; placeRider(0, 0); world.chase.initialized = false; }, first = !known().tried;
    try {
      const r = await tryOut({ renderer, q: dynres, rest: nextFrame, gone, places: first ? [0, 0.22, 0.55] : [0], at: (k) => { state.s = k * len; state.trial = { v: 0 }; world.chase.initialized = false; placeRider(0, 0); }, draw: () => { state.mode = 'title'; try { frame(lastT + 16.7, true); dynres.applyPending(); post.composer.render(0.0167); } finally { state.mode = 'loading'; } } });
      if (gone()) return; back(); console.info('picture', cfg.way, r && JSON.stringify(r));
      if (r && r.tooMuch && !cfg.lite && !wish()) { goLight('start'); progress(0.995, 'Changing to lighter graphics…'); setTimeout(again, 300); return; }
      if (r) tried(cfg.way, r);
    } catch (e) { console.error(e); back(); }
    lastT = performance.now(); state.mode = 'title'; frame(lastT, true); dynres.applyPending(); post.composer.render(0); if (gone()) return;
  }
  progress(1, 'Ready'); setTimeout(() => { if (!contextLost) safe(); }, 20000);   // (the first pictures of the ride still belong to the start)
  ui.ride.disabled = false;
  ui.ride.classList.add('ready'); sayGraphics();
  ui.loader.style.transition = 'opacity .5s'; ui.loader.style.opacity = '0'; setTimeout(() => ui.loader.classList.add('hidden'), 520);
  state.mode = 'title'; leadCard();
}

// ---------------------------------------------------------------- ride logic
const P = new THREE.Vector3(), tmpQ = { seg: null, d: 0, t: 0, y: 0 };
const liftOf = (r) => roadInfo(r)?.lift ?? 0.06;   // the layer a road is drawn in
// how far to lean for the bends: what balances the bend (speed^2 / radius), read about half a second ahead because a rider
// tips in just before the turn (and the lean is eased, here and in rider.js), and easing off towards a comfortable most
function leanAt(s, v) {
  const { route } = world, d = v * 0.55; return leanFor(v, (route.bend(s + d * 0.6) + route.bend(s + d) + route.bend(s + d * 1.4)) / 3);
}
function leanFor(v, k) { const most = C.surface.cornerMu ? 0.26 : 0.34; return most * Math.tanh(Math.atan(v * v * k / 9.81) / most); }
// how far left of the line the rider keeps
function ridesLeft(x, z) {
  if (world.routeDef.side) return 0;   // route.pts is already the left-of-centre riding line when route.side is given
  const q = world.roadIdx.query(x, z, 1.0, null, tmpQ), w = q ? q.seg.ref._w : 6; return w >= 4.5 ? Math.min(1.4, w * 0.5 - 1.0) : Math.max(0, w * 0.5 - 0.9);
}
// the height of whatever is drawn on the ground at a place near the ride, where the ride itself has height y
const groundAt = (x, z, y) => surfaceAt(world.roadIdx, x, z, y, liftOf) ?? Math.max(y, world.hf.sample(x, z)) + 0.05;
const besideLine = (route) => (s, off) => { route.at(s, G0); const h = route.heading(s); return groundAt(G0.x + Math.cos(h) * off, G0.z - Math.sin(h) * off, route.groundY(s)); };
const G0 = new THREE.Vector3(), SEEN = new THREE.Vector3(), wheels = new Wheels(); let under = null;   // SEEN: the rider for the cameras, without the small bumps
function placeRider(dt, speed) {
  const { route, rider, turn } = world; if (!under) under = besideLine(route); const bend = turn.phase === 2 ? turn.at : null;   // bend: on the way round, to ride back (ride/turn.js)
  route.at(state.s, P, true); P.y = route.groundY(state.s);
  const heading = bend ? bend.yaw : route.heading(state.s);
  // UK: keep left of the centreline (offset scaled to the carriageway width)
  const lx = Math.cos(heading), lz = -Math.sin(heading);
  const wantOff = ridesLeft(P.x, P.z);
  state.off = dt > 0 ? state.off + (wantOff - state.off) * Math.min(1, dt * 1.5) : wantOff;
  // traffic: swing out round slower vehicles (shift < 0 = towards the centre), max ~1.3 m/s sideways
  const tc = C.dressing.riderAvoidsTraffic && world.traffic && world.traffic.riderCtl;   // e.g. off-road there's no traffic to swing round
  const shiftT = turn.phase === 1 ? turn.side : tc ? tc.shift : 0;   // (about to turn round: a little to the left first)
  // smooth, committed steering: a damped spring with limited sideways speed (1.2 m/s) and acceleration (1.6 m/s^2), so each
  // move eases in, travels at a steady rate and eases out instead of starting and stopping abruptly
  if (bend) { state.offX = 0; state.offV = 0; }
  else if (dt > 0) {
    const wn = 2.4;
    let a = wn * wn * (shiftT - (state.offX || 0)) - 2 * wn * (state.offV || 0);
    a = Math.max(-1.6, Math.min(1.6, a));
    state.offV = Math.max(-1.2, Math.min(1.2, (state.offV || 0) + a * dt));
    state.offX = (state.offX || 0) + state.offV * dt;
  } else { state.offV = 0; state.offX = state.offX || 0; }
  if (tc) tc.applied = state.offX;
  const off = state.off + state.offX; state.offTo = state.off + shiftT;
  if (bend) { P.x = bend.x; P.z = bend.z; } else { P.x += lx * off; P.z += lz * off; }
  // ground: each wheel stands on what is drawn under it (wheels.js). Every road the ride passes over was brought to its height (crossings.js)
  const ry = P.y; if (wheels.way !== route.turned) { wheels.way = route.turned; wheels.reset(); }
  const slope = route.tilt(state.s); if (bend) wheels.stand(P.x, P.z, heading, (x, z) => groundAt(x, z, ry)); else wheels.place(state.s, off, under, slope);
  state.groundY = wheels.settle(dt, ry, bend ? -slope * bend.ahead : slope);
  // the camera goes by a calmer height: only how far the surface lies above the route line is smoothed, or it would lag on a climb
  state.liftY = dt > 0 && state.liftY != null ? state.liftY + (state.groundY - ry - state.liftY) * Math.min(1, dt * 10) : state.groundY - ry;
  SEEN.set(P.x, ry + state.liftY, P.z);
  // the bike points along the line, plus a small steer into each sideways move
  state.hdg = state.hdg == null || !(dt > 0) ? heading : state.hdg + turnBy(heading - state.hdg) * Math.min(1, dt * (bend ? 24 : 12));
  const steer = speed > 0.5 ? Math.atan((state.offV || 0) / speed) : 0;
  if (dt > 0) state.lean += ((bend ? leanFor(speed, bend.k) : leanAt(state.s, speed)) - state.lean) * Math.min(1, dt * 4);
  rider.root.position.set(P.x, state.groundY, P.z);
  rider.root.rotation.set(0, 0, 0);
  rider.root.rotateY(state.hdg + steer);
  rider.root.rotateX(-Math.atan(wheels.tilt));
  state.heading = heading;
  return state.lean;
}

// ghost: rides the same line as you but ~1 m nearer the kerb, so it passes alongside rather than through you and stays in lane
const GP = new THREE.Vector3();
const gst = { y: null, hdg: null, s: 0, chipT: 0, on: null, wheels: new Wheels(), line: null, under: null };   // on: where on the ride the ghost is now, or null
function placeGhost(gs, dt, route) {
  const { ghost } = world;
  route.at(gs, GP, true);
  const heading = route.heading(gs), off = 0.95; GP.x += Math.cos(heading) * off; GP.z -= Math.sin(heading) * off;
  const jump = gst.y == null || !(dt > 0) || Math.abs(gs - gst.s) > 30;
  if (gst.line !== route) { gst.line = route; gst.under = besideLine(route); gst.wheels.reset(); } gst.wheels.place(gs, off, gst.under, route.tilt(gs)); gst.y = gst.wheels.settle(jump ? 0 : dt, route.groundY(gs), route.tilt(gs));
  gst.hdg = jump ? heading : gst.hdg + turnBy(heading - gst.hdg) * Math.min(1, dt * 12);
  gst.s = gs;
  ghost.root.position.set(GP.x, gst.y, GP.z);
  ghost.root.rotation.set(0, 0, 0);
  ghost.root.rotateY(gst.hdg);
  ghost.root.rotateX(-Math.atan(gst.wheels.tilt));
}
const ghostEl = { chip: $('ghostChip'), label: $('gcLabel'), gap: $('gcGap') };
function updateGhost(dt, moving) {
  const g = world.ghost; if (!g) return;
  const tr = rec && rec._ghost;
  const lapT = rec ? state.time - rec._lapT : 0;
  const waits = !!rec && !rec._onLap;   // the ghost waits at the lap line: for lap 1 after a start section, or for the first whole lap after turning round
  const want = state.mode !== 'title' && ghostOn && tr && !waits && lapT < tr.lapTime + 2 ? 1 : 0;
  g.setFade(g.fade + (want - g.fade) * Math.min(1, dt * (want ? 1.5 : waits ? 6 : 2.5)));
  if (tr && g.fade > 0.01) {
    const d = ghostDist(tr, lapT), rt = rec._line ? world.route.back : world.route.there, gs = rt.lead ? rt.lead + rt.lap + d : rt.wrapS(d);
    placeGhost(gs, dt, rt); g.follow(U.uTime.value); gst.on = rec._line ? world.route.there.length - gs : gs;
    const cd = camera.position.distanceTo(g.root.position);
    g.setNear(Math.min(1, Math.max(0, (cd - 1.5) / 1.8)));
    const gv = Math.max(0, (ghostDist(tr, lapT + 0.5) - ghostDist(tr, lapT - 0.5)));
    if (moving) g.update(dt, gv, rec._line === world.route.turned ? leanAt(gs, gv) : 0, gv < 0.3 || lapT >= tr.lapTime ? 0 : easyCadence(gv, rt.gradient(gs)), rt.gradient(gs));
  } else gst.on = null;
  // HUD: time gap to the ghost at your current lap distance (negative = you're ahead)
  gst.chipT -= dt;
  const show = state.mode !== 'title' && ghostOn && !!tr;
  ghostEl.chip.classList.toggle('hidden', !show);
  if (!show || gst.chipT > 0) return;
  gst.chipT = 0.25;
  if (waits) {
    ghostEl.label.textContent = world.turn.busy ? 'Turning round' : `${rec._turned || rec._line ? 'Other way round' : 'Start section'} · lap ${rec.laps + 1} in`; ghostEl.gap.textContent = Number.isFinite(rec._next) ? `${Math.max(0, Math.round(rec._next - state.dist))} m` : '';
    ghostEl.chip.classList.remove('ahead', 'behind'); return;
  }
  ghostEl.label.textContent = tr.pacer ? `Pacer · ${pacerW} W` : `Best ${lapWord()} · ${fmtTime(tr.lapTime)}`;
  const lapD = state.dist - (rec ? rec._lap0 : 0);
  const tg = ghostTime(tr, lapD);
  let txt = '', cls = '';
  if (tg == null) { txt = 'finished'; cls = 'behind'; }
  else if (lapT < 1 && lapD < 2) { txt = 'ready'; }
  else { const gap = lapT - tg, a = Math.abs(gap).toFixed(1); txt = a === '0.0' ? 'level' : `${a} s ${gap < 0 ? 'ahead' : 'behind'}`; cls = gap <= 0 ? 'ahead' : 'behind'; }   // (you, not the ghost)
  ghostEl.gap.textContent = txt;
  ghostEl.chip.classList.toggle('ahead', cls === 'ahead'); ghostEl.chip.classList.toggle('behind', cls === 'behind');
}
function setGhostOn(on) {
  ghostOn = on;
  try { localStorage.setItem('hb.ghostOn', on ? '1' : '0'); } catch (e) { /* ignore */ }
  const b = $('ghostBtn'); b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = on ? 'Ghost rider: on' : 'Ghost rider: off';
  gst.chipT = 0;
}
$('ghostBtn').addEventListener('click', () => setGhostOn(!ghostOn));
function setOthersOn(on) { const O = world.others; if (O) O.on = on; const b = $('othersBtn'); b.classList.toggle('hidden', !O || !!world.level);   // (a race is ridden against them: there they cannot be sent home)
  $('ghostBtn').classList.toggle('hidden', !!C.made); b.setAttribute('aria-pressed', String(on)); b.querySelector('span').textContent = on ? 'Other riders: on' : 'Other riders: off'; if (!on) { board.hide(); tags.clear(); } }
$('othersBtn').addEventListener('click', () => { if (world.others) setOthersOn(!world.others.on); });
setGhostOn(ghostOn);

function startRide() {
  if (state.mode !== 'title') return;
  if (bodyKg == null) { askWeight(); return; }
  if (C.heart && setup.missing) { setup.ask(); return; }
  if (C.level && levels.missing) { levels.ask(); return; }
  world.physics.m = riderMass(); routeEstimates(); if (C.heart) heartFrom();   // (the pacer goes by who rides: with a trainer, at what the rider usually does)
  ui.title.classList.add('hidden');
  ui.hud.classList.remove('hidden');
  world.hud.reset(otherWay ? 1 : 0); world.hud.resize(); turnButton();
  state.mode = 'ride';
  world.turn.reset(); world.route.turn(otherWay); statsStore.way(otherWay ? 1 : 0);
  state.s = 0; state.dist = 0; state.time = 0; state.rpm = null; state.from = otherWay ? world.route.there.length : null; state.offX = 0; state.offV = 0; placeRider(0, 0); if (world.others && !world.level) world.others.line(otherWay); board.reset(); world.rider.root.visible = true;
  world.physics.v = devices.driving || world.level ? 0 : 2.5;
  state.held = devices.driving && !world.level;
  rideClockFrom = performance.now();
  rec = newRide(); state.elev = world.route.smoothY(0); state.grade = world.route.gradient(0); newTape(rec); opened(resumeRide, pauseRide);   // (back pauses, back again rides on: pressed twice in a hurry it must not leave the game)
  setCamMode(savedCamMode());
  world.chase.initialized = false;
  world.audio?.start(); // [audio hook] first user gesture: create/resume AudioContext
  if (world.level) world.level.start({ watts: levels.line(), known: levels.known, body: { kg: riderMass() }, again: !!(levels.progress.done[C.id] && levels.progress.done[C.id].tries), skipFilm: DEV && new URLSearchParams(location.search).get('film') === '0' });
}
ui.ride.addEventListener('click', startRide);
// ---- turning round: the rider slows down, swings round in the road and rides back the other way (ride/turn.js)
const roadFree = (o) => !(world.traffic && world.traffic.vehicles.some((c) => { if (!c.on || c.ghostR > 0) return false; const dx = c.x - o.x, dz = c.z - o.z, f = Math.sin(o.yaw), g = Math.cos(o.yaw); return Math.abs(dx * f + dz * g) < c.len / 2 + 2 && Math.abs(dx * g - dz * f) < 5; }));
function askTurn() {
  if (state.mode !== 'ride' || !rec || C.made) return; const t = world.turn; if (t.phase === 2) return;
  if (t.phase === 1) t.drop(); else if (!t.ask(state.s, state.speed)) news.tell('<div><small>Turn round</small><b>Not on the start section</b></div>', { quiet: true }); turnButton();
}
// once a frame while it goes on
let waitHere = null;
function turning(v) {
  const t = world.turn, r = world.route, o = t.spot(state.s);
  if (o && world.traffic) { if (!waitHere || Math.hypot(waitHere.x - o.x, waitHere.z - o.z) > 0.7) waitHere = { x: o.x, z: o.z, tx: Math.sin(o.yaw), tz: Math.cos(o.yaw) }; world.traffic.someoneAt(waitHere, 1.2); }   // the drivers see it coming, and wait
  if (t.began) { state.from = r.turned ? r.own(t.s1) : r.wrapS(t.s1); statsStore.way(r.turned ? 1 : 0); if (rec) { rec._turned = true; rec._onLap = false; rec._next = Infinity; } world.chase.turnRound(t); }
  if (t.done) {
    const u = r.wrapS(t.s1) - r.lead, on = state.dist - t.past, line = u < 0.5 ? 0 : r.lap - u; state.offX = t.end - state.off; state.offV = 0;
    if (rec) { rec._next = on + line; tapeTurn(rec, state.time - (v > 0 ? t.past / v : 0), on, u); } turnButton();
  }
  t.began = t.done = false;
}
// from here on the ride goes the way it goes now, u metres after the lap line
function tapeTurn(r, t, d, u) { const w = world.route.turned; if (r._tape) { r._tape.turn(t, d, u, w ? 1 : 0); if (w && world.places) r._tape.info.climbsBack = world.places.climbsBack; } }
function turnButton() { const b = $('turnBtn'), t = world.turn; if (!b) return; b.classList.toggle('hidden', !world.route || !world.route.back); b.classList.toggle('on', !!t && t.busy); b.setAttribute('aria-label', t && t.phase === 1 ? 'Do not turn round' : 'Turn round and ride the other way'); }
// the same course the other way round, from its start: chosen on the home page
function showWay() {
  const r = world.route, b = $('wayBtn'); b.classList.toggle('hidden', !r.back); b.setAttribute('aria-pressed', String(otherWay)); $('rcLabel').textContent = otherWay ? 'Your course, the other way round' : 'Your course';
  routeEstimates(); drawRoutePreview($('rcMap'), $('rcProfile'), otherWay ? r.back : r.there);
}
$('wayBtn').addEventListener('click', () => { if (!world.route || !world.route.back || state.mode !== 'title') return; otherWay = !otherWay; world.route.turn(otherWay); statsStore.way(otherWay ? 1 : 0); state.s = 0; state.offX = 0; placeRider(0, 0); if (world.others) world.others.line(otherWay); if (world.chase) world.chase.initialized = false; showWay(); homeRefresh(); });
$('turnBtn').addEventListener('click', (e) => { askTurn(); e.currentTarget.blur(); });
// ranges suited to a high viewpoint (drone only)
function applyRanges(high) {
  world.sun.shadow.camera.far = high ? cfg.shadowFar * (cfg.tier === 'low' ? 1.3 : 2.2) : cfg.shadowFar;
  U.uBakeFade.value.set(world.sun.shadow.camera.far * 0.55, world.sun.shadow.camera.far * 0.95);
  world.trees.setNearRadius(high ? (cfg.tier === 'low' ? cfg.treeNear * 1.2 : Math.max(cfg.treeNear, 260)) : cfg.treeNear, world.sun.shadow.camera.far);
  world.terrain.setLodScale(high ? cfg.lod * 1.3 : cfg.lod);
  const k = (high ? (cfg.tier === 'low' ? 1.1 : 1.8) : 1) * (world.propK ?? 1); world.street.setRadiusScale(k); if (world.fleet) world.fleet.setRadiusScale(Math.max(0.6, k));
}
function updateCineClass() { document.body.classList.toggle('cine', !!world.chase && world.chase.mode === 7 && (state.mode === 'ride' || state.mode === 'paused')); }
function setCamMode(mode) {
  const info = CAM_MODES.find((m) => m.id === mode) || CAM_MODES[0];
  mode = info.id;
  world.chase.setMode(mode);
  $('camLabel').textContent = info.name;
  $('camBtn').classList.toggle('drone', mode !== 0);
  camMenu.setCurrent(mode);
  updateCineClass();
  applyRanges(mode === 1);
  try { localStorage.setItem('hb.cam', String(mode)); } catch (e) { /* storage unavailable */ }
}
const camMenu = createCamMenu({ button: $('camBtn'), parent: $('hud'), modes: CAM_MODES, onPick: (id) => setCamMode(id) });
function cycleCam() {
  const i = CAM_MODES.findIndex((m) => m.id === world.chase.mode);
  setCamMode(CAM_MODES[(i + 1) % CAM_MODES.length].id);
}
function savedCamMode() {
  try { const v = parseInt(localStorage.getItem('hb.cam'), 10); if (CAM_MODES.some((m) => m.id === v)) return v; } catch (e) { /* ignore */ }
  return 0;
}
$('pauseBtn').addEventListener('click', pauseRide);
function pauseRide() {
  if (state.mode !== 'ride') return; closed(pauseRide);
  camMenu.close();
  state.mode = 'paused'; voice.quiet();
  $('pauseStats').innerHTML = `<div>Distance<b>${(state.dist / 1000).toFixed(2)} km</b></div><div>Time<b>${fmtTime(state.time)}</b></div>`
    + (heart ? `<div>On “Perfect”<b>${fmtTime(heart.steer.time.perfect)}</b></div>` : `<div>Avg speed<b>${(state.time > 0 ? state.dist / state.time * 3.6 : 0).toFixed(1)} km/h</b></div>`)
    + `<div>Climbing<b>${Math.round(rec ? rec.elev : 0)} m</b></div><div>Avg power<b>${rec && rec.time > 0 ? Math.round(rec.kj * 1000 / rec.time) : 220} W</b></div>` + rpmRow() + placeRow() + burnRow();
  ui.pause.classList.remove('hidden');
  saveRide();
  world.audio?.pause(); // [audio hook]
}
function resumeRide() { opened(resumeRide, pauseRide); ui.pause.classList.add('hidden'); state.mode = 'ride'; rideClockFrom = performance.now(); world.audio?.resume(); } // [audio hook]
$('resumeBtn').addEventListener('click', resumeRide);
// see: whether the page of the ride opens (it does when you end a ride, once it is longer than a few metres)
function toTitle(see) {
  closed(pauseRide, resumeRide, goHome);
  ui.pause.classList.add('hidden'); ui.finish.classList.add('hidden'); ui.hud.classList.add('hidden'); ui.title.classList.remove('hidden');
  saveRide(); news.clear(); if (heart) { heart = null; coach.show(null); world.made.reset(); } const r = rec; rec = null; world.turn.reset(); world.route.turn(otherWay); statsStore.way(otherWay ? 1 : 0); turnButton();
  state.mode = 'title'; state.s = 0; state.offX = 0; placeRider(0, 0); if (world.level) { world.level.title(); result.hide(); world.rider.root.visible = true; world.chase.initialized = false; camera.fov = world.chase.baseFov; camera.updateProjectionMatrix(); levels.refresh(); } else if (world.others) world.others.line(otherWay); camMenu.close(); updateCineClass(); homeRefresh();
  state.held = false; lastHeld = null; $('pedalPrompt').classList.add('hidden');
  if (see === true && r && r.dist >= 100) showReport(statsStore.all().find((x) => x.id === r.id) || r, { tape: r._tape, map: world.places && world.places.map, fresh: true });
}
$('exitBtn').addEventListener('click', () => toTitle(true));
$('finSee').addEventListener('click', () => toTitle(true));
// end of a point-to-point, or of a race's last lap: the clock stops, the ride is saved and you get your result
function finishRide() {
  if (state.mode !== 'ride' || !rec) return;
  state.mode = 'finished'; state.speed = 0; world.physics.v = 0;
  world.hud.update(1, { speed: 0, power: 0, rpm: 0, dist: state.dist, grade: state.grade, elev: state.elev, time: state.time, s: world.route.own(state.s), way: world.route.turned ? 1 : 0, from: state.from, kcal: rec.kcal });
  camMenu.close(); closed(pauseRide, resumeRide); opened(goHome);
  if (world.level) {   // (a race: the gate first, then the card: race/level.js, race/result.js)
    const L = world.level, p = world.rider.root.position, r = L.finish({ s: state.s, v: lastV, w: world.physics.P, off: state.off + state.offX, x: p.x, y: p.y, z: p.z, yaw: state.heading }); saveRide(); rec._over = true; updateCineClass();
    r.rec = null; if (r.counts) { levels.line(); r.rec = record(levels.progress, C.id, { place: r.place, time: r.time, woke: r.woke }); levels.save(); } r.mean = rec.time > 0 ? rec.kj * 1000 / rec.time : 0; return;
  }
  world.audio?.pause(); saveRide();
  const n = raceLaps(), best = statsStore.ghost();
  $('finKicker').textContent = rec._newBest ? `New best ${lapWord()}` : 'Finished';
  $('finTitle').textContent = C.name;
  $('finTime').textContent = fmtTime(state.time);
  $('finNote').textContent = rec._newBest ? 'Your ghost will ride this one next time.'
    : best && !best.pacer && isP2P() ? `Your best: ${fmtTime(best.lapTime)}` : n > 0 && rec.bestLap ? `Fastest lap: ${fmtTime(rec.bestLap)}` : '';
  $('finStats').innerHTML = `<div>Distance<b>${(state.dist / 1000).toFixed(2)} km</b></div><div>Avg speed<b>${(state.time > 0 ? state.dist / state.time * 3.6 : 0).toFixed(1)} km/h</b></div>`
    + `<div>Avg power<b>${rec.time > 0 ? Math.round(rec.kj * 1000 / rec.time) : 0} W</b></div>` + rpmRow() + placeRow() + `<div>Climbing<b>${Math.round(rec.elev)} m</b></div><div>Top speed<b>${(rec.maxV * 3.6).toFixed(1)} km/h</b></div>` + burnRow();
  ui.finish.classList.remove('hidden');
  $('finAgain').focus({ preventScroll: true });
}
const goHome = () => toTitle();
$('finHome').addEventListener('click', goHome);
$('finAgain').addEventListener('click', () => { toTitle(); startRide(); });
document.addEventListener('keydown', (e) => {
  if (devSheet.isOpen) { if (e.key === 'Escape') devSheet.close(); return; }
  if (report.isOpen()) { if (e.key === 'Escape') report.close(); return; }
  if (levels.isOpen) { if (e.key === 'Escape') levels.close(); return; }
  if (!ui.stats.classList.contains('hidden')) { if (e.key === 'Escape') closeStats(); return; }
  if ((e.key === 'Enter' || e.key === ' ') && state.mode === 'title' && !ui.ride.disabled && (document.activeElement === document.body || document.activeElement === ui.ride)) { e.preventDefault(); startRide(); }
  if (e.key === 'Escape' && (state.mode === 'title' || state.mode === 'loading') && inFull) { window.horbury.full(); return; }
  if (e.ctrlKey || e.altKey || e.metaKey) return; const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;   // (with Caps Lock too, but not as part of a shortcut)
  if ((key === 'c' || key === 'v') && state.mode === 'ride') cycleCam();
  if (key === 'u' && state.mode === 'ride') askTurn();
  if (key === 'g' && !C.made && (state.mode === 'ride' || state.mode === 'paused')) setGhostOn(!ghostOn);
  if (e.key === 'Escape' && camMenu.isOpen()) { camMenu.close(); return; }
  if (key === 'Escape' || key === 'p') { if (state.mode === 'ride') $('pauseBtn').click(); else if (state.mode === 'paused') $('resumeBtn').click(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && state.mode === 'ride') $('pauseBtn').click(); });

// ---------------------------------------------------------------- loop
const fadeEl = $('camFade'); let lastFade = 0;
let lastT = performance.now(), contextLost = false, titleT = 0, frameNo = 0;
const center = new THREE.Vector3(), goWas = new THREE.Vector3(), goDir = new THREE.Vector3();
const NO_LENS = { coc: 0, near: 0, shutter: 0 };
let lastHeld = null, rideClockFrom = 0, shownLap = -1, lastV = 0, filmDark = 0;
const freewheel = new Freewheel(), deadRhythm = new DeadRhythm();
function frame(now, manual) {
  if (!manual) requestAnimationFrame(frame);
  const dtMs = now - lastT; lastT = now;
  keepAwake(state.mode === 'ride');
  if (contextLost || state.mode === 'loading') return;
  if (state.mode === 'title' && !manual && !state.trial && (report.isOpen() || levels.isOpen || !ui.stats.classList.contains('hidden'))) return;   // a full page lies over the scene: nothing to draw
  // Two clocks. The ride itself (physics, distance, ride time, laps) runs on real elapsed time, so on a slow device
  // 5 minutes of riding is still 5 minutes and your watts cover the right distance; only a stall of over 3 s
  // (tab in the background, a debugger) is dropped. Animation and the world's own simulations take smaller steps
  // (at most 0.1 s, or 0.05 s for the world systems), which keeps their springs and smoothing stable at low frame rates.
  const rawDt = Math.max(0, dtMs / 1000);
  let rdt = Math.min(3, rawDt);
  // the first frame after Ride / Resume only counts the time since the button was pressed
  if (rideClockFrom && state.mode === 'ride') { rdt = Math.min(rdt, Math.max(0, (now - rideClockFrom) / 1000)); rideClockFrom = 0; }
  const vdt = Math.min(0.1, rawDt);
  const dt = Math.min(0.05, rawDt);
  U.uTime.value += dt;
  const { route, physics, rider, chase, turn, level: L } = world;
  if (state.mode === 'ride') {
    state.grade = route.gradient(state.s) * (turn.phase === 2 ? -turn.at.ahead : 1);
    let v, slowing = 0; const pull = route.drag ? route.drag(state.s) : 0;   // (what the road is made of, as a slope: worlds/ways.js)
    // a level: everybody waits for the lights, and for a trainer that has gone quiet; without one your rider pedals on their own; whoever rides behind somebody has less wind
    const pedalling = devices.driving && ((devices.get('power') ?? 0) > 15 || (devices.get('cadence') ?? 0) > 15 || (devices.source === 'speed' && (devices.get('speed') ?? 0) > 0.8));
    const stand = !!L && L.before(rdt, vdt, pedalling), lost = !!L && !stand && devices.driving && devices.trainer.state !== 'connected'; if (L) { L.freeze(lost); physics.CdA = 0.32 * L.air; }
    const src = devices.source, v0 = physics.v;
    if (stand || lost) { if (stand) physics.v = 0; else rdt = 0; physics.P = stand && src === 'power' ? devices.get('power') ?? 0 : 0; v = 0; }
    else if (src === 'power') {               // real watts through the road physics; stop pedalling and you coast to a stop
      physics.P = devices.get('power') ?? 0; physics.minV = 0;
      v = physics.step(rdt, state.grade + pull);
    } else if (src === 'speed') {        // speed sensor only: match the wheel speed
      const target = devices.get('speed') ?? 0;
      physics.v += (target - physics.v) * Math.min(1, rdt * 3); physics.P = devices.get('power') ?? 0; v = physics.v;
    } else { physics.P = L ? L.power(rdt) : heart && heart.pretend ? heart.pretend.w : 220; physics.minV = 0.5; v = physics.step(rdt, state.grade + pull); }
    // off-road: no faster round a bend than the grass grip allows (brake into it, then power out again)
    // (and at walking pace round the bend, to ride back the other way)
    { const vm = Math.min(route.vmax(state.s), turn.limit); if (physics.v > vm) { physics.v = vm; v = vm; slowing = rdt > 0 ? (v0 - vm) / rdt : 0; } }
    // with a trainer connected the rider only sets off once you pedal: standing still (start of the ride, or after
    // coasting to a stop) holds the bike in place - no rolling away downhill - and the ride clock waits too
    if (stand || lost) state.held = lost;
    else if (devices.driving) {
      // stop pedalling and the rider eases to a halt within ~8-10 s (even downhill) instead of free-wheeling for ages:
      // after a 1 s grace the brake builds up over 2 s, and cancels any downhill pull so you always come to a stop
      state.coastT = pedalling ? 0 : (state.coastT || 0) + rdt;
      if (!pedalling && state.coastT > 1 && physics.v > 0 && !L) {   // (in a race the others roll on down the hill too)
        const brake = Math.min(1, (state.coastT - 1) / 2) * (0.9 + Math.max(0, -state.grade) * 9.81);
        physics.v = Math.max(0, physics.v - brake * rdt); v = physics.v;
      }
      if (pedalling) state.held = false;
      else if (physics.v < 0.8) state.held = true;
      if (state.held) { physics.v = 0; v = 0; }
    } else state.held = false;
    devices.updateGrade(state.grade + pull);
    state.speed = lastV = v;
    // the finish of a point-to-point or of a race's last lap: stop exactly on the line, with the clock at that instant
    let finished = false;
    if (world.raceLen > 0 && v > 0 && state.dist + v * rdt >= world.raceLen) { rdt = Math.max(0, (world.raceLen - state.dist) / v); finished = true; }
    if (turn.busy) state.s = turn.go(state.s, v * rdt, state.off + (state.offX || 0), roadFree); else state.s = route.advance(state.s, v * rdt);
    state.dist = finished ? world.raceLen : state.dist + v * rdt; if (C.heart) { heartStep(rdt); world.made.step(rdt, state); coach.update(vdt, heart.steer); }
    if (L ? !stand && !lost : !state.held) state.time += rdt;
    if (turn.busy || turn.done) turning(v);
    if (state.held !== lastHeld) { lastHeld = state.held; $('pedalPrompt').classList.toggle('hidden', !state.held); }
    state.elev = route.smoothY(state.s);
    const lean = placeRider(vdt, v); if (world.others) world.others.step(rdt, { s: state.s, dist: state.dist, v, off: state.off + state.offX, to: state.offTo, turned: route.turned, busy: turn.busy }, world.traffic && C.dressing.riderAvoidsTraffic ? world.traffic.vehicles : null);
    if (L) L.after(rdt, vdt, { s: state.s, v, w: physics.P, off: state.off + state.offX, x: P.x, y: state.groundY, z: P.z, yaw: state.heading });
    if (!stand && !lost) trackRide(rdt, v, physics.P, src === 'speed' && devices.get('power') == null ? wattsAt(v, physics.m) : physics.P);
    { const lapNo = !rec ? shownLap : !rec._onLap ? (rec._turned || route.turned ? -1 : 0) : rec.laps + 1;   // 0 = still on the start section, -1 = turned round, not at the lap line yet
      if (lapNo !== shownLap) { shownLap = lapNo; const n = raceLaps(); $('hLap').textContent = !lapNo ? 'Start' : lapNo < 0 ? '–' : n > 0 ? `${Math.min(lapNo, n)}/${n}` : String(lapNo); } }
    world.audio?.update(vdt, v, state.grade, rider.root.position.x, rider.root.position.z); // [audio hook]
    // the legs turn as fast as yours do. Without a trainer (or a cadence from it) they do what a rider would: slower up a hill, and no
    // pedalling with the brakes on for a bend or flat out downhill. Only for show: the speed is settled above.
    const sent = devices.driving ? devices.get('cadence') : null, cadIn = deadRhythm.step(vdt, sent, src === 'power' ? physics.P : 0) ? null : sent, glide = freewheel.step(vdt, v, slowing);
    const rpm = stand ? 0 : cadIn != null ? cadIn : (src === 'power' && physics.P < 5) || (!devices.driving && glide) ? 0 : easyCadence(v, state.grade);
    rider.update(vdt, v, lean, rpm, state.grade, turn.phase === 2 ? -0.9 * Math.sin(Math.PI * Math.min(1, turn.at.u * 1.15)) : turnBy(route.heading(state.s + 4 + v * 1.4) - state.heading));   // (the last: where the rider looks)
    state.rpm = devices.driving ? cadIn : rider.legs.rate * 30 / Math.PI;   // turns a minute, as shown and kept: yours, or without a trainer those of the legs on the screen
    chase.lean = state.lean; chase.rough = Math.max(world.spray ? world.spray.rough() : 0, world.made?.ways ? world.made.ways.shake(world.made.G.S.start + state.s) : 0); chase.climbs = world.crowdSpans;
    chase.update(vdt, SEEN, state.s, v);
    // drone view: a glowing arrow over the rider so they're easy to spot from above
    if (!world.droneMark) {
      const g = new THREE.ConeGeometry(0.35, 0.7, 3); g.rotateX(Math.PI);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff8f2e, transparent: true, opacity: 0, depthTest: false, fog: false }));
      m.renderOrder = 999; m.frustumCulled = false; scene.add(m); world.droneMark = m;
    }
    { const m = world.droneMark, on = chase.shot === 1 ? 1 : 0;
      m.material.opacity += (on * 0.9 - m.material.opacity) * Math.min(1, dt * 3); m.visible = m.material.opacity > 0.02;
      if (m.visible) { const p = rider.root.position; m.position.set(p.x, p.y + 2.9 + Math.sin(state.time * 3) * 0.25, p.z); m.rotation.y += dt * 1.5; } }
    if (chase.fade !== lastFade) { lastFade = chase.fade; fadeEl.style.opacity = lastFade.toFixed(3); }
    updateGhost(vdt, true);
    world.hud.update(vdt, { speed: v, power: physics.P, rpm: state.rpm, dist: state.dist, grade: state.grade, elev: state.elev, time: state.time, s: route.own(state.s), way: route.turned ? 1 : 0, from: state.from, kcal: rec ? rec.kcal : 0, ghost: gst.on });
    board.update(vdt, others() && others().field); news.update(vdt); if (finished) finishRide();
  } else if (state.mode === 'title') {
    devices.updateGrade(0);
    titleT += dt;
    if (state.trial) {   // the device is being tried out (render/fit.js, render/measure.js): the picture has to be the one you ride with
      const v = state.trial.v; if (v) state.s = route.advance(state.s, v * vdt); const lean = placeRider(vdt, v); chase.lean = state.lean; chase.rough = 0; chase.climbs = world.crowdSpans;
      chase.update(vdt, SEEN, state.s, 8); rider.update(vdt, 8, lean, 85, 0, 0);
    } else {
      center.copy(rider.root.position);
      chase.orbitUpdate(dt, center, titleT);
      rider.update(dt, 0, 0, 0);
    }
    updateGhost(dt, false);
  } else if (state.mode === 'paused' || state.mode === 'finished') {
    devices.updateGrade(0);
    updateGhost(dt, false);
    if (L && state.mode === 'finished') {
      if (L.roll(dt, rider.root) && !result.open && !report.isOpen()) { const r = L.result; result.show(r, { rec: r.rec, n: C.level, lane: world.others.field.lanes[0], body: { kg: riderMass(), cda: 0.32, crr: C.surface.crr }, watts: r.mean, ready: finished }); }
      rider.update(dt, L.speed, 0, L.speed > 0.5 ? 70 : 0); world.audio?.update(vdt, L.speed, 0, rider.root.position.x, rider.root.position.z);
    } else rider.update(dt, 0, state.lean, state.mode === 'paused' ? null : 0);
  }
  if (L && state.mode !== 'title') { const f = L.draw(state.mode === 'paused' ? 0 : vdt, camera, rider.root.position), d = f ? f.dark : 0; if (d !== filmDark) { filmDark = d; fadeEl.style.opacity = d.toFixed(3); } }
  if (L) {
    U.uStep.value += ((state.mode === 'ride' ? Math.min(0.6, state.speed * Math.min(0.1, rawDt)) : 0) - U.uStep.value) * 0.14;   // (how much road goes by from one picture to the next: what lies across it must not flicker)
    const p = rider.root.position, d = goDir.copy(p).sub(goWas), l = d.length(), sd = U.uSunDir.value, flat = Math.hypot(sd.x, sd.z), far = Math.min(12, 1.9 * flat / Math.max(0.05, sd.y)) / Math.max(1e-3, flat); goWas.copy(p); if (l > 0.002 && l < 3) U.uGo.value.copy(d).multiplyScalar(Math.min(1.5, U.uStep.value * 6) / l); else if (state.mode !== 'ride') U.uGo.value.set(0, 0, 0); U.uGoAt.value.set(p.x, p.z, -sd.x * far, -sd.z * far);
  }
  camera.updateMatrixWorld(); world.shades.lay(camera); partsFrom(camera);
  if (world.others) { world.others.draw(vdt, camera, rider.root.position, state.mode !== 'ride' && !(L && state.mode === 'finished')); if (state.mode !== 'title' && world.others.on && !(L && L.stage !== 'race' && L.stage !== 'grid')) tags.also = L ? L.keep : null, tags.update(vdt, world.others.view.order, camera, rider.root.position); else tags.clear(); }
  if (world.weather) world.weather.update(dt, state.mode === 'paused', state.speed, !!(world.chase && world.chase.high)); // WEATHER
  const place = world.route.there.wrapS(world.route.own(state.s));   // where on the way there the rider is, whichever way they ride
  if (world.air) world.air.step(dt, place, 1 - (cfg.air && post && post.air ? (dynres ? dynres.cur.ar : 1) : 0), camera.position.y - rider.root.position.y);   // the same haze on every device: where the mist is not drawn, the air thickens evenly
  if (world.crowd && state.mode !== 'paused') { const pdt = Math.min(dt, 0.1); world.peopleClock += pdt; world.crowd.rider(rider.root.position, pdt); }
  if (world.climb && state.mode !== 'loading') world.climb.update(dt, state.mode === 'paused', rider.root.position, place, world.peopleClock); // CLIMBFEST
  { const ps = state.mode === 'paused', rp = rider.root.position;
    // on a slow device the traffic takes several small steps a frame: were it slower than the rider, they would ride into cars that should have pulled away
    const riders = others() ? others().near(125) : [], pack = C.dressing.riderAvoidsTraffic ? riders : [];
    if (world.traffic) { const n = Math.max(1, Math.min(6, Math.ceil(rawDt / 0.05 - 1e-6))), d = Math.min(0.05, rawDt / n); for (let i = 0; i < n; i++) world.traffic.update(d, camera.position, rp, state.heading, state.speed, ps, pack); }
    if (world.people) world.people.update(dt, camera.position, state.s, state.speed, ps, world.peopleClock, riders);
    if (world.humans) world.humans.update(world.peopleClock, camera);
    if (world.dogs) { world.dogs.update(world.peopleClock, ps ? 0 : Math.min(dt, 0.1), camera); if (world.people && world.humans) world.people.leads(); }
    if (world.birds) world.birds.update(dt, camera.position, rp, state.heading, state.speed, ps, camera);
    if (world.animals) world.animals.update(ps ? 0 : dt, camera, rp, state.speed, place); }
  world.terrain.update(camera); if (world.far) world.far.update(camera, U.uDrawn.value.y);
  world.trees.update(camera.position, camera);
  world.street.update(camera); if (world.posts) world.posts.update(camera);
  if (world.water) world.water.update(camera); if (world.trailside) world.trailside.update(camera, world.propK ?? 1);
  if (world.fleet) world.fleet.update(camera);
  if (world.signs) world.signs.update(camera.position);
  if (world.cafes) world.cafes.update(camera, world.peopleClock, world.propK ?? 1);
  if (world.bunting) world.bunting.update(camera.position);
  if (world.startBanner) world.startBanner.update(camera.position);
  if (world.furniture) world.furniture.update(camera, world.propK ?? 1);
  if (world.spray) world.spray.update(dt, camera, U.uDrawn.value.y, state.speed, state.hdg ?? state.heading, state.mode === 'ride');
  if (world.motes) world.motes.update(dt, camera, U.uDrawn.value.y);
  if ((frameNo++ & 7) === 0) {
    const k = world.chase && world.chase.high ? 1.6 : 1;
    const vk = dynres ? dynres.viewK : 1;
    distanceCull(world.roads.mesh, camera.position, 2600 * cfg.lod * k * vk);
    distanceCull(world.buildings.group, camera.position, (cfg.tier === 'low' ? 850 : cfg.tier === 'medium' ? 2000 : 3500) * (cfg.tier === 'low' ? Math.min(k, 1.15) : k) * vk);
    if (world.walls) distanceCull(world.walls.mesh, camera.position, (cfg.tier === 'low' ? 700 : cfg.tier === 'medium' ? 1100 : 1700) * k * vk);
    if (world.walls && world.walls.update) world.walls.update(camera.position); // veg: distance-cull hedge leaf cards
  }
  if (world.grass) world.grass.update(camera);
  world.sky.update(U.uTime.value, camera.position);
  U.uRiderPos.value.copy(rider.root.position);
  { const c = world.chase, e = camera.matrixWorld.elements, p = rider.root.position; U.uCut.value.set((state.mode === 'title' && !state.trial) || !c ? 0 : c.cut, -((p.x - camera.position.x) * e[8] + (p.y + 0.5 - camera.position.y) * e[9] + (p.z - camera.position.z) * e[10]), p.y + 0.02, 0); }
  if (dynres && world.place) {
    const pb = placeBias(world.place.at(place));
    dynres.setPlace(pb);
    dynres.update(dt);
    U.uPlaceHaze.value = dynres.haze;
  }
  if (post && post.trackLens) post.trackLens(Math.max(rdt, 1e-4), rider.root, state.lean, U.uSunDir.value, (state.mode === 'title' && !state.trial) || (L && (L.film || L.stage === 'gate')) ? NO_LENS : chase.lens, dynres ? dynres.cur.ln : 1, dynres ? dynres.cur.wt : 1, dynres ? dynres.cur.ar : 1, others() ? others().view.order : null);
  if (world.ahead) world.ahead.update(state.s, state.mode === 'title' ? 1.5e6 : dtMs > 20 ? 1e5 : 2.5e5);   // the streets that come next
  if (world.made) { if (!C.heart && state.mode !== 'paused') world.made.step(vdt); world.made.draw(camera, rider.root.position, renderer.domElement.height); if (post && post.air) post.air.off = !!(world.made.works && world.made.works.wet); }   // (petals fall on the first page and in the film too)
  if (manual) return;   // test hook: logic only, no drawing
  if (SLOW) { const t0 = performance.now(); while (performance.now() - t0 < SLOW) { /* debug busy-wait */ } }
  renderer.info.reset();
  if (dynres) dynres.applyPending();   // resolution changes land before drawing, never between a draw and the display
  post.composer.render(dt);
  if (dynres && state.mode !== 'title' && !NODYN) dynres.frame(dtMs);
}

canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault(); contextLost = true;
  if (state.mode === 'ride') state.mode = 'paused';
  if (lost()) { fatal('One moment', 'The graphics were too much for this device. Starting again with lighter ones…'); setTimeout(again, 2500); return; }
  fatal('Graphics paused', light && lastStep() ? 'Close the browser completely (all of its windows), open it again and come back here.' : 'The browser paused the graphics. Your ride so far is safe. Press Reload to start again.');
}, false);

// testing hooks
window.__hb = { state, world, camera, renderer, scene, U, asphalt: ASPHALT, breakdown() {
  const out = {}; const meas = () => { renderer.info.reset(); post.composer.render(0); return [renderer.info.render.calls, renderer.info.render.triangles]; };
  const all = meas(); out.all = all;
  for (const c of scene.children) { const v = c.visible; c.visible = false; const m = meas(); out[c.name || c.type] = [all[0] - m[0], all[1] - m[1]]; c.visible = v; }
  return out; }, getPost: () => post, get dynres() { return dynres; }, setCamMode(m) { setCamMode(m); world.chase.initialized = false; }, camMenu, setWeather(n, s) { setWeather(n, s == null ? 0 : s); }, getWeather, onWeatherEvent, get weather() { return world.weather; }, devices, sim(n, ms) { const t0 = lastT; for (let i = 0; i < n; i++) frame(lastT + ms, true); lastT = t0; }, setS(s) { state.s = s; state.dist = s; state.time = s / 6.4; placeRider(0, 0); world.chase.initialized = false; }, cfg, get heart() { return heart; }, setup, coach, voice };

requestAnimationFrame(frame);
let building = false;
function startBuild() {
  if (building) return; building = true;
  build().catch((e) => { console.error(e); if (contextLost) return; fatal('Could not build the world', String(e && e.message || e)); });
}
if (COURSE) startBuild();
