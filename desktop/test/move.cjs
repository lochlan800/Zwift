// "Move my rides" and the full screen inside the app: node desktop/test/move.cjs <electron program> <staged app folder> [folder for pictures]
'use strict';
const path = require('node:path'), fs = require('node:fs'), { start, say, until, check, score, text, press, folder } = require('./air.cjs');
const [, , electron, app, pics] = process.argv, data = folder();
(async () => {
  const a = await start({ electron, folder: app, data, query: '', prepare: () => {} }), g = a.game, ready = () => until(() => g.evaluate(() => !!window.__hb), 20000, 'the home page'); await ready();
  let last = ''; const said = async (re) => until(async () => { const t = last = await text(g, '#mvSay'); return re.test(t || '') && t; }, 5000, String(re)).catch((e) => { throw new Error(`${e.message} (it says: ${last}; errors: ${a.errors.join(' | ')})`); }), rides = () => g.evaluate(() => JSON.parse(localStorage.getItem('hb.rides.v1') || '[]').length);
  await g.evaluate(() => { localStorage.setItem('hb.rides.v1', JSON.stringify([1, 2, 3].map((i) => ({ id: 'testride' + i, start: Date.now() - i * 864e5, time: 1500, dist: 8800, elev: 70, kj: 300, maxV: 14, avgW: 200, laps: 1, bestLap: 1490, course: 'horbury', layout: 1 })))); localStorage.setItem('hb.ghost.v1', JSON.stringify({ lapTime: 1490, dt: 0.5, date: 1, pts: Array.from({ length: 2981 }, (_, i) => Math.round(i * 29.5)) })); localStorage.setItem('hb.weight', '75'); });
  await g.reload(); await ready(); await press(g, '#statsBtn'); await press(g, '#mvCopy'); check(true, await said(/^Copied/));
  await g.evaluate(() => localStorage.clear()); await g.reload(); await ready(); check((await rides()) === 0, 'a place without rides'); await press(g, '#statsBtn'); await press(g, '#mvPaste'); check(true, await said(/^Done/)); check((await rides()) === 3, 'the rides are there');
  check(await g.evaluate(() => localStorage.getItem('hb.weight') === '75' && JSON.parse(localStorage.getItem('hb.ghost.v1')).pts.length === 2981), 'the best lap and the weight too'); await press(g, '#mvPaste'); check(true, 'again: ' + await said(/already/));
  if (pics) { await g.evaluate(() => document.querySelector('.st-move').scrollIntoView({ block: 'center' })); await g.screenshot({ path: path.join(pics, 'move.png') }); }
  await g.evaluate(() => navigator.clipboard.writeText('something private')); check((await g.evaluate(() => window.horbury.paste())) === '', 'nothing else on the clipboard is handed over'); await press(g, '#mvPaste'); check(true, await said(/not a copy/));
  check((await g.evaluate(() => navigator.clipboard.readText().then(() => 'read', () => 'refused'))) === 'refused', 'the page itself cannot read the clipboard'); check(!a.errors.length, 'no errors ' + a.errors.join(' | '));
  // the whole screen and back, by the button and by the Escape key
  const name = () => text(g, '#fullBtn span'), key = (k) => g.evaluate((x) => document.dispatchEvent(new KeyboardEvent('keydown', { key: x, bubbles: true })), k); await key('Escape'); await until(() => g.evaluate(() => document.getElementById('stats').classList.contains('hidden')), 3000, 'the home page');
  check((await name()) === 'Full screen', 'in a window at first'); await press(g, '#fullBtn'); await until(async () => (await name()) === 'Leave full screen', 5000, 'the whole screen'); check(true, 'the button fills the screen'); await g.reload(); await ready(); await until(async () => (await name()) === 'Leave full screen', 5000, 'the word after a reload'); await key('Escape'); await until(async () => (await name()) === 'Full screen', 5000, 'the window'); check(true, 'Escape brings the window back');
  await a.close(); fs.rmSync(data, { recursive: true, force: true }); say(score.bad ? `${score.bad} BAD` : 'all well'); process.exit(score.bad ? 1 : 0);
})().catch((e) => { say('FAILED', e.stack || e); process.exit(1); });
setTimeout(() => { say('took too long'); process.exit(1); }, 100000).unref();
