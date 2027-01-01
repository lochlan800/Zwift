// The Bluetooth parts, driven by made-up sensors, a made-up radio and a clock that runs as fast as the computer can.
import test from 'node:test';
import assert from 'node:assert/strict';
import { UUID } from '../src/devices/profiles.js';
import { Sensor } from '../src/devices/sensor.js';
import { Line } from '../src/devices/line.js';
import { Keeper } from '../src/devices/keeper.js';
import { browserRadio } from '../src/devices/browser.js';
import { Diary, WATCH, advice, details, setAbout, trying, where } from '../src/devices/trouble.js';

// ---------------------------------------------------------------- the clock: time passes only when run() says so
class Clock {
  constructor() { this.t = 0; this.list = []; this.n = 0; }
  now() { return this.t; }
  wait(ms) { return new Promise((r) => { this.list.push({ t: this.t + ms, n: this.n++, r }); }); }
  async run(ms) {
    const end = this.t + ms;
    for (;;) {
      await settle(); let k = -1; for (let i = 0; i < this.list.length; i++) if (this.list[i].t <= end && (k < 0 || this.list[i].t < this.list[k].t || (this.list[i].t === this.list[k].t && this.list[i].n < this.list[k].n))) k = i;
      if (k < 0) break; const e = this.list.splice(k, 1)[0]; this.t = Math.max(this.t, e.t); e.r();
    }
    this.t = end; await settle();
  }
}
const settle = async () => { for (let i = 0; i < 60; i++) await null; };
const err = (name, message) => Object.assign(new Error(message), { name });
const u16 = (v) => [v & 255, v >> 8 & 255];

// ---------------------------------------------------------------- a device as a browser shows it
class Hub { constructor() { this.on = {}; } addEventListener(k, f) { (this.on[k] = this.on[k] || new Set()).add(f); } removeEventListener(k, f) { if (this.on[k]) this.on[k].delete(f); } say(k, e) { for (const f of [...(this.on[k] || [])]) f(e); } }
class Char extends Hub {
  constructor(dev, uuid, o) { super(); this.dev = dev; this.uuid = uuid; Object.assign(this, o); this.listening = false; }
  _alive() { if (!this.dev.gatt.connected) throw err('NetworkError', 'GATT Server is disconnected.'); if (this.dev.mute) return new Promise(() => {}); }
  async startNotifications() { await this._alive(); const d = this.dev; d.orders = (d.orders || 0) + 1; if (++d.told <= (d.refuses || 0) || (d.wants && !d.priv) || (d.rest && d.clock.now() - d.since < d.rest && (d.since = d.clock.now(), true))) { await d.clock.wait(60); throw err('NotSupportedError', 'GATT Error Unknown.'); } if (this.dev.asks) { await this.dev.clock.wait(this.dev.asks); await this._alive(); } this.listening = true; return this; }
  async stopNotifications() { await this._alive(); this.listening = false; this.dev.stuck = false; return this; }
  async readValue() { this.dev.reads++; await this._alive(); this.dev.priv = true; if (this.dev.shy) { this.dev.drop(); throw err('NetworkError', 'GATT Server is disconnected.'); } return new DataView(new Uint8Array(this.value || [77]).buffer); }
  async writeValueWithResponse(b) { await this._alive(); if (this.dev.writing) throw err('NetworkError', 'GATT operation already in progress.'); this.dev.writing = true; const a = [...new Uint8Array(b.buffer || b)]; await this.dev.clock.wait(this.dev.slow || 20); this.dev.writing = false; if (!this.dev.gatt.connected) throw err('NetworkError', 'gone'); this.dev.wrote.push(a); const r = this.dev.answer(a); if (r != null) this.tell([0x80, a[0], r]); }
  tell(bytes) { if (this.listening && this.dev.gatt.connected && !this.dev.stuck) this.say('characteristicvaluechanged', { target: { value: new DataView(new Uint8Array(bytes).buffer) } }); }
}
class Device extends Hub {
  constructor(clock, { id = 'AA', name = 'KICKR', services = {}, there = true, takes = 300 } = {}) {
    super(); this.clock = clock; this.id = id; this.name = name; this.there = there; this.takes = takes; this.wrote = []; this.reads = 0; this.told = 0; this.connects = 0; this.mute = false; const d = this;
    this.answer = () => 1; this.chars = {};
    for (const s in services) { this.chars[s] = {}; for (const c in services[s]) this.chars[s][c] = new Char(this, +c, services[s][c]); }
    this.gatt = { connected: false, disconnect() { if (this.connected) d.drop(); }, async connect() { d.connects++; await clock.wait(d.takes); if (!d.there) { await clock.wait(4000); throw err('NetworkError', 'Connection attempt failed.'); } this.connected = true; d.since = clock.now(); const old = clock.now() < (d.learns = d.learns ?? clock.now() + (d.slowList || 0)); if (d.hangsUp-- > 0) clock.wait(150).then(() => d.drop()); return { getPrimaryService: async (u) => { if (d.deaf) await new Promise(() => {}); await clock.wait(d.hangsUp >= 0 ? 400 : 0); if (!d.gatt.connected) throw err('NetworkError', 'gone'); if (!d.chars[u] || (old && u === UUID.HRS)) throw err('NotFoundError', 'No Services matching UUID'); return { getCharacteristic: async (c) => { if (!d.chars[u][c]) throw err('NotFoundError', 'No Characteristics'); return d.chars[u][c]; } }; } }; } };
  }
  drop() { this.gatt.connected = false; this.told = 0; for (const s in this.chars) for (const c in this.chars[s]) this.chars[s][c].listening = false; this.say('gattserverdisconnected', {}); }
  beat(bpm) { this.chars[UUID.HRS][UUID.HR_MEAS].tell([0, bpm]); }
  ride(watts, rpm) { const c = this.chars[UUID.FTMS][UUID.BIKE_DATA]; c.tell([...u16(0x44), ...u16(3000), ...(rpm == null ? [] : u16(rpm * 2)), ...u16(watts)]); }
}
const ftms = () => ({ [UUID.FTMS]: { [UUID.BIKE_DATA]: {}, [UUID.FTMS_CP]: {}, [UUID.FTMS_FEATURE]: {}, [UUID.FTMS_STATUS]: {} } });
const strap = () => ({ [UUID.HRS]: { [UUID.HR_MEAS]: {} }, [UUID.BATTERY]: { [UUID.BATTERY_LEVEL]: { value: [88] } } });

// ---------------------------------------------------------------- a computer's radio: finds the devices that are about and not connected
class Radio {
  constructor(clock) { this.clock = clock; this.about = []; this.on = true; this.has = true; this.req = null; this.asked = []; this.sees = 700; }
  request(opt) {
    this.asked.push({ t: this.clock.now(), opt }); if (this.req) throw new Error('two searches at once');
    return new Promise((ok, no) => {
      if (!this.has) return no(err('NotFoundError', 'Bluetooth adapter not available.')); if (!this.on) return no(err('NotFoundError', 'User cancelled the requestDevice() chooser.'));
      const r = this.req = { ok, no, opt, told: new Set() }; (async () => { while (this.req === r) { await this.clock.wait(this.sees); if (this.req === r) this.look(); } })();
    });
  }
  look() { const r = this.req; const fits = (d) => r.opt.acceptAllDevices || r.opt.filters.some((f) => f.services.every((s) => d.chars[s])); let news = false; const L = this.about.filter((d) => d.there && !d.gatt.connected && fits(d)); for (const d of L) if (!r.told.has(d.id)) { r.told.add(d.id); news = true; } if (news) this.onList(L.map((d) => ({ id: d.id, name: d.name }))); }
  pick(id) { const r = this.req, d = this.about.find((x) => x.id === id); this.req = null; if (d) r.ok(d); else r.no(err('NotFoundError', 'gone')); }
  cancel() { const r = this.req; this.req = null; if (r) r.no(err('NotFoundError', 'User cancelled the requestDevice() chooser.')); }
}
function rig(mem = null) {
  const clock = new Clock(), radio = new Radio(clock), log = [], data = [], kept = { v: mem }; let state = null;
  const keeper = new Keeper({ radio, clock, log: (...a) => log.push(((clock.t / 1000).toFixed(1) + ' ' + a.join(' '))), store: { get: () => kept.v, set: (v) => { kept.v = JSON.parse(JSON.stringify(v)); } }, send: (what, a, b) => { if (what === 'state') state = a; else data.push([a, b]); } });
  return { clock, radio, keeper, log, data, kept, get state() { return state; } };
}

// ================================================================ one sensor
test('a smart trainer: watts and cadence arrive, hills are sent, each one after the answer to the last', async () => {
  const clock = new Clock(), dev = new Device(clock, { services: ftms() }), got = []; let lost = 0;
  const s = new Sensor('trainer', { onData: (d) => got.push(d), onLost: () => lost++, clock });
  const p = s.open(dev); await clock.run(1500); await p; assert.equal(s.up, true); assert.equal(s.profile, 'Smart trainer (FTMS)'); assert.equal(s.canControl, true);
  dev.ride(231, 90); assert.deepEqual(got.at(-1), { speed: 30 / 3.6, cadence: 90, power: 231 }.power ? { speed: 3000 / 100 / 3.6, cadence: 90, power: 231 } : null);
  assert.deepEqual(dev.wrote.slice(0, 2), [[0], [7]], 'asks for the controls, then starts');
  for (let i = 1; i <= 20; i++) s.setGrade(i / 100); await clock.run(3000);
  const hills = dev.wrote.filter((w) => w[0] === 0x11).map((w) => (w[3] | w[4] << 8) / 100); assert.equal(hills.at(-1), 20, 'the newest hill gets there'); assert.ok(hills.length <= 3, 'and no queue of old ones: ' + hills);
  s.close(); assert.equal(dev.gatt.connected, false); assert.equal(lost, 0, 'letting go is not a loss');
});
test('a trainer that hands the controls to somebody else is asked for them again', async () => {
  const clock = new Clock(), dev = new Device(clock, { services: ftms() }); let refuse = 0; dev.answer = (a) => (a[0] === 0x11 && refuse-- > 0 ? 5 : 1);
  const s = new Sensor('trainer', { onData() {}, onLost() {}, clock }); s.open(dev); await clock.run(1500); s.setGrade(0.03); await clock.run(500); const n = dev.wrote.length; refuse = 1; s.setGrade(0.05); await clock.run(2000);
  assert.deepEqual(dev.wrote.slice(n).map((w) => w[0]), [0x11, 0, 7, 0x11]); s.close();
});
test('a trainer that never answers orders still gets its hills', async () => {
  const clock = new Clock(), dev = new Device(clock, { services: ftms() }); dev.answer = () => null; const s = new Sensor('trainer', { onData() {}, onLost() {}, clock });
  s.open(dev); await clock.run(6000); assert.equal(s.canControl, true); s.setGrade(0.08); await clock.run(3000); assert.equal((dev.wrote.at(-1)[3] | dev.wrote.at(-1)[4] << 8), 800); s.close();
});
test('what a trainer leaves out of its main stream is taken from the side', async () => {
  const clock = new Clock(), dev = new Device(clock, { services: { ...ftms(), [UUID.CPS]: { [UUID.CP_MEAS]: {} } } }), got = {}; const s = new Sensor('trainer', { onData: (d) => Object.assign(got, d), onLost() {}, clock });
  s.open(dev); await clock.run(1500); const main = dev.chars[UUID.FTMS][UUID.BIKE_DATA], side = dev.chars[UUID.CPS][UUID.CP_MEAS]; for (let i = 0; i < 8; i++) { main.tell([...u16(0x40), ...u16(2500), ...u16(180)]); await clock.run(1000); }
  assert.equal(side.listening, true); side.tell([...u16(0x20), ...u16(999), ...u16(10), ...u16(1000)]); side.tell([...u16(0x20), ...u16(999), ...u16(11), ...u16(1000 + 700)]);
  assert.equal(got.power, 180, 'the watts stay those of the main stream'); assert.ok(Math.abs(got.cadence - 60 / (700 / 1024)) < 0.01); s.close();
});
test('a line that died without a word is noticed; one that is only quiet is kept', async () => {
  const clock = new Clock(), dev = new Device(clock, { services: ftms() }); let lost = 0; const s = new Sensor('trainer', { onData() {}, onLost: () => lost++, clock }); s.open(dev); await clock.run(3000);
  await clock.run(120000); assert.equal(lost, 0, 'nobody pedals, but the trainer answers'); assert.ok(dev.reads > 0 && dev.reads < 20, 'asked now and then: ' + dev.reads);
  dev.mute = true; await clock.run(150000); assert.equal(lost, 1);
});
test('the wrong thing says so at once, and nothing hangs for ever', async () => {
  const clock = new Clock(), lamp = new Device(clock, { name: 'Lamp', services: { 0x1812: {} } }), s = new Sensor('trainer', { onData() {}, onLost() {}, clock });
  let e = null; s.open(lamp).catch((x) => { e = x; }); await clock.run(2000); assert.equal(e.step, 'list'); assert.equal(lamp.gatt.connected, false);
  const deaf = new Device(clock, { services: ftms() }); deaf.takes = 1e9; e = null; s.open(deaf).catch((x) => { e = x; }); await clock.run(31000); assert.equal(e.name, 'TimeoutError'); assert.equal(e.step, 'link');
});

// ================================================================ in a browser: keep one line
test('browser: patient tries, then a plain sentence; and a lost trainer is tried for as long as it takes', async () => {
  const clock = new Clock(), dev = new Device(clock, { services: ftms(), there: false }), states = []; const line = new Line('trainer', { onData() {}, onChange: (l) => states.push(l.state), clock });
  line.take(dev); await clock.run(30000); assert.equal(line.state, 'connecting', 'still trying after half a minute'); assert.match(line.note, /^No answer from KICKR yet/); await clock.run(25000); assert.equal(line.state, 'error'); assert.match(line.error, /pedalling/); assert.match(line.details, /^\d tries in 4\d s · connected 0 times · last: no connection \(NetworkError: Connection attempt failed\)/); assert.ok(dev.connects >= 5 && dev.connects <= 9, 'tries: ' + dev.connects); assert.equal(line.note, '');
  dev.there = true; line.take(dev); await clock.run(3000); assert.equal(line.state, 'connected'); assert.equal(line.name, 'KICKR');
  dev.there = false; dev.drop(); await clock.run(20 * 60000); assert.equal(line.state, 'reconnecting', 'still trying after twenty minutes'); dev.there = true; await clock.run(15000); assert.equal(line.state, 'connected'); assert.equal(line.drops, 1);
  const n = dev.connects; line.stop(); assert.equal(line.state, 'idle'); await clock.run(60000); assert.equal(dev.connects, n, 'after Disconnect it is left alone');
});
test('browser: picking another trainer while the first is being looked for', async () => {
  const clock = new Clock(), a = new Device(clock, { id: 'A', name: 'A', services: ftms() }), b = new Device(clock, { id: 'B', name: 'B', services: ftms() }), line = new Line('trainer', { onData() {}, clock });
  line.take(a); await clock.run(2000); a.there = false; a.drop(); await clock.run(1500); line.take(b); await clock.run(3000); assert.equal(line.state, 'connected'); assert.equal(line.name, 'B'); a.there = true; await clock.run(60000); assert.equal(a.gatt.connected, false); assert.equal(b.gatt.connected, true); assert.equal(line.name, 'B');
});

// ================================================================ a watch: it is known to the phone already, is still being paired, or wants to be asked twice
const watch = (clock, more = {}) => Object.assign(new Device(clock, { id: 'W', name: 'Forerunner 165', services: { [UUID.HRS]: { [UUID.HR_MEAS]: {} }, [UUID.BATTERY]: { [UUID.BATTERY_LEVEL]: { value: [70] } } } }), more);
const wrist = (more) => { const clock = new Clock(), w = watch(clock, more), got = [], notes = []; const line = new Line('hr', { onData: (d) => got.push(d.hr), onChange: (l) => { if (l.note && l.note !== notes.at(-1)) notes.push(l.note); }, clock }); return { clock, w, got, notes, line, run: async (ms) => { for (let t = 0; t < ms; t += 1000) { w.beat(131); await clock.run(1000); } } }; };
test('a watch that the phone knows from before: not in its old list at first, and there once it has learnt the new one', async () => {
  const r = wrist({ slowList: 9000 }); r.line.take(r.w); await r.run(4000); assert.equal(r.line.state, 'connecting'); assert.match(r.notes[0], /^Forerunner 165 answers, but does not offer its heart rate yet/); await r.run(16000); assert.equal(r.line.state, 'connected'); assert.equal(r.got.at(-1), 131); assert.equal(r.line.note, ''); assert.ok(r.w.connects >= 2 && r.w.connects <= 6, 'connections: ' + r.w.connects);
});
test('a watch that hangs up while it is being paired is taken when it is ready', async () => {
  const r = wrist({ hangsUp: 5 }); r.line.take(r.w); await r.run(12000); assert.equal(r.line.state, 'connecting', 'five quick failures are no reason to give up'); await r.run(18000); assert.equal(r.line.state, 'connected'); assert.equal(r.got.at(-1), 131); assert.ok(r.notes.some((x) => /hung up again/.test(x)));
});
test('a phone that asks the rider whether to pair gets the time for it', async () => {
  const r = wrist({ asks: 22000 }); r.line.take(r.w); await r.run(21000); assert.equal(r.w.connects, 1); await r.run(4000); assert.equal(r.line.state, 'connected'); assert.equal(r.w.connects, 1, 'the question was not cut off'); assert.equal(r.got.at(-1), 131);
});
// (what a Garmin does in Chrome on Android: Bluetooth's "unlikely error" for the first order, on every new connection; the one after it is taken)
test('a watch that refuses the first order to send its heartbeats is asked again on the same connection', async () => {
  for (const refuses of [1, 2, 6]) { const r = wrist({ refuses }); r.line.take(r.w); await r.run(refuses > 2 ? 9000 : 4000); assert.equal(r.line.state, 'connected', refuses + ' refused'); assert.equal(r.w.connects, 1); assert.equal(r.w.orders, refuses + 1); assert.equal(r.got.at(-1), 131); assert.equal(r.notes.length, 0, 'and nobody hears of it'); }
  const s = wrist({ refuses: 1 }); s.w.name = 'HRM 12'; s.line.take(s.w); await s.run(5000); assert.equal(s.line.state, 'connected', 'a strap too'); assert.equal(s.w.connects, 1);
});
test('a watch that wants a private line first is asked for its battery, and then sends', async () => {
  const r = wrist({ wants: true }); r.line.take(r.w); await r.run(12000); assert.equal(r.line.state, 'connecting'); assert.equal(r.w.reads, 0, 'not at once'); await r.run(12000); assert.equal(r.line.state, 'connected'); assert.equal(r.w.connects, 2); assert.equal(r.w.reads, 1); assert.equal(r.got.at(-1), 131);
});
test('a watch that refuses for good: what happened stands there while it is tried, and then what to do', async () => {
  const r = wrist({ refuses: 1e9 }); r.line.take(r.w); await r.run(15000); assert.equal(r.line.state, 'connecting'); assert.match(r.line.note, /^Forerunner 165 answers, but sends no numbers yet/); assert.match(r.line.details, /^1 try in \d+ s · connected 1 time · last: no numbers \(NotSupportedError: GATT Error Unknown, refused 8 times\)/);
  await r.run(100000); assert.equal(r.line.state, 'error'); assert.match(r.line.error, /would not send its heart rate.*Garmin Connect too.*Virtual Run/); assert.ok(r.w.connects >= 5 && r.w.connects <= 9, 'connections: ' + r.w.connects); assert.ok(r.w.reads >= 2 && r.w.reads < r.w.connects, 'asked for its battery on some of them: ' + r.w.reads);
  const n = r.w.connects; r.w.refuses = 0; r.line.take(r.w); await r.run(4000); assert.equal(r.line.state, 'connected'); assert.equal(r.w.connects, n + 1); assert.equal(r.line.details, '');
});
test('a trainer that refuses once is asked again as well', async () => {
  const clock = new Clock(), dev = Object.assign(new Device(clock, { services: ftms() }), { refuses: 1 }), s = new Sensor('trainer', { onData() {}, onLost() {}, clock }); s.open(dev); await clock.run(3000); assert.equal(s.up, true); assert.equal(dev.connects, 1); s.close();
});
test('a watch that says nothing at first is asked once more; one that stays silent is kept, after one new connection', async () => {
  const r = wrist({ stuck: true }); r.line.take(r.w); await r.run(5000); assert.equal(r.line.state, 'connected'); assert.equal(r.got.length, 0); await r.run(5000); assert.equal(r.got.at(-1), 131); assert.equal(r.w.connects, 1);
  // (a watch whose broadcast is started again in the meantime needs a new connection for it: so there are some, more and more seldom, and then no more)
  const q = wrist(); q.line.take(q.w); await q.clock.run(20000); assert.equal(q.line.state, 'connected'); assert.equal(q.w.connects, 2); assert.match(q.line.details, /^connected 2 times, but no heartbeat for 1\d s · asked again \d times/);
  await q.clock.run(100000); assert.ok(q.w.connects <= 4, 'connections: ' + q.w.connects); assert.ok(q.w.orders <= 16, 'orders in two minutes: ' + q.w.orders); await q.clock.run(1800000); const n = q.w.connects; assert.ok(n <= 7, 'connections: ' + n); await q.clock.run(1800000); assert.equal(q.w.connects, n, 'then it is only asked'); assert.equal(q.line.state, 'connected');
  await q.run(3000); assert.equal(q.got.at(-1), 131, 'and the first heartbeat still arrives'); assert.equal(q.line.details, '');
});
test('a watch is not asked for its battery; a strap that hangs up when asked is not asked again', async () => {
  const r = wrist({ shy: true }); r.line.take(r.w); await r.run(60000); assert.equal(r.w.reads, 0); assert.equal(r.w.connects, 1);
  const s = wrist({ shy: true }); s.w.name = 'HRM 12'; s.line.take(s.w); await s.run(60000); assert.equal(s.line.state, 'connected'); assert.equal(s.w.reads, 1); assert.equal(s.w.connects, 2); assert.equal(s.got.at(-1), 131);
  const t = wrist(); t.w.name = 'HRM 12'; t.line.take(t.w); await t.run(10000); assert.equal(t.line.battery, 70, 'any other strap tells it');
});
test('a phone that never says what the watch can do: its own words, and a new connection', async () => {
  const r = wrist({ deaf: true }); r.line.take(r.w); await r.run(17000); assert.match(r.line.note, /^Forerunner 165 answers, but does not say what it can do yet/); assert.match(r.line.details, /^1 try in 1\d s · connected 1 time · last: no list/); await r.run(100000); assert.equal(r.line.state, 'error'); assert.match(r.line.error, /Switch .*Bluetooth off and on/);
  r.w.deaf = false; r.line.take(r.w); await r.run(4000); assert.equal(r.line.state, 'connected'); assert.equal(r.got.at(-1), 131);
});
test('a watch that only takes the order after a long rest gets it on the third connection, and at once the next time', async () => {
  const r = wrist({ rest: 4500 }); r.line.take(r.w); await r.run(60000); assert.equal(r.line.state, 'connected'); assert.equal(r.w.connects, 3); assert.equal(r.w.reads, 1, 'its battery was asked for once, on the second'); assert.equal(r.got.at(-1), 131);
  const n = r.w.connects; r.line.stop(); await r.run(1000); r.line.take(r.w); await r.run(25000); assert.equal(r.line.state, 'connected'); assert.equal(r.w.connects, n + 1, 'what worked is tried first');
});
test('every step is written down, and the same one again is only counted', async () => {
  const clock = new Clock(), w = watch(clock, { refuses: 2 }), out = []; const bt = { requestDevice: async () => w }, radio = browserRadio({ onData() {}, clock, bt, support: () => ({ ok: true }), log: (...a) => out.push(a.join(' ')) }); radio.connect('hr'); for (let t = 0; t < 5; t++) { w.beat(99); await clock.run(1000); }
  const text = radio.story(); for (const x of [/0\.0 {2}hr: the list of devices is open/, /hr: picked Forerunner 165/, /hr: connecting/, /the line stands after 0\.3 s/, /offers its heart rate/, /Turning on 0x2a37: refused \(GATT Error Unknown\.\) {2}\(2 times, until/, /it is going to send 0x2a37/, /first numbers: 00 63/, /connected in/]) assert.match(text, x); assert.ok(out.length >= 9);
  const d = new Diary(clock, 5); for (let i = 0; i < 9; i++) d.add('line ' + i); assert.equal(d.text().split('\n').length, 5); assert.match(d.text(), /line 8$/); radio.disconnect('hr'); assert.match(radio.story(), /let go of$/);
  setAbout('version ab12'); assert.match(where('Chrome/144 Android'), /^Chrome 144, Android, version ab12$/); setAbout('');
});
test('a watch that has gone without a word is noticed', async () => {
  const r = wrist(); r.line.take(r.w); await r.run(20000); r.w.mute = true; const n = r.w.connects; await r.clock.run(200000); assert.ok(r.w.connects > n, 'a new connection is tried'); r.w.mute = false; await r.run(60000); assert.equal(r.line.state, 'connected'); assert.equal(r.got.at(-1), 131);
});
test('a watch that never offers it, or never answers: what to do, and what happened', async () => {
  const r = wrist({ slowList: 1e9 }); r.line.take(r.w); await r.clock.run(80000); assert.equal(r.line.state, 'connecting'); await r.clock.run(25000); assert.equal(r.line.state, 'error'); assert.match(r.line.error, /^Your Forerunner 165 is there, but does not offer its heart rate/); assert.match(r.line.details, /^\d+ tries in \d+ s · connected \d+ times · last: not in its list/);
  const n = r.w.connects; await r.clock.run(60000); assert.equal(r.w.connects, n, 'then it is quiet'); const q = wrist(); q.w.there = false; q.line.take(q.w); await q.clock.run(5000); q.line.stop(); const k = q.w.connects; await q.clock.run(60000); assert.equal(q.line.state, 'idle'); assert.equal(q.w.connects, k, 'Stop stops it');
  const lamp = wrist({ slowList: 1e9 }); lamp.w.name = 'Lamp'; lamp.line.take(lamp.w); await lamp.clock.run(32000); assert.equal(lamp.line.error, 'This device sends no heart rate.');
});
test('the words for it', () => {
  for (const n of ['Forerunner 165', 'FR165', 'fēnix 7', 'fenix 8', 'Venu 3', 'vívoactive 5', 'Instinct 2X', 'COROS PACE 3', 'Polar Vantage V3', 'Pixel Watch 3']) assert.ok(WATCH.test(n), n); for (const n of ['HRM-Dual:123456', 'HRM-Pro+', 'Polar H10 A1B2', 'TICKR 3F', 'WHOOP 4C', 'Heart rate monitor', '']) assert.ok(!WATCH.test(n), n);
  const win = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Safari/537.36 Edg/144.0.0.0', phone = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/144.0.0.0 Mobile Safari/537.36'; assert.equal(where(win), 'Edge 144, Windows'); assert.equal(where(phone), 'Chrome 144, Android');
  const t = { tries: 9, links: 9, secs: 92, last: 'list', error: 'NotFoundError' }; assert.match(advice('hr', 'Forerunner 165', t, phone), /to this phone yet.*Bluetooth off and on.*press Connect\.$/); assert.match(advice('hr', 'Forerunner 165', { ...t, last: 'drop' }, win), /did not hold.*list of Windows, remove it there/); assert.match(advice('hr', 'Forerunner 165', { ...t, links: 0, last: 'link' }, phone), /did not answer.*Hold it close/); assert.equal(details(t, win), '9 tries in 92 s · connected 9 times · last: not in its list (NotFoundError) · Edge 144, Windows');
  assert.match(trying('hr', '', { last: 'link' }), /^No answer from your watch or strap yet/); assert.match(advice('hr', 'Polar H10', { ...t, last: 'link' }, phone), /wet its contacts/);
});

// ================================================================ in the app
test('app: choose from a list, ride, and next time it connects by itself', async () => {
  const r = rig(), dev = new Device(r.clock, { id: 'T1', name: 'KICKR CORE', services: ftms() }), other = new Device(r.clock, { id: 'T2', name: 'NEO 2T', services: ftms() }), h = new Device(r.clock, { id: 'H1', name: 'HRM', services: strap() }); r.radio.about = [dev, other, h];
  r.keeper.start(); await r.clock.run(5000); assert.equal(r.radio.asked.length, 0, 'nothing remembered: no search at all');
  r.keeper.connect('trainer'); await r.clock.run(2000); assert.deepEqual(r.state.found.map((d) => d.name).sort(), ['KICKR CORE', 'NEO 2T'], 'trainers only'); assert.equal(r.state.bt, 'on');
  r.keeper.pick('T1'); await r.clock.run(2000); assert.equal(r.state.trainer.state, 'connected'); assert.equal(r.state.choosing, null); assert.deepEqual(r.kept.v.trainer, { id: 'T1', name: 'KICKR CORE' });
  dev.ride(200, 85); assert.equal(r.data.at(-1)[0], 'trainer'); assert.equal(r.data.at(-1)[1].power, 200);
  const n = r.radio.asked.length; await r.clock.run(60000); assert.equal(r.radio.asked.length, n, 'connected: no more searching');
  // the next day
  const q = rig(r.kept.v), d2 = new Device(q.clock, { id: 'T1', name: 'KICKR CORE', services: ftms(), there: false }); q.radio.about = [other, d2].map((d) => (d === other ? new Device(q.clock, { id: 'T2', name: 'NEO 2T', services: ftms() }) : d)); q.keeper.start(); await q.clock.run(40000);
  assert.equal(q.state.trainer.state, 'looking'); assert.equal(q.state.trainer.name, 'KICKR CORE'); d2.there = true; await q.clock.run(27000); assert.equal(q.state.trainer.state, 'connected'); assert.equal(q.radio.about[0].gatt.connected, false, 'the neighbour’s trainer is left alone');
});
test('app: trainer and strap come back together, one search at a time', async () => {
  const mem = { trainer: { id: 'T1', name: 'KICKR' }, hr: { id: 'H1', name: 'HRM' } }, r = rig(mem), t = new Device(r.clock, { id: 'T1', services: ftms() }), h = new Device(r.clock, { id: 'H1', name: 'HRM', services: strap() }); r.radio.about = [t, h];
  const beat = async (ms) => { for (let t = 0; t < ms; t += 1000) { h.beat(120); await r.clock.run(1000); } };
  r.keeper.start(); await beat(12000); assert.equal(r.state.trainer.state, 'connected'); assert.equal(r.state.hr.state, 'connected'); assert.equal(r.state.hr.battery, 88);
  // the trainer sleeps for ten minutes, then somebody pedals
  t.there = false; t.drop(); await r.clock.run(600000); assert.equal(r.state.trainer.state, 'looking'); assert.equal(r.state.hr.state, 'connected'); t.there = true; await r.clock.run(40000); assert.equal(r.state.trainer.state, 'connected');
  // while the strap is on, the radio is left alone most of the time
  t.there = false; t.drop(); await r.clock.run(400000); const from = r.clock.t, k = r.radio.asked.length; await r.clock.run(320000); assert.ok(r.radio.asked.length - k <= 11, 'searches in ' + (r.clock.t - from) / 1000 + ' s: ' + (r.radio.asked.length - k));
});
test('app: a short drop is back within seconds', async () => {
  const r = rig({ trainer: { id: 'T1', name: 'KICKR' } }), t = new Device(r.clock, { id: 'T1', services: ftms() }); r.radio.about = [t]; r.keeper.start(); await r.clock.run(8000); r.keeper.setGrade(0.04, 0.004); await r.clock.run(1000); t.wrote.length = 0;
  t.drop(); await r.clock.run(2000); assert.equal(r.state.trainer.state, 'connected'); assert.deepEqual(t.wrote.map((w) => w[0]), [0, 7, 0x11], 'and gets its hill back'); assert.equal(t.wrote.at(-1)[3], 400 & 255);
});
test('app: Bluetooth switched off is noticed, and it goes on by itself once it is on', async () => {
  const r = rig({ trainer: { id: 'T1', name: 'KICKR' } }), t = new Device(r.clock, { id: 'T1', services: ftms() }); r.radio.about = [t]; r.radio.on = false; r.keeper.start(); await r.clock.run(10000); assert.equal(r.state.bt, 'off'); assert.ok(r.radio.asked.length <= 5, 'asked ' + r.radio.asked.length);
  r.radio.on = true; await r.clock.run(8000); assert.equal(r.state.bt, 'on'); assert.equal(r.state.trainer.state, 'connected');
  const q = rig(); q.radio.has = false; q.keeper.connect('trainer'); await q.clock.run(4000); assert.equal(q.state.bt, 'none');
});
test('app: a device that changed its address is known by its name, unless two have it', async () => {
  const r = rig({ hr: { id: 'OLD', name: 'Watch 7' } }), w = new Device(r.clock, { id: 'NEW', name: 'Watch 7', services: strap() }); r.radio.about = [w]; r.keeper.start(); await r.clock.run(12000); assert.equal(r.state.hr.state, 'connected'); assert.equal(r.kept.v.hr.id, 'NEW');
  const q = rig({ trainer: { id: 'OLD', name: 'KICKR' } }), a = new Device(q.clock, { id: 'A', services: ftms() }), b = new Device(q.clock, { id: 'B', services: ftms() }); q.radio.about = [a, b]; q.keeper.start(); await q.clock.run(60000); assert.equal(q.state.trainer.state, 'looking'); assert.equal(a.connects + b.connects, 0);
});
test('app: choosing while it looks for another; a choice that fails; forget; all devices', async () => {
  const r = rig({ trainer: { id: 'OLD', name: 'Old one' } }), t = new Device(r.clock, { id: 'T1', name: 'Tacx', services: ftms() }), odd = new Device(r.clock, { id: 'X', name: 'Odd', services: { 0x1812: {} } }); r.radio.about = [t, odd]; r.keeper.start(); await r.clock.run(5000); assert.equal(r.state.trainer.state, 'looking'); assert.equal(r.state.trainer.known, 'Old one');
  r.keeper.choose('trainer'); await r.clock.run(2000); assert.deepEqual(r.state.found.map((d) => d.id), ['T1']); r.keeper.choose('trainer', true); await r.clock.run(2000); assert.deepEqual(r.state.found.map((d) => d.id).sort(), ['T1', 'X']);
  r.keeper.pick('X'); await r.clock.run(7000); assert.equal(r.state.trainer.state, 'error'); assert.match(r.state.trainer.error, /not a trainer/); assert.equal(r.kept.v.trainer.id, 'OLD', 'what did not work is not remembered');
  r.keeper.choose('trainer'); await r.clock.run(2000); r.keeper.pick('T1'); await r.clock.run(3000); assert.equal(r.state.trainer.state, 'connected'); assert.equal(r.kept.v.trainer.id, 'T1');
  r.keeper.disconnect('trainer'); await r.clock.run(1000); assert.equal(r.state.trainer.state, 'idle'); assert.equal(r.state.trainer.known, 'Tacx'); assert.equal(t.gatt.connected, false); r.keeper.connect('trainer'); await r.clock.run(5000); assert.equal(r.state.trainer.state, 'connected', 'Connect takes the remembered one, without a list');
  r.keeper.forget('trainer'); await r.clock.run(1000); assert.equal(r.kept.v.trainer, null); assert.equal(r.state.trainer.known, ''); await r.clock.run(60000); assert.equal(r.radio.req, null);
});
test('app: the list closed, the laptop slept, the app closed', async () => {
  const r = rig({ trainer: { id: 'T1', name: 'KICKR' } }), t = new Device(r.clock, { id: 'T1', services: ftms(), there: false }); r.radio.about = [t]; r.keeper.choose('hr'); await r.clock.run(1000); r.keeper.done(); await r.clock.run(2000); assert.equal(r.radio.req, null);
  r.keeper.start(); await r.clock.run(3600000); const k = r.radio.asked.length; t.there = true; r.keeper.awake(); await r.clock.run(5000); assert.equal(r.state.trainer.state, 'connected', 'at once after the laptop slept'); assert.ok(k < 200, 'searches in an hour: ' + k);
  r.keeper.setGrade(0.07); await r.clock.run(500); r.keeper.close(); await r.clock.run(3000); assert.equal(t.wrote.at(-1)[3] | t.wrote.at(-1)[4] << 8, 0, 'the hill is taken off'); assert.equal(t.gatt.connected, false); await r.clock.run(60000); assert.equal(r.radio.req, null);
});

// ---------------------------------------------------------------- the browser's own list (page/shell.js, web.js)
const browser = (clock, kept, bt) => { const r = { said: 0, kept: { v: kept || null, get() { return this.v; }, set(v) { this.v = JSON.parse(JSON.stringify(v)); } } }; r.b = browserRadio({ onData: (d) => { r.data = d; }, onChange: () => r.said++, store: r.kept, clock, bt, support: () => ({ ok: true }) }); return r; };
test('browser: picked in its list, known by name the next time, let go of', async () => {
  const clock = new Clock(), t = new Device(clock, { id: 'T1', name: 'KICKR', services: ftms() }), asked = []; let give = () => t; const bt = { requestDevice: async (o) => { asked.push(o); return give(); } }, r = browser(clock, null, bt), l = r.b.lines.trainer;
  r.b.connect('trainer'); await clock.run(2000); assert.equal(l.state, 'connected'); assert.equal(asked[0].filters.length, 3); t.ride(180, 85); assert.equal(r.data.power, 180); assert.deepEqual(r.kept.v.trainer, { id: 'T1', name: 'KICKR' }); assert.equal(r.b.known('trainer'), 'KICKR');
  t.drop(); await clock.run(3000); assert.equal(l.state, 'connected', 'back after a drop'); assert.equal(asked.length, 1, 'without the list');
  r.b.disconnect('trainer'); assert.equal(l.state, 'idle'); assert.equal(r.b.known('trainer'), 'KICKR', 'its name stays');
  give = () => { throw err('NotFoundError', 'User cancelled the requestDevice() chooser.'); }; r.b.connect('trainer'); await clock.run(100); assert.equal(l.state, 'idle', 'the list was closed: nothing to say');
  give = () => { throw err('SecurityError', 'Access to the feature "bluetooth" is disallowed by permissions policy.'); }; r.b.connect('trainer'); await clock.run(100); assert.equal(l.state, 'error'); assert.match(l.error, /own browser tab/);
  const next = browser(clock, r.kept.v, bt); await next.b.start(); await clock.run(60000); assert.equal(next.b.lines.trainer.state, 'idle', 'a browser that forgets: it has to be picked again'); assert.equal(next.b.known('trainer'), 'KICKR');
});
test('browser: one that remembers devices waits for them and connects by itself', async () => {
  const clock = new Clock(), t = new Device(clock, { id: 'T1', name: 'KICKR', services: ftms(), there: false }); let ears = 0; t.watchAdvertisements = async ({ signal }) => { ears++; signal.addEventListener('abort', () => { ears--; }); };
  const bt = { requestDevice: async () => t, getDevices: async () => [t] }, r = browser(clock, { trainer: { id: 'T1', name: 'KICKR' } }, bt), l = r.b.lines.trainer;
  await r.b.start(); await clock.run(300000); assert.equal(l.state, 'looking'); assert.equal(ears, 1, 'one ear at a time'); assert.equal(t.connects, 0, 'no calls into the blue');
  t.there = true; t.say('advertisementreceived', {}); await clock.run(3000); assert.equal(l.state, 'connected'); assert.equal(ears, 0);
  r.b.disconnect('trainer'); await clock.run(1000); const next = browser(clock, r.kept.v, bt); await next.b.start(); await clock.run(30000); assert.equal(next.b.lines.trainer.state, 'idle', 'let go of on purpose: not looked for');
  next.b.connect('trainer'); await clock.run(3000); assert.equal(next.b.lines.trainer.state, 'connected'); assert.ok(!next.kept.v.trainer.off, 'picked again: looked for again');
  t.there = false; t.drop(); await clock.run(60000); assert.equal(next.b.lines.trainer.state, 'looking'); next.b.disconnect('trainer'); await clock.run(2000); assert.equal(ears, 0, 'nobody listens any more');
});
