import './play.css';
import { Vector3 } from 'three';
import { Round, most, starsFor, kind, PIECES } from './kite.js';
import { KiteView, nextWatts } from './view.js';
import { readPlay, writePlay, addRound, nameRound, table, challengeText, readChallenge } from './scores.js';
import { dayNo } from '../ui/goals.js';
import { chocolate } from '../ui/burn.js';
import { opened, closed } from '../ui/backkey.js';
import { ask } from '../ui/ask.js';
import { esc } from '../ui/stats.js';
// Chocolate Kite: starts and ends the game, keeps its few numbers at the top of the ride and shows the card before and after it. The ride itself
// goes on underneath as always, with your own watts, and is saved like any other ride.
const PACE = 12, SKIP = 4, n0 = (x) => Math.round(x).toLocaleString('en-GB'), $ = (id) => document.getElementById(id);
const STAR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.500l6.500-.900z"/></svg>';
export const KITE = '<svg class="kite-ic" viewBox="0 0 64 64" aria-hidden="true"><path d="M36 4L54 24 30 50 16 20z" fill="#ff8f2e"/><path d="M36 4L54 24 33.500 22.500z" fill="#fff0d2"/><path d="M54 24L30 50l3.500-27.500z" fill="#e65a12"/><path d="M30 50L16 20l17.500 2.500z" fill="#33589c"/><path d="M36 4L54 24 30 50 16 20zM36 4l-6 46M16 20l38 4" fill="none" stroke="#3a1c0c" stroke-width="2" stroke-linejoin="round"/><path d="M30 50c-7 1-4 7-10 7s-5-5-11-1" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/></svg>';

/** ui: { can(): on the home page with a ride chosen; go(): sets off, true when riding; resume(); leave(): ends the ride; done(): after a game; ride(): id of the ride }, G: { world, state, devices, camera, setCam(mode) } */
export function createPlay(ui, { world, state, devices, camera, setCam }) {
  const cv = document.createElement('canvas'), hud = document.createElement('div'), say = document.createElement('div'), card = document.createElement('section'), hudEl = $('hud'); cv.id = 'kiteCv'; cv.className = 'hidden'; cv.setAttribute('aria-hidden', 'true'); hudEl.before(cv);
  hud.id = 'kiteHud'; hud.className = 'hidden'; hud.innerHTML = `<div class="kh-row"><span class="kh-bar">${chocolate()}</span><div class="kh-pts"><b id="khPts">0</b><small>points</small></div><span class="kh-x" id="khX">×1</span></div><div class="kh-time"><i id="khTime"></i></div>`; say.id = 'kiteSay'; say.className = 'hidden'; say.setAttribute('role', 'status'); hudEl.append(hud, say);
  card.id = 'kiteCard'; card.className = 'screen hidden'; card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-labelledby', 'kcT'); document.body.append(card);
  const view = new KiteView(cv), squares = [...hud.querySelectorAll('.sq')].sort((a, b) => parseFloat(b.style.getPropertyValue('--i')) - parseFloat(a.style.getPropertyValue('--i'))), dare = readChallenge(location.search), hand = new Vector3(), road = new Vector3();
  let on = false, phase = '', round = null, hold = false, legs = false, base = 0, t = 0, sum = 0, last = -1, camWas = 0, topAt = '', top = 90, played = null, presses = 0, wattsT = 0, sumW = 0, secs = 0, from = null;
  const HOLD = window.matchMedia?.('(pointer: coarse)').matches ? 'the screen' : 'the space bar or the mouse button', text = (html, cls = '') => { say.innerHTML = html; say.className = html ? cls : 'hidden'; }, tune = () => world.audio?.game, flying = () => on && (phase === 'fly' || phase === 'count') && state.mode === 'ride';
  const paint = () => { $('khPts').textContent = n0(round ? round.score : 0); $('khX').textContent = `×${round ? round.times : 1}`; $('khX').dataset.x = round ? round.times : 1; const got = round ? round.caught % PIECES : 0; squares.forEach((s, i) => s.classList.toggle('on', i < got)); };

  // ---- holding the screen, the space bar or the arrow up
  window.addEventListener('pointerdown', (e) => { if (!flying() || e.button > 0 || e.target.closest?.('button, a, input, .screen')) return; hold = true; presses++; e.preventDefault(); });
  for (const k of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(k, () => { hold = false; });
  window.addEventListener('contextmenu', (e) => { if (flying()) e.preventDefault(); });
  const lift = (e) => e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w'; document.addEventListener('keydown', (e) => { if (!flying() || !lift(e)) return; e.preventDefault(); if (!e.repeat) { hold = true; presses++; } }, true); document.addEventListener('keyup', (e) => { if (lift(e)) hold = false; });

  // ---- a game
  const show = (el, y) => el.classList.toggle('hidden', !y);
  function begin() {
    legs = !!devices.driving; on = true; played = null; from = null; document.activeElement?.blur?.(); document.body.classList.add('kite'); show(cv, true); show(hud, true); camWas = world.chase.mode; if (camWas !== 0) setCam(0); view.prepare(); view.reset(); base = 0;
    if (legs) { phase = 'pace'; t = sum = 0; round = null; paint(); } else count();
  }
  function count() { round = new Round({ seed: from ?? (dare && dare.m === (legs ? 1 : 0) ? dare.d : dayNo(Date.now())), legs, base }); from = round.seed; phase = 'count'; t = 0; last = -1; presses = 0; hold = false; sumW = secs = 0; view.reset(); paint(); $('khTime').style.transform = 'scaleX(1)'; }
  function close() { if (!card.classList.contains('hidden')) { card.classList.add('hidden'); card.innerHTML = ''; } closed(rideOn, shut); }
  // the game is put away and the ride goes on as always
  function stop() { if (!on) return; on = false; phase = ''; round = null; hold = false; close(); document.body.classList.remove('kite'); view.clear(); view.reset(); show(cv, false); show(hud, false); text(''); if (camWas !== 0 && state.mode !== 'title') setCam(camWas); }
  function rideOn() { stop(); if (state.mode === 'paused') ui.resume(); ui.done(); }
  function again() { close(); if (state.mode === 'paused') ui.resume(); show(hud, true); if (legs && !(base > 0)) { phase = 'pace'; t = sum = 0; } else count(); }
  function over() {
    const topPts = most(round.seed, legs), stars = starsFor(round.score, topPts), P = readPlay(), m = legs ? 1 : 0, was = Math.max(0, ...P.rounds.filter((r) => r.m === m).map((r) => r.s)), fits = dare && dare.m === m && dare.d === round.seed, beat = fits && round.score > dare.s;
    played = { t: Date.now(), s: round.score, q: round.caught, m, n: P.who, d: round.seed, r: round.longest, p: stars, i: ui.ride() }; if (beat) played.b = 1; addRound(played); played.first = was === 0; played.top = round.score > was; played.fits = fits; played.beat = beat; played.w = secs > 1 ? sumW / secs : 0; tune()?.fanfare(stars); ui.done();
  }

  // ---- once a picture while riding. watts: what goes into the ride just now
  function update(dt, watts) {
    if (!on) return; t += dt;
    if (phase === 'pace') {   // the first seconds: what is an easy pace for you?
      if (watts < 20) { t = Math.max(0, t - dt * 2); } else if (t > SKIP) { sum += watts * dt; } if (t < SKIP) sum = 0;
      if ((wattsT -= dt) <= 0) { wattsT = 0.25; text(`<small>Find your pace</small><b>${n0(watts)} W</b><span>Pedal as if you had to keep going for an hour. That is the middle of the sky for you.</span><i><u style="transform:scaleX(${Math.min(1, t / PACE).toFixed(3)})"></u></i>`, 'pace'); }
      if (t >= PACE) { base = Math.max(25, sum / (PACE - SKIP)); count(); }
      return;
    }
    const input = legs ? (devices.driving ? watts : base * (hold ? 1.5 : 0.5)) : hold;
    if (phase === 'count') {
      const n = 3 - Math.floor(t / 0.8); if (n !== last) { last = n; tune()?.count(n <= 0); if (n <= 0) { phase = 'fly'; t = 0; } } round._fly(dt, input);
      if (n > 0) text(`<span>${legs ? `Your middle: <strong>${n0(base)} W</strong>. Harder and the kite rises, easier and it sinks.` : `Hold ${HOLD} to rise. Let go to sink.`}</span><b class="big">${n}</b>`, 'count'); return;
    }
    if (phase === 'fly') {
      round.step(dt, input); if (legs) { sumW += watts * dt; secs += dt; }
      for (const e of round.news) { view.tell(e, round); if (e.k === 'got') tune()?.catch(e.piece, e.gold, e.whole); if (e.k === 'wet') tune()?.splash(); } if (round.news.length) { round.news.length = 0; paint(); if (round.caught % PIECES === 0 && round.caught) { hud.classList.remove('whole'); void hud.offsetWidth; hud.classList.add('whole'); } }
      if ((wattsT -= dt) <= 0) {
        wattsT = 0.25; $('khTime').style.transform = `scaleX(${(round.left / round.K.secs).toFixed(3)})`; hud.classList.toggle('soon', round.left < 10);
        if (legs) { const w = nextWatts(round); text(w == null ? '' : `<span class="next">Next <strong>${w} W</strong></span>`, 'legs'); } else text(round.t < 7 && presses < 3 ? '<span>Hold to rise, let go to sink</span>' : '', 'hint');
      }
      if (round.over) { phase = 'end'; t = 0; text('<b class="big">Time!</b>', 'count'); over(); } return;
    }
    if (phase === 'end') { round.h += dt * 0.35 * Math.min(1, t); if (t > 1.5) { phase = 'card'; text(''); view.clear(); show(hud, false); result(); } }   // (the kite flies off)
  }
  // after the picture of the ride: the same camera, so nothing lags behind it
  function draw(dt) {
    if (!on || !round || phase === 'card' || state.mode !== 'ride') return; const p = world.rider.root.position, r = world.route, f = state.heading, now = `${innerWidth} ${innerHeight}`; if (topAt !== now) { topAt = now; top = Math.max(60, hud.getBoundingClientRect().bottom + 6); } r.at(state.s, road);
    hand.set(p.x + Math.sin(f) * 0.5, p.y + 1.72, p.z + Math.cos(f) * 0.5); view.draw(round, { cam: camera, route: r, s: state.s, y: road.y, back: Math.hypot(camera.position.x - p.x, camera.position.z - p.z), hand, speed: state.speed, top }, dt);
  }

  // ---- the cards
  const list = (P, m, mine) => { const T = table(P.rounds, m), at = mine ? T.findIndex((r) => r.t === mine.t) : -1, rows = T.slice(0, 5).map((r, i) => [r, i]); if (at > 4) rows.push([T[at], at]); return rows.length ? `<ol class="kc-list">${rows.map(([r, i]) => `<li${i === at ? ' class="me"' : ''}><i>${i + 1}</i><span>${esc(r.n || 'No name yet')}</span><b>${n0(r.s)}</b></li>`).join('')}</ol>` : ''; };
  const dared = () => (dare ? `<p class="kc-dare">${KITE}<span><b>${esc(dare.n || 'Somebody')} scored ${n0(dare.s)}.</b> ${dare.m === (devices.driving ? 1 : 0) ? 'The same sky is waiting for you.' : dare.m ? 'That was pedalled: connect your trainer to answer it.' : 'That was played by hand, without a trainer.'}</span></p>` : '');
  function open() {
    const P = readPlay(), m = devices.driving ? 1 : 0, T = table(P.rounds, m, dayNo(Date.now())), K = kind(m), rows = list(P, m);
    card.innerHTML = `<div class="title-card small kc"><div class="kc-top">${KITE}<h2 id="kcT">Chocolate Kite</h2></div>${dared()}
      <ul class="kc-how"><li>${m ? '<b>Pedal harder</b> and your kite rises. <b>Ease off</b> and it sinks. The first seconds find your own pace, so everyone has the same chance.' : `<b>Hold</b> ${HOLD} and your kite rises. <b>Let go</b> and it sinks.`}</li><li><b>Catch the chocolate.</b> Eight squares make a whole bar, and the longer you miss none, the more each one counts.</li><li><b>Keep out of the rain clouds.</b></li></ul>
      <p class="kc-day">One game takes ${m ? `${K.secs / 60} minutes` : `${K.secs} seconds`}. Everyone who plays today flies through the same sky.${T.length ? ` Best today: <b>${esc(T[0].n || 'no name')}, ${n0(T[0].s)}</b>.` : ''}</p>
      <button class="ride-btn" data-k="go"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg><span>Play</span></button>${rows ? `<h3>Best scores, ${m ? 'pedalled' : 'by hand'}</h3>${rows}` : ''}
      <div class="kc-foot"><button class="ghost-btn" data-k="shut">Back</button>${P.rounds.length ? '<button class="kc-clear" data-k="clear">Clear the scores</button>' : ''}</div></div>`;
    card.classList.remove('hidden'); opened(shut); card.querySelector('[data-k="go"]').focus({ preventScroll: true });
  }
  function shut() { close(); }
  function result() {
    const r = played, P = readPlay(), name = P.who, ahead = r.fits ? Math.abs(r.s - dare.s) : 0, head = r.beat ? `You beat ${esc(dare.n || 'the challenge')}!` : r.top && !r.first ? 'New best score!' : ['Good try!', 'Well flown!', 'Great flying!', 'Brilliant!'][r.p];
    card.innerHTML = `<div class="title-card small kc"><div class="fin-kicker" id="kcT">${head}</div><div class="fin-time">${n0(r.s)}</div><div class="kc-stars" aria-label="${r.p} of 3 stars">${[0, 1, 2].map((i) => `<i class="${i < r.p ? 'on' : ''}" style="--d:${i}">${STAR}</i>`).join('')}</div>
      <p class="kc-say"><b>${n0(r.q)}</b> squares, <b>${Math.floor(r.q / PIECES)}</b> whole bars, <b>${n0(r.r)}</b> in a row${r.m && r.w ? `<br>${kind(1).secs / 60} minutes at <b>${n0(r.w)} W</b> on average` : ''}</p>${r.fits ? `<p class="kc-dare">${KITE}<span>${r.beat ? `<b>${n0(ahead)} points more</b> than ${esc(dare.n || 'the challenge')}. Send it back!` : `<b>${esc(dare.n || 'The challenge')} is ${n0(ahead)} points ahead.</b> Once more?`}</span></p>` : ''}
      <label class="kc-name">Who was it? <input id="kcName" maxlength="16" autocomplete="off" autocapitalize="words" spellcheck="false" placeholder="Name for the list" value="${esc(name)}"></label><div id="kcList">${list(P, r.m, r)}</div>
      <button class="ride-btn" data-k="again"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.400-5.700M4 4v5h5"/></svg><span>Play again</span></button>${address() ? '<button class="ghost-btn" data-k="dare">Challenge somebody</button>' : ''}<div class="kc-foot"><button class="ghost-btn" data-k="on">Ride on</button><button class="ghost-btn" data-k="leave">End the ride</button></div></div>`;
    const f = $('kcName'); f.addEventListener('input', () => { $('kcList').innerHTML = list(nameRound(r.t, f.value), r.m, r); }); f.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') f.blur(); });
    card.classList.remove('hidden'); opened(rideOn); card.querySelector('[data-k="again"]').focus({ preventScroll: true });
  }
  // a link with the sky and the score, for the phone's own share menu; without one it is copied
  function address() { try { const a = window.top.location; return /^https?:$/.test(a.protocol) ? a.origin + a.pathname.replace(/[^/]*$/, '') : null; } catch (e) { return null; } }
  async function challenge(b) {
    const P = readPlay(), r = P.rounds.find((x) => x.t === played.t) || played, url = `${address()}?kite=${challengeText(r)}`, words = `I scored ${n0(r.s)} points in Chocolate Kite. Can you beat me?`, said = (w) => { b.textContent = w; setTimeout(() => { if (b.isConnected) b.textContent = 'Challenge somebody'; }, 4000); };
    if (navigator.share) { try { await navigator.share({ title: 'Chocolate Kite', text: words, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(`${words} ${url}`); said('Copied: now paste it in a message'); } catch (e) { said('Could not copy the link here'); }
  }
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k;
    if (k === 'shut') shut(); if (k === 'on') rideOn(); if (k === 'again') again(); if (k === 'dare') challenge(b); if (k === 'leave') { stop(); ui.leave(); }
    if (k === 'go') { close(); if (state.mode === 'paused') { ui.resume(); begin(); } else if (ui.go()) begin(); }
    if (k === 'clear' && await ask({ title: 'Clear the scores?', text: 'The scores and names of Chocolate Kite, and the badges for it, are deleted from this device. Your rides stay.', yes: 'Clear them', bad: true })) { const P = readPlay(); P.rounds = []; P.old = { rounds: 0, squares: 0 }; writePlay(P); if (!card.classList.contains('hidden')) open(); }
  });
  card.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); if (phase === 'card') rideOn(); else shut(); } else if (e.key !== 'Tab') e.stopPropagation(); });
  return { open, stop, update, draw, dare, get on() { return on; }, get isOpen() { return !card.classList.contains('hidden'); }, get phase() { return phase; }, get round() { return round; }, view, set hold(y) { hold = y; } };
}
