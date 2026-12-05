// Camera choice menu: a small glass panel above the camera button. Tap an item to switch, tap outside (or Esc) to close.
const ICONS = {
  chase: 'M6 21L10 6M18 21L14 6M12 20v-3M12 13v-2M12 8V6',
  close: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  side: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',
  front: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  fpv: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 11a1 1 0 1 0 0 2 1 1 0 0 0 0-2z',
  drone: 'M8 8h8v8H8zM5 5m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M19 5m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M5 19m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M19 19m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  track: 'M4 7h11v7H4zM15 9.5l5-2.5v7l-5-2.5M9.5 14v7M6 21h7',
  cine: 'M3 7h18v12H3zM3 11h18M8 7l-2.5 4M13.5 7L11 11M19 7l-2.5 4M3 3l18 3',
};
export function createCamMenu({ button, parent, modes, onPick }) {
  const NS = 'http://www.w3.org/2000/svg';
  const scrim = document.createElement('div'); scrim.className = 'cam-scrim hidden';
  const panel = document.createElement('div'); panel.className = 'cam-menu hidden'; panel.setAttribute('role', 'menu');
  const items = new Map();
  for (const m of modes) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'cam-item'; b.setAttribute('role', 'menuitemradio');
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 24 24');
    const path = document.createElementNS(NS, 'path'); path.setAttribute('d', ICONS[m.icon] || ICONS.chase); svg.appendChild(path);
    const t = document.createElement('span'); t.textContent = m.name;
    b.append(svg, t);
    b.addEventListener('click', (e) => { e.stopPropagation(); onPick(m.id); close(); });
    panel.appendChild(b); items.set(m.id, b);
  }
  parent.append(scrim, panel);
  let open = false;
  function close() { open = false; scrim.classList.add('hidden'); panel.classList.add('hidden'); button.setAttribute('aria-expanded', 'false'); }
  function show() { open = true; scrim.classList.remove('hidden'); panel.classList.remove('hidden'); button.setAttribute('aria-expanded', 'true'); }
  scrim.addEventListener('click', close);
  button.addEventListener('click', () => (open ? close() : show()));
  return {
    isOpen: () => open, close,
    setCurrent(id) { for (const [k, b] of items) { b.classList.toggle('on', k === id); b.setAttribute('aria-checked', k === id ? 'true' : 'false'); } },
  };
}
