// Background music for Horbury Ride: original, upbeat, catchy progressive-house style (126 BPM, D major), synthesised
// live with no audio files. Four-on-the-floor kick, offbeat bass, side-chain "pumping" chords, a bright singing lead
// hook with echo, claps and hats, and intro / build / drop / breakdown sections. It sits well behind the game sound (low level, gentle top-end roll-off).
// Sections rotate (intro, groove, lift, breakdown) and chords/hooks change between cycles so it never feels looped.
// A look-ahead scheduler queues notes ~0.3 s ahead on the AudioContext clock, driven from the game's update().
const BPM = 126;
const BEAT = 60 / BPM, STEP = BEAT / 4;          // 16th-note grid
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rand = (a, b) => a + (b - a) * Math.random();
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const LEVEL = 0.32;                               // overall music level (kept low: background, not foreground)

// D major / B minor, bright progressive-house feel. One chord per bar.
const D = [62, 66, 69, 76], G = [59, 62, 67, 71], Bm = [59, 62, 66, 71], A = [57, 61, 64, 69];
D.root = 38; G.root = 43; Bm.root = 47; A.root = 45;    // bass roots
const PROG_MAIN = [D, G, Bm, A];                  // the "drop" progression the lead hooks are written over
const PROG_BREAK = [Bm, G, D, A];
// original lead hooks over 4 bars: [16th step, MIDI note, length in 16ths]
const HOOKS = [
  [[0, 78, 2], [3, 81, 1], [4, 78, 2], [6, 76, 2], [8, 74, 3], [12, 76, 2], [14, 78, 2],
   [16, 79, 3], [19, 78, 1], [20, 76, 2], [22, 74, 2], [24, 71, 4], [30, 74, 2],
   [32, 78, 2], [35, 81, 1], [36, 83, 3], [39, 81, 1], [40, 78, 2], [42, 76, 2], [44, 74, 2], [46, 76, 2],
   [48, 76, 3], [51, 78, 1], [52, 76, 2], [54, 73, 2], [56, 69, 4], [62, 73, 2]],
  [[0, 81, 1], [2, 81, 1], [4, 78, 2], [7, 81, 2], [10, 83, 2], [12, 81, 4],
   [16, 83, 1], [18, 83, 1], [20, 79, 2], [23, 83, 2], [26, 86, 2], [28, 83, 4],
   [32, 86, 1], [34, 85, 1], [36, 83, 2], [39, 81, 2], [42, 78, 2], [44, 74, 4],
   [48, 76, 2], [51, 78, 2], [54, 76, 2], [56, 73, 6]],
];

export function createMusic(ctx, dest) {
  const out = ctx.createGain(); out.gain.value = 0; out.connect(dest);
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 8000; tone.Q.value = 0.3;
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
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.042 * v, t + 0.008);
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
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.075 * v, t + 0.01);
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
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.17 * v, t + 0.003);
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

  // bright lead: two detuned saws + a square, gentle vibrato, through a soft low-pass, into echo and reverb
  const leadBus = ctx.createGain(); leadBus.gain.value = 0;
  const leadLp = ctx.createBiquadFilter(); leadLp.type = 'lowpass'; leadLp.frequency.value = 3800; leadLp.Q.value = 0.8;
  leadBus.connect(leadLp); leadLp.connect(tone); leadLp.connect(echo); leadLp.connect(verb);
  const vib = ctx.createOscillator(); vib.frequency.value = 5.2; const vibAmt = ctx.createGain(); vibAmt.gain.value = 6;
  vib.connect(vibAmt); vib.start();
  function lead(m, t, len, v) {
    const dur = len * STEP * 0.92, g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 * v, t + 0.012);
    g.gain.setValueAtTime(0.04 * v, t + Math.max(0.03, dur - 0.04)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    g.connect(leadBus);
    for (const [type, det, lv] of [['sawtooth', -9, 0.7], ['sawtooth', 9, 0.7], ['square', 0, 0.35]]) {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = mtof(m); o.detune.value = det;
      vibAmt.connect(o.detune);
      const og = ctx.createGain(); og.gain.value = lv; o.connect(og).connect(g);
      o.start(t); o.stop(t + dur + 0.1);
    }
  }

  // song state. Arrangement repeats: intro, build, drop A, drop B, breakdown, build, drop A, drop B ...
  let cycle = 0, step = 0, nextT = 0, enabled = true, started = false;
  const STEPS_PER_BAR = 16, STEPS_PER_CYCLE = STEPS_PER_BAR * 8;   // 8 bars = progression twice
  const ORDER = ['intro', 'build', 'dropA', 'dropB', 'break', 'build', 'dropA', 'dropB', 'groove'];
  const section = () => (cycle < 2 ? ORDER[cycle] : ORDER[2 + ((cycle - 2) % (ORDER.length - 2))]);

  function scheduleStep(t) {
    const inCycle = step % STEPS_PER_CYCLE, bar = Math.floor(inCycle / STEPS_PER_BAR), s = inCycle % STEPS_PER_BAR;
    const sec = section(), drop = sec === 'dropA' || sec === 'dropB';
    const prog = sec === 'break' ? PROG_BREAK : PROG_MAIN, chord = prog[bar % 4];
    const root = chord.root;
    // chord filter: closed in the intro, opening through the build, wide open in the drops
    if (s === 0) {
      const open = sec === 'intro' ? 700 : sec === 'build' ? 700 + bar * 220 : sec === 'break' ? 1100 : 2300;
      chordLp.frequency.setTargetAtTime(open, t, 0.4);
      pad(chord, t, STEPS_PER_BAR * STEP, sec === 'break' ? 1.8 : sec === 'intro' ? 1.4 : 1);
    }
    const lastBarOfBuild = sec === 'build' && bar === 7;
    if (sec !== 'break') {
      if (s % 4 === 0 && !(lastBarOfBuild && s >= 8)) kick(t, sec === 'intro' ? 0.55 : 1);
      if (sec !== 'intro') {
        if (s % 4 === 2) bass(root, t, STEP * 1.6, sec === 'build' ? 0.7 : 1);
        if (drop && s === 14 && Math.random() < 0.5) bass(root + 12, t, STEP * 0.9, 0.7);
        if (s === 4 || s === 12) clap(t, sec === 'build' ? 0.7 : 1);
        if (s % 4 === 2) hat(t, 1); else if (s % 2 === 1 && Math.random() < 0.3) hat(t, 0.5);
        if (s === 2 || s === 6 || s === 10 || (s === 13 && Math.random() < 0.5)) stab(chord, t, STEP * 1.5, drop ? 1 : 0.7);
      }
      // build-up: claps get faster over the last two bars, ending in a short gap before the drop
      if (sec === 'build' && bar === 6 && s % 2 === 0) clap(t, 0.5 + s / 32);
      if (lastBarOfBuild && s < 12) clap(t, 0.8);
    }
    // the hook: full lead in the drops, a softer plucked version in the breakdown
    const hs = (bar % 4) * 16 + s;
    if (drop || sec === 'groove') {
      const hook = sec === 'dropB' ? HOOKS[1] : HOOKS[0];
      for (const [hstep, m, len] of hook) if (hstep === hs) lead(m, t, len, sec === 'groove' ? 0.7 : 1);
    } else if (sec === 'break' && bar >= 4) {
      for (const [hstep, m] of HOOKS[0]) if (hstep === hs) pluck(m, t, 0.9);
    }
    step++;
    if (step % STEPS_PER_CYCLE === 0) cycle++;
  }

  // the lead fades in only when used, so nothing hangs over the intro
  const leadLevel = () => { const sec = section(); return sec === 'dropA' || sec === 'dropB' || sec === 'groove' ? 1 : 0; };

  return {
    update(dt, inp) {
      const now = ctx.currentTime;
      if (!started) { started = true; nextT = now + 0.15; }
      if (nextT < now - 0.2) nextT = now + 0.05;       // after a pause/suspend, resync rather than burst-catching up
      out.gain.setTargetAtTime(enabled ? LEVEL : 0, now, enabled ? 1.5 : 0.4);
      const sp = inp ? Math.max(0, inp.speed || 0) : 0;
      leadBus.gain.setTargetAtTime(leadLevel() * (0.85 + 0.15 * Math.min(1, sp / 12)), now, 0.3);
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
