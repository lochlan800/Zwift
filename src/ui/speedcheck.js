// The speed check: some twenty seconds, then one box to read or to take a picture of. In plain words how smoothly the ride runs on this device, and small what takes the time.
// Below it the graphics can be chosen by hand. Nothing of this is sent anywhere.
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const VERDICT = [[50, 'Smooth', 'good'], [40, 'Nearly smooth', 'good'], [27, 'A little jerky', 'fair'], [0, 'Too slow', 'poor']];

/** what the browser says about the device, in short */
async function device() {
  const ua = navigator.userAgent, v = (rx) => (ua.match(rx) || [])[1]; let power = '';
  try { const b = await navigator.getBattery(); power = b.charging ? 'charger plugged in' : `on battery, ${Math.round(b.level * 100)} %`; } catch (e) { /* not told */ }
  const browser = v(/Edg\/(\d+)/) ? `Edge ${v(/Edg\/(\d+)/)}` : v(/SamsungBrowser\/(\d+)/) ? `Samsung Internet ${v(/SamsungBrowser\/(\d+)/)}` : v(/Firefox\/(\d+)/) ? `Firefox ${v(/Firefox\/(\d+)/)}` : v(/Chrome\/(\d+)/) ? `Chrome ${v(/Chrome\/(\d+)/)}` : v(/Version\/(\d+).*Safari/) ? `Safari ${v(/Version\/(\d+)/)}` : 'browser unknown';
  const system = /Windows/.test(ua) ? 'Windows' : /Android/.test(ua) ? `Android ${v(/Android (\d+)/) || ''}`.trim() : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : 'Linux';
  return { browser, system, power, cores: navigator.hardwareConcurrency || 0, memory: navigator.deviceMemory || 0 };
}
const chipName = (s) => (s.match(/ANGLE \([^,]*, ?(.+?)(?: Direct3D| \(0x|, D3D|, OpenGL|, Vulkan|\)$)/) || [0, s])[1].replace(/\(R\)|\(TM\)/g, '').slice(0, 60);

/**
 * root: the sheet's section · run(tell): measures, gives the numbers of render/measure.js · about(): { way, look, level, steps, dots, chip, speed } · wish: '' | 'lite' | 'full' · choose(wish)
 */
export function createSpeedCheck({ root, run, about, wish, choose }) {
  const box = root.querySelector('.sp-box'), bar = root.querySelector('.sp-bar i'), say = root.querySelector('.sp-say'), busy = root.querySelector('.sp-busy'), close = root.querySelector('.dv-close'); let running = false, text = '';
  const shut = () => { if (!running) root.classList.add('hidden'); }; close.onclick = shut; root.addEventListener('click', (e) => { if (e.target === root) shut(); });
  for (const b of root.querySelectorAll('.sp-way button')) { const v = b.dataset.way; b.setAttribute('aria-pressed', String(v === wish)); b.onclick = () => { if (!running && v !== wish) choose(v); }; }

  function show(r, d, a) {
    box.replaceChildren(); const fps = Math.round(r.shown), v = VERDICT.find((x) => fps >= x[0]), slowBeat = r.beat < 42;
    const head = el('div', `sp-big ${v[2]}`); head.append(el('b', '', String(fps)), el('span', '', 'pictures a second')); box.append(head, el('div', `sp-verdict ${v[2]}`, slowBeat && fps > r.beat * 0.85 ? 'As fast as the browser allows' : v[1]));
    if (slowBeat) box.append(el('p', 'sp-note', `The browser is only showing ${Math.round(r.beat)} pictures a second, probably to save battery. Plug in the charger and check again.`));
    else if (d.power.startsWith('on battery') && fps < 50) box.append(el('p', 'sp-note', 'The computer is running on its battery, which makes it slower. Plug in the charger and check again.'));
    const rows = [
      ['Graphics', `${a.way === 'lite' ? 'light' : `full (${a.way})`}, step ${a.look} and ${a.level} of ${a.steps}`], ['Picture', `${a.dots.join(' × ')} dots, window ${innerWidth} × ${innerHeight}, screen ${screen.width} × ${screen.height}, ${Math.round((devicePixelRatio || 1) * 100) / 100} dots to a point`],
      ['Chip', `${chipName(a.chip) || 'unknown'}${a.speed ? `, speed ${a.speed}` : ''}`], ['Computer', [d.system, d.browser, d.cores ? `${d.cores} cores` : '', d.memory ? `${d.memory} GB` : '', d.power].filter(Boolean).join(', ')],
      ['One picture', `${r.now} ms (in five places ${r.places.join(', ')})`],
    ], cells = [['Screen', `${Math.round(r.beat)} a second`], ['Longest wait', `${r.longest} ms`], ['Late', `${r.late} %`], ['Quarter dots', `${r.quarter} ms`], ['Empty', `${r.empty} ms`], ['Shadows', `${r.shadows} ms`], ...Object.entries(r.parts).map(([k, x]) => [k[0].toUpperCase() + k.slice(1), `${x} ms`]), ['Sums', `${r.logic} ms`], ['Sending', `${r.send} ms`]];
    const list = el('dl', 'sp-list'); for (const [k, x] of rows) list.append(el('dt', '', k), el('dd', '', x)); box.append(list);
    const grid = el('div', 'sp-cells'); for (const [k, x] of cells) { const c = el('div'); c.append(el('span', '', k), el('b', '', x)); grid.append(c); } box.append(grid); rows.push(...cells);
    text = `Horbury Ride speed check: ${fps} pictures a second\n` + rows.map(([k, x]) => `${k}: ${x}`).join('\n');
  }
  async function start() {
    if (running) return; running = true; root.classList.remove('hidden'); root.classList.add('on'); busy.classList.remove('hidden'); box.replaceChildren(); close.disabled = true; bar.style.width = '0%'; say.textContent = 'Starting';
    try { const r = await run((k, words) => { bar.style.width = `${Math.round(k * 100)}%`; if (words) say.textContent = words; }), d = await device(); console.info('speed check', JSON.stringify(r)); show(r, d, about()); }
    catch (e) { console.warn('speed check stopped', e); box.replaceChildren(el('p', 'sp-note', 'The check was interrupted. Leave this window in front while it runs, then try again.')); text = ''; }
    finally { running = false; root.classList.remove('on'); busy.classList.add('hidden'); close.disabled = false; }
  }
  root.querySelector('.sp-again').onclick = start;
  const copy = root.querySelector('.sp-copy'); copy.onclick = async () => { if (!text) return; try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; } catch (e) { copy.textContent = 'Not possible here'; } setTimeout(() => { copy.textContent = 'Copy the numbers'; }, 2500); };
  return { start, get running() { return running; } };
}
