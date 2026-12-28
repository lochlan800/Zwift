// The smaller graphs on the page after a ride (ui/report.js): columns, the power curve and the line of rides. Each shows one measure in one
// colour; touching a mark (or moving to it with the keyboard) tells its numbers in the line above it.
import { colourOf, steps } from './ridechart.js';
import { esc } from './stats.js';

const f1 = (v) => v.toFixed(1), TIP = '<div class="tip" role="status"></div>';
/** list: [{ v, tip, lab, edge }] */
export function columns({ list, colour, W, H = 172, unit = (v) => String(v), label }) {
  const L = 38, B = 24, P = 10, n = list.length, step = (W - L - 6) / n, bw = Math.max(3, Math.min(24, step - 2)), most = Math.max(...list.map((q) => q.v), 1e-6), ticks = steps(0, most, 4), top = Math.max(most * 1.04, ticks[ticks.length - 1]), y = (v) => H - B - v / top * (H - B - P); let s = '';
  for (const t of ticks) s += `<line x1="${L}" x2="${W - 4}" y1="${f1(y(t))}" y2="${f1(y(t))}" class="gl${t ? '' : ' base'}"/><text x="${L - 6}" y="${f1(y(t) + 3.5)}" class="ax" text-anchor="end">${esc(unit(t))}</text>`;
  let last = -99; list.forEach((q, i) => {
    const x = L + i * step + (step - bw) / 2, yy = y(q.v), h = H - B - yy, r = Math.min(4, h, bw / 2);
    s += `<g class="bar" tabindex="0" data-tip="${esc(q.tip)}"><rect class="hit" x="${f1(L + i * step)}" y="${P}" width="${f1(step)}" height="${H - B - P}"/>${h > 0.4 ? `<path class="col" fill="${colour}" d="M${f1(x)},${H - B}V${f1(yy + r)}q0,-${f1(r)} ${f1(r)},-${f1(r)}H${f1(x + bw - r)}q${f1(r)},0 ${f1(r)},${f1(r)}V${H - B}Z"/>` : ''}`;
    if (q.lab != null) { const cx = q.edge ? L + i * step : x + bw / 2; if (cx - last > 6 + q.lab.length * 6.4) { s += `<text x="${f1(cx)}" y="${H - 7}" class="ax" text-anchor="middle">${esc(q.lab)}</text>`; last = cx; } } s += '</g>';
  });
  return `<div class="chart rp-cols"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${s}</svg>${TIP}</div>`;
}
/** one number of every ride on a course, oldest first: list [{ v, tip, lab, cur }]. up: true when more is better; else the scale stands on its head, so that higher is always better */
export function trend({ list, colour, W, H = 210, unit, tell, ticks: made, up = true, label }) {
  const L = 48, B = 26, P = 26, seen = list.filter((q) => q.v > 0), lo0 = Math.min(...seen.map((q) => q.v)), hi0 = Math.max(...seen.map((q) => q.v)), pad = Math.max((hi0 - lo0) * 0.18, hi0 * 0.012), lo = Math.max(0, lo0 - pad), hi = hi0 + pad, ticks = made(lo, hi), X = (i) => L + 16 + (list.length < 2 ? 0.5 : i / (list.length - 1)) * (W - L - 52), Y = (v) => { const k = (v - lo) / (hi - lo); return up ? H - B - k * (H - B - P) : P + k * (H - B - P); }; let s = '';
  for (const t of ticks) s += `<line x1="${L}" x2="${W - 4}" y1="${f1(Y(t))}" y2="${f1(Y(t))}" class="gl"/><text x="${L - 7}" y="${f1(Y(t) + 3.5)}" class="ax" text-anchor="end">${esc(unit(t))}</text>`;
  s += `<line x1="${L}" x2="${W - 4}" y1="${H - B + 0.5}" y2="${H - B + 0.5}" class="gl base"/><path class="ln way" d="${list.map((q, i) => (q.v > 0 ? `${f1(X(i))},${f1(Y(q.v))}` : null)).filter(Boolean).map((p, i) => (i ? 'L' : 'M') + p).join('')}"/>`;
  let last = -99; const step = list.length > 1 ? X(1) - X(0) : 60, own = list.findIndex((q) => q.cur);
  list.forEach((q, i) => { const x = X(i); s += `<g class="bar" tabindex="0" data-tip="${esc(q.tip)}"><rect class="hit" x="${f1(x - step / 2)}" y="0" width="${f1(step)}" height="${H - B}"/>${q.v > 0 ? `<circle class="spot${q.cur ? ' cur' : ''}" cx="${f1(x)}" cy="${f1(Y(q.v))}" r="${q.cur ? 7 : 4.5}"${q.cur ? ` fill="${colour}"` : ''}/>` : ''}`; if (q.cur && q.v > 0) s += `<text x="${f1(Math.min(W - 6, x))}" y="${f1(Y(q.v) - 13)}" class="val" text-anchor="${x > W - 60 ? 'end' : 'middle'}">${esc(tell(q.v))}</text>`; if (i === own || (x - last > 52 && Math.abs(x - X(own)) > 58)) { s += `<text x="${f1(Math.min(W - 4, x))}" y="${H - 7}" class="ax${q.cur ? ' me' : ''}" text-anchor="${x > W - 40 ? 'end' : 'middle'}">${esc(q.lab)}</text>`; last = x; } s += '</g>'; });
  return `<div class="chart rp-cols"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${s}</svg>${TIP}</div>`;
}
/** the best power for every length of time: this ride against the best of the rides before it. The lengths stand on a scale that gives short efforts room */
export function curveChart(now, before, W, H = 214) {
  const L = 38, B = 24, P = 14, end = Math.max(now[now.length - 1].secs, ...before.map((q) => q.secs)), X = (s) => L + Math.log(s) / Math.log(end) * (W - L - 12), most = Math.max(...now.map((q) => q.w), ...before.map((q) => q.w)), ticks = steps(0, most, 4), top = Math.max(most * 1.06, ticks[ticks.length - 1]), Y = (w) => H - B - w / top * (H - B - P); let s = '';
  for (const t of ticks) s += `<line x1="${L}" x2="${W - 8}" y1="${f1(Y(t))}" y2="${f1(Y(t))}" class="gl${t ? '' : ' base'}"/><text x="${L - 6}" y="${f1(Y(t) + 3.5)}" class="ax" text-anchor="end">${t}</text>`;
  for (const [t, name] of [[1, '1 s'], [5, '5 s'], [30, '30 s'], [60, '1 min'], [300, '5 min'], [1200, '20 min'], [3600, '1 h'], [10800, '3 h']]) if (t <= end && !(t === 30 && W < 380)) s += `<text x="${f1(Math.max(L + 6, X(t)))}" y="${H - 7}" class="ax" text-anchor="middle">${name}</text>`;
  const d = (l) => l.map((q, i) => `${i ? 'L' : 'M'}${f1(X(q.secs))},${f1(Y(q.w))}`).join('');
  if (before.length > 1) s += `<path d="${d(before)}" class="ln old"/>`; for (const q of before) s += `<circle cx="${f1(X(q.secs))}" cy="${f1(Y(q.w))}" r="4" class="old-d"/>`;
  s += `<path d="${d(now)}L${f1(X(now[now.length - 1].secs))},${H - B}L${f1(X(now[0].secs))},${H - B}Z" fill="${colourOf('w')}" fill-opacity=".1"/><path d="${d(now)}" class="ln" stroke="${colourOf('w')}"/><g class="cv-over"></g>`;
  return { html: `<div class="chart rp-curve"><svg viewBox="0 0 ${W} ${H}" role="img" tabindex="0" aria-label="Best power for every length of time, from one second to the whole ride">${s}</svg>${TIP}</div>`, X, Y, H, B, P, W, now, old: before };
}

const place = (tip, box, x) => { tip.style.transform = `translate(${Math.max(0, Math.min(box.clientWidth - tip.offsetWidth, x - tip.offsetWidth / 2)).toFixed(0)}px, 0)`; };
/** makes the columns and lines inside `root` tell their numbers */
export function tips(root) {
  for (const c of root.querySelectorAll('.rp-cols')) {
    if (c._tips) continue; c._tips = true; const tip = c.querySelector('.tip'), hide = () => { tip.classList.remove('on'); c.querySelectorAll('.bar.on').forEach((b) => b.classList.remove('on')); };
    const show = (g) => { hide(); tip.textContent = g.dataset.tip; tip.classList.add('on'); g.classList.add('on'); const r = g.getBoundingClientRect(), q = c.getBoundingClientRect(); place(tip, c, r.left - q.left + r.width / 2); };
    c.querySelectorAll('.bar').forEach((g) => { for (const e of ['pointerenter', 'focus', 'click']) g.addEventListener(e, () => show(g)); g.addEventListener('blur', hide); }); c.addEventListener('pointerleave', hide);
  }
}
/** the same for the power curve; cv: curveChart() */
export function curveTips(box, cv, tell) {
  const svg = box.querySelector('svg'), over = box.querySelector('.cv-over'), tip = box.querySelector('.tip'), { X, Y, H, B, P, now, old, W } = cv; let i = -1;
  const show = (k) => { i = Math.max(0, Math.min(now.length - 1, k)); const q = now[i], o = old.find((z) => z.secs === q.secs), x = f1(X(q.secs)); over.innerHTML = `<line x1="${x}" x2="${x}" y1="${P}" y2="${H - B}" class="here"/>${o ? `<circle cx="${x}" cy="${f1(Y(o.w))}" r="5" class="dot old-d"/>` : ''}<circle cx="${x}" cy="${f1(Y(q.w))}" r="5" class="dot" fill="${colourOf('w')}"/>`; tip.textContent = tell(q, o); tip.classList.add('on'); place(tip, box, X(q.secs) * box.clientWidth / W); }, hide = () => { over.textContent = ''; tip.classList.remove('on'); i = -1; };
  const near = (e) => { const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width; let b = 0; now.forEach((q, k) => { if (Math.abs(X(q.secs) - x) < Math.abs(X(now[b].secs) - x)) b = k; }); show(b); };
  svg.addEventListener('pointermove', near); svg.addEventListener('pointerdown', near); box.addEventListener('pointerleave', hide); svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(i + 1); else if (e.key === 'ArrowLeft') show(i < 0 ? now.length - 1 : i - 1); else return; e.preventDefault(); });
}
