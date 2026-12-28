// Every ride once, inside the app (drawn without a graphics chip, so slowly): node desktop/test/rides.cjs <electron program> <staged app folder> <rides, by comma> [folder for pictures]
'use strict';
const path = require('node:path'), fs = require('node:fs'), { start, say, rest, until, check, score, folder } = require('./air.cjs');
const [, , electron, app, rides, pics] = process.argv, data = folder();
(async () => {
  const a = await start({ electron, folder: app, data, query: 'dev=1', prepare: () => {} }), g = a.game; await g.evaluate(() => localStorage.setItem('hb.weight', '75'));
  for (const id of rides.split(',')) {
    a.errors.length = 0; await g.goto(`app://horbury/index.html?course=${id}&dev=1&nodyn=1&q=${process.env.QU || 'low'}&wx=sunny`); await until(() => g.evaluate(() => { const r = document.getElementById('rideBtn'); return !!window.__hb && r && !r.disabled; }), 170000, id + ' to load');
    await g.evaluate(() => document.getElementById('rideBtn').click()); await until(() => g.evaluate(() => window.__hb.state.mode === 'ride' && window.__hb.state.dist > 25), 60000, id + ' to get going'); if (pics) await g.screenshot({ path: path.join(pics, `ride-${id}.png`), timeout: 90000 }).catch((e) => say('no picture', e.message.slice(0, 80)));
    check(!a.errors.length, `${id}: ${await g.evaluate(() => document.querySelector('#hud') && Math.round(window.__hb.state.dist))} m ridden, errors: ${a.errors.slice(0, 3).join(' | ') || 'none'}`);
  }
  await a.close(); fs.rmSync(data, { recursive: true, force: true }); say(score.bad ? `${score.bad} BAD` : 'all well'); process.exit(score.bad ? 1 : 0);
})().catch((e) => { say('FAILED', e.stack || e); process.exit(1); });
