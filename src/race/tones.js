// The sounds of a level: the lights at the start, the notes a waking world plays while you push, something caught, a place won, the gate. All of them are plucked
// strings made on the spot, with a little echo, out of the five notes of the world's own scale, so that whatever comes together sounds well together.
export function createTones(audio, scale) {
  let ctx = null, out = null, last = 0, k = 3, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  audio?.addLayer((c, master) => {
    ctx = c; out = c.createGain(); out.gain.value = 1; out.connect(master); const d = c.createDelay(1), f = c.createGain(), w = c.createGain(), lp = c.createBiquadFilter(); d.delayTime.value = 0.29; f.gain.value = 0.34; w.gain.value = 0.30; lp.type = 'lowpass'; lp.frequency.value = 2600;
    out.connect(d); d.connect(lp).connect(f).connect(d); lp.connect(w).connect(master); return { update() {} };
  });
  // one string: the tone, its octave, and the short knock of the finger
  function pluck(f, { at = 0, vol = 0.05, len = 1.2, bright = 0.35 } = {}) {
    if (!ctx || ctx.state !== 'running') return; const t = ctx.currentTime + 0.01 + at;
    for (const [m, a, l, type] of [[1, 1, len, 'sine'], [2.002, bright, len * 0.5, 'sine'], [3.01, bright * 0.35, len * 0.22, 'triangle']]) {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f * m; o.connect(g).connect(out); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * a, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + l); o.start(t); o.stop(t + l + 0.05); o.onended = () => g.disconnect();
    }
  }
  const N = scale.length, run = (from, to, step, o) => { const s = Math.sign(to - from) || 1; for (let i = from, q = 0; s > 0 ? i <= to : i >= to; i += s, q++) pluck(scale[Math.max(0, Math.min(N - 1, i))], { ...o, at: (o.at || 0) + q * step }); };
  return {
    /** 3, 2, 1 and 0: go */
    count(n) { if (n) pluck(scale[3], { vol: 0.10, len: 0.5, bright: 0.6 }); else for (const i of [3, 5, 7, 9]) pluck(scale[Math.min(N - 1, i)], { vol: 0.075, len: 1.9 }); },
    /** a few metres more are awake. strong: 0..1, how hard you push */
    wake(strong) { const now = ctx ? ctx.currentTime : 0; if (now - last < 0.11) return; last = now; k += rnd() < 0.5 + 0.25 * (strong - 0.5) ? 1 : -1; if (rnd() < 0.18) k += rnd() < 0.5 ? 2 : -2; if (k > N - 1) k = N - 3; if (k < 1) k = 2; pluck(scale[k], { vol: 0.020 + 0.026 * strong, len: 1.5 }); },
    woken() { run(2, N - 1, 0.085, { vol: 0.055, len: 1.7 }); }, caught() { run(4, N - 1, 0.06, { vol: 0.06, len: 1.1, bright: 0.7 }); }, lost() { run(3, 1, 0.16, { vol: 0.035, len: 0.9, bright: 0.15 }); },
    place(up) { const [a, b] = up ? [5, 7] : [3, 1]; pluck(scale[a], { vol: 0.045, len: 0.8 }); pluck(scale[Math.min(N - 1, b)], { at: 0.12, vol: 0.045, len: 1.0 }); },
    /** the land lies open below you */
    view() { for (const [i, at] of [[0, 0], [2, 0.16], [4, 0.34], [7, 0.55]]) pluck(scale[Math.min(N - 1, i)], { at, vol: 0.034, len: 3.6, bright: 0.18 }); },
    note(i, o) { pluck(scale[Math.max(0, Math.min(N - 1, i))], o); },
    gate(ok) { if (ok) { run(0, N - 1, 0.07, { vol: 0.06, len: 2.4 }); for (const i of [2, 4, 7]) pluck(scale[i], { at: 0.85, vol: 0.06, len: 3.2 }); } else { pluck(scale[2], { vol: 0.05, len: 1.6, bright: 0.12 }); pluck(scale[0], { at: 0.35, vol: 0.05, len: 2.2, bright: 0.12 }); } },
  };
}
/** the notes of a scale from a root over two octaves. steps: semitones within one octave */
export const scaleOf = (root, steps) => [0, 12].flatMap((o) => steps.map((s) => root * 2 ** ((s + o) / 12)));
