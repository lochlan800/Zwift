// Bluetooth (Web Bluetooth) turbo trainers, power meters, speed/cadence sensors and heart-rate straps.
//
// Supported standard GATT profiles (no vendor-specific protocols):
//   - Fitness Machine Service (FTMS, 0x1826): smart trainers (Wahoo KICKR, Tacx Neo/Flux, Elite, Saris, JetBlack,
//     Zwift Hub, Wattbike...). Indoor Bike Data gives power, cadence and speed; the control point lets us set the
//     road gradient so hills get harder ("SIM" mode).
//   - Cycling Power Service (0x1818): power meters and trainers without FTMS. Power (+ cadence from crank data).
//   - Cycling Speed and Cadence (0x1816): a speed sensor on a dumb/wheel-on trainer. Speed (+ cadence).
//   - Heart Rate (0x180D).
// Web Bluetooth needs Chrome/Edge (Windows, macOS, Android, ChromeOS); iOS browsers don't support it.

export const UUID = {
  FTMS: 0x1826, BIKE_DATA: 0x2ad2, FTMS_CP: 0x2ad9, FTMS_FEATURE: 0x2acc, FTMS_STATUS: 0x2ada,
  CPS: 0x1818, CP_MEAS: 0x2a63,
  CSC: 0x1816, CSC_MEAS: 0x2a5b,
  HRS: 0x180d, HR_MEAS: 0x2a37,
  BATTERY: 0x180f, BATTERY_LEVEL: 0x2a19,
};

// ---------------------------------------------------------------- parsers (pure; exported for tests)
// FTMS Indoor Bike Data (0x2AD2). Note bit 0 is inverted: 0 = instantaneous speed IS present.
export function parseIndoorBikeData(dv) {
  let o = 0; const f = dv.getUint16(o, true); o += 2; const r = {};
  if (!(f & 0x0001)) { r.speed = dv.getUint16(o, true) / 100 / 3.6; o += 2; }      // km/h*100 -> m/s
  if (f & 0x0002) o += 2;                                                            // average speed
  if (f & 0x0004) { r.cadence = dv.getUint16(o, true) / 2; o += 2; }                 // rpm*2
  if (f & 0x0008) o += 2;                                                            // average cadence
  if (f & 0x0010) o += 3;                                                            // total distance (uint24)
  if (f & 0x0020) o += 2;                                                            // resistance level
  if (f & 0x0040) { r.power = dv.getInt16(o, true); o += 2; }
  if (f & 0x0080) o += 2;                                                            // average power
  if (f & 0x0100) o += 5;                                                            // expended energy
  if (f & 0x0200) { r.hr = dv.getUint8(o); o += 1; }
  return r;
}

// crank/wheel revolution counters -> rates (handles 16/32-bit rollover and repeated packets)
function revRate(st, key, revs, time, revMax, timeRes) {
  const p = st[key];
  st[key] = { revs, time };
  if (!p) return undefined;
  let dr = revs - p.revs; if (dr < 0) dr += revMax;
  let dt = time - p.time; if (dt < 0) dt += 65536;
  if (dt === 0) return dr === 0 ? null : undefined;   // same event repeated: no new info (null = "no change yet")
  return dr / (dt / timeRes);                         // revolutions per second
}

// Cycling Power Measurement (0x2A63)
export function parseCyclingPower(dv, st) {
  let o = 0; const f = dv.getUint16(o, true); o += 2; const r = {};
  r.power = dv.getInt16(o, true); o += 2;
  if (f & 0x0001) o += 1;                                    // pedal power balance
  if (f & 0x0004) o += 2;                                    // accumulated torque
  if (f & 0x0010) {                                          // wheel revolution data
    const revs = dv.getUint32(o, true), t = dv.getUint16(o + 4, true); o += 6;
    const rps = revRate(st, 'wheel', revs, t, 4294967296, 2048);
    if (rps != null) r.speed = rps * (st.circ || 2.105);
  }
  if (f & 0x0020) {                                          // crank revolution data
    const revs = dv.getUint16(o, true), t = dv.getUint16(o + 2, true); o += 4;
    const rps = revRate(st, 'crank', revs, t, 65536, 1024);
    if (rps != null) r.cadence = rps * 60;
  }
  return r;
}

// CSC Measurement (0x2A5B)
export function parseCSC(dv, st) {
  let o = 0; const f = dv.getUint8(o); o += 1; const r = {};
  if (f & 0x01) {
    const revs = dv.getUint32(o, true), t = dv.getUint16(o + 4, true); o += 6;
    const rps = revRate(st, 'wheel', revs, t, 4294967296, 1024);
    if (rps != null) r.speed = rps * (st.circ || 2.105);
  }
  if (f & 0x02) {
    const revs = dv.getUint16(o, true), t = dv.getUint16(o + 2, true); o += 4;
    const rps = revRate(st, 'crank', revs, t, 65536, 1024);
    if (rps != null) r.cadence = rps * 60;
  }
  return r;
}

// Heart Rate Measurement (0x2A37)
export function parseHeartRate(dv) {
  const f = dv.getUint8(0);
  return { hr: (f & 0x01) ? dv.getUint16(1, true) : dv.getUint8(1) };
}

// FTMS control point: Set Indoor Bike Simulation Parameters (op 0x11)
export function simParamsPacket(grade, { wind = 0, crr = 0.004, cw = 0.51 } = {}) {
  const b = new DataView(new ArrayBuffer(7));
  b.setUint8(0, 0x11);
  b.setInt16(1, Math.round(wind * 1000), true);                                     // m/s * 1000
  b.setInt16(3, Math.round(Math.max(-0.4, Math.min(0.4, grade)) * 10000), true);    // percent * 100
  b.setUint8(5, Math.max(0, Math.min(255, Math.round(crr * 10000))));
  b.setUint8(6, Math.max(0, Math.min(255, Math.round(cw * 100))));
  return b.buffer;
}

// ---------------------------------------------------------------- availability
export function bluetoothSupport() {
  if (!('bluetooth' in navigator)) {
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    return { ok: false, reason: ios ? 'ios' : 'browser' };
  }
  if (!window.isSecureContext) return { ok: false, reason: 'insecure' };
  // an embedding page may still block it (permissions policy): requestDevice then rejects with SecurityError
  return { ok: true };
}
export const SUPPORT_TEXT = {
  ios: 'iPhone and iPad browsers don’t support Bluetooth for web pages. Use Chrome or Edge on a laptop, desktop or Android phone.',
  browser: 'This browser doesn’t support Bluetooth for web pages. Use Chrome or Edge on Windows, macOS, ChromeOS or Android.',
  insecure: 'Bluetooth only works on a secure (https) page.',
  policy: 'Bluetooth is blocked inside this embedded view. Open the game in its own browser tab in Chrome or Edge to connect a trainer.',
};

// ---------------------------------------------------------------- a connected sensor
class Sensor {
  constructor(kind, onData, onStatus) {
    this.kind = kind;            // 'trainer' | 'hr'
    this.onData = onData; this.onStatus = onStatus;
    this.device = null; this.server = null; this.name = ''; this.profile = ''; this.battery = null;
    this.state = 'idle';         // idle | connecting | connected | reconnecting | error
    this.error = '';
    this.cp = null; this.canControl = false; this.controlOk = false;
    this.ops = Promise.resolve();   // GATT operations must not overlap
    this.st = { circ: 2.105 };
    this.manual = false; this.retry = 0;
    this._onDisc = () => this._disconnected();
  }
  _set(state, error = '') { this.state = state; this.error = error; this.onStatus(this); }
  _q(fn) { const p = this.ops.then(fn, fn); this.ops = p.catch(() => {}); return p; }

  async request() {
    const filters = this.kind === 'hr' ? [{ services: [UUID.HRS] }]
      : [{ services: [UUID.FTMS] }, { services: [UUID.CPS] }, { services: [UUID.CSC] }];
    const optionalServices = this.kind === 'hr' ? [UUID.HRS, UUID.BATTERY] : [UUID.FTMS, UUID.CPS, UUID.CSC, UUID.HRS, UUID.BATTERY];
    const dev = await navigator.bluetooth.requestDevice({ filters, optionalServices });
    if (this.device && this.device !== dev) this.disconnect();
    this.device = dev; this.name = dev.name || (this.kind === 'hr' ? 'Heart rate monitor' : 'Trainer');
    dev.removeEventListener('gattserverdisconnected', this._onDisc);
    dev.addEventListener('gattserverdisconnected', this._onDisc);
    this.manual = false; this.retry = 0;
    await this._connect();
  }

  async _connect() {
    this._set(this.retry ? 'reconnecting' : 'connecting');
    this.server = await this.device.gatt.connect();
    this.st = { circ: this.st.circ };
    const svc = async (u) => { try { return await this.server.getPrimaryService(u); } catch (e) { return null; } };
    const sub = async (s, c, fn) => {
      const ch = await s.getCharacteristic(c);
      ch.addEventListener('characteristicvaluechanged', (e) => { try { fn(e.target.value); } catch (err) { /* malformed packet: skip */ } });
      await this._q(() => ch.startNotifications());
      return ch;
    };
    if (this.kind === 'hr') {
      const s = await svc(UUID.HRS); if (!s) throw new Error('No heart-rate service on this device');
      await sub(s, UUID.HR_MEAS, (v) => this.onData(parseHeartRate(v), this));
      this.profile = 'Heart rate';
    } else {
      const ftms = await svc(UUID.FTMS), cps = await svc(UUID.CPS), csc = await svc(UUID.CSC);
      if (ftms) {
        await sub(ftms, UUID.BIKE_DATA, (v) => this.onData(parseIndoorBikeData(v), this));
        this.profile = 'Smart trainer (FTMS)';
        try {
          this.cp = await ftms.getCharacteristic(UUID.FTMS_CP);
          this.cp.addEventListener('characteristicvaluechanged', (e) => {
            const v = e.target.value; if (v.getUint8(0) !== 0x80) return;   // response code
            const op = v.getUint8(1), res = v.getUint8(2);
            if (op === 0x00) this.controlOk = res === 0x01;
          });
          await this._q(() => this.cp.startNotifications());                 // indications
          await this._q(() => this.cp.writeValueWithResponse(new Uint8Array([0x00])));   // request control
          await this._q(() => this.cp.writeValueWithResponse(new Uint8Array([0x07])));   // start / resume
          this.canControl = true;
        } catch (e) { this.cp = null; this.canControl = false; }
      } else if (cps) {
        await sub(cps, UUID.CP_MEAS, (v) => this.onData(parseCyclingPower(v, this.st), this));
        this.profile = 'Power meter';
      } else if (csc) {
        await sub(csc, UUID.CSC_MEAS, (v) => this.onData(parseCSC(v, this.st), this));
        this.profile = 'Speed / cadence sensor';
      } else throw new Error('This device has no trainer, power or speed service');
    }
    try { const b = await svc(UUID.BATTERY); if (b) { const c = await b.getCharacteristic(UUID.BATTERY_LEVEL); const v = await this._q(() => c.readValue()); this.battery = v.getUint8(0); } } catch (e) { this.battery = null; }
    this.retry = 0;
    this._set('connected');
  }

  async _disconnected() {
    this.cp = null; this.canControl = false; this.controlOk = false;
    if (this.manual || !this.device) { this._set('idle'); return; }
    // dropped (trainer slept, out of range): try to reconnect a few times with backoff
    while (!this.manual && this.retry < 6) {
      this.retry++;
      this._set('reconnecting');
      await new Promise((r) => setTimeout(r, Math.min(8000, 700 * 2 ** (this.retry - 1))));
      if (this.manual) return;
      try { await this._connect(); return; } catch (e) { /* keep trying */ }
    }
    if (!this.manual) this._set('error', 'Lost connection. Wake the trainer and press Connect again.');
  }

  disconnect() {
    this.manual = true;
    try { if (this.device && this.device.gatt.connected) this.device.gatt.disconnect(); } catch (e) { /* ignore */ }
    this.cp = null; this.canControl = false; this._set('idle');
  }

  setGrade(grade, crr = 0.004) {
    if (!this.cp || this.state !== 'connected') return Promise.resolve(false);
    const pkt = simParamsPacket(grade, { crr });
    return this._q(() => this.cp.writeValueWithResponse(pkt)).then(() => true, () => false);
  }
}

// ---------------------------------------------------------------- manager: trainer + HR, smoothed live values
export function createDevices() {
  const listeners = new Set();
  const live = { power: null, cadence: null, speed: null, hr: null, tPower: 0, tCad: 0, tSpeed: 0, tHr: 0 };
  const emit = () => listeners.forEach((fn) => { try { fn(api); } catch (e) { console.error(e); } });
  const now = () => performance.now();
  const onData = (d) => {
    const t = now();
    if (d.power != null && Number.isFinite(d.power)) { live.power = Math.max(0, Math.min(2500, d.power)); live.tPower = t; }
    if (d.cadence != null && Number.isFinite(d.cadence)) { live.cadence = Math.max(0, Math.min(250, d.cadence)); live.tCad = t; }
    if (d.speed != null && Number.isFinite(d.speed)) { live.speed = Math.max(0, Math.min(30, d.speed)); live.tSpeed = t; }
    if (d.hr != null && d.hr > 0 && d.hr < 250) { live.hr = d.hr; live.tHr = t; }
  };
  const trainer = new Sensor('trainer', onData, emit);
  const hrm = new Sensor('hr', onData, emit);
  let difficulty = 0.5, lastGrade = null, lastGradeT = 0;
  const api = {
    crr: 0.004,                       // rolling resistance sent with each gradient (set per course)
    trainer, hrm, live,
    support: bluetoothSupport,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    async connect(kind) {
      const s = kind === 'hr' ? hrm : trainer;
      const sup = bluetoothSupport();
      if (!sup.ok) { s._set('error', SUPPORT_TEXT[sup.reason]); return; }
      try { await s.request(); }
      catch (e) {
        if (e && e.name === 'NotFoundError' && /cancel/i.test(e.message || '')) { s._set(s.device && s.device.gatt.connected ? 'connected' : 'idle'); return; }
        const msg = e && e.name === 'SecurityError' ? SUPPORT_TEXT.policy
          : e && e.name === 'NotFoundError' ? 'No device chosen. Make sure the trainer is awake (pedal a few strokes) and not connected to another app.'
          : (e && e.message) || 'Could not connect';
        s._set('error', msg);
      }
    },
    disconnect(kind) { (kind === 'hr' ? hrm : trainer).disconnect(); },
    // the freshest reading of each value, or null when stale (stopped pedalling, sensor asleep)
    get(key, maxAgeMs = 3000) {
      const t = { power: live.tPower, cadence: live.tCad, speed: live.tSpeed, hr: live.tHr }[key];
      return live[key] != null && now() - t < maxAgeMs ? live[key] : null;
    },
    get connected() { return trainer.state === 'connected' || trainer.state === 'reconnecting'; },
    get hrConnected() { return hrm.state === 'connected' || hrm.state === 'reconnecting'; },
    get canControl() { return trainer.canControl; },
    // what drives the rider: 'power' (physics from watts), 'speed' (sensor speed), or null
    get source() {
      if (!api.connected) return null;
      if (trainer.profile === 'Speed / cadence sensor') return 'speed';
      if (live.power == null && live.speed != null) return 'speed';
      return 'power';
    },
    get difficulty() { return difficulty; },
    set difficulty(v) { difficulty = Math.max(0, Math.min(1, v)); lastGrade = null; },
    // SIM mode: send the road gradient (scaled by trainer difficulty, like other trainer apps), at most ~1 per second
    updateGrade(grade) {
      if (!trainer.canControl) return;
      const g = Math.round(grade * difficulty * 1000) / 1000;   // 0.1 % steps
      const t = now();
      if (lastGrade !== null && (Math.abs(g - lastGrade) < 0.0015 || t - lastGradeT < 1000) && t - lastGradeT < 10000) return;
      lastGrade = g; lastGradeT = t;
      trainer.setGrade(g, api.crr);   // rolling resistance of the course surface (tarmac / grass)
    },
  };
  return api;
}
