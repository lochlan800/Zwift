import { STARS } from './kite.js';
// The scores of Chocolate Kite: kept on this device, with the name of whoever played. A challenge to somebody else travels in a link, so it
// needs no account and no server: the link holds the sky, the score and the name that was typed in.
const KEY = 'hb.play.v1', MOST = 1000, num = (x) => (Number.isFinite(+x) ? +x : 0), int = (x) => Math.max(0, Math.round(num(x)));
export const tidy = (name) => String(name ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16).trim();

// round: t when, s score, q squares, m 1 with a trainer / 0 by hand, n name, d the day of the sky, r longest run, p stars, b 1 when it beat a challenge
const clean = (r) => (r && num(r.t) > 0 ? { t: num(r.t), s: int(r.s), q: int(r.q), m: r.m ? 1 : 0, n: tidy(r.n), d: int(r.d), r: int(r.r), p: Math.min(STARS.length, int(r.p)), ...(r.b ? { b: 1 } : {}), ...(typeof r.i === 'string' || typeof r.i === 'number' ? { i: r.i } : {}) } : null);
export function readPlay() { let o = null; try { o = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { /* none yet */ } o = o && typeof o === 'object' ? o : {}; return { who: tidy(o.who), seen: o.seen ? 1 : 0, old: { rounds: int(o.old?.rounds), squares: int(o.old?.squares) }, rounds: (Array.isArray(o.rounds) ? o.rounds : []).map(clean).filter(Boolean) }; }
export function writePlay(P) { while (P.rounds.length > MOST) { const r = P.rounds.shift(); P.old.rounds++; P.old.squares += r.q; } try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* no room: the score is only shown */ } return P; }
export function addRound(r) { const P = readPlay(), o = clean(r); if (o) P.rounds.push(o); return writePlay(P); }
// whoever played can put their name in afterwards
export function nameRound(t, name) { const P = readPlay(), r = P.rounds.find((x) => x.t === t), n = tidy(name); if (r) r.n = n; P.who = n; return writePlay(P); }

// the best of every name, highest first
export function table(rounds, legs, day = null) { const by = new Map(); for (const r of rounds) { if (r.m !== (legs ? 1 : 0) || (day != null && r.d !== day)) continue; const k = r.n.toLowerCase(), b = by.get(k); if (!b || r.s > b.s) by.set(k, r); } return [...by.values()].sort((a, b) => b.s - a.s || a.t - b.t); }

// ?kite=<day of the sky>.<score>.<h by hand / p pedalling>.<name>
export const challengeText = ({ d, s, m, n }) => `${int(d)}.${int(s)}.${m ? 'p' : 'h'}.${encodeURIComponent(tidy(n)).replace(/\./g, '%2E')}`;
export function readChallenge(search) {
  let v = null; try { v = new URLSearchParams(search).get('kite'); } catch (e) { /* not an address */ } const x = /^(\d{1,6})\.(\d{1,6})\.([hp])\.(.*)$/s.exec(v || ''); if (!x) return null; let n = x[4]; try { n = decodeURIComponent(n); } catch (e) { /* as it is */ }
  return { d: +x[1], s: +x[2], m: x[3] === 'p' ? 1 : 0, n: tidy(n) };
}
