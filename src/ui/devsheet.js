// The sheet "Pair devices", the devices card on the home page, the Bluetooth button of the ride, and what is said to a rider whose
// trainer is waited for. In a browser the browser itself shows the list of devices; in the laptop and phone app (devices.radio) it is here.
// Where a browser's page remembers what was used last (`known`), one press on the home page brings up the browser's list for it.

import { SUPPORT_TEXT } from '../devices/ble.js';

const $ = (id) => document.getElementById(id);
const STATE = { idle: 'Not connected', connecting: 'Connecting…', connected: 'Connected', reconnecting: 'Reconnecting…', looking: 'Looking for it…', error: 'Not connected' };
const ABOUT = { trainer: 'Smart trainers (FTMS), power meters, or a speed sensor on a classic trainer', hr: 'Any Bluetooth heart-rate strap, or a watch that broadcasts its heart rate' };
const WAKE = { trainer: 'Pedal a few strokes to wake it up; it connects by itself.', hr: 'Put it on (a watch: start its broadcast again); it connects by itself.' };
const HOME = 'Ride with your own turbo trainer, power meter or heart-rate strap over Bluetooth.';
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/** pause: called when the sheet opens during a ride */
export function deviceSheet({ devices, pause }) {
  const app = devices.radio || null, sheet = $('devices'), warn = $('dvWarn'), how = $('dvHow'), diff = $('dvDiff'), diffR = $('dvDiffR'), diffV = $('dvDiffV'), prompt = $('pedalPrompt');
  const rows = [['dvTrainer', devices.trainer, 'trainer'], ['dvHrm', devices.hrm, 'hr']].map(([id, sensor, kind]) => { const row = $(id); return { row, sensor, kind, q: (k) => row.querySelector(`[data-k="${k}"]`), key: '' }; });

  // ---------------------------------------------------------------- how much of the hills
  const showDiff = () => { diffR.value = Math.round(devices.difficulty * 100); diffV.textContent = diffR.value + '%'; };
  try { const d = parseFloat(localStorage.getItem('hb.difficulty')); if (Number.isFinite(d)) devices.difficulty = d; } catch (e) { /* ignore */ }
  showDiff();
  diffR.addEventListener('input', () => { devices.difficulty = diffR.value / 100; diffV.textContent = diffR.value + '%'; try { localStorage.setItem('hb.difficulty', String(devices.difficulty)); } catch (e) { /* ignore */ } });

  // ---------------------------------------------------------------- one line of the sheet
  const holds = (st) => st === 'connected' || st === 'connecting' || st === 'reconnecting' || st === 'looking';
  const beating = (kind) => (kind !== 'hr' || devices.get('hr', 6000) != null ? '' : ' · waiting for the first heartbeat. Is it on your wrist or chest, and a watch still broadcasting?');
  function show({ row, sensor, kind, q }) {
    const st = sensor.state, choosing = !!app && app.choosing === kind;
    row.classList.toggle('on', st === 'connected'); row.classList.toggle('busy', choosing || st === 'connecting' || st === 'reconnecting' || st === 'looking'); row.classList.toggle('err', st === 'error' && !choosing);
    q('state').textContent = choosing ? 'Searching…' : STATE[st] || st;
    q('sub').textContent = choosing ? ABOUT[kind] : st === 'error' ? sensor.error
      : st === 'connected' ? `${sensor.name}${beating(kind) || ` · ${sensor.profile}${sensor.battery != null ? ` · battery ${sensor.battery}%` : ''}${kind === 'trainer' && sensor.canControl ? ' · hills on' : ''}`}`
        : st === 'connecting' ? sensor.note || `${sensor.name}. The first time can take a minute`
        : st === 'reconnecting' || st === 'looking' ? `${sensor.name || sensor.known}. ${WAKE[kind]}`
          : !sensor.known ? ABOUT[kind] : app ? `${sensor.known}: press Connect to use it again` : `Last time: ${sensor.known}. Press Connect and pick it in the list`;
    const small = st !== 'idle' && !choosing ? sensor.details : ''; q('tale').textContent = small ? 'Details: ' + small : ''; q('tale').classList.toggle('hidden', !small);
    const b = q('btn'), on = choosing || holds(st); b.textContent = choosing || st === 'looking' || st === 'reconnecting' || st === 'connecting' ? 'Stop' : st === 'connected' ? 'Disconnect' : 'Connect'; b.classList.toggle('sec', on);
  }
  // the app's own list of what is about, and what else can be done
  function list(r) {
    const { kind, sensor, q } = r, choosing = app.choosing === kind, st = sensor.state, key = JSON.stringify([choosing, app.all, app.wanted, app.bt, choosing ? app.found : 0, st, sensor.known]); if (key === r.key) return; r.key = key;
    const box = q('found'), links = q('links'), had = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.id : null; box.textContent = ''; links.textContent = '';
    if (choosing && app.bt !== 'off' && app.bt !== 'none') {
      box.append(el('p', 'dv-note', app.found.length ? 'Pick yours:' : kind === 'trainer' ? 'Pedal a few strokes so your trainer wakes up. It shows up here within seconds.' : 'Put the strap on (or switch on “broadcast heart rate” on a watch). It shows up here within seconds.'));
      for (const d of app.found) {
        const b = el('button', 'dv-dev'); b.type = 'button'; b.dataset.id = d.id; b.append(el('b', '', d.name || `No name (…${d.id.slice(-5)})`), el('span', '', app.wanted === d.id ? 'Connecting…' : 'Connect')); b.disabled = app.wanted === d.id;
        b.addEventListener('click', () => devices.pick(d.id)); box.append(b); if (had === d.id) b.focus({ preventScroll: true });
      }
    }
    const link = (text, fn) => { const b = el('button', 'dv-link', text); b.type = 'button'; b.addEventListener('click', fn); links.append(b); };
    if (choosing) link(app.all ? 'Show only ' + (kind === 'trainer' ? 'trainers and sensors' : 'heart-rate straps') : 'Not in the list? Show every Bluetooth device', () => devices.choose(kind, !app.all));
    else if (sensor.known || holds(st)) { if (st !== 'connecting') { link('Choose another', () => devices.choose(kind)); link('Forget this one', () => devices.forget(kind)); } }
    box.classList.toggle('hidden', !box.childNodes.length); links.classList.toggle('hidden', !links.childNodes.length);
  }

  // ---------------------------------------------------------------- everything
  const wants = () => app && (app.choosing || holds(devices.trainer.state) || holds(devices.hrm.state) || !sheet.classList.contains('hidden'));
  function warning() {
    const sup = devices.support(); let text = sup.ok ? '' : SUPPORT_TEXT[sup.reason] || '', key = text;
    if (app && wants() && app.bt === 'off') text = 'Bluetooth is switched off. Switch it on, and your trainer connects by itself.';
    if (app && wants() && app.bt === 'none') text = 'No Bluetooth found. If this computer has it, switch it on in the settings; if not, a small Bluetooth USB stick does the job.';
    key = text; if (warn.dataset.key === key) return; warn.dataset.key = key; warn.textContent = text; warn.classList.toggle('hidden', !text);
    if (app && text) { const b = el('button', 'dv-link', 'Open the Bluetooth settings'); b.type = 'button'; b.addEventListener('click', () => devices.settings()); warn.append(el('br'), b); }
  }
  function update() {
    for (const r of rows) { show(r); if (app) list(r); }
    warning(); diff.classList.toggle('hidden', !devices.canControl);
    const t = devices.trainer, h = devices.hrm, S = [t.state, h.state], busy = S.some((x) => x === 'connecting' || x === 'reconnecting'), lost = !busy && S.includes('looking'), on = devices.connected || devices.hrConnected;
    const pill = $('devPill'), names = [devices.connected && t.name, devices.hrConnected && h.name].filter(Boolean).join(' + ');
    pill.className = 'dev-pill' + (busy || (lost && !on) ? ' busy' : on ? ' on' : S.includes('error') ? ' err' : '');
    pill.textContent = busy ? 'Connecting…' : on ? names : lost ? 'Looking for your ' + (t.state === 'looking' ? 'trainer…' : 'strap…') : 'Not connected';
    const known = !app && (t.state === 'idle' || t.state === 'error') && t.known;
    $('devLive').classList.toggle('hidden', !on); $('devHint').textContent = lost && !on ? WAKE[t.state === 'looking' ? 'trainer' : 'hr'] : known ? (t.state === 'error' && t.error) || 'Pedal a few strokes to wake your trainer, press Connect and pick it in the list.' : HOME;
    $('devQuick').classList.toggle('hidden', !known); if (known) $('devQuick').querySelector('span').textContent = 'Connect ' + known;
    $('devOpen').classList.toggle('sec', !!known); $('devOpen').querySelector('span').textContent = on || lost ? 'Manage devices' : known ? 'All devices' : 'Pair devices';
    const bt = $('btBtn'); bt.classList.toggle('on', on && !busy); bt.classList.toggle('busy', busy || (lost && !on));
    how.textContent = devices.source === 'speed'
      ? 'Your speed sensor drives the rider: the bike on screen matches your wheel speed. Add a power meter or smart trainer for road physics on hills.'
      : devices.connected
        ? `Your real watts drive the bike through road physics: your weight (set on the home page), gradient, rolling resistance and air drag, so you slow on climbs and speed up downhill.${devices.canControl ? ' Your trainer also gets harder on the hills.' : ''}`
        : 'Without a device the rider holds a steady 220 W. Connect a trainer or power meter and your real watts drive the bike through the same road physics: your weight, gradient, rolling resistance and air drag. With only a speed sensor, the rider matches your wheel speed.';
    waitText();
  }
  // the rider stands and waits: for the first pedal stroke, or for a trainer that is not there yet
  function waitText() {
    const t = devices.trainer, name = t.name || t.known || 'your trainer', off = app && (app.bt === 'off' || app.bt === 'none'), here = t.state === 'connected';
    $('ppTitle').textContent = here ? 'Start pedalling to ride' : off ? 'Bluetooth is switched off' : `Looking for ${name}`;
    $('ppText').textContent = here ? 'Your rider sets off as soon as the trainer sees you pedal' : off ? 'Switch it on, and your trainer connects by itself' : 'Pedal a few strokes to wake it up; it connects by itself';
    $('ppSolo').classList.toggle('hidden', here); prompt.classList.toggle('lost', !here);
  }
  $('ppSolo').addEventListener('click', () => devices.rideWithout()); $('devQuick').addEventListener('click', () => devices.connect('trainer'));

  for (const r of rows) r.q('btn').addEventListener('click', () => {
    if (app && app.choosing === r.kind) devices.done(); else if (holds(r.sensor.state)) devices.disconnect(r.kind); else devices.connect(r.kind);   // (in a browser the list of devices needs this click)
  });
  if (app || devices.story) {
    const p = $('dvReport'), said = p.querySelector('span'), box = p.querySelector('pre'), DONE = ' Copied. You can paste it into a message now.'; p.classList.remove('hidden');
    p.querySelector('button').addEventListener('click', async () => {
      if (app) { devices.report(); said.textContent = DONE; return; }
      // (it stands there as well: a picture of it does just as well, and where copying is not allowed it can be marked and copied by hand)
      const text = devices.story(); box.textContent = text; box.classList.remove('hidden'); box.scrollTop = box.scrollHeight; box.scrollIntoView({ block: 'nearest' });
      try { await navigator.clipboard.writeText(text); said.textContent = DONE; } catch (e) { said.textContent = ' Make a picture of this, or mark the text and copy it.'; }
    });
  }

  let back = null;
  function open() { back = document.activeElement; pause(); sheet.classList.remove('hidden'); if (app) devices.eager(); update(); $('dvClose').focus({ preventScroll: true }); }
  function close() { sheet.classList.add('hidden'); if (app) devices.done(); if (back && back.focus) back.focus({ preventScroll: true }); }
  $('devOpen').addEventListener('click', open); $('btBtn').addEventListener('click', open); $('dvClose').addEventListener('click', close);
  sheet.addEventListener('click', (e) => { if (e.target === sheet) close(); });
  devices.onChange(update); update(); setInterval(() => { if (!sheet.classList.contains('hidden')) rows.forEach(show); }, 1000);
  // somebody looks at the sheet or stands waiting: the app searches without long rests
  if (app) setInterval(() => { if (!document.hidden && (!sheet.classList.contains('hidden') || !prompt.classList.contains('hidden'))) devices.eager(); }, 15000);
  return { open, close, update, get isOpen() { return !sheet.classList.contains('hidden'); } };
}
