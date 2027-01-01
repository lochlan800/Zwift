// The sounds of a made-up world, all of them made on the spot: insects in the trees, bells, the burners of balloons, running water, bees. Everything is soft and lies
// under the wind and the wheels. A world's `build` may give back sound(kit, ear) => step(dt); the level keeps `ear` up to date: { x, z, s (metres of the ride), on }.
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

export function soundKit(ctx, master) {
  const out = ctx.createGain(); out.gain.value = 1; out.connect(master); const sr = ctx.sampleRate, far = ctx.createDelay(1.5), back = ctx.createGain(), wet = ctx.createGain(), soft = ctx.createBiquadFilter(); far.delayTime.value = 0.37; back.gain.value = 0.42; wet.gain.value = 0.5; soft.type = 'lowpass'; soft.frequency.value = 1500; far.connect(soft).connect(back).connect(far); soft.connect(wet).connect(out);
  const buffer = (secs, fill) => { const b = ctx.createBuffer(1, Math.floor(secs * sr), sr); fill(b.getChannelData(0)); return b; }, white = buffer(2.5, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const n = 2400; for (let i = 0; i < n; i++) { const t = i / n; d[i] = d[i] * t + d[d.length - n + i] * (1 - t); } });
  const filter = (type, f, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }, pan = (v) => { const p = ctx.createStereoPanner(); p.pan.value = v; return p; }, loop = (buf, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
  const glide = (param, v, secs = 0.25) => { if (Math.abs(param.aim - v) < 1e-5) return; param.aim = v; param.setTargetAtTime(v, ctx.currentTime, secs); };
  return {
    ctx, out,
    /** a bed of noise (water, fire, leaves): set(how loud 0..1) */
    bed({ type = 'bandpass', f = 1500, q = 0.5, vol = 0.02, at = 0, lfo = 0, deep = 0.22 }) { const g = ctx.createGain(); g.gain.value = 0; g.gain.aim = 0; loop(white, 0.8 + 0.4 * Math.random()).connect(filter(type, f, q)).connect(g).connect(pan(at)).connect(out); if (lfo) { const o = ctx.createOscillator(), a = ctx.createGain(); o.frequency.value = lfo; a.gain.value = vol * deep; o.connect(a); const gate = ctx.createGain(); gate.gain.value = 0; gate.gain.aim = 0; a.connect(gate).connect(g.gain); o.start(); return { set(v, secs) { glide(g.gain, vol * clamp(v), secs); glide(gate.gain, clamp(v), secs); } }; } return { set(v, secs) { glide(g.gain, vol * clamp(v), secs); } }; },
    /** cicadas in the trees on one side of the road: a dry, quick rhythm that swells and dies down */
    cicadas({ at = 0, tempo = 6.1, f = 5600, vol = 0.042 }) {
      const N = 24, b = buffer(N / tempo, (d) => { for (let i = 0; i < d.length; i++) { const t = i / sr, u = (t * tempo) % 1, env = u < 0.58 ? Math.pow(Math.sin(Math.PI * u / 0.58), 0.7) : 0, tick = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(t * 6.2832 * 172)), 2); d[i] = (Math.random() * 2 - 1) * env * tick * (0.72 + 0.28 * Math.sin(Math.PI * t * tempo / N)); } }), g = ctx.createGain(); g.gain.value = 0; g.gain.aim = 0; loop(b, 1).connect(filter('bandpass', f, 2.2)).connect(filter('lowpass', 7600)).connect(g).connect(pan(at)).connect(out); return { set(v, secs) { glide(g.gain, vol * clamp(v), secs); } };
    },
    /** one stroke of a bell. f: its hum an octave up; near 0..1 */
    bell(f, { vol = 0.05, at = 0, near = 1, when = 0, slow = 1 } = {}) {
      if (ctx.state !== 'running' && !ctx.startRendering) return; const t = ctx.currentTime + 0.02 + when, p = pan(at), lp = filter('lowpass', 900 + 4200 * near); lp.connect(p); p.connect(out); p.connect(far);
      for (const [m, a, l] of [[0.5, 0.42, 6.5], [1, 0.60, 4.6], [1.19, 0.36, 3.6], [1.5, 0.20, 2.8], [2, 0.32, 2.4], [2.52, 0.12, 1.5], [3.01, 0.12, 1.2], [4.16, 0.06, 0.7]]) { const o = ctx.createOscillator(), g = ctx.createGain(), L = l * slow; o.frequency.value = f * m * (1 + (Math.random() - 0.5) * 0.0014); o.connect(g).connect(lp); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * a, t + 0.005); g.gain.exponentialRampToValueAtTime(vol * a * 0.001, t + L); o.start(t); o.stop(t + L + 0.05); o.onended = () => g.disconnect(); }
      setTimeout(() => { try { p.disconnect(); } catch (e) { /* gone already */ } }, (when + 9 * slow) * 1000);
    },
    /** a voice that glides through a row of notes [[seconds, hertz, how loud 0..1], ...]. soft: above that it gets duller; echo: how much of it comes back from far away; wave: how often a second it trembles */
    voice(line, { vol = 0.03, at = 0, when = 0, type = 'sine', soft = 1600, echo = 0, wave = 0 } = {}) {
      if (ctx.state !== 'running' && !ctx.startRendering) return; const t = ctx.currentTime + 0.02 + when, end = t + line.at(-1)[0], p = pan(at), lp = filter('lowpass', soft), g = ctx.createGain(); g.gain.value = 0; g.connect(lp); lp.connect(p); p.connect(out); if (echo) { const e = ctx.createGain(); e.gain.value = echo; p.connect(e); e.connect(far); }
      for (const [m, a] of type === 'sine' && wave ? [[1, 1], [2, 0.28], [3.01, 0.08]] : [[1, 1]]) { const o = ctx.createOscillator(), v = ctx.createGain(); o.type = type; v.gain.value = a; line.forEach(([x, f], i) => (i ? o.frequency.exponentialRampToValueAtTime(f * m, t + x) : o.frequency.setValueAtTime(f * m, t))); if (wave) { const w = ctx.createOscillator(), d = ctx.createGain(); w.frequency.value = wave; d.gain.value = line[0][1] * m * 0.012; w.connect(d).connect(o.frequency); w.start(t); w.stop(end + 0.05); } o.connect(v).connect(g); o.start(t); o.stop(end + 0.05); }
      line.forEach(([x, , l], i) => (i ? g.gain.linearRampToValueAtTime(vol * l, t + x) : g.gain.setValueAtTime(vol * l, t))); setTimeout(() => { try { p.disconnect(); } catch (e) { /* gone already */ } }, (when + line.at(-1)[0] + 5) * 1000);
    },
    /** one breath of noise: a splash, a door, a gust */
    puff({ f = 700, q = 0.7, vol = 0.04, secs = 0.4, at = 0, when = 0 }) { if (ctx.state !== 'running' && !ctx.startRendering) return; const t = ctx.currentTime + 0.02 + when, s = ctx.createBufferSource(), b = filter('bandpass', f * 1.5, q), g = ctx.createGain(), p = pan(at); s.buffer = white; s.loop = true; b.frequency.setValueAtTime(f * 1.5, t); b.frequency.exponentialRampToValueAtTime(f * 0.6, t + secs); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + secs * 0.12); g.gain.exponentialRampToValueAtTime(vol * 0.002, t + secs); s.connect(b).connect(g).connect(p).connect(out); s.start(t, Math.random() * 2); s.stop(t + secs + 0.02); s.onended = () => p.disconnect(); },
    /** bees about their hives: two low strings that wander */
    bees({ vol = 0.006, at = 0 }) { const g = ctx.createGain(), lp = filter('lowpass', 760, 0.8); g.gain.value = 0; g.gain.aim = 0; for (const f of [196, 203.5, 229]) { const o = ctx.createOscillator(), w = ctx.createOscillator(), a = ctx.createGain(); o.type = 'sawtooth'; o.frequency.value = f; w.frequency.value = 0.6 + Math.random(); a.gain.value = 5; w.connect(a).connect(o.frequency); o.connect(lp); o.start(); w.start(); } lp.connect(g).connect(pan(at)).connect(out); return { set(v, secs) { glide(g.gain, vol * clamp(v), secs); } }; },
  };
}
/** how near something is: 1 beside it, 0 from `reach` metres on */
export const nearBy = (ear, q, reach) => { const t = clamp(1 - Math.hypot(ear.x - q.x, ear.z - q.z) / reach); return t * t; };
