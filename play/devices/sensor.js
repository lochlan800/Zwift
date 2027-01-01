// One Bluetooth sensor: open the connection, find out what it can do, hand on its numbers, set the hills, and notice when the
// line has died. It knows nothing of trying again (line.js) or of finding devices (ble.js in a browser, keeper.js in the
// laptop app). It works with anything shaped like a Web Bluetooth device, so the tests drive it with made-up ones.

import { UUID, parseIndoorBikeData, parseCyclingPower, parseCSC, parseHeartRate, simParamsPacket } from './profiles.js';
import { WATCH, silence } from './trouble.js';

// what to look for, and what we ask to use once connected
export const FILTERS = {
  trainer: [{ services: [UUID.FTMS] }, { services: [UUID.CPS] }, { services: [UUID.CSC] }],
  hr: [{ services: [UUID.HRS] }],
};
export const SERVICES = { trainer: [UUID.FTMS, UUID.CPS, UUID.CSC, UUID.HRS, UUID.BATTERY], hr: [UUID.HRS, UUID.BATTERY] };

export const realClock = { now: () => performance.now(), wait: (ms) => new Promise((r) => setTimeout(r, ms)) };

const LINK_MS = 30000;      // a connection that takes longer is not going to happen
const STEP_MS = 12000;      // one question or order over a connection that stands
const ASK_MS = 30000;       // the same for a watch or strap: the phone or computer may first ask the rider whether it may be paired
const READY_MS = 400;       // a watch that has just said what it can do needs a moment before it takes an order
// An order that is refused while the connection stands is given again, on the same connection, after these pauses. A Garmin watch refuses the first
// one to send its heartbeats (Bluetooth's "unlikely error") and takes the next: who hangs up and starts afresh gets that first refusal every time.
const AGAIN = { hr: [450, 450, 700, 1000, 1500, 2000, 3000], trainer: [450, 700, 1000] };
const LIST_ASK_MS = 15000; // a watch or strap says what it can do without anybody being asked
// Who refused all of these gets a new connection, and is asked in another way on it: after a question it answers to everybody, then with more patience.
const SLOW_MS = 3000, SLOW = [1000, 1500, 2500, 4000, 5000];
const LIST_MS = 2500;       // a phone that has known a watch for long goes by the list it made then; while the connection stands, it learns the new one
const FIRST_MS = 6000;      // no heartbeat for so long: ask for it once more
const REPLY_MS = 1500;      // a trainer confirms an order; some never do
const QUIET_MS = 12000;     // no numbers for so long: ask whether anybody is still there
const LINKS = 6;            // new connections to a watch that stands there connected and sends nothing; after that it is only asked now and then

// what a device calls itself. (One that has not said its name is listed by the browser as unknown, with its address)
export const nameOf = (d) => { const n = String(d.name || '').trim(); return /^unknown or unsupported/i.test(n) ? '' : n.slice(0, 80); };
const hex = (n) => '0x' + n.toString(16).padStart(2, '0');
const bytesOf = (v) => [...new Uint8Array(v.buffer, v.byteOffset || 0, Math.min(8, v.byteLength))].map((n) => n.toString(16).padStart(2, '0')).join(' ');
const unfit = (text) => Object.assign(new Error(text), { step: 'list' });
// a trainer that answered, whatever the answer, is a trainer that is there
const isDead = (e) => !e || e.name === 'NetworkError' || e.name === 'InvalidStateError' || e.name === 'TimeoutError' || e.name === 'AbortError';

export class Sensor {
  constructor(kind, { onData, onChange = () => {}, onLost, clock = realClock, log = () => {} }) {
    this.kind = kind;                        // 'trainer' | 'hr'
    this.onData = onData; this.onChange = onChange; this.onLost = onLost; this.clock = clock; this.log = (...a) => log(kind + ':', ...a);
    this.s = null;                           // the open connection. Everything that belongs to one lives in it, so nothing old can meddle with a new one
    this.want = null;                        // the last hill asked for: a new connection starts with it
    this.last = { profile: '', battery: null };
  }
  get up() { return !!(this.s && this.s.up); }
  get profile() { return (this.s && this.s.profile) || this.last.profile; }
  get battery() { return this.last.battery; }
  /** connected, and still no heartbeat: how long, and what was done about it ('' when they come) */
  get silent() { const d = this.deaf; return d && d.asked ? silence({ secs: Math.round((this.clock.now() - d.t0) / 1000), asked: d.asked, links: d.links }) : ''; }
  /** somebody has just picked it (again): what went wrong before counts for nothing, what worked is tried first */
  afresh(device) { this.deaf = null; this.refused = this.good && this.good.device === device ? { device, n: this.good.way } : null; }
  get canControl() { return !!(this.s && this.s.up && this.s.cp); }

  // One try. Done as soon as the numbers may come; hills and battery follow. Throws if it can't be reached. The error's `step` says how far
  // it got: 'link' (no connection), 'list' (connected, but it does not offer what we need), 'numbers' (it does not send them), 'drop' (it hung up).
  // `patience`: how long to wait for the connection itself.
  open(device, patience = LINK_MS) {
    this.close();
    const s = this.s = { device, patience, up: false, undo: [], ops: Promise.resolve(), profile: '', cp: null, has: {}, lastT: 0, calc: { circ: 2.105 }, probe: null, reply: null, linked: false, packets: 0 };
    return new Promise((ok, no) => {
      const gone = () => {
        if (this.s !== s) return;
        const was = s.up; if (s.extra) this.shy = s.device; this._end();
        if (was) { this.log('the connection dropped' + (s.extra ? ' when asked for the battery: not again' : '')); this.onLost(); } else no(Object.assign(new Error('The connection dropped while it was being set up'), { step: 'drop' }));
      };
      s.gone = gone;
      device.addEventListener('gattserverdisconnected', gone); s.undo.push(() => device.removeEventListener('gattserverdisconnected', gone));
      this._start(s).then(ok, (e) => {
        const stood = device.gatt.connected; if (this.s === s) this._end();
        if (e && !e.step) try { e.step = !s.linked ? 'link' : isDead(e) && e.name !== 'TimeoutError' && !stood ? 'drop' : 'numbers'; } catch (x) { /* read-only */ }
        if (e && e.step === 'numbers') this.refused = { device, n: this.refused && this.refused.device === device ? this.refused.n + 1 : 1 }; no(e);
      });
    });
  }

  close() { if (this.s) this._end(); }

  _end() {
    const s = this.s; this.s = null; this.last.profile = s.profile || this.last.profile; s.up = false;
    for (const f of s.undo) { try { f(); } catch (e) { /* already gone */ } }
    if (s.reply) s.reply(null);
    try { if (s.device.gatt.connected) s.device.gatt.disconnect(); } catch (e) { /* already gone */ }
  }

  // Bluetooth calls can hang for ever: none is waited for without a limit
  _within(p, ms, what) {
    return new Promise((ok, no) => {
      let open = true; p.then((v) => { open = false; ok(v); }, (e) => { open = false; no(e); });
      this.clock.wait(ms).then(() => { if (open) { const e = new Error(what + ' got no answer'); e.name = 'TimeoutError'; no(e); } });
    });
  }
  // questions and orders take turns: two at once make either fail
  _op(s, what, fn, ms = STEP_MS) {
    const go = () => { if (this.s !== s) throw new Error('closed'); return this._within(fn(), ms, what); }, p = s.ops.then(go, go);
    s.ops = p.catch(() => {}); return p;
  }
  // the same, and not put off by a refusal
  async _insist(s, what, fn, ms, rests = AGAIN[this.kind]) {
    for (let n = 0; ; n++) {
      try { return await this._op(s, what, fn, ms); }
      catch (e) {
        const rest = rests[n];
        if (this.s !== s || rest === undefined || !s.device.gatt.connected || (e && e.name === 'TimeoutError')) { try { e.times = n + 1; } catch (x) { /* read-only */ } throw e; }
        this.log(`${what}: refused (${e && e.message})`); await this.clock.wait(rest); if (this.s !== s) throw new Error('closed');
      }
    }
  }

  async _start(s) {
    const { device } = s, t0 = this.clock.now(); if (device.gatt.connected) { device.gatt.disconnect(); await this.clock.wait(600); if (this.s !== s) throw new Error('closed'); }   // (a line left over from before, which may be dead by now)
    this.log('connecting'); const link = device.gatt.connect();
    // an attempt we gave up on may still come through later: let go of it then, or the trainer stays taken by nobody
    link.then(() => { if (this.s !== s && !(this.s && this.s.device === device)) try { device.gatt.disconnect(); } catch (e) { /* ignore */ } }, () => {});
    const after = () => ((this.clock.now() - t0) / 1000).toFixed(1) + ' s', server = await this._within(link, s.patience, 'Connecting'); this.log('the line stands after', after());
    const heart = this.kind === 'hr', service = async (u) => {
      try { return await this._op(s, 'Looking for services', () => server.getPrimaryService(u), heart ? LIST_ASK_MS : STEP_MS); } catch (e) { if (e && e.name === 'NotFoundError') return null; if (heart && e && e.name === 'TimeoutError') e.step = 'mute'; throw e; }
    };
    s.linked = true;
    if (heart) {
      let hrs = await service(UUID.HRS); if (!hrs) { await this.clock.wait(LIST_MS); if (this.s !== s) throw new Error('closed'); hrs = await service(UUID.HRS); }
      if (!hrs) throw unfit('It does not offer its heart rate');
      const way = s.way = this.refused && this.refused.device === device ? this.refused.n % 3 : 0; this.log('offers its heart rate after', after() + (way ? `, asked in way ${way + 1}` : ''));
      await this.clock.wait(way === 2 ? SLOW_MS : READY_MS); if (this.s !== s) throw new Error('closed');
      if (way === 1) await this._knock(s, service);
      s.ch = await this._listen(s, hrs, UUID.HR_MEAS, parseHeartRate, null, ASK_MS, way === 2 ? SLOW : undefined); s.profile = 'Heart rate'; this.good = { device, way };
    } else {
      const ftms = await service(UUID.FTMS), cps = await service(UUID.CPS), csc = await service(UUID.CSC);
      if (ftms) { await this._listen(s, ftms, UUID.BIKE_DATA, parseIndoorBikeData); s.profile = 'Smart trainer (FTMS)'; s.main = ftms; }
      else if (cps) { await this._listen(s, cps, UUID.CP_MEAS, (v) => parseCyclingPower(v, s.calc)); s.profile = 'Power meter'; s.main = cps; }
      else if (csc) { await this._listen(s, csc, UUID.CSC_MEAS, (v) => parseCSC(v, s.calc)); s.profile = 'Speed / cadence sensor'; s.main = csc; }
      else throw unfit('It is not a trainer, a power meter or a speed sensor');
      s.more = ftms ? { cps, csc } : cps ? { csc } : {};
    }
    if (this.s !== s) throw new Error('closed');
    s.up = true; s.lastT = this.clock.now(); this.last.profile = s.profile; this.refused = null; this.log(`connected in ${((s.lastT - t0) / 1000).toFixed(1)} s as "${s.profile}"`);
    this._after(s, service).catch((e) => this.log('extras:', e && e.message));
  }

  // A watch that has refused every order may want the line to be a private one first, without saying so. Asked for its battery it does say so, and the
  // phone sees to it (or asks the rider). Tried on every third connection, as others hang up at that question.
  async _knock(s, service) {
    try { const b = await service(UUID.BATTERY); if (b) { const c = await this._op(s, 'Battery', () => b.getCharacteristic(UUID.BATTERY_LEVEL)); await this._op(s, 'Battery', () => c.readValue(), ASK_MS); } } catch (e) { this.log('knocked:', e && e.message); }
    if (this.s !== s) throw new Error('closed');
  }

  // subscribe to a stream of numbers. `only`: take just these from it (what the main stream leaves out)
  async _listen(s, service, uuid, read, only = null, ms = STEP_MS, rests) {
    const ch = await this._insist(s, 'Opening ' + hex(uuid), () => service.getCharacteristic(uuid), ms);
    const on = (e) => {
      if (this.s !== s) return; let d; try { d = read(e.target.value); } catch (err) { this.log('mangled:', bytesOf(e.target.value)); return; }   // (skipped)
      s.lastT = this.clock.now(); s.asked = 0;
      if (only) { const some = {}; for (const k of only) if (d[k] != null) some[k] = d[k]; d = some; } else for (const k of ['power', 'cadence', 'speed']) if (d[k] != null) s.has[k] = true;
      if (!only && !s.packets++) { this.log('first numbers:', bytesOf(e.target.value)); const d = this.deaf; this.deaf = null; if (d && d.asked) this.onChange(); }
      this.onData(d);
    };
    ch.addEventListener('characteristicvaluechanged', on); s.undo.push(() => ch.removeEventListener('characteristicvaluechanged', on));
    await this._insist(s, 'Turning on ' + hex(uuid), () => ch.startNotifications(), ms, rests); this.log('it is going to send', hex(uuid));
    return ch;
  }

  // everything that may take its time once the numbers flow
  async _after(s, service) {
    if (this.kind === 'trainer' && s.profile === 'Smart trainer (FTMS)') await this._hills(s);
    if (this.kind === 'hr') await this._heartbeat(s);
    if (this.s !== s) return;
    // battery; it, or the page that says what the device can do, also serves to ask "are you still there?" (Not a watch: it shows its battery
    // itself, and some hang up when a stranger asks for it, or make the phone ask whether they may be paired)
    if (!(this.kind === 'hr' && (WATCH.test(nameOf(s.device)) || this.shy === s.device))) try {
      s.extra = this.kind === 'hr'; const b = await service(UUID.BATTERY);
      if (b) { const c = await this._op(s, 'Battery', () => b.getCharacteristic(UUID.BATTERY_LEVEL)), v = await this._op(s, 'Battery', () => c.readValue()); s.probe = c; this.last.battery = v.getUint8(0); this.onChange(); }
      if (s.extra) await this.clock.wait(2000);
    } catch (e) { /* no battery to read: mains trainer */ } finally { s.extra = false; }
    if (this.s !== s) return;
    if (!s.probe && s.main && this.s === s) {
      const u = { 'Smart trainer (FTMS)': UUID.FTMS_FEATURE, 'Power meter': UUID.CP_FEATURE, 'Speed / cadence sensor': UUID.CSC_FEATURE }[s.profile];
      try { s.probe = await this._op(s, 'Features', () => s.main.getCharacteristic(u)); } catch (e) { /* none */ }
    }
    this._watch(s); if (this.kind === 'hr') return;
    await this.clock.wait(4000); if (this.s !== s) return;
    // some trainers leave cadence (or even watts) out of their main stream and send it on the side
    const { cps, csc } = s.more || {}, lacks = ['power', 'cadence'].filter((k) => !s.has[k]);
    if (s.packets && lacks.length) {
      this.log('leaves out', lacks.join(' and '));
      if (cps) await this._listen(s, cps, UUID.CP_MEAS, (v) => parseCyclingPower(v, s.calc), lacks).catch(() => {});
      else if (csc && lacks.includes('cadence')) await this._listen(s, csc, UUID.CSC_MEAS, (v) => parseCSC(v, s.calc), ['cadence']).catch(() => {});
    }
  }

  // The heartbeats have to come by themselves now. Where another app was connected before, the watch may still stand at "on" and sends nothing
  // more: turned off and on again, it starts. If that does not help either, a new connection; _watch goes on with it, more and more seldom.
  async _heartbeat(s) {
    const d = this.deaf && this.deaf.device === s.device ? this.deaf : (this.deaf = { device: s.device, t0: this.clock.now(), asked: 0, links: 0 }); d.links++;
    for (let go = 0; go < 2; go++) {
      for (let t = 0; t < FIRST_MS && !s.packets; t += 500) { await this.clock.wait(500); if (this.s !== s) return; }
      if (s.packets) return;
      if (!go) { this.log('no heartbeat yet: asked once more'); d.asked++; this.onChange(); await this._ask(s).catch((e) => this.log('asking:', e && e.message)); if (this.s !== s) return; }
    }
    if (d.links < 2) { this.log('still no heartbeat: a new connection'); s.gone(); }
  }
  // the stream of numbers off and on again: also a question that somebody who is there answers
  async _ask(s) { await this._op(s, 'Turning off', () => s.ch.stopNotifications()); await this._insist(s, 'Turning on', () => s.ch.startNotifications(), ASK_MS); }

  // ---------------------------------------------------------------- hills (FTMS control point)
  async _hills(s) {
    try {
      const cp = await this._op(s, 'Hills', () => s.main.getCharacteristic(UUID.FTMS_CP));
      const on = (e) => { const v = e.target.value; if (this.s === s && s.reply && v.byteLength >= 3 && v.getUint8(0) === 0x80 && v.getUint8(1) === s.replyTo) s.reply(v.getUint8(2)); };
      cp.addEventListener('characteristicvaluechanged', on); s.undo.push(() => cp.removeEventListener('characteristicvaluechanged', on));
      await this._op(s, 'Hills', () => cp.startNotifications());                      // its answers
      await this._control(s, cp);
      s.cp = cp; this.log('hills on'); this.onChange(); this._steer(s);
    } catch (e) { this.log('no hills:', e && e.message); return; }
    // some trainers say so when another app takes the controls away, or hands them back
    try {
      const st = await this._op(s, 'Status', () => s.main.getCharacteristic(UUID.FTMS_STATUS)), on = (e) => { if (this.s === s && e.target.value.byteLength && e.target.value.getUint8(0) === 0xff) { this.log('the trainer took the controls back'); s.lostControl = true; this._steer(s); } };
      st.addEventListener('characteristicvaluechanged', on); s.undo.push(() => st.removeEventListener('characteristicvaluechanged', on));
      await this._op(s, 'Status', () => st.startNotifications());
    } catch (e) { /* optional */ }
  }
  async _control(s, cp) {
    const a = await this._order(s, cp, new Uint8Array([0x00])), b = await this._order(s, cp, new Uint8Array([0x07]));   // may I steer? then: start
    s.lostControl = false; if (a !== 0x01 || b !== 0x01) this.log(`control: ${a == null ? 'no answer' : hex(a)}, start: ${b == null ? 'no answer' : hex(b)}`);
  }
  // one order and the trainer's answer: 1 = done, 5 = you don't have the controls, null = it doesn't answer (many don't)
  _order(s, cp, bytes) {
    return this._op(s, 'Order ' + hex(bytes[0]), async () => {
      const answer = new Promise((r) => { s.replyTo = bytes[0]; s.reply = r; });
      try { await cp.writeValueWithResponse(bytes); return await Promise.race([answer, this.clock.wait(REPLY_MS).then(() => null)]); } finally { s.reply = null; }
    });
  }
  // the road's gradient (0.05 = 5 %) and rolling resistance. Only the newest one counts: a slow trainer never gets a queue of old hills
  setGrade(grade, crr = 0.004) { this.want = { grade, crr }; if (this.s && this.s.cp) this._steer(this.s); }
  async _steer(s) {
    if (s.steering) { s.again = true; return; } s.steering = true;
    try {
      while (this.s === s && this.want && (s.sent !== this.want || s.lostControl)) {
        const w = this.want; if (s.lostControl) await this._control(s, s.cp);
        const a = await this._order(s, s.cp, new Uint8Array(simParamsPacket(w.grade, { crr: w.crr }))); s.sent = w;
        if (a === 0x05 && !s.pleaded) { s.pleaded = true; s.lostControl = true; } else { if (a != null && a !== 0x01 && a !== s.moan) this.log('hill answer', hex(s.moan = a)); if (a === 0x01) s.pleaded = false; }
      }
    } catch (e) { if (this.s === s) this.log('hill not set:', e && e.message); s.sent = null; }
    finally { s.steering = false; if (s.again) { s.again = false; if (this.s === s) this._steer(s); } }
  }

  // ---------------------------------------------------------------- is anybody still there?
  // A line can die without a word: laptop asleep, trainer unplugged. If the numbers stop, ask something harmless. No answer: call it lost.
  async _watch(s) {
    while (this.s === s) {
      await this.clock.wait(4000); if (this.s !== s) return;
      const now = this.clock.now(), quiet = now - s.lastT; if (now - Math.max(s.lastT, s.askT || 0) < QUIET_MS * (s.probe ? 1 : 1 + (s.asked || 0)) || !(s.probe || s.ch)) continue;
      s.askT = now; s.asked = Math.min(8, (s.asked || 0) + 1); const d = this.deaf, still = d && !s.packets && !s.probe; if (still) { d.asked++; this.onChange(); }
      // (a watch that refuses even that has most likely started its broadcast afresh: it needs a new connection for it)
      try { await (s.probe ? this._op(s, 'Are you there', () => s.probe.readValue(), 7000) : this._ask(s)); } catch (e) { if (this.s === s && (isDead(e) || (this.kind === 'hr' && !s.probe))) { this.log(`silent for ${Math.round(quiet / 1000)} s:`, e && e.message); s.gone(); return; } }
      if (this.s !== s) return; if (still && !s.packets && s.asked >= 3 && d.links < LINKS) { this.log(`no heartbeat for ${Math.round(quiet / 1000)} s: a new connection`); s.gone(); return; }
    }
  }
}
