// Background music for Horbury Ride: original, upbeat, feel-good electronic (light house / indie-dance), synthesised
// live with no audio files. Four-on-the-floor kick, offbeat bass, side-chain "pumping" chords, a bright plucked hook
// with echo, soft claps and hats. It sits well behind the game sound (low level, gentle top-end roll-off).
// Sections rotate (intro, groove, lift, breakdown) and chords/hooks change between cycles so it never feels looped.
// A look-ahead scheduler queues notes ~0.3 s ahead on the AudioContext clock, driven from the game's update().
const BPM = 122;
const BEAT = 60 / BPM, STEP = BEAT / 4;          // 16th-note grid
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rand = (a, b) => a + (b - a) * Math.random();
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const LEVEL = 0.3;                                // overall music level (kept low: background, not foreground)

// uplifting major-key progressions (MIDI, voiced around middle C), one chord per bar
const PROGS = [
  [[60, 64, 67, 71], [55, 59, 62, 67], [57, 60, 64, 69], [53, 57, 60, 65]],   // Cmaj7 G   Am  F
  [[53, 57, 60, 64], [60, 64, 67, 72], [55, 59, 62, 67], [57, 60, 64, 67]],   // Fmaj7 C   G   Am7
  [[57, 60, 64, 67], [53, 57, 60, 65], [60, 64, 67, 72], [55, 59, 62, 66]],   // Am7   F   C   G(#11)
  [[62, 65, 69, 72], [55, 59, 62, 67], [60, 64, 67, 71], [57, 60, 64, 67]],   // Dm7   G   Cmaj7 Am7
];
// hook rhythms over two bars: [16th step, chord-tone index, octave]
const HOOKS = [
  [[0, 3, 1], [3, 2, 1], [6, 3, 1], [10, 1, 1], [12, 2, 1], [16, 3, 1], [19, 2, 1], [22, 0, 1], [26, 1, 1]],
  [[0, 2, 1], [2, 3, 1], [4, 2, 1], [7, 1, 1], [10, 2, 1], [16, 0, 2], [18, 3, 1], [20, 2, 1], [24, 1, 1], [28, 2, 1]],
  [[0, 0, 2], [3, 3, 1], [6, 2, 1], [8, 3, 1], [11, 0, 2], [14, 3, 1], [22, 2, 1], [24, 1, 1], [27, 2, 1]],
];

export function createMusic(ctx, dest) {
  const out = ctx.createGain(); out.gain.value = 0; out.connect(dest);
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 5200; tone.Q.value = 0.3;
  const lowCut = ctx.createBiquadFilter(); lowCut.type = 'highpass'; lowCut.frequency.value = 45;
  tone.connect(lowCut).connect(out);

  // small generated room reverb
  const verb = ctx.createConvolver();
  { const len = Math.floor(ctx.sampleRate * 1.8), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4); }
    verb.buffer = ir; }
  const verbOut = ctx.createGain(); verbOut.gain.value = 0.25; verb.connect(verbOut).connect(tone);

  // dotted-eighth echo for the hook
  const echo = ctx.createDelay(1.5); echo.delayTime.value = STEP * 3;
  const fb = ctx.createGain(); fb.gain.value = 0.28;
  const echoTone = ctx.createBiquadFilter(); echoTone.type = 'lowpass'; echoTone.frequency.value = 3000;
  echo.connect(echoTone).connect(fb).connect(echo);
  const echoOut = ctx.createGain(); echoOut.gain.value = 0.35; echoTone.connect(echoOut).connect(tone);

  // chords go through a side-chain pump (ducked on every kick) for that bouncy dance feel
  const pump = ctx.createGain(); pump.gain.value = 1;
  const chordLp = ctx.createBiquadFilter(); chordLp.type = 'lowpass'; chordLp.frequency.value = 1800; chordLp.Q.value = 0.6;
  pump.connect(chordLp); chordLp.connect(tone); chordLp.connect(verb);
  const hookBus = ctx.createGain(); hookBus.connect(tone); hookBus.connect(echo); hookBus.connect(verb);
  const lowBus = ctx.createGain(); lowBus.connect(tone);
  const percBus = ctx.createGain(); percBus.connect(tone);

  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.3), ctx.sampleRate);
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  // short stabby chord (offbeat "piano-house" style), two slightly detuned square/triangle layers
  function stab(notes, t, dur, v) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.03 * v, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.012 * v, t + dur * 0.5); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(pump);
    for (const m of notes) for (const [type, det] of [['triangle', -5], ['square', 5]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = mtof(m); o.detune.value = det;
      if (type === 'square') { const sg = ctx.createGain(); sg.gain.value = 0.25; o.connect(sg).connect(g); } else o.connect(g);
      o.start(t); o.stop(t + dur + 0.05);
    }
  }
  // soft sustained pad under everything (quiet), pumped
  function pad(notes, t, dur, v) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.012 * v, t + 0.5);
    g.gain.setValueAtTime(0.012 * v, t + dur - 0.2); g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.6);
    g.connect(pump);
    for (const m of notes) for (const det of [-8, 8]) {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
      o.connect(g); o.start(t); o.stop(t + dur + 0.7);
    }
  }
  function bass(m, t, dur, v) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sawtooth'; o2.type = 'sine'; o.frequency.value = mtof(m); o2.frequency.value = mtof(m);
    lp.type = 'lowpass'; lp.Q.value = 2; lp.frequency.setValueAtTime(900, t); lp.frequency.exponentialRampToValueAtTime(260, t + dur);
    const og = ctx.createGain(); og.gain.value = 0.35;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.13 * v, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(og).connect(lp); o2.connect(lp); lp.connect(g).connect(lowBus);
    o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
  }
  function pluck(m, t, v) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'triangle'; o2.type = 'sine'; o.frequency.value = mtof(m); o2.frequency.value = mtof(m + 12);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(4200, t); lp.frequency.exponentialRampToValueAtTime(900, t + 0.2);
    const g2 = ctx.createGain(); g2.gain.value = 0.25;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.045 * v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
    o.connect(lp); o2.connect(g2).connect(lp); lp.connect(g).connect(hookBus);
    o.start(t); o2.start(t); o.stop(t + 0.42); o2.stop(t + 0.42);
  }
  function kick(t, v) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.3 * v, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g).connect(lowBus); o.start(t); o.stop(t + 0.3);
    // duck the chords
    pump.gain.cancelScheduledValues(t);
    pump.gain.setValueAtTime(0.35, t + 0.005);
    pump.gain.linearRampToValueAtTime(1, t + BEAT * 0.7);
  }
  function clap(t, v) {
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 1.1;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 * v, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    s.connect(bp).connect(g); g.connect(percBus); g.connect(verb); s.start(t); s.stop(t + 0.15);
  }
  function hat(t, v) {
    const s = ctx.createBufferSource(), hp = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; hp.type = 'highpass'; hp.frequency.value = 7500;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.014 * v, t + 0.001);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    s.connect(hp).connect(g).connect(percBus); s.start(t, Math.random() * 0.2); s.stop(t + 0.05);
  }

  // song state
  let prog = pick(PROGS), hook = pick(HOOKS);
  let cycle = 0, step = 0, nextT = 0, enabled = true, started = false;
  const STEPS_PER_BAR = 16, STEPS_PER_CYCLE = STEPS_PER_BAR * 8;   // 8 bars = progression twice
  // 0 intro (pad, filtered kick), then groove / lift (with hook), and a breakdown every 4th cycle
  const section = () => (cycle === 0 ? 'intro' : cycle % 4 === 3 ? 'break' : cycle % 2 === 0 ? 'lift' : 'groove');

  function scheduleStep(t) {
    const inCycle = step % STEPS_PER_CYCLE, bar = Math.floor(inCycle / STEPS_PER_BAR), s = inCycle % STEPS_PER_BAR;
    const chord = prog[bar % 4], sec = section();
    const root = chord[0] - 24 - (chord[0] >= 60 ? 12 : 0) + 12;
    if (s === 0) pad(chord, t, STEPS_PER_BAR * STEP, sec === 'break' ? 1.6 : 1);
    if (sec !== 'break') {
      if (s % 4 === 0) kick(t, sec === 'intro' ? 0.6 : 1);
      if (sec !== 'intro') {
        if (s % 4 === 2) bass(root, t, STEP * 1.6, 1);                            // offbeat bass
        if (s === 14 && Math.random() < 0.5) bass(root + 12, t, STEP * 0.9, 0.7);
        if (s === 4 || s === 12) clap(t, 1);
        if (s % 4 === 2) hat(t, 1); else if (s % 2 === 1 && Math.random() < 0.3) hat(t, 0.5);
        if (s === 2 || s === 6 || s === 10 || (s === 13 && Math.random() < 0.5)) stab(chord, t, STEP * 1.5, 1);
      }
    }
    if (sec === 'lift' || sec === 'break' || (sec === 'groove' && bar >= 4)) {
      const hs = (bar % 2) * 16 + s;
      for (const [hstep, idx, oct] of hook) if (hstep === hs) pluck(chord[idx % chord.length] + 12 * oct, t, sec === 'break' ? 0.8 : rand(0.8, 1));
    }
    step++;
    if (step % STEPS_PER_CYCLE === 0) {          // new cycle: vary progression and hook
      cycle++;
      if (Math.random() < 0.5) prog = pick(PROGS);
      if (Math.random() < 0.6) hook = pick(HOOKS);
    }
  }

  return {
    update(dt, inp) {
      const now = ctx.currentTime;
      if (!started) { started = true; nextT = now + 0.15; }
      if (nextT < now - 0.2) nextT = now + 0.05;       // after a pause/suspend, resync rather than burst-catching up
      out.gain.setTargetAtTime(enabled ? LEVEL : 0, now, enabled ? 1.5 : 0.4);
      const sp = inp ? Math.max(0, inp.speed || 0) : 0;
      chordLp.frequency.setTargetAtTime(1300 + Math.min(1, sp / 12) * 900, now, 2);
      if (!enabled) return;
      while (nextT < now + 0.3) { scheduleStep(nextT); nextT += STEP; }
    },
    setEnabled(on) {
      enabled = !!on;
      if (enabled) nextT = ctx.currentTime + 0.1;     // when off, the bus fades out and queued notes end by themselves
    },
    isEnabled: () => enabled,
  };
}
