// What is kept of a heart rate ride: the number the rider asked for, and for how many seconds each of the words stood there.
// { at, perfect, faster, slower, warm, lost, pretend? }: pretend is there when no strap or watch was connected and the heart was made up
import { NEAR } from './steer.js';

const SECS = ['perfect', 'faster', 'slower', 'warm', 'lost'];
/** out of storage nothing is trusted: known numbers only, or null */
export function aimOf(a) {
  if (!a || typeof a !== 'object') return null; const at = Math.round(+a.at); if (!(at >= 40 && at <= 230)) return null; const o = { at };
  for (const k of SECS) { const v = Math.round(+a[k]); o[k] = v > 0 && v < 1e7 ? v : 0; } if (a.pretend) o.pretend = 1; return o;
}
/** the seconds that count: after the warm-up, with a heart to hear */
export const counted = (a) => a.perfect + a.faster + a.slower;
/** how much of them was perfect, 0 … 1 */
export const share = (a) => (counted(a) > 0 ? a.perfect / counted(a) : 0);
/** a ride with a heart of one's own */
export const real = (r) => !!r.aim && !r.aim.pretend;
/** the words with their numbers and colours, for the page after the ride */
export const PARTS = [['perfect', 'Perfect', '#2fae6b', (at) => `${at - NEAR} to ${at + NEAR}`], ['faster', 'Go faster', '#3f93e6', (at) => `under ${at - NEAR}`], ['slower', 'Go slower', '#e0663a', (at) => `over ${at + NEAR}`]];
