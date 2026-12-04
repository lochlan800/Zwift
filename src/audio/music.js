// Subtle background music for Horbury Ride: an original, endlessly varying chill-electronic loop, synthesised live
// (no audio files). Warm pad chords, a soft bass, a plucked arpeggio through a dotted-eighth echo, and a gentle kick.
// Sections rotate (intro, groove, breakdown) and the chord progression changes every cycle so it never feels looped.
// A look-ahead scheduler queues notes ~0.3 s ahead on the AudioContext clock, driven from the game's update().
const BPM = 102;
const BEAT = 60 / BPM, STEP = BEAT / 4;          // 16th-note grid
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const rand = (a, b) => a + (b - a) * Math.random();
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

// chord progressions (MIDI notes, around middle C), each chord lasts two bars
const PROGS = [
  [[53, 57, 60, 64], [55, 59, 62, 64], [52, 55, 59, 62], [57, 60, 64, 67]],   // Fmaj7  G6    Em7    Am7
  [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 62], [55, 59, 62, 67]],   // Am7    Fmaj7 Cadd9  G
  [[50, 53, 57, 64], [55, 60, 62, 65], [48, 52, 55, 59], [57, 60, 64, 67]],   // Dm9    G7sus Cmaj7  Am7
  [[48, 52, 55, 59], [57, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65]],   // Cmaj7  Am7   Fmaj7  G7
];
const ARP_PATTERNS = [
  [0, -1, 1, -1, 2, -1, 3, 2, -1, 1, -1, 2, 3, -1, 2, -1],
  [0, 2, -1, 3, -1, 2, 1, -1, 0, -1, 2, 3, -1, 4, -1, 2],
  [3, -1, 2, -1, 1, -1, 2, -1, 3, -1, 4, -1, 2, -1, 1, -1],
];

export function createMusic(ctx, dest) {
  const out = ctx.createGain(); out.gain.value = 0; out.connect(dest);
  const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 6500; tone.Q.value = 0.3;
  tone.connect(out);

  // small generated hall reverb shared by pad and arp
  const verb = ctx.createConvolver();
  { const len = Math.floor(ctx.sampleRate * 2.6), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
    verb.buffer = ir; }
  const verbOut = ctx.createGain(); verbOut.gain.value = 0.35; verb.connect(verbOut).connect(tone);

  // dotted-eighth echo for the arpeggio
  const echo = ctx.createDelay(1.5); echo.delayTime.value = STEP * 3;
  const fb = ctx.createGain(); fb.gain.value = 0.32;
  const echoTone = ctx.createBiquadFilter(); echoTone.type = 'lowpass'; echoTone.frequency.value = 2600;
  echo.connect(echoTone).connect(fb).connect(echo);
  const echoOut = ctx.createGain(); echoOut.gain.value = 0.4; echoTone.connect(echoOut).connect(tone);

  const padBus = ctx.createGain(); padBus.gain.value = 1;
  const padLp = ctx.createBiquadFilter(); padLp.type = 'lowpass'; padLp.frequency.value = 900; padLp.Q.value = 0.5;
  padBus.connect(padLp); padLp.connect(tone); padLp.connect(verb);
  const arpBus = ctx.createGain(); arpBus.gain.value = 1;
  arpBus.connect(tone); arpBus.connect(echo); arpBus.connect(verb);
  const lowBus = ctx.createGain(); lowBus.gain.value = 1; lowBus.connect(tone);

  const track = (n, tEnd) => { n.stop(tEnd); };

  function pad(notes, t, dur) {
    for (const m of notes) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.022, t + 1.6);
      g.gain.setValueAtTime(0.022, t + dur - 0.4);
      g.gain.linearRampToValueAtTime(0.0001, t + dur + 1.8);
      g.connect(padBus);
      for (const det of [-7, 6]) {
        const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = det;
        o.connect(g); o.start(t); track(o, t + dur + 2);
      }
    }
  }
  function bass(m, t, dur, v) {
    const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sine'; o2.type = 'triangle'; o.frequency.value = o2.frequency.value = mtof(m);
    lp.type = 'lowpass'; lp.frequency.value = 320;
    const o2g = ctx.createGain(); o2g.gain.value = 0.35;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16 * v, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.06 * v, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); o2.connect(o2g).connect(g); g.connect(lp).connect(lowBus);
    o.start(t); o2.start(t); track(o, t + dur + 0.05); track(o2, t + dur + 0.05);
  }
  function pluck(m, t, v) {
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'triangle'; o.frequency.value = mtof(m);
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(3200, t); lp.frequency.exponentialRampToValueAtTime(700, t + 0.25);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 * v, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    o.connect(lp).connect(g).connect(arpBus); o.start(t); track(o, t + 0.5);
  }
  function kick(t, v) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.32 * v, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    o.connect(g).connect(lowBus); o.start(t); track(o, t + 0.35);
  }
  // a soft "tick" percussion made from a short high sine blip (no noise, so it never sounds hissy)
  function tick(t, v) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(5200, t); o.frequency.exponentialRampToValueAtTime(3100, t + 0.03);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.012 * v, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g).connect(tone); o.start(t); track(o, t + 0.06);
  }

  // song state
  let prog = pick(PROGS), arpPat = pick(ARP_PATTERNS);
  let cycle = 0, step = 0, nextT = 0, enabled = true, started = false;
  const STEPS_PER_CHORD = 32, STEPS_PER_CYCLE = STEPS_PER_CHORD * 4;
  // section by cycle: 0 intro (pad + bass), then grooves, a breakdown every 4th cycle
  const section = () => (cycle === 0 ? 'intro' : cycle % 4 === 3 ? 'break' : 'groove');

  function scheduleStep(t) {
    const inCycle = step % STEPS_PER_CYCLE, ci = Math.floor(inCycle / STEPS_PER_CHORD), s = inCycle % STEPS_PER_CHORD;
    const chord = prog[ci], sec = section(), s16 = s % 16;
    if (s === 0) pad(chord, t, STEPS_PER_CHORD * STEP);
    // bass: root an octave or two down, on beat 1 and the "and" of 2, plus a pickup sometimes
    const root = chord[0] - 24 + (chord[0] < 52 ? 12 : 0);
    if (sec !== 'break' && (s16 === 0 || s16 === 6 || (s16 === 12 && Math.random() < 0.4))) bass(root, t, s16 === 0 ? BEAT * 1.4 : BEAT * 0.9, sec === 'intro' ? 0.7 : 1);
    if (sec === 'groove') {
      if (s16 % 4 === 0) kick(t, s16 === 0 ? 1 : 0.8);
      if (s16 % 4 === 2) tick(t, 1);
      else if (s16 % 2 === 1 && Math.random() < 0.25) tick(t, 0.5);
    }
    if (sec !== 'intro') {
      const k = arpPat[s16];
      if (k >= 0) {
        const tones = chord.concat(chord.map((n) => n + 12));
        pluck(tones[Math.min(tones.length - 1, k + 2)] + 12, t, sec === 'break' ? 0.8 : rand(0.75, 1));
      }
    }
    step++;
    if (step % STEPS_PER_CYCLE === 0) {          // new cycle: vary the progression and arpeggio
      cycle++;
      if (Math.random() < 0.6) prog = pick(PROGS);
      if (Math.random() < 0.5) arpPat = pick(ARP_PATTERNS);
    }
  }

  return {
    // speed (m/s) gently opens the filter so the music lifts a little when riding hard
    update(dt, inp) {
      const now = ctx.currentTime;
      if (!started) { started = true; nextT = now + 0.15; }
      if (nextT < now - 0.2) nextT = now + 0.05;       // after a pause/suspend, resync rather than burst-catching up
      out.gain.setTargetAtTime(enabled ? 0.7 : 0, now, enabled ? 1.2 : 0.4);
      const sp = inp ? Math.max(0, inp.speed || 0) : 0;
      padLp.frequency.setTargetAtTime(750 + Math.min(1, sp / 12) * 650, now, 2);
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
