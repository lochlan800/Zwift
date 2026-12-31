// A small question in the middle of the screen with two answers (deleting a ride): ask({ title, text, yes, no }) gives true or false.
// And a line at the bottom with something to undo.
import { esc } from './stats.js';
import { opened, closed } from './backkey.js';
export function ask({ title, text = '', yes, no = 'Cancel', bad = false }) {
  return new Promise((ok) => {
    const box = document.createElement('div'), was = document.activeElement; box.className = 'ask'; box.innerHTML = `<div class="ask-c" role="alertdialog" aria-modal="true" aria-labelledby="askT" aria-describedby="askP"><h3 id="askT">${esc(title)}</h3><p id="askP">${esc(text)}</p><div><button class="tbl-btn" data-a="0">${esc(no)}</button><button class="tbl-btn${bad ? ' bad' : ''}" data-a="1">${esc(yes)}</button></div></div>`;
    const back = () => end(false), end = (v) => { closed(back); document.removeEventListener('keydown', key, true); box.remove(); if (was && was.focus) was.focus({ preventScroll: true }); ok(v); }, key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); } else if (e.key === 'Tab') { const b = [...box.querySelectorAll('button')], i = b.indexOf(document.activeElement); b[(i + 1) % 2].focus(); e.preventDefault(); } else e.stopPropagation(); };
    box.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) end(b.dataset.a === '1'); else if (e.target === box) end(false); }); document.addEventListener('keydown', key, true); document.body.append(box); opened(back); box.querySelector('[data-a="0"]').focus();
  });
}
let bar = null, timer = 0;
export function undoBar(text, undo, secs = 10) {
  if (bar) bar.remove(); clearTimeout(timer); const b = bar = document.createElement('div'); b.className = 'undo'; b.setAttribute('role', 'status'); b.innerHTML = `<span>${esc(text)}</span><button class="tbl-btn">Undo</button>`;
  const end = () => { b.remove(); if (bar === b) bar = null; }; b.querySelector('button').addEventListener('click', () => { end(); undo(); }); document.body.append(b); timer = setTimeout(end, secs * 1000);
}
