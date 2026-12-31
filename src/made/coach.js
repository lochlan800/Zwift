// What the rider sees and hears of the steering: "Go faster", "Go slower" or "Perfect" in big words at the top of the picture, where the
// heart is now and where it should be, what the road is doing about it, and the same words spoken aloud.
import { NEAR } from './steer.js';

const svg = (d, more = '') => `<svg viewBox="0 0 24 24" aria-hidden="true"${more}><path d="${d}"/></svg>`;
export const HEART = 'M12 20.600S2.700 15.200 2.700 8.900C2.700 6 4.900 3.900 7.500 3.900c1.900 0 3.600 1.100 4.500 2.800.9-1.700 2.600-2.800 4.500-2.800 2.600 0 4.800 2.100 4.800 5 0 6.300-9.300 11.700-9.300 11.700z';
const UP = 'M12 20V5M5.500 11.500 12 5l6.500 6.500', DOWN = 'M12 4v15M5.500 12.500 12 19l6.500-6.500', TICK = 'M5 12.800 9.800 17.500 19.500 7';
const SAYS = 'M4 5.500h16v11H11l-4.500 3.800v-3.800H4z';
// what stands there, its sign, and what is said (null: nothing)
const WORDS = {
  wait: ['Ready', HEART, null], warm: ['Warm up', UP, 'Warm up gently.'], faster: ['Go faster', UP, 'Go faster.'], slower: ['Go slower', DOWN, 'Go slower.'], perfect: ['Perfect', TICK, 'Perfect.'],
  lost: ['No heartbeat', HEART, 'I can\u2019t hear your heart. Check your strap or watch.'],
};
const WIDE = 30;                                           // the scale goes from this many beats too slow to as many too fast
const AGAIN = { faster: 28, slower: 24, perfect: 150, lost: 45 };   // said again after so many seconds, as long as it stays true
const KEY = 'hb.voice';

/** speaks in the browser's own voice, a British one where there is one. Nothing of it needs the internet when the device brings its voices */
export function createVoice({ silent = () => false } = {}) {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : null; let on = true, voice = null; try { on = localStorage.getItem(KEY) !== '0'; } catch (e) { /* ignore */ }
  const choose = () => { try { const all = synth.getVoices(), en = all.filter((v) => /^en[-_]GB/i.test(v.lang)); voice = en.find((v) => v.localService) || en[0] || all.find((v) => /^en/i.test(v.lang) && v.localService) || null; } catch (e) { /* ignore */ } };
  if (synth) { choose(); try { synth.addEventListener('voiceschanged', choose); } catch (e) { /* old browser */ } }
  return {
    get can() { return !!synth && typeof SpeechSynthesisUtterance !== 'undefined'; }, get on() { return on; }, last: '',
    set on(v) { on = !!v; try { localStorage.setItem(KEY, on ? '1' : '0'); } catch (e) { /* ignore */ } if (!on) this.quiet(); },
    say(text) { if (!on || silent() || !text) return; this.last = text; if (!this.can) return; try { synth.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-GB'; if (voice) u.voice = voice; u.rate = 1; synth.speak(u); } catch (e) { /* no voice on this device: the words are there to be read */ } },
    quiet() { if (synth) try { synth.cancel(); } catch (e) { /* ignore */ } },
  };
}

export function createCoach({ root, voice }) {
  const box = document.createElement('div'); box.className = 'hb hidden'; box.id = 'hbBox'; box.dataset.word = 'wait';
  box.innerHTML = `<div class="hb-now">${svg(HEART, ' class="hb-heart"')}<div><b>–</b><span>now</span></div></div>
    <div class="hb-say"><div class="hb-word"><i></i><b></b></div><span class="hb-why"></span></div>
    <div class="hb-goal"><b>–</b><span>keep</span></div>
    <div class="hb-bar"><i class="hb-ok"></i><i class="hb-dot"></i></div>`;
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'icon-btn turn-btn voice-btn hidden'; btn.id = 'voiceBtn'; btn.innerHTML = `${svg(SAYS)}<span>Voice</span>`; root.append(box, btn);
  const q = (s) => box.querySelector(s), el = { now: q('.hb-now b'), under: q('.hb-now span'), heart: q('.hb-heart'), sign: q('.hb-word i'), word: q('.hb-word b'), why: q('.hb-why'), goal: q('.hb-goal b'), ok: q('.hb-ok'), dot: q('.hb-dot') }, had = {};
  const put = (k, v) => { if (had[k] !== v) { had[k] = v; el[k].textContent = v; } };
  const paint = () => { btn.setAttribute('aria-pressed', String(voice.on)); btn.setAttribute('aria-label', voice.on ? 'Voice on: turn it off' : 'Voice off: turn it on'); btn.classList.toggle('off', !voice.on); }; paint();
  btn.addEventListener('click', () => { voice.on = !voice.on; paint(); if (voice.on) voice.say(WORDS[word][2] || 'Voice on.'); btn.blur(); });
  let word = null, since = 0, beat = 0, acc = 1, pretend = false;
  return {
    box, get word() { return word; }, paint,
    /** the ride begins (or, with null, is over). made: the heart is only pretended */
    show(steer, made = false) {
      box.classList.toggle('hidden', !steer); btn.classList.toggle('hidden', !steer || !voice.can); word = null; since = 0; acc = 1; pretend = made; paint(); if (!steer) { voice.quiet(); return; }
      put('goal', String(steer.target)); el.ok.style.left = `${50 - NEAR / WIDE * 50}%`; el.ok.style.width = `${NEAR / WIDE * 100}%`; put('under', made ? 'pretend' : 'now'); this.update(0, steer);
    },
    /** once a frame while riding */
    update(dt, steer) {
      since += dt; acc += dt; const hr = steer.now;
      if (steer.word !== word) { const first = word == null; word = steer.word; const [text, sign, say] = WORDS[word]; box.dataset.word = word; put('word', text); el.sign.innerHTML = svg(sign); since = 0; if (say && !(first && word === 'wait')) voice.say(say); }
      // said again while it stays true, but not to somebody who is on the way already
      else if (AGAIN[word] && since > AGAIN[word]) { const t = steer.trend; if (!((word === 'faster' && t > 0.08) || (word === 'slower' && t < -0.08))) { voice.say(word === 'perfect' ? 'Perfect. Keep going.' : WORDS[word][2]); since = 0; } }
      if (hr) { beat = (beat + dt * hr / 60) % 1; const k = beat < 0.16 ? beat / 0.16 : beat < 0.42 ? 1 - (beat - 0.16) / 0.26 : 0, s = steer.lost ? '' : `scale(${(1 + 0.20 * k).toFixed(2)})`; if (had.s !== s) { had.s = s; el.heart.style.transform = s; } }
      if (acc < 0.25) return; acc = 0;
      put('now', hr && !steer.lost ? String(Math.round(hr)) : '–'); put('why', word === 'wait' ? (hr ? 'Start pedalling' : pretend ? '' : 'Waiting for your first heartbeat') : steer.why);
      const x = hr && !steer.lost ? Math.max(-WIDE, Math.min(WIDE, hr - steer.target)) / WIDE * 50 + 50 : null, p = x == null ? '' : `${x.toFixed(1)}%`; if (had.x !== p) { had.x = p; el.dot.style.left = p || '50%'; el.dot.style.opacity = p ? '' : '0'; }
    },
  };
}

/** The strip at the bottom of the picture: the road behind the rider and the one that is being made in front of them */
const BACK = 320, AHEAD = 640;
export class Strip {
  constructor(canvas, name, hills) { this.hills = hills; this.c = canvas; this.g = canvas.getContext('2d'); this.acc = 1; name.textContent = 'The road is being made'; }
  resize() { const c = this.c, k = this.k = Math.min(2, window.devicePixelRatio || 1); c.width = Math.round(Math.max(10, c.clientWidth) * k); c.height = Math.round(Math.max(10, c.clientHeight) * k); this.acc = 1; }
  draw(dt) {
    if ((this.acc += dt) < 0.15) return; this.acc = 0; const { g, c, k } = this, hills = this.hills(), W = c.width, H = c.height, d = hills.d, from = Math.max(-BACK, -d), n = 120, y0 = hills.height(d), at = (x) => hills.height(d + x) - y0, X = (x) => (x + BACK) / (BACK + AHEAD) * W;
    let lo = 0, hi = 0; for (let i = 0; i <= 60; i++) { const y = at(-BACK + (BACK + AHEAD) * i / 60 < from ? from : -BACK + (BACK + AHEAD) * i / 60); if (y < lo) lo = y; if (y > hi) hi = y; }
    // (the scale: never less than 26 metres high, so that a small wave does not look like a mountain; it changes gently)
    const mid = (lo + hi) / 2, span = Math.max(26, (hi - lo) * 1.15); this.mid = this.mid == null ? mid : this.mid + (mid - this.mid) * 0.12; this.span = this.span == null ? span : this.span + (span - this.span) * 0.12;
    const up = 17 * k, Y = (y) => up + (H - up - 7 * k) * (0.5 - (y - this.mid) / this.span), line = (a, b) => { for (let i = 0; i <= n; i++) { const x = a + (b - a) * i / n; i ? g.lineTo(X(x), Y(at(x))) : g.moveTo(X(x), Y(at(x))); } };
    g.clearRect(0, 0, W, H); const fill = (a, b, col) => { g.beginPath(); line(a, b); g.lineTo(X(b), H); g.lineTo(X(a), H); g.closePath(); g.fillStyle = col; g.fill(); };
    fill(from, 0, 'rgba(255, 158, 61, 0.55)'); fill(0, AHEAD, 'rgba(255, 190, 90, 0.20)');
    g.lineWidth = 2 * k; g.lineJoin = g.lineCap = 'round'; g.strokeStyle = 'rgba(255, 220, 160, 0.95)'; g.beginPath(); line(from, 0); g.stroke(); g.setLineDash([7 * k, 6 * k]); g.beginPath(); line(0, AHEAD); g.stroke(); g.setLineDash([]);
    g.beginPath(); g.arc(X(0), Y(0), 5 * k, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#ff8f2e'; g.stroke();
    const s = hills.slope(d + 60) * 100; g.fillStyle = 'rgba(220, 230, 245, 0.85)'; g.font = `${10 * k}px system-ui, sans-serif`; g.textAlign = 'right'; g.fillText(`${Math.abs(s) < 0.5 ? 'level' : s > 0 ? `${s.toFixed(0)}% up` : `${(-s).toFixed(0)}% down`} ahead`, W - 10 * k, 14 * k);
  }
}
