// What the game knows of the sensors: the freshest numbers, what drives the rider, and the hills on their way to the trainer. The same
// for both ways of reaching them: the browser's own Bluetooth (web.js) and that of the laptop and phone app (applink.js).
//
// A sensor as the game sees it: { state, error, name, profile, battery, canControl }, with state one of
//   idle · connecting (just picked) · connected · reconnecting (lost, trying) · looking (searching until it shows up) · error

const HOLDS = new Set(['connected', 'reconnecting', 'looking']);   // it is this rider's trainer, there or not at the moment

export function makeDevices({ trainer, hrm, support, connect, disconnect, grade, now = () => performance.now(), more = {} }) {
  const listeners = new Set(), live = { power: null, cadence: null, speed: null, hr: null, tPower: 0, tCad: 0, tSpeed: 0, tHr: 0 };
  let difficulty = 0.5, lastGrade = null, lastGradeT = 0, solo = false;
  const api = {
    crr: 0.004,                       // rolling resistance sent with each gradient (set per course)
    trainer, hrm, live, support, connect, disconnect, ...more,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    /** something about a sensor changed: tell the page */
    changed() { if (trainer.state === 'connected') solo = false; listeners.forEach((fn) => { try { fn(api); } catch (e) { console.error(e); } }); },
    /** numbers from a sensor */
    take(d) {
      const t = now();
      if (d.power != null && Number.isFinite(d.power)) { live.power = Math.max(0, Math.min(2500, d.power)); live.tPower = t; }
      if (d.cadence != null && Number.isFinite(d.cadence)) { live.cadence = Math.max(0, Math.min(250, d.cadence)); live.tCad = t; }
      if (d.speed != null && Number.isFinite(d.speed)) { live.speed = Math.max(0, Math.min(30, d.speed)); live.tSpeed = t; }
      if (d.hr != null && d.hr > 0 && d.hr < 250) { live.hr = d.hr; live.tHr = t; }
    },
    // the freshest reading of each value, or null when stale (stopped pedalling, sensor asleep)
    get(key, maxAgeMs = 3000) {
      const t = { power: live.tPower, cadence: live.tCad, speed: live.tSpeed, hr: live.tHr }[key];
      return live[key] != null && now() - t < maxAgeMs ? live[key] : null;
    },
    get connected() { return trainer.state === 'connected' || trainer.state === 'reconnecting'; },
    get hrConnected() { return hrm.state === 'connected' || hrm.state === 'reconnecting'; },
    get canControl() { return !!trainer.canControl; },
    /** the rider moves by what the trainer says, also while a lost one is being looked for: then they wait for it */
    get driving() { return HOLDS.has(trainer.state) && !solo; },
    /** ride on without the trainer until it is back */
    rideWithout() { solo = true; api.changed(); },
    // what drives the rider: 'power' (physics from watts), 'speed' (sensor speed), or null
    get source() {
      if (!api.driving) return null;
      if (trainer.profile === 'Speed / cadence sensor') return 'speed';
      if (live.power == null && live.speed != null) return 'speed';
      return 'power';
    },
    get difficulty() { return difficulty; },
    set difficulty(v) { difficulty = Math.max(0, Math.min(1, v)); lastGrade = null; },
    // SIM mode: send the road gradient (scaled by trainer difficulty, like other trainer apps), at most ~1 per second
    updateGrade(slope) {
      if (!trainer.canControl) return;
      const g = Math.round(slope * difficulty * 1000) / 1000, t = now();   // 0.1 % steps
      if (lastGrade !== null && (Math.abs(g - lastGrade) < 0.0015 || t - lastGradeT < 1000) && t - lastGradeT < 10000) return;
      lastGrade = g; lastGradeT = t;
      grade(g, api.crr);              // rolling resistance of the course surface (tarmac / grass)
    },
  };
  return api;
}
