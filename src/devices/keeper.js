// The laptop and phone app's Bluetooth: finds sensors, remembers the ones you ride with, and gets them back by itself, when the
// app starts and whenever one was lost. It holds one line (line.js) for the trainer and one for the heart rate, and does all the
// searching for both, because a computer can only run one search at a time.
//
// `radio` is what really searches (the hidden page of the laptop app; made up in the tests):
//   request(options) → the chosen device, or an error · onList(list of { id, name }) is called while it runs · pick(id) · cancel()
// `store` keeps the remembered devices: get() / set(what). `send(what, …)` tells the game.

import { FILTERS, SERVICES, realClock, nameOf } from './sensor.js';
import { Line } from './line.js';

export const KINDS = ['trainer', 'hr'];
const CHOOSE_MS = 45000;          // a browser stops listening after a minute: start afresh before that
const CHOOSE_MOST = 300000;       // nobody picks anything for so long: stop
const OFF_MS = 1200;              // a search that ends sooner than this never began: Bluetooth is off
const BY_NAME_MS = 4000;          // some devices change their address: after this long a device of the same name will do

const word = (v) => (typeof v === 'string' ? v.slice(0, 80) : '');
const known = (v) => (v && word(v.id) ? { id: word(v.id), name: word(v.name) } : null);

export class Keeper {
  constructor({ radio, store, send = () => {}, clock = realClock, log = () => {}, sensors = null }) {
    this.radio = radio; this.store = store; this.send = send; this.clock = clock; this.log = log;
    const was = store.get() || {}; this.mem = {}; for (const k of KINDS) this.mem[k] = known(was[k]);
    this.bt = 'unknown';                                     // on · off · none (this computer has none) · unknown (not tried yet)
    this.choosing = null; this.all = false; this.found = new Map(); this.wanted = null; this.choseT = 0;
    this.run = null; this.waiting = {}; this.since = {}; this.pokes = 0; this.poked = null; this.eagerT = -1e9; this.telling = false;
    this.lines = {}; for (const kind of KINDS) this.lines[kind] = new Line(kind, { onData: (d) => send('data', kind, d), onChange: () => this._tell(), clock, log, seek: () => this._seek(kind), sensor: sensors && sensors[kind] });
    radio.onList = (list) => this._list(list);
    this._work();
  }

  // ---------------------------------------------------------------- what the game asks for
  /** the app has started: get everything back that was used last time */
  start() { for (const k of KINDS) if (this.mem[k]) this.lines[k].wake(this.mem[k].name); this._tell(); }

  /** the button "Connect": the remembered device, or a list to choose from */
  connect(kind) { if (!this.lines[kind]) return; if (this.mem[kind]) { if (this.choosing) this.done(); this.eager(); this.lines[kind].wake(this.mem[kind].name); } else this.choose(kind); }

  /** make a list of what is about; all: also what does not say that it is a trainer or a heart-rate strap */
  choose(kind, all = false) {
    if (!this.lines[kind]) return; if (this.choosing !== kind || this.all !== !!all) this.found.clear();
    this.choosing = kind; this.all = !!all; this.wanted = null; this.choseT = this.clock.now(); this._halt(); this._poke(); this._tell();
  }
  /** one of the list */
  pick(id) { if (!this.choosing || !this.found.has(id)) return; this.wanted = id; this._tell(); if (this.run && this.run.choose && this.run.seen.has(id)) this._take(id); }
  /** the list is closed */
  done() { if (!this.choosing) return; this.choosing = null; this.wanted = null; this.found.clear(); if (this.run && this.run.choose) this._halt(); this._poke(); this._tell(); }

  /** let go of it; it is still remembered */
  disconnect(kind) { if (!this.lines[kind]) return; this._leave(kind); this.lines[kind].stop(); this._poke(); }
  forget(kind) { if (!this.lines[kind]) return; this.mem[kind] = null; this._save(); this.disconnect(kind); this._tell(); }

  setGrade(grade, crr) { if (Number.isFinite(grade)) this.lines.trainer.sensor.setGrade(Math.max(-0.4, Math.min(0.4, grade)), Number.isFinite(crr) ? crr : 0.004); }

  /** somebody is looking at the list of devices, or waits to ride: search without long rests for a while */
  eager() { const fresh = this.clock.now() - this.eagerT > 20000; this.eagerT = this.clock.now(); if (fresh) this._poke(); }

  /** the computer was asleep: what was going on before counts for nothing */
  awake() { this.eager(); this._halt(); for (const k of KINDS) this.lines[k].nudge(); this._poke(); }

  /** everything is let go of (the app closes) */
  async close() { this.closed = true; this.choosing = null; for (const k of KINDS) { this._leave(k); } const t = this.lines.trainer; if (t.canControl) { t.sensor.setGrade(0, 0.004); await this.clock.wait(400); } for (const k of KINDS) this.lines[k].stop(); this._halt(); this._poke(); }

  snapshot() {
    const view = (k) => { const l = this.lines[k]; return { state: l.state, error: l.error, note: l.note, details: l.details, name: l.name, profile: l.profile, battery: l.battery, canControl: l.canControl, known: this.mem[k] ? this.mem[k].name || 'your device' : '' }; };
    return { bt: this.bt, choosing: this.choosing, all: this.all, searching: !!this.run, wanted: this.wanted, found: [...this.found.values()], trainer: view('trainer'), hr: view('hr') };
  }

  // ---------------------------------------------------------------- inside
  _tell() { if (this.telling) return; this.telling = true; Promise.resolve().then(() => { this.telling = false; this.send('state', this.snapshot()); }); }
  _save() { this.store.set({ trainer: this.mem.trainer, hr: this.mem.hr }); }
  _poke() { this.pokes++; if (this.poked) { const f = this.poked; this.poked = null; f(); } }
  // wait for something to change, or for so long at most
  _rest(ms, seen) { if (this.pokes !== seen) return Promise.resolve(); return new Promise((r) => { this.poked = r; if (ms < Infinity) this.clock.wait(ms).then(() => { if (this.poked === r) { this.poked = null; r(); } }); }); }

  // a line that lost its device asks for it: the answer comes when it has been seen again
  _seek(kind) { this._leave(kind); this.since[kind] = this.clock.now(); return new Promise((r) => { this.waiting[kind] = r; this._poke(); }); }
  _leave(kind) { const f = this.waiting[kind]; if (f) { delete this.waiting[kind]; f(null); } }

  async _work() {
    while (!this.closed) {
      const seen = this.pokes, now = this.clock.now();
      if (this.choosing && now - this.choseT > CHOOSE_MOST) this.done();
      const seek = KINDS.filter((k) => this.waiting[k]);
      // while a device is being connected to, the radio is left to it
      const busy = KINDS.some((k) => this.lines[k].state === 'connecting');
      if (busy || !(this.choosing || seek.length)) { await this._rest(busy ? 500 : Infinity, seen); continue; }
      const eager = now - this.eagerT < 60000, riding = KINDS.some((k) => this.lines[k].state === 'connected'), long = seek.length ? now - Math.min(...seek.map((k) => this.since[k])) : 0;
      // searching costs a connected trainer some of its radio time, and a laptop its battery: ever more gently
      const [listen, pause] = this.choosing ? [CHOOSE_MS, 300] : eager ? [25000, 500] : riding ? [12000, 20000] : long < 300000 ? [25000, 1000] : [15000, long < 3600000 ? 10000 : 30000];
      const how = await this._search(seek, listen); if (this.closed) return;
      await this._rest(how === 'off' ? 3000 : pause, seen);   // (no rest when something was asked for in the meantime)
    }
  }

  async _search(seek, listen) {
    const choose = this.choosing, kinds = choose ? [choose] : seek, run = this.run = { choose, kinds, seen: new Set(), t0: this.clock.now(), halted: false, for: choose };
    const optionalServices = [...new Set(kinds.flatMap((k) => SERVICES[k]))], opt = choose && this.all ? { acceptAllDevices: true, optionalServices } : { filters: kinds.flatMap((k) => FILTERS[k]), optionalServices };
    this._tell(); this.clock.wait(OFF_MS).then(() => { if (this.run === run) this._bt('on'); }); this.clock.wait(listen).then(() => { if (this.run === run) this._halt(); });
    let device = null, error = null; try { device = await this.radio.request(opt); } catch (e) { error = e; }
    const quick = this.clock.now() - run.t0 < OFF_MS; this.run = null; if (this.closed) return '';
    if (device) { this._bt('on'); this._got(run, device); return ''; }
    if (run.halted || !quick) { this._tell(); return ''; }
    const none = /adapter/i.test((error && error.message) || ''); if (this.bt !== (none ? 'none' : 'off')) this.log('search:', error && error.message); this._bt(none ? 'none' : 'off'); this._tell(); return 'off';
  }
  _bt(v) { if (this.bt !== v) { this.bt = v; this._tell(); } }
  _halt() { const r = this.run; if (r && !r.halted) { r.halted = true; this.radio.cancel(); } }
  _take(id) { const r = this.run; if (r && !r.halted && !r.picked) { r.picked = id; this.radio.pick(id); } }

  // what the search has seen so far
  _list(list) {
    const run = this.run; if (!run || run.halted || run.picked) return; this._bt('on');
    const L = list.map((d) => ({ id: word(d.id), name: nameOf(d) })).filter((d) => d.id); for (const d of L) run.seen.add(d.id);
    if (run.choose) {
      let news = false; for (const d of L) { const o = this.found.get(d.id); if (!o || o.name !== d.name && d.name) { this.found.set(d.id, d); news = true; } }
      if (this.wanted && run.seen.has(this.wanted)) this._take(this.wanted); else if (news) this._tell(); return;
    }
    for (const k of run.kinds) {
      const m = this.mem[k]; if (!m || !this.waiting[k]) continue; const same = L.filter((d) => m.name && d.name === m.name);
      const hit = L.find((d) => d.id === m.id) || (same.length === 1 && this.clock.now() - run.t0 >= BY_NAME_MS ? same[0] : null);
      if (hit) { run.for = k; this._take(hit.id); return; }
    }
    // (a list is only sent when something new turns up: look again when a name is enough)
    if (!run.later) { run.later = true; this.clock.wait(BY_NAME_MS + 100).then(() => { if (this.run === run) this._list([...L]); }); }
    run.last = L;
  }

  // the search gave us a device
  _got(run, device) {
    const kind = run.for, id = word(run.picked || device.id), name = nameOf(device) || (this.found.get(id) || {}).name || '';
    if (run.choose) {
      if (this.choosing !== kind) return; this.choosing = null; this.wanted = null; this.found.clear(); this._leave(kind);
      this.lines[kind].take(device, name).then((ok) => { if (ok) { this.mem[kind] = { id, name: this.lines[kind].name }; this._save(); this._tell(); } this._poke(); });
      return;
    }
    const f = this.waiting[kind]; if (!f) return; delete this.waiting[kind]; if (this.mem[kind] && this.mem[kind].id !== id) { this.mem[kind] = { id, name: name || this.mem[kind].name }; this._save(); } f(device);
  }
}
