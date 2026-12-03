import { loadGfx, saveGfx } from '../render/quality.js';

// Small "Graphics" control shown on the title screen and in the pause menu.
//   Quality    : Auto (detect + adapt) / Low / Medium / High   (applies by restarting: the world is rebuilt for the tier)
//   Resolution : Auto (may lower under load, never on 1x displays) / Always full (sharp, never scaled)
// Choices live in localStorage (try/catch: private windows can block it).
export function initGfxSettings({ getInfo, onResolution }) {
  const css = document.createElement('style');
  css.textContent = `
    .gfx { display:flex; flex-wrap:wrap; align-items:center; gap:6px 10px; margin:10px 0 2px; font-size:12px; color:rgba(255,255,255,.8); }
    .gfx label { display:flex; align-items:center; gap:6px; }
    .gfx select { background:rgba(20,26,40,.75); color:#fff; border:1px solid rgba(255,255,255,.25); border-radius:8px; padding:4px 8px; font:inherit; }
    .gfx .gfx-note { flex-basis:100%; opacity:.65; font-size:11px; }`;
  document.head.appendChild(css);
  const make = () => {
    const g = loadGfx();
    const el = document.createElement('div'); el.className = 'gfx'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Graphics settings');
    el.innerHTML = `<label>Quality <select data-k="q"><option value="auto">Auto</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label>
      <label>Resolution <select data-k="r"><option value="auto">Auto</option><option value="full">Always full (sharp)</option></select></label>
      <span class="gfx-note"></span>`;
    el.querySelector('[data-k=q]').value = g.q; el.querySelector('[data-k=r]').value = g.r;
    el.addEventListener('change', (e) => {
      const k = e.target.dataset.k; if (!k) return;
      const cur = loadGfx(); cur[k] = e.target.value; saveGfx(cur);
      document.querySelectorAll('.gfx select[data-k=' + k + ']').forEach((s) => { s.value = e.target.value; });
      if (k === 'r') onResolution(cur.r === 'full');
      else { const u = new URL(location.href); u.searchParams.delete('q'); location.href = u.toString(); }   // quality restarts the game
    });
    return el;
  };
  const slots = [['#title .title-card', '.loader'], ['#pause .title-card', '#resumeBtn']];
  const els = [];
  for (const [parent, before] of slots) {
    const p = document.querySelector(parent); if (!p) continue;
    const el = make(); const ref = p.querySelector(before);
    if (ref) p.insertBefore(el, ref); else p.appendChild(el);
    els.push(el);
  }
  const note = () => {
    const i = getInfo ? getInfo() : null;
    for (const el of els) el.querySelector('.gfx-note').textContent = i ? i : 'Quality changes restart the game.';
  };
  note();
  return { refresh: note };
}
