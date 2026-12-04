// Procedural crowd layer for the climb spectators: cheering (formant-filtered noise swells), hand claps and the odd
// cowbell. Built entirely from synthesised noise / oscillators (no files). Level 0..1 comes from climbfest.js
// (distance to the nearest spectators, louder near summits). Plugs into audio.js through addLayer().
export function createCrowdLayer(ctx, dest, handle) {
  const sr = ctx.sampleRate;
  const out = ctx.createGain(); out.gain.value = 0; out.connect(dest);
  const noise = ctx.createBuffer(1, sr * 2, sr); { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  // cheering: three formant bands on a looped noise bed, each with its own random swell
  const bands = [[560, 2.2, 0.8], [1050, 2.6, 0.5], [2100, 2.4, 0.12]].map(([f, q, g]) => {
    const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true; src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
    const gn = ctx.createGain(); gn.gain.value = 0;
    src.connect(bp).connect(gn).connect(out); src.start(0, Math.random());
    return { bp, gn, f, g };
  });
  // clap buffers: a few clustered, quickly decaying noise ticks
  const claps = [0, 1, 2, 3].map(() => {
    const n = Math.floor(sr * 0.09), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
    const ticks = [0, 0.004 + Math.random() * 0.006, 0.011 + Math.random() * 0.01];
    for (let i = 0; i < n; i++) { const t = i / sr; let e = 0; for (const k of ticks) if (t >= k) e += Math.exp(-(t - k) * 140); d[i] = (Math.random() * 2 - 1) * e * 0.5; }
    return b;
  });
  const clapBp = ctx.createBiquadFilter(); clapBp.type = 'bandpass'; clapBp.frequency.value = 1900; clapBp.Q.value = 0.8; clapBp.connect(out);
  let level = 0, swellT = 0, clapAcc = 0, bellAcc = 0;
  function clap(g) {
    const s = ctx.createBufferSource(); s.buffer = claps[(Math.random() * claps.length) | 0]; s.playbackRate.value = 0.85 + Math.random() * 0.4;
    const gn = ctx.createGain(); gn.gain.value = g;
    let node = gn; if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.random() * 1.6 - 0.8; gn.connect(p); node = p; }
    s.connect(gn); node.connect(clapBp); s.start();
  }
  function bell(g) {
    const t = ctx.currentTime, gn = ctx.createGain(), bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1150 + Math.random() * 250; bp.Q.value = 2.2;
    gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(g, t + 0.003); gn.gain.exponentialRampToValueAtTime(0.0008, t + 0.16 + Math.random() * 0.06);
    const base = 540 + Math.random() * 90;
    for (const m of [1, 1.504]) { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = base * m; o.connect(bp); o.start(t); o.stop(t + 0.3); }
    bp.connect(gn).connect(out);
  }
  return {
    update(dt) {
      level += (Math.min(1, Math.max(0, handle.level)) - level) * Math.min(1, dt * 2.5);
      const t = ctx.currentTime;
      out.gain.setTargetAtTime(level * 0.65, t, 0.15);
      if (level < 0.015) { for (const b of bands) b.gn.gain.setTargetAtTime(0, t, 0.2); return; }
      swellT -= dt;
      if (swellT <= 0) {            // new random swell every ~0.2-0.5 s: crowd murmur rising into whoops
        swellT = 0.2 + Math.random() * 0.3;
        const sw = 0.35 + 0.65 * Math.pow(Math.random(), 0.7);
        for (const b of bands) { b.gn.gain.setTargetAtTime(b.g * sw * (0.15 + 0.5 * level), t, 0.1); b.bp.frequency.setTargetAtTime(b.f * (0.85 + 0.45 * Math.random() + 0.15 * level), t, 0.12); }
      }
      clapAcc += dt * (2 + 16 * level * level);
      while (clapAcc >= 1) { clapAcc -= Math.random() * 1.6; clap(0.25 + 0.5 * level * Math.random()); if (clapAcc < 0) clapAcc = 0; }
      bellAcc += dt * (0.2 + 1.6 * level * level * level);
      if (bellAcc >= 1) { bellAcc = 0; bell(0.1 + 0.12 * level); }
    },
  };
}
