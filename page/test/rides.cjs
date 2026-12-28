// The rides on the page around the game, one after the other (about a minute each, drawn without a graphics chip):
//   node page/test/rides.cjs <address of the page> <rides, by comma> <quality> <laptop|phone> [folder for pictures]
'use strict';
const { chromium } = require('playwright'), path = require('node:path'), T = Date.now(), say = (...a) => console.log(((Date.now() - T) / 1000).toFixed(0).padStart(4), ...a), [, , url, list, q, size, pics] = process.argv; let bad = 0;
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] });
  for (const id of list.split(',')) {
    const c = await b.newContext(size === 'phone' ? { viewport: { width: 412, height: 800 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36' } : { viewport: { width: 1243, height: 640 }, deviceScaleFactor: 1 }), p = await c.newPage(), errs = [];
    p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); }); await c.addInitScript(() => localStorage.setItem('hb.weight', '75'));
    await p.goto(`${url}?dev=1&nodyn=1&q=${q}&wx=sunny`); await p.waitForFunction(() => { const f = document.getElementById('game').contentWindow; return f && f.__hb && f.document.querySelector('[data-course]'); }, null, { timeout: 30000 }); const g = p.frames().find((f) => /\/game\/index\.html/.test(f.url()));
    await g.evaluate((x) => document.querySelector(`[data-course="${x}"]`).click(), id); await g.waitForFunction(() => { const r = document.getElementById('rideBtn'); return r && !r.disabled; }, null, { timeout: 200000, polling: 500 }); await g.evaluate(() => document.getElementById('rideBtn').click());
    await g.waitForFunction(() => window.__hb.state.mode === 'ride' && window.__hb.state.dist > 25, null, { timeout: 90000, polling: 500 }); if (pics) await p.screenshot({ path: path.join(pics, `${size}-${id}.png`), timeout: 90000 }); if (errs.length) bad++;
    say(errs.length ? 'BAD ' : 'ok  ', id, size, q, await g.evaluate(() => Math.round(window.__hb.state.dist)) + ' m', errs.slice(0, 3).join(' | ')); await c.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})().catch((e) => { say('FAILED', e.message); process.exit(1); });
