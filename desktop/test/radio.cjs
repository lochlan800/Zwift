// The app's Bluetooth, on the home page without a ride (about a minute): node desktop/test/radio.cjs <electron program> <staged app folder> [folder for pictures]
'use strict';
const path = require('node:path'), fs = require('node:fs'), { start, say, rest, until, check, score, text, press, folder, logOf, outside } = require('./air.cjs');
const [, , electron, app, pics] = process.argv, data = folder(), TR = 'AA:BB:CC:00:11:22', HR = 'AA:BB:CC:00:33:44', OTHER = 'AA:BB:CC:00:55:66';
const make = (air) => { air.trainer(TR, 'Test trainer'); air.strap(HR, 'Test strap'); };
const state = (g, k) => text(g, `${k === 'hr' ? '#dvHrm' : '#dvTrainer'} [data-k="state"]`), is = (g, k, want, ms, what) => { const t = Date.now(); return until(async () => (want instanceof RegExp ? want : new RegExp('^' + want + '$')).test(await state(g, k)), ms, what).then(() => ((Date.now() - t) / 1000).toFixed(1) + ' s'); };
const shot = async (g, name) => { if (pics) await g.screenshot({ path: path.join(pics, name + '.png') }).catch((e) => say('no picture', e.message.slice(0, 80))); };
(async () => {
  let a = await start({ electron, folder: app, data, prepare: make }); const g = a.game; await until(() => g.evaluate(() => !!document.getElementById('devOpen') && !!window.__hb), 20000, 'the home page');
  check((await text(g, '#devPill')) === 'Not connected', 'nothing is remembered on the first day'); await press(g, '#devOpen');
  await press(g, '#dvTrainer [data-k="btn"]'); await until(() => g.evaluate(() => document.querySelectorAll('#dvTrainer .dv-dev').length), 15000, 'the trainer in the list'); await press(g, '#dvTrainer .dv-dev'); await is(g, 'trainer', 'Connected', 15000, 'the trainer');
  await press(g, '#dvHrm [data-k="btn"]'); await until(() => g.evaluate(() => document.querySelectorAll('#dvHrm .dv-dev').length), 15000, 'the strap in the list'); await press(g, '#dvHrm .dv-dev'); await is(g, 'hr', 'Connected', 15000, 'the strap'); check(true, 'both picked from the list and connected');
  a.air.watts = 187; await until(async () => (await text(g, '#dvTrainer [data-k="power"]')) === '187', 5000, 'the watts'); check(true, 'the watts arrive');

  await a.air.drop(TR); await is(g, 'trainer', /Reconnecting|Looking/, 5000, 'the loss to be noticed'); check(true, 'cut off: back after ' + await is(g, 'trainer', 'Connected', 30000, 'the trainer to be back') + ', the strap meanwhile: ' + await state(g, 'hr'));
  a.air.watts = 201; await until(async () => (await text(g, '#dvTrainer [data-k="power"]')) === '201', 5000, 'the watts again'); check(true, 'and its watts arrive again');

  // switched off for a while: no advertisements, no answers
  a.air.dead.add(TR); a.air.dev[TR].there = false; await a.air.drop(TR); await is(g, 'trainer', /Reconnecting|Looking/, 5000, 'the loss'); await rest(6000); await shot(g, 'off'); check(/Reconnecting|Looking/.test(await state(g, 'trainer')) && (await state(g, 'hr')) === 'Connected', 'switched off: it keeps looking, the strap stays connected');
  a.air.dead.delete(TR); a.air.dev[TR].there = true; a.air.dev[TR].built = false; check(true, 'switched on again: back after ' + await is(g, 'trainer', 'Connected', 90000, 'the trainer to be back'));

  // choose another one; the old one is let go of
  a.air.trainer(OTHER, 'Other trainer'); await until(() => g.evaluate(() => [...document.querySelectorAll('#dvTrainer .dv-link')].some((b) => b.textContent === 'Choose another')), 5000, 'the link'); await g.evaluate(() => [...document.querySelectorAll('#dvTrainer .dv-link')].find((b) => b.textContent === 'Choose another').click());
  await until(() => g.evaluate((id) => !!document.querySelector(`#dvTrainer .dv-dev[data-id="${id}"]`), OTHER), 20000, 'the other trainer in the list'); check((await state(g, 'trainer')) === 'Searching…', 'choosing another one'); await shot(g, 'another'); await press(g, `#dvTrainer .dv-dev[data-id="${OTHER}"]`); await is(g, 'trainer', 'Connected', 15000, 'the other trainer');
  await until(async () => JSON.parse(await a.radio.evaluate(() => localStorage.getItem('hb.devices.v1'))).trainer.id === OTHER, 4000, 'the new one to be remembered'); check(true, 'the new one is remembered instead');

  // the radio's page breaks down: it starts again and gets everything back
  if (a.errors.length) say('errors of the page:', a.errors.slice(0, 6)); check(!a.errors.length, 'no errors in the game'); const end = await a.close(); check(end.code !== 'hangs', `closed in ${end.s.toFixed(1)} s`);

  a = await start({ electron, folder: app, data, prepare: (air) => { make(air); air.trainer(OTHER, 'Other trainer'); } }); check(true, 'next day: strap back after ' + await is(a.game, 'hr', 'Connected', 30000, 'the strap') + ', trainer after another ' + await is(a.game, 'trainer', 'Connected', 30000, 'the trainer') + ', nothing pressed'); await a.close();
  const asked = outside(data); check(!asked.length, 'nothing asked of the internet' + (asked.length ? ': ' + asked.join(', ') : ''));
  const log = logOf(data).join('\n'); check(!log.includes('AA:BB:CC') && !log.includes(process.env.HOME + '/'), 'the log has no whole addresses and no folders'); if (process.env.LOG) console.log(log);
  fs.rmSync(data, { recursive: true, force: true }); say(score.bad ? `${score.bad} BAD` : 'all well'); process.exit(score.bad ? 1 : 0);
})().catch((e) => { say('FAILED', e.stack || e); console.log(logOf(data).slice(-40).join('\n')); process.exit(1); });
setTimeout(() => { say('took too long'); process.exit(1); }, 200000).unref();
