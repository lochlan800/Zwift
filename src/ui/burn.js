// Calories and chocolate bars: what the riding has burnt.
//
// A trainer measures the work that reaches the pedals. The body burns about four times as much for it, because only some 24 % of what it
// burns becomes movement, and a calorie of food (kcal) is 4.184 kJ. The two cancel out: 1 kJ at the pedals is about 1 calorie burnt, which
// is what bike computers show as well. It needs no body weight and no guess about the rider: it is measured work.
export const BAR = 230;      // calories in an ordinary milk chocolate bar (about 43 g)
export const SQUARES = 8;    // the squares of the bar in the picture: one goes for every 29 calories

const pos = (n) => (n > 0 && Number.isFinite(n) ? n : 0);
// what a saved ride has burnt (its own number if it has one: see trackRide in main.js; otherwise the measured work)
export const burnt = (r) => pos(r.kcal) || pos(r.kj);
export const bars = (kcal) => pos(kcal) / BAR;
// both are rounded down, so that 230 calories and 1.0 bars come up together, and a bar only counts once it is really gone
export const fmtKcal = (kcal) => Math.floor(pos(kcal) + 1e-6).toLocaleString();
export const fmtBars = (kcal) => { const b = bars(kcal) + 1e-9; return b < 100 ? (Math.floor(b * 10) / 10).toFixed(1) : Math.floor(b).toLocaleString(); };
// how much is left of each square of the bar being burnt now, 1 … 0, in the order in which they go
export const squaresLeft = (kcal) => { const b = bars(kcal), n = Math.max(0, b - Math.floor(b + 1e-9)) * SQUARES; return Array.from({ length: SQUARES }, (_, i) => Math.min(1, Math.max(0, i + 1 - n))); };
// A trainer that knows only its speed: about the watts that hold this speed on a flat road (a classic turbo asks for much the same).
// Only for the calories; the ride display goes on showing what the trainer sends.
export const wattsAt = (v, kg) => (v > 0.8 ? v * (0.5 * 1.225 * 0.32 * v * v + 0.004 * 9.81 * kg) : 0);

// The bar: paper on the left, silver foil, two rows of four squares. The squares stand in the order in which they are burnt, from the open
// end towards the paper. (Plain colours, no gradients: those need ids, and an id in a hidden part of the page paints nothing.)
const square = (x, y, i) => `<g class="sq" style="--i:${i}"><rect x="${x}" y="${y}" width="8.1" height="11.6" rx="1.3" fill="#6a371a"/><rect x="${x + 1.3}" y="${y + 1.3}" width="5.5" height="9" rx=".8" fill="#935628"/>`
  + `<path d="M${x + 0.7} ${y + 10.6}V${y + 1.6}q0-.9.9-.9H${x + 7.2}" fill="none" stroke="#c98a52" stroke-width=".9" stroke-linecap="round"/></g>`;
export function chocolate(cls = '') {
  let sq = '', i = 0; for (let c = 3; c >= 0; c--) for (const y of [5.1, 17.3]) sq += square(+(21.4 + c * 8.7).toFixed(1), y, i++);
  return `<svg class="choc${cls ? ' ' + cls : ''}" viewBox="0 0 60 34" aria-hidden="true">`
    + '<path d="M14 2.6H56.6l1.9 2-1.6 2.4 1.9 2.4-1.9 2.4 1.9 2.4-1.9 2.4 1.9 2.4-1.9 2.4 1.9 2.4-1.9 2.4 1.6 2.4-1.9 2.4H14z" fill="#c3ccd8"/><path d="M14 2.6H56.6l1.9 2-.7 1H14z" fill="#eef2f7"/>'
    + sq
    + '<path d="M4.6 1.4H18.8l1.7 2.6-1.9 2.6 1.9 2.6-1.9 2.6 1.9 2.6-1.9 2.6 1.9 2.6-1.9 2.6 1.9 2.6-1.9 2.6 1.9 2.6-1.7 2.6H4.6A3.4 3.4 0 0 1 1.2 29.2V4.8A3.4 3.4 0 0 1 4.6 1.4z" fill="#f0862a"/>'
    + '<path d="M4.6 1.4H18.8l1.1 1.7H2.5a3.4 3.4 0 0 1 2.1-1.7z" fill="#ffb866"/><rect x="5.4" y="1.4" width="4.6" height="31.2" fill="#ffe3b8"/><rect x="11.2" y="1.4" width="1.2" height="31.2" fill="#ffe3b8"/></svg>';
}
