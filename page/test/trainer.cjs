// The game as a page of its own with a made-up trainer. Needs a screen (xvfb-run):
//   node page/test/trainer.cjs <address of the page> days [folder for pictures]        pick the sensors, lose one, close, come back the next day (half a minute)
//   node page/test/trainer.cjs <address of the page> remember [folder for pictures]    the same in a browser whose switch for remembering devices is on
//   node page/test/trainer.cjs <address of the page> ride [folder for pictures]        ride, lose the trainer, change the ride (2 to 3 minutes, drawn without a graphics chip)
'use strict';
const { chromium } = require('playwright'), path = require('node:path'), { Air, STREAMS, say, rest, until, check, score } = require('../../desktop/test/air.cjs');
const [, , url, part, pics] = process.argv, remember = part === 'remember', TR = 'AA:BB:CC:00:11:22', HR = 'AA:BB:CC:00:33:44', GPU = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'];

(async () => {
  const b = await chromium.launch({ headless: false, args: [...GPU, '--enable-features=WebBluetooth' + (remember ? ',WebBluetoothNewPermissionsBackend' : '')] }), air = new Air(await b.newBrowserCDPSession()), c = await b.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 }), errors = [];
  air.trainer(TR, 'Test trainer'); air.strap(HR, 'Test strap'); await c.addInitScript(STREAMS); await c.addInitScript(() => { if (!localStorage.getItem('hb.weight')) localStorage.setItem('hb.weight', '75'); });   // (a made-up rider in a throwaway browser)
  // a visit: the page, the game in it, and the browser's list of devices, from which `want` is picked
  const visit = async (query = '') => {
    const p = await c.newPage(), s = await c.newCDPSession(p), v = { p, asked: 0, want: null }; p.on('pageerror', (e) => errors.push(String(e.stack || e).slice(0, 300))); p.on('console', (m) => { if (process.env.LOUD && /^bluetooth/.test(m.text())) say('page:', m.text().slice(0, 200)); if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
    await s.send('DeviceAccess.enable'); s.on('DeviceAccess.deviceRequestPrompted', ({ id, devices }) => { if (v.id !== id) { v.id = id; v.asked++; } const d = devices.find((x) => x.id === v.want);   // (the made-up ones come without their names)
      if (d) { v.want = null; s.send('DeviceAccess.selectPrompt', { id, deviceId: d.id }).catch(() => {}); } });
    await p.goto(url + query); v.g = p.frameLocator('#game'); v.f = () => p.frames().find((x) => /\/game\/index\.html/.test(x.url())); v.ev = (fn, a) => v.f().evaluate(fn, a);
    v.text = (sel) => v.ev((q) => document.querySelector(q).textContent.trim(), sel); v.state = (k) => v.text(`${k === 'hr' ? '#dvHrm' : '#dvTrainer'} [data-k="state"]`); v.shot = (name) => (pics ? p.screenshot({ path: path.join(pics, name + '.png'), timeout: 60000 }).catch((e) => say('no picture', e.message.slice(0, 80))) : null);
    v.home = () => until(() => v.ev(() => !!window.__hb && !document.getElementById('title').classList.contains('hidden')), 30000, 'the home page'); v.is = (k, want, ms = 20000) => { const t = Date.now(); return until(async () => want.test(await v.state(k)), ms, `${k}: ${want}`).then(() => ((Date.now() - t) / 1000).toFixed(1) + ' s'); };
    v.load = (id) => v.ev((q) => document.querySelector(`[data-course="${q}"]`).click(), id); v.ready = () => until(() => v.ev(() => { const r = document.getElementById('rideBtn'); return !!window.__hb && r && !r.disabled; }), 150000, 'the ride to load');
    await v.home(); return v;
  };
  await air.on(); const Q = '?dev=1&nodyn=1&q=low&wx=sunny', T = 'trainer', click = (v, sel) => v.g.locator(sel).click({ timeout: 20000 });

  // the first visit
  let v = await visit(Q); check(await v.ev(() => !!(window.horbury && window.horbury.radio.browser)), 'the game sees the page around it'); check(!(await v.ev(() => document.getElementById('devQuick').offsetParent)), 'no trainer of last time on the first visit'); await v.shot('1-home');
  await click(v, '#devOpen'); v.want = TR; await click(v, '#dvTrainer [data-k="btn"]'); check(true, 'the trainer: picked in the browser’s list and connected in ' + await v.is(T, /^Connected$/)); v.want = HR; await click(v, '#dvHrm [data-k="btn"]'); await v.is('hr', /^Connected$/); check(true, 'the strap too');
  air.watts = 187; air.bpm = 122; await until(async () => (await v.text('#dvTrainer [data-k="power"]')) === '187' && (await v.text('#dvHrm [data-k="hr"]')) === '122', 6000, 'the numbers'); check(true, 'watts and heart rate arrive'); await v.shot('2-connected'); const name = (await v.text('#dvTrainer [data-k="sub"]')).split(' · ')[0]; await click(v, '#dvClose'); air.watts = 0;
  await click(v, '#fullBtn'); await until(() => v.p.evaluate(() => !!document.fullscreenElement), 5000, 'the full screen'); await until(async () => (await v.text('#fullBtn')) === 'Leave full screen', 3000, 'the button'); check(true, 'full screen');

  if (part === 'ride') {
  await v.load('rothwell'); await v.ready(); say('ride loaded'); await click(v, '#rideBtn'); await until(() => v.ev(() => window.__hb.state.mode === 'ride' && window.__hb.state.held), 30000, 'the waiting rider'); check((await v.text('#ppTitle')) === 'Start pedalling to ride', 'the rider waits for the first pedal stroke');
  air.watts = 210; air.rpm = 88; await until(() => v.ev(() => !window.__hb.state.held && window.__hb.state.dist > 1), 30000, 'the rider to set off'); check(true, 'and sets off with it'); await until(() => air.wrote.some((w) => w[0] === 0x11), 20000, 'a hill'); check(true, 'hills reach the trainer: ' + air.wrote.filter((w) => w[0] === 0x11).slice(-1)[0].join(' ')); await v.shot('3-riding');
  await air.drop(TR); await v.is(T, /Reconnecting|Looking/, 8000); check(true, 'cut off in the middle of the ride: back after ' + await v.is(T, /^Connected$/, 40000)); const d0 = await v.ev(() => window.__hb.state.dist); await until(() => v.ev((d) => window.__hb.state.dist > Math.max(d + 12, 120), d0), 90000, 'the ride to go on'); check(true, 'and the ride goes on');
  { const b = await v.ev(() => ({ k: +document.getElementById('hKcal').textContent, t: window.__hb.state.time })), most = 210 * b.t / 1000; check(b.k > most * 0.6 - 1 && b.k > 0 && b.k <= most + 1, `calories from the trainer’s watts: ${b.k} after ${Math.round(b.t)} s`); }

  // another ride: the game loads afresh, the page around it stays
  const links = air.dev[TR].links, asked = v.asked; await v.ev(() => { window.__old = 1; }); await v.f().evaluate(() => { sessionStorage.setItem('hb.go', 'middleton'); location.reload(); }); await until(() => v.ev(() => !window.__old && !!window.__hb), 30000, 'the game to load again'); await v.ready();
  check((await v.state(T)) === 'Connected' && air.dev[TR].links === links && v.asked === asked, 'another ride: the trainer is still connected, nothing to pick again'); check(await v.p.evaluate(() => !!document.fullscreenElement) && (await v.text('#fullBtn')) === 'Leave full screen', 'and still the full screen');
  air.watts = 0; await click(v, '#rideBtn'); await until(() => v.ev(() => window.__hb.state.mode === 'ride' && window.__hb.state.held), 30000, 'the waiting rider'); air.watts = 200; await until(() => v.ev(() => window.__hb.state.dist > 5), 30000, 'the second ride'); check(true, 'the second ride rides'); await v.shot('4-second');
  check((await v.ev(() => JSON.parse(localStorage.getItem('hb.rides.v1') || '[]').length)) === 1, 'the first ride was saved');
  // the page after the ride with real numbers: ridden on by script for six minutes, the trainer and the strap keep sending
  for (let i = 0; i < 12; i++) { await v.ev(() => window.__hb.sim(20, 1500)); await rest(60); } await v.ev(() => { document.getElementById('pauseBtn').click(); document.getElementById('exitBtn').click(); });
  await until(() => v.ev(() => !!document.querySelector('.rp svg.rc-main')), 15000, 'the page after the ride'); const r = await v.ev(() => ({ s: JSON.parse(localStorage.getItem('hb.rides.v1'))[0], text: document.getElementById('report').innerText.replace(/\s+/g, ' '), tabs: [...document.querySelectorAll('.rp button')].map((b) => b.textContent.trim()) })); await v.shot('4-after');
  check(r.s.by === 1 && r.s.pw && r.s.pw.length === 8 && Math.abs(r.s.pw[3] - 200) <= 2, 'the ride keeps the trainer’s best efforts: ' + (r.s.pw || []).join(' ')); check(r.s.hr && Math.abs(r.s.hr[0] - 122) <= 1 && r.s.cad && Math.abs(r.s.cad[0] - 88) <= 1, `heart rate ${r.s.hr} and cadence ${r.s.cad}`);
  check(['Power', 'Heart rate', 'All numbers'].every((x) => r.tabs.includes(x)) && /watts/.test(r.text), 'the page shows them: ' + r.text.slice(r.text.indexOf('YOUR RIDE IN SHORT') + 19, r.text.indexOf('YOUR RIDE IN SHORT') + 330));
  } else {
    await air.drop(TR); await v.is(T, /Reconnecting|Looking/, 8000); check(true, 'cut off: back after ' + await v.is(T, /^Connected$/, 40000) + ', the strap meanwhile: ' + await v.state('hr'));
    await v.p.close(); await rest(500); clearInterval(air.t); for (const d in air.dev) air.dev[d].built = false; await air.cmd('disable').catch(() => {}); await air.on(); v = await visit(Q);   // the next day. (The emulation ends with the page)
    if (remember) { check(true, 'next day the trainer comes back by itself: ' + await v.is(T, /^Connected$/, 40000) + ', the strap: ' + await v.is('hr', /^Connected$/, 40000)); check(v.asked === 0, 'nothing pressed'); }
    else { check((await v.text('#devQuick')) === 'Connect ' + name, 'next day the home page offers the trainer of last time'); await v.shot('5-next-day'); v.want = TR; await click(v, '#devQuick'); check(true, 'one press and the browser’s list: connected in ' + await v.is(T, /^Connected$/)); }
    await v.shot('6-back');
  }
  if (errors.length) say('errors of the page:', errors.slice(0, 6)); check(!errors.length, 'no errors'); await b.close(); say(score.bad ? `${score.bad} BAD` : 'all well'); process.exit(score.bad ? 1 : 0);
})().catch((e) => { say('FAILED', e.stack || e); process.exit(1); });
setTimeout(() => { say('took too long'); process.exit(1); }, 290000).unref();
