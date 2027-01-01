// The leaderboards you read at rest: who came where on a ride (the page after it, report.js), and everybody's best lap round a course (the home page).
// The riders on them are made up by the game (ride/club.js); their times come from the same hills, bends and physics as yours.
import { clock, spell } from './ridestory.js';
import { kitMark, ordinal, townOf } from './placing.js';
import { opened, closed } from './backkey.js';
import { ic } from './stats.js';

const safe = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`), b = (s) => `<b>${s}</b>`, about = (s) => (s < 0.95 ? 'less than a second' : spell(s)), short = (s) => (s < 9.95 ? `${s.toFixed(1)} s` : s < 59.5 ? `${Math.round(s)} s` : clock(s));
const MADE = 'The other riders are made up by the game.';
const head = (list) => `<thead><tr>${list.map(([name, c]) => `<th${c ? ` class="${c}"` : ''}>${name}</th>`).join('')}</tr></thead>`;
const line = (x, n, cells, cut = '') => `<tr class="${x.who ? '' : 'me'}${cut}"><td class="n">${n < 4 ? `<i class="top${n}">${n}</i>` : n}</td><td class="r"><div><s style="background:${kitMark(x.who)}"></s><span>${x.who ? safe(x.who.name) : 'You'}<small>${x.who ? safe(townOf(x.who)) : 'Horbury'}</small></span></div></td>${cells}</tr>`;
// a long list, short at first: the best three, whoever is near you, and the rest on request
function body(list, me, cells) {
  const near = (i) => i < 3 || (me < 7 && i < 10) || Math.abs(i - me) <= 3; let out = '', gap = false;
  list.forEach((x, i) => { const on = near(i); if (!on && !gap) out += '<tr class="dots" aria-hidden="true"><td colspan="6">···</td></tr>'; gap = !on; out += line(x, i + 1, cells(x), on ? '' : ' cut'); }); return `<tbody>${out}</tbody>`;
}

/** where you came, in words: "You finished 28th of 61." and who was next to you. list: readStanding(), or null when only the place is known; left: a race that was not ridden to the end */
export function resultWords(place, of, list, left = false) {
  const me = list ? list.findIndex((x) => !x.who) : -1, up = me > 0 ? list[me - 1] : null, down = me >= 0 ? list[me + 1] : null, say = (x) => about(Math.abs(x.gap)), of2 = `${of} riders`;
  return `${left ? 'You stopped before the finish. At that moment you were' : 'You finished'} ${b(place === 1 ? `first of ${of2}` : `${ordinal(place)} of ${of2}`)}.${up && down ? ` ${b(safe(up.who.name))} was ${say(up)} in front of you and ${b(safe(down.who.name))} ${say(down)} behind.` : up ? ` ${b(safe(up.who.name))} was ${say(up)} in front of you.` : down ? ` ${b(safe(down.who.name))} was ${say(down)} behind you.` : ''}`;
}
/** the leaderboard on the page after the ride. time: how long you rode; watts: what was pushed on average; mine: whether it was you who pushed; small: a narrow screen */
export function resultHtml({ list, time, watts, mine, small }) {
  const me = list.findIndex((x) => !x.who), up = me > 0 ? list[me - 1] : null, of = list.length, km = (d) => (Math.max(0, d) / 1000).toFixed(2), far = (x) => (x.who ? `${list.indexOf(x) < me ? '▲' : '▼'} ${short(Math.abs(x.gap))}` : '');
  return `<p class="lead">${resultWords(me + 1, of, list)}${up && mine ? ` ${b(safe(up.who.name))} usually rides at about ${b(`${up.who.w} watts`)}. You pushed ${b(`${Math.round(watts)}`)} on average.` : ''}</p>
    <div class="sec-h"><h3>Leaderboard <small>after ${clock(time)} of riding</small></h3>${of > 12 ? '<button class="tbl-btn" data-do="everybody" aria-pressed="false">Show everybody</button>' : ''}</div>
    <table class="ld">${head([['', 'n'], ['Rider', 'r'], [small ? 'Watts' : 'Usual watts'], ...(small ? [] : [['Distance'], ['Average speed']]), ['From you']])}${body(list, me, (x) => `<td>${x.who ? x.who.w : Math.round(watts)} W</td>${small ? '' : `<td>${km(x.d)} km</td><td>${(time > 0 ? Math.max(0, x.d) / time * 3.6 : 0).toFixed(1)} km/h</td>`}<td class="t">${far(x)}</td>`)}</table>
    <p class="rp-hint">▲ in front of you, ▼ behind you. ${MADE}</p>`;
}

/** everybody's best lap with yours among them: [{ who, time }], the quickest first. laps: others.js laps(); own: your best lap in seconds, or null */
export const withYou = (laps, own) => (own ? [...laps, { who: null, time: own }].sort((x, y) => x.time - y.time || (x.who ? 1 : -1)) : laps);
/** the line on the course's card */
export function lapLine(laps, own) {
  const L = withYou(laps, own), me = L.findIndex((x) => !x.who), up = me > 0 ? L[me - 1] : null, one = laps[0];
  return `${ic('podium')}<span>${me < 0 ? `${b('Leaderboard')} Fastest: ${safe(one.who.name)}, ${clock(one.time)}` : me ? `${b(`${ordinal(me + 1)} of ${L.length}`)} on the leaderboard. Next: ${safe(up.who.name)}, ${clock(up.time)}` : `${b(`1st of ${L.length}`)} on the leaderboard. Nobody is faster!`}</span><svg class="go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>`;
}
/** the whole leaderboard of a course, over the home page. get(back) -> { laps, own, need(time): the watts you would need for that, or null }; both: it can be ridden the other way round too */
export async function lapSheet({ name, back = false, both, get }) {
  const box = document.createElement('div'), was = document.activeElement; box.className = 'ask big'; box.innerHTML = `<div class="ask-c lds" role="dialog" aria-modal="true" aria-labelledby="ldT"><h3 id="ldT">Leaderboard<small>${safe(name)}, best laps</small></h3>${both ? '<div class="seg" role="group" aria-label="Which way round"><button type="button" data-w="0">Normal way</button><button type="button" data-w="1">Reverse</button></div>' : ''}<p class="lds-say" aria-live="polite"></p><div class="lds-list" tabindex="0"></div><p class="lds-how">${MADE} Each has their own strength and weight, and rides the same hills and bends as you. A light rider needs fewer watts uphill.</p><div class="lds-end"><button type="button" class="tbl-btn" data-end>Close</button></div></div>`;
  const $ = (s) => box.querySelector(s), end = () => { closed(end); document.removeEventListener('keydown', key, true); box.remove(); if (was && was.focus) was.focus({ preventScroll: true }); };
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(); } else if (e.key === 'Tab') { const all = [...box.querySelectorAll('button, .lds-list')], i = all.indexOf(document.activeElement); e.preventDefault(); all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus(); } else e.stopPropagation(); };
  let turn = 0;
  const show = async (way) => {
    const mine = ++turn, list = $('.lds-list'), say = $('.lds-say'); box.querySelectorAll('[data-w]').forEach((q) => q.setAttribute('aria-pressed', String((q.dataset.w === '1') === way))); say.textContent = 'Working out the laps…'; list.innerHTML = '';
    const { laps, own, need } = await get(way); if (mine !== turn || !box.isConnected) return; if (!laps.length) { say.textContent = 'There are no laps this way round.'; return; }
    const L = withYou(laps, own), me = L.findIndex((x) => !x.who), next = me < 0 ? laps[laps.length - 1] : L[me - 1], w = next && need ? need(next.time) : null;
    say.innerHTML = (me < 0 ? `You have no full lap ${both && way ? 'this way round' : 'here'} yet. The first one to beat is ${b(safe(next.who.name))} with ${b(clock(next.time))}.` : !next ? `You are ${b(`first of ${L.length}`)}. Nobody is faster than you!` : `You are ${b(`${ordinal(me + 1)} of ${L.length}`)}. The next one to beat is ${b(safe(next.who.name))}: ${b(clock(next.time))}, ${about(own - next.time)} quicker than you.`) + (w ? ` For that you need about ${b(`${w} watts`)} all the way round.` : '');
    list.innerHTML = `<table class="ld">${head([['', 'n'], ['Rider', 'r'], ['Watts'], ['Best lap'], ...(own ? [['From you']] : [])])}<tbody>${L.map((x, i) => line(x, i + 1, `<td>${x.who ? `${x.who.w} W` : ''}</td><td><b>${clock(x.time)}</b></td>${own ? `<td class="t">${x.who ? `${x.time <= own ? '−' : '+'}${short(Math.abs(x.time - own))}` : ''}</td>` : ''}`)).join('')}</tbody></table>`;
    const row = list.querySelector('tr.me') || list.querySelector('tbody tr:last-child'); if (list.scrollHeight > list.clientHeight + 4) list.scrollTop = row.offsetTop - list.clientHeight / 2;
  };
  box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('[data-end]')) end(); else { const q = e.target.closest('[data-w]'); if (q) show(q.dataset.w === '1'); } });
  document.addEventListener('keydown', key, true); document.body.append(box); opened(end); $('[data-end]').focus({ preventScroll: true }); await show(back);
}
