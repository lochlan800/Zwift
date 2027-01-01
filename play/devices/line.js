// Keeps one sensor connected: patient tries when it is picked, and when the line drops, again and again until it is back or the
// rider lets go of it. The browser version and the laptop app both use it. The app also knows how to search (`seek`): a trainer
// that slept, or was switched off and on, has to be seen again before a computer can connect to it.
//
// States: idle · connecting (just picked) · connected · reconnecting (lost it, trying) · looking (searching until it shows up) · error

import { Sensor, realClock, nameOf } from './sensor.js';
import { trying, advice, details, WATCH } from './trouble.js';

// How long to go on trying when it was just picked, before saying that it does not work (and three times at least). A watch that is still
// being paired comes and goes for a while, and a phone needs a moment to learn that it sends its heart rate now.
const TRIES = 3, patience = (kind, name, last) => (kind === 'hr' ? (last === 'list' && !WATCH.test(name) ? 20000 : 90000) : last === 'list' ? 0 : 40000);
const SETTLE = 300;                                      // the browser's search ends first: a connection opened in the middle of that often fails
const PAUSES = [300, 1000, 2000, 4000, 6000, 8000];      // before each try once it is lost; then the last one for ever
const DIRECT = 2, QUICK_MS = 8000;                       // with `seek`: tries without searching first, and how long each may take

export class Line {
  /** seek(line): searches until the device of this line shows up, gives the device to connect to (null: stop) */
  constructor(kind, { onData, onChange = () => {}, clock = realClock, log = () => {}, seek = null, sensor = null }) {
    this.kind = kind; this.clock = clock; this.log = (...a) => log(kind + ':', ...a); this.changed = () => onChange(this); this.seek = seek;
    this.sensor = sensor || new Sensor(kind, { onData, onChange: this.changed, onLost: () => this._again(), clock, log });
    this.state = 'idle'; this.error = ''; this.note = ''; this.small = ''; this.name = ''; this.device = null; this.job = 0; this.drops = 0;   // job: every new effort gets a number, and an older one ends as soon as it sees a newer
  }
  get profile() { return this.sensor.profile; }
  get battery() { return this.sensor.battery; }
  get canControl() { return this.sensor.canControl; }
  /** the small print: what happened so far, while it does not work */
  get details() { return this.small || (this.state === 'connected' || this.state === 'reconnecting' ? this.sensor.silent || '' : ''); }
  get active() { return this.state !== 'idle' && this.state !== 'error'; }   // it has a device and holds on to it

  _set(state, error = '') { if (this.state === state && this.error === error) return; this.state = state; this.error = error; this.note = ''; if (state !== 'error') this.small = ''; this.changed(); }

  /** connect to a device that was just picked; true when it worked */
  async take(device, name = '') {
    this.sensor.close(); const job = ++this.job; this.device = device; this.name = name || nameOf(device) || (this.kind === 'hr' ? 'Heart rate monitor' : 'Trainer');
    if (this.sensor.afresh) this.sensor.afresh(device); this.log('picked', this.name); this.state = ''; this._set('connecting'); const t0 = this.clock.now(), tale = { tries: 0, links: 0, secs: 0, last: '', error: '', text: '', times: 0 };   // tale: what happened so far (last: how far the last try got, see sensor.js; times: how often its last order was refused)
    await this.clock.wait(SETTLE);
    while (this.job === job) {
      tale.tries++;
      try { await this.sensor.open(device); if (this.job !== job) return false; this.log('connected'); this._set('connected'); return true; }
      catch (e) {
        if (this.job !== job) return false; const gone = this.clock.now() - t0; this.log(`try ${tale.tries}:`, e && e.message);
        tale.last = (e && e.step) || 'link'; if (tale.last !== 'link') tale.links++; tale.secs = Math.round(gone / 1000); tale.error = (e && e.name !== 'Error' && e.name) || ''; tale.text = tale.error ? String((e && e.message) || '') : ''; tale.times = (e && e.times) || 0;
        this.small = details(tale); if (tale.tries >= TRIES && gone > patience(this.kind, this.name, tale.last)) { this._set('error', advice(this.kind, this.name, tale)); return false; }
        this.note = trying(this.kind, this.name, tale); this.changed();
      }
      await this.clock.wait(PAUSES[Math.min(tale.tries, 3)]);
    }
    return false;
  }

  /** a device known from another day: search until it shows up, then connect (needs `seek`) */
  wake(name = '') { if (name) this.name = name; this._again(true); }

  /** nothing to connect to: say why (nothing: all is well), unless it is holding on to a device */
  fail(text = '') { if (!this.active) this._set(text ? 'error' : 'idle', text); }

  /** let go */
  stop() { this.job++; if (this.active) this.log('let go of'); this.sensor.close(); this._set('idle'); }

  /** the computer has slept, or the rider asks: don't sit out a long pause */
  nudge() { if (this.state === 'reconnecting') this._again(); }

  async _again(first = false) {
    const job = ++this.job; if (!first) { if (this.state === 'connected') this.drops++; this._set('reconnecting'); }
    for (let n = first ? DIRECT : 0; this.job === job; n++) {
      if (n || !first) await this.clock.wait(PAUSES[Math.min(first ? 1 : n, PAUSES.length - 1)]);
      if (this.job !== job) return;
      if (this.seek && n >= DIRECT) {
        this._set('looking'); const d = await this.seek(this); if (this.job !== job) return;
        if (!d) { this._set('idle'); return; }
        this.device = d; this.name = nameOf(d) || this.name; this._set('reconnecting'); first = false;
      }
      try { await this.sensor.open(this.device, this.seek && n < DIRECT ? QUICK_MS : undefined); if (this.job === job) { this.log('connected again'); this._set('connected'); } return; }
      catch (e) { if (this.job !== job) return; this.log(`again ${n + 1}:`, e && e.message); }   // (whatever it says: it was the right device before, so a try that goes wrong is only that)
    }
  }
}
