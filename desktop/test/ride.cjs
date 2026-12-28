// The whole app, from the first start to the next day: pick the sensors, ride, lose the line, change the ride, close, start again (3 to 5 minutes, drawn without a graphics chip):
//   node desktop/test/ride.cjs <electron program> <staged app folder> [folder for pictures]
'use strict';
const path = require('node:path'), fs = require('node:fs'), { start, say, rest, until, check, score, text, press, folder, logOf } = require('./air.cjs');
const [, , electron, app, pics] = process.argv, data = folder(), TR = 'AA:BB:CC:00:11:22', HR = 'AA:BB:CC:00:33:44', Q = 'course=rothwell&dev=1&nodyn=1&q=low&wx=sunny';
const make = (air) => { air.trainer(TR, 'Test trainer'); air.strap(HR, 'Test strap'); }, state = (g, k) => text(g, `${k === 'hr' ? '#dvHrm' : '#dvTrainer'} [data-k="state"]`);
const shot = async (g, name) => { if (pics) await g.screenshot({ path: path.join(pics, name + '.png'), timeout: 60000 }).catch((e) => say('no picture', e.message.slice(0, 80))); };
const home = (g) => until(() => g.evaluate(() => !!window.__hb && !document.getElementById('title').classList.contains('hidden')), 20000, 'the home page');

(async () => {
  let a = await start({ electron, folder: app, data, query: Q, prepare: make }), g = a.game; say('started');
  check(await g.evaluate(() => !!(window.horbury && window.horbury.radio) && typeof require === 'undefined' && typeof process === 'undefined'), 'the game sees the app, and nothing else of the computer');
  check(await g.evaluate(() => fetch('https://example.com/').then(() => false, () => true)), 'no way out to the internet');
  check((await g.evaluate(() => fetch('app://radio/index.html').then((r) => r.ok, () => false))) === false, 'the game cannot read the radio’s files');
  await g.evaluate(() => localStorage.setItem('hb.weight', '75')); await g.reload({ waitUntil: 'domcontentloaded' }); a.errors.length = 0; await home(g);   // (a made-up rider in a throwaway folder)
  check(await g.evaluate(() => !document.getElementById('fullBtn').classList.contains('hidden')), 'the button for the full screen is there');
  await press(g, '#devOpen');
  for (const [row, what] of [['#dvTrainer', 'trainer'], ['#dvHrm', 'hr']]) { await press(g, row + ' [data-k="btn"]'); await until(() => g.evaluate((r) => document.querySelectorAll(r + ' .dv-dev').length > 0, row), 15000, what + ' in the list'); if (what === 'trainer') await shot(g, '1-list'); await press(g, row + ' .dv-dev'); await until(async () => (await state(g, what)) === 'Connected', 15000, what); }
  await until(() => a.air.wrote.some((w) => w[0] === 0) && a.air.wrote.some((w) => w[0] === 7), 8000, 'the controls'); check(true, 'both connected, and the trainer was asked for its controls'); a.air.bpm = 121; await until(async () => (await text(g, '#dvHrm [data-k="hr"]')) === '121', 6000, 'the heart rate'); await shot(g, '2-connected'); await press(g, '#dvClose');

  // the rider waits for the first pedal stroke
  await until(() => g.evaluate(() => { const r = document.getElementById('rideBtn'); return r && !r.disabled; }), 150000, 'the ride to load'); say('ride loaded'); await press(g, '#rideBtn');
  await until(() => g.evaluate(() => window.__hb.state.mode === 'ride' && window.__hb.state.held), 20000, 'the waiting rider'); check((await text(g, '#ppTitle')) === 'Start pedalling to ride', 'the rider waits and says for what');
  a.air.watts = 210; a.air.rpm = 88; await until(() => g.evaluate(() => !window.__hb.state.held && window.__hb.state.dist > 1), 20000, 'the rider to set off'); check(true, 'the first pedal strokes set the rider off');
  await until(() => a.air.wrote.some((w) => w[0] === 0x11), 15000, 'a hill'); check(true, 'hills reach the trainer: ' + a.air.wrote.filter((w) => w[0] === 0x11).slice(-1)[0].join(' ')); await shot(g, '3-riding');

  // the line is cut in the middle of the ride
  await a.air.drop(TR); await until(async () => /Reconnecting|Looking/.test(await state(g)), 6000, 'the loss to be noticed'); const t = Date.now(); await until(async () => (await state(g)) === 'Connected', 30000, 'the trainer to be back'); check(true, `cut off in the middle of the ride: back after ${((Date.now() - t) / 1000).toFixed(1)} s`);
  const d0 = await g.evaluate(() => window.__hb.state.dist); await until(() => g.evaluate((d) => window.__hb.state.dist > Math.max(d + 15, 130), d0), 60000, 'the ride to go on'); check(true, 'and the ride goes on');

  // another ride: the page loads afresh, the sensors stay
  const links = a.air.dev[TR].links; await g.goto('app://horbury/index.html?dev=1'); await home(g); await until(async () => (await state(g)) === 'Connected', 8000, 'the trainer after the page was loaded again'); check(a.air.dev[TR].links === links, 'the page was loaded again: still connected, without connecting again');
  const rides = () => g.evaluate(() => JSON.parse(localStorage.getItem('hb.rides.v1') || '[]').length), n = await rides(); check(n === 1, 'the ride was saved'); if (a.errors.length) say('errors of the page:', a.errors.slice(0, 6)); check(!a.errors.length, 'no errors in the game');
  const end = await a.close(); check(end.code !== 'hangs', `closed in ${end.s.toFixed(1)} s`); const last = a.air.wrote.filter((w) => w[0] === 0x11).slice(-1)[0]; check(last && !last[3] && !last[4], 'the trainer was left without a hill: ' + (last || []).join(' '));

  // the next day: the trainer is off at first
  a = await start({ electron, folder: app, data, prepare: (air) => { make(air); air.dev[TR].there = false; } }); g = a.game; await home(g); await until(async () => /Looking/.test(await state(g)), 15000, 'the search'); check(true, 'next day, it looks for the trainer by itself: ' + await text(g, '#devPill')); await shot(g, '4-looking'); check((await rides()) === n, 'the ride is still there');
  await until(async () => (await state(g, 'hr')) === 'Connected', 25000, 'the strap'); a.air.dev[TR].there = true; const w = Date.now(); await until(async () => (await state(g)) === 'Connected', 60000, 'the trainer'); check(true, `the strap came back by itself, and the trainer ${((Date.now() - w) / 1000).toFixed(1)} s after it woke up`); await shot(g, '5-back'); await a.close();
  const log = logOf(data).join('\n'); check(!log.includes('AA:BB:CC') && !log.includes(process.env.HOME + '/'), 'the log has no whole addresses and no folders'); if (process.env.LOG) console.log(log);
  fs.rmSync(data, { recursive: true, force: true }); say(score.bad ? `${score.bad} BAD` : 'all well'); process.exit(score.bad ? 1 : 0);
})().catch((e) => { say('FAILED', e.stack || e); console.log(logOf(data).slice(-40).join('\n')); process.exit(1); });
setTimeout(() => { say('took too long'); process.exit(1); }, 290000).unref();
