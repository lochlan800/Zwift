// Presses whatever can be pressed, in any order, and looks for mistakes (a minute or so, drawn small without a graphics chip):
//   node page/test/monkey.cjs <address of the page> <quality> <laptop|phone> <seed> [seconds]
// The same seed presses the same things. It fails on any error, on numbers that are not numbers, and when the game is stuck.
'use strict';
const { chromium } = require('playwright'), T = Date.now(), say = (...a) => console.log(((Date.now() - T) / 1000).toFixed(0).padStart(4), ...a), [, , url, q, size, seed, secs = '60'] = process.argv; let r = Number(seed) >>> 0 || 1;
const rnd = () => { r = (r * 1664525 + 1013904223) >>> 0; return r / 4294967296; }, pick = (a) => a[Math.floor(rnd() * a.length)], phone = size === 'phone', did = [], errs = [];
(async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog'] }), c = await b.newContext({ acceptDownloads: true, viewport: phone ? { width: 360, height: 640 } : { width: 900, height: 500 }, hasTouch: phone, isMobile: phone }), p = await c.newPage();
  const note = (x) => { if (/ERR_|Failed to load resource|net::/.test(x)) return; errs.push(x); say('ERROR', x, '| after:', did.slice(-8).join(' > ')); };
  p.on('pageerror', (e) => note(String(e.stack || e).slice(0, 700))); p.on('console', (m) => { if (m.type() === 'error') note(m.text().slice(0, 400)); }); p.on('dialog', (d) => d.dismiss().catch(() => {})); c.on('page', (o) => { if (o !== p) o.close().catch(() => {}); });
  await c.addInitScript(() => { try { if (!localStorage.getItem('hb.weight')) localStorage.setItem('hb.weight', '75'); } catch (e) { /* a page that is not ours */ } });
  const G = () => p.frames().find((x) => /\/game\/index\.html/.test(x.url()));
  const visit = async () => { await p.goto(`${url}?nodyn=1&q=${q}&wx=sunny&dev=1`); for (let i = 0; i < 240; i++) { if (await G()?.evaluate(() => !!window.__hb && !!document.querySelector('[data-course]')).catch(() => false)) return; await p.waitForTimeout(250); } throw new Error('the game did not open'); };
  await visit(); say('open'); const until = Date.now() + Number(secs) * 1000; let n = 0, quiet = 0, gone = 0;
  while (Date.now() < until) {
    const g = G(); if (!g) { await visit(); did.push('OPEN'); continue; }
    if (!(await g.evaluate(() => !!window.__hb).catch(() => false))) { await p.waitForTimeout(200); if (++gone > 150) { note('the game does not come back'); gone = 0; await visit(); } continue; } gone = 0;   // (it is loading another ride)
    const w = rnd(); n++;
    try {
      if (w < 0.62) {   // a button, a link, a course, a row, a tab: whatever is on top just now
        const x = await g.evaluate((k) => {
          const h = window.__hb, card = document.querySelector('#kiteCard:not(.hidden) [data-k="go"], #kiteCard:not(.hidden) [data-k="again"]'); if (card && k < 0.5) { card.click(); return 'KITE'; } const go = document.getElementById(k < 0.14 ? 'rideBtn' : 'playBtn'); if (h.state.mode === 'title' && go && !go.disabled && k < 0.25) { const q = go.getBoundingClientRect(), t = document.elementFromPoint(q.left + q.width / 2, Math.min(innerHeight - 1, q.top + q.height / 2)); if (t && go.contains(t)) { go.click(); return go.id === 'rideBtn' ? 'RIDE' : 'PLAY'; } } k = (k * 7.31) % 1;
          const all = [...document.querySelectorAll('button, [data-course], [role="tab"], [role="button"], tr[data-ride], tr[data-a], a[href^="#"], select, input[type="checkbox"], input[type="range"], .climb, #lastRide')].filter((e) => { const q = e.getBoundingClientRect(); if (q.width < 4 || q.height < 4 || q.right < 0 || q.left > innerWidth || e.disabled || getComputedStyle(e).visibility === 'hidden') return false; if (q.bottom < 0 || q.top > innerHeight) return true; const t = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, q.left + q.width / 2)), Math.min(innerHeight - 1, Math.max(0, q.top + q.height / 2))); return !!t && (e.contains(t) || t.contains(e)); });
          const e = all[Math.floor(k * all.length)]; if (!e) return null; const name = e.id || e.dataset.course || e.dataset.tab || (e.textContent || '').trim().slice(0, 24); if (/pair|bluetooth|full|btBtn|fsBtn|share|copy/i.test(e.id + name)) return 'skip ' + name; if (e.type === 'range') { e.value = String(Number(e.min || 0) + k * (Number(e.max || 100) - Number(e.min || 0))); e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } else e.click(); return name; }, rnd()); did.push(x || '-');
      } else if (w < 0.8) { const k = pick(['c', 'v', 'g', 'u', 'p', 'm', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Tab', 'h', '1', '5']); await g.evaluate((k) => { (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true })); (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keyup', { key: k, bubbles: true })); }, k); did.push('key ' + k); }
      else if (w < 0.86) { await p.goBack({ timeout: 700 }).catch(() => {}); did.push('back'); if (!/\/play\//.test(p.url())) { await visit(); did.push('OPEN'); } }
      else if (w < 0.96) { const s = await g.evaluate((k) => { const h = window.__hb; if (h.state.mode !== 'ride') return 0; const n = 20 + Math.floor(k * 400); h.sim(n, 250); return n / 4; }, rnd()); if (s) did.push(`ride ${Math.round(s)} s`); }
      else if (w < 0.98) { const z = phone ? pick([[360, 640], [640, 360], [412, 800]]) : pick([[900, 500], [700, 420], [1200, 640]]); await p.setViewportSize({ width: z[0], height: z[1] }); did.push(`size ${z.join('x')}`); }
      else { await p.reload({ timeout: 30000 }).catch(() => {}); await visit(); did.push('RELOAD'); }
      await p.waitForTimeout(40 + rnd() * 160);
      const s = await g.evaluate(() => { const h = window.__hb, t = document.body.innerText, m = t.match(/.{0,30}\b(NaN|undefined|Infinity|\[object)\b.{0,30}/); return { mode: h.state.mode, s: h.state.s, d: h.state.dist, v: h.world && h.world.physics ? h.world.physics.v : 0, bad: m ? m[0].replace(/\s+/g, ' ') : '', open: [...document.querySelectorAll('.screen, #report, #stats, #title, .ask, #pause, #finish')].filter((e) => !e.classList.contains('hidden')).map((e) => e.id || e.className).join('+') }; });
      if (s.bad) note('a number that is none: ' + s.bad); if (![s.s, s.d, s.v].every(Number.isFinite)) note('lost its place: ' + JSON.stringify(s)); if (s.mode !== 'ride' && !s.open) { if (++quiet > 6) { note('nothing on the screen, mode ' + s.mode); quiet = 0; } } else quiet = 0;
    } catch (e) { const m = String(e.message || e); if (!/navigat|detached|destroyed|closed|Target/i.test(m)) note('the test: ' + m.slice(0, 300)); await p.waitForTimeout(200); }
  }
  say(`${n} presses, ${errs.length} mistakes; rides ${did.filter((x) => x === 'RIDE').length}, games ${did.filter((x) => x === 'KITE').length}; last: ${did.slice(-12).join(' > ')}`); await b.close(); process.exit(errs.length ? 1 : 0);
})().catch((e) => { say('FAILED', e.stack || e); process.exit(1); }); setTimeout(() => { say('took too long'); process.exit(1); }, 240000).unref();
