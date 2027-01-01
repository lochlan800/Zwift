// Who is where among the riders: small helpers for everything that shows it (the board while riding, the page after the ride, the leaderboard of a course).
import { CLUB, KITS } from '../ride/club.js';
import { rivals } from '../race/rivals.js';

const hex = (c) => `#${c.toString(16).padStart(6, '0')}`, BY = new Map(CLUB.map((w) => [w.id, w]));
/** the rider with this number: one of the club, or one of those you meet in the levels (race/rivals.js) */
const byId = (id) => BY.get(id) || (Number.isInteger(id) && id >= 1100 && id < 2019 && id % 100 < 19 ? rivals(Math.floor((id - 1000) / 100)).who[id % 100] : null);
/** the two main colours of a kit, as the background of a small mark; who: null is you */
export const kitMark = (who) => { if (!who) return 'linear-gradient(115deg, #f0641e 56%, #16224a 57%)'; const k = who.dress || KITS[who.kit]; return `linear-gradient(115deg, ${hex(k.a)} 56%, ${hex(k.b)} 57%)`; };
export const townOf = (who) => { const t = (who.dress || KITS[who.kit]).name; return t.charAt(0) + t.slice(1).toLowerCase(); };
export const ordinal = (n) => { const t = n % 100, u = n % 10; return `${n}${t > 10 && t < 14 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'}`; };
/** a gap in seconds, short enough to read while riding */
export const fmtGap = (s) => { const n = Math.round(Math.abs(s)); return n < 60 ? `${n} s` : n < 3600 ? `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}` : `${Math.floor(n / 3600)} h ${Math.floor(n % 3600 / 60)}`; };

/** everybody in the order of the ride, whoever has come furthest first, you among them: [{ who, d, r }]; you: who and r are null */
export function standing(field) {
  const all = field.riders.map((r) => ({ who: r.who, d: r.d, r })); all.push({ who: null, d: field.dist, r: null });
  return all.sort((a, b) => b.d - a.d || (a.who ? 1 : -1));
}
/** the same, small enough to be kept with a ride: [[number of the rider, metres, seconds ahead of you (+) or behind (-)], …] */
export const keepStanding = (field) => standing(field).filter((x) => x.who).map((x) => [x.who.id, Math.round(x.d), Math.round(field.gap(x.r) * 10) / 10]);
/** and back again: [{ who, d, gap }], you at `dist` and in the place that was noted (within half a metre the distances alone cannot tell); null when there was nobody else, or the list is not whole */
export function readStanding(kept, dist, place) {
  if (!Array.isArray(kept) || !kept.length) return null; const seen = new Set(), all = [];
  for (const q of kept) { const who = Array.isArray(q) ? byId(q[0]) : null; if (!who || seen.has(who.id) || !Number.isFinite(q[1]) || !Number.isFinite(q[2])) return null; seen.add(who.id); all.push({ who, d: q[1], gap: q[2] }); }
  all.sort((a, b) => b.d - a.d); all.splice(place >= 1 && place <= all.length + 1 ? place - 1 : all.filter((x) => x.d > dist).length, 0, { who: null, d: dist, gap: 0 }); return all;
}
