// The card of the heart rate ride on the home page: 1. the strap or watch, 2. the number to keep, and then Ride. Nobody's number is
// guessed: the box stays empty until one is typed in (kept on this device), or picked from the three that come out of an age.
import { TARGET } from './steer.js';
import { HEART } from './coach.js';

const KEY = 'hb.hrt', [LOW, HIGH] = TARGET, clamp = (v) => Math.max(LOW, Math.min(HIGH, Math.round(v)));
// how a watch is made to send its heart rate (from the makers' own help pages, December 2026)
const WATCHES = [
  ['Chest strap', 'Put it on. Any Bluetooth strap works.'],
  ['Garmin', 'Hold the UP button (menu), then Health & Wellness, Wrist Heart Rate, Broadcast Heart Rate, and press START. (Older ones: Settings, Sensors & Accessories.) Leave that screen open while you ride. The other way: press START, pick Virtual Run, and connect while it waits.'],
  ['Polar', 'Get ready for a workout, open the quick menu or Settings, then Share HR with other devices.'],
  ['COROS', 'First disconnect the watch in the COROS app: it can only talk to one thing at a time. Then hold the back button for the toolbox, and Broadcast HR.'],
  ['Pixel Watch 2 or newer', 'Swipe down, Connected Fitness, Connect.'],
  ['Fitbit Charge 6', 'Swipe down, HR on equipment, Share, Start.'],
  ['Suunto, Huawei, Amazfit', 'Newer ones can. Look in the settings for \u201cbroadcast\u201d or \u201cheart rate push\u201d.'],
  ['Apple Watch', 'Not by itself. It needs an extra app that sends your heart rate over Bluetooth.'],
  ['Samsung Galaxy Watch', 'Not by itself, only to a few other apps.'],
];
const EFFORT = [['Easy', 'you can chat', 0.58], ['Steady', 'short sentences', 0.68], ['Hard', 'only a few words', 0.80]];

/** most(): the rider's highest heart rate where they have entered it (the page after a ride asks for it) */
export function createSetup({ root, devices, voice, most = () => null, manage, changed = () => {} }) {
  let target = null, pretend = false; try { const v = parseInt(localStorage.getItem(KEY), 10); if (v >= LOW && v <= HIGH) target = v; } catch (e) { /* ignore */ }
  root.innerHTML = `<div class="rc-head"><div><div class="rc-label">Your ride</div><div class="rc-name">Heart rate ride</div></div><div class="rc-side"><div class="rc-badge">Makes itself</div></div></div>
    <div class="hs-row" data-r="heart"><svg class="hs-i" viewBox="0 0 24 24" aria-hidden="true"><path d="${HEART}"/></svg><div class="hs-t"><b></b><span></span></div><button type="button" class="dev-open hs-go">Connect</button></div><p class="hs-tale hidden"><span></span> <button type="button" class="hs-link" data-do="report">Copy a report</button></p>
    <div class="hs-links"><button type="button" class="hs-link" data-do="watch" aria-expanded="false">How do I connect my watch?</button><label class="hs-try"><input type="checkbox" data-do="pretend"><span>No strap or watch? Try it with a pretend heart</span></label></div>
    <dl class="hs-watch hidden">${WATCHES.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join('')}<div class="hs-note">Then press Connect, pick it in the list and press Pair. The first time can take a minute. Don\u2019t pair a watch in the Bluetooth settings of your phone or computer for this: the game finds it by itself. The steps can differ a little from watch to watch.</div></dl>
    <div class="hs-row hs-num"><div class="hs-t"><label for="hbIn"><b>Keep my heart at</b></label><span></span></div><div class="wt-row"><button type="button" class="wt-step" data-d="-5" aria-label="5 beats less"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg></button><div class="wt-val"><input id="hbIn" type="number" min="${LOW}" max="${HIGH}" step="1" inputmode="numeric" placeholder="\u2013\u2013\u2013"><span>beats a minute</span></div><button type="button" class="wt-step" data-d="5" aria-label="5 beats more"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div></div>
    <div class="hs-links"><button type="button" class="hs-link" data-do="help" aria-expanded="false">Not sure which number?</button><label class="hs-try"><input type="checkbox" data-do="voice"><span>Say it out loud too</span></label></div>
    <div class="hs-help hidden"><p class="hs-ask">Your age: <input type="number" min="8" max="99" inputmode="numeric" aria-label="Your age"> <small>It is only used for this sum and is not kept.</small></p><div class="hs-pick"></div><p class="hs-note">A rough guide: your highest heart rate is about 220 minus your age, and everybody is a bit different. If it feels too hard, pick a lower number.</p></div>
    <p class="hs-tr hidden">Connect your trainer as well (press \u201cPair devices\u201d) and you feel the hills in your legs. Without one, just follow the words.</p>
    <p class="hs-safe">Stop if you feel ill, dizzy or your chest hurts. If you have a heart problem, ask your doctor before you ride like this.</p>`;
  const q = (s) => root.querySelector(s), box = q('#hbIn'), row = q('[data-r="heart"]'), go = q('.hs-go'), num = q('.hs-num'), age = q('.hs-ask input'), can = devices.support();
  const set = (v) => { if (Number.isFinite(v)) { target = clamp(v); try { localStorage.setItem(KEY, String(target)); } catch (e) { /* ignore */ } } show(); changed(); };
  function heart() {
    q('.hs-tr').classList.toggle('hidden', devices.connected || (!can.ok && !devices.radio));
    const s = devices.hrm, hr = devices.get('hr', 5000), on = devices.hrConnected || hr != null, busy = s.state === 'connecting' || s.state === 'reconnecting' || s.state === 'looking';
    const [a, b] = pretend && !on ? ['Pretend heart', 'You will see how the hills come and go. It is not your own heart.'] : hr != null ? [`${Math.round(hr)} beats a minute`, `${s.name || devices.trainer.name || 'Your strap or watch'} is connected`] : on ? [s.name || 'Connected', 'Waiting for your first heartbeat. Is it on your wrist or chest, and a watch still broadcasting?'] : busy ? ['Connecting\u2026', s.note || s.name || s.known || ''] : ['Your strap or watch', s.state === 'error' && s.error ? s.error : can.ok || devices.radio ? s.known ? `Last time: ${s.known}. Press Connect and pick it in the list` : 'Put it on, press Connect and pick it in the list' : 'This browser can\u2019t do Bluetooth. Use Chrome or Edge on a laptop or an Android phone'];
    const small = hr == null && !pretend && s.state !== 'idle' && s.details ? 'Details: ' + s.details + '.' : '', T = q('.hs-tale span'); if (T.textContent !== small) { T.textContent = small; T.parentNode.classList.toggle('hidden', !small); }
    const key = [a, b, on, busy].join('|'); if (key === row.dataset.key) return; row.dataset.key = key; row.querySelector('b').textContent = a; row.querySelector('span').textContent = b; row.classList.toggle('on', on); row.classList.toggle('busy', busy && !on); go.textContent = on ? 'Manage' : busy ? 'Stop' : 'Connect'; go.classList.toggle('sec', on || busy); q('[data-do="pretend"]').closest('label').classList.toggle('hidden', on); changed();
  }
  function picks() { const m = most() || (age.valueAsNumber >= 8 && age.valueAsNumber <= 99 ? 220 - age.valueAsNumber : null), P = q('.hs-pick'); q('.hs-ask').classList.toggle('hidden', !!most()); P.innerHTML = m ? EFFORT.map(([a, b, k]) => { const v = clamp(m * k); return `<button type="button" data-v="${v}" aria-pressed="${v === target}"><b>${v}</b><span>${a}</span><small>${b}</small></button>`; }).join('') : ''; }
  function show() { box.value = target == null ? '' : String(target); num.querySelector('.hs-t span').textContent = target == null ? 'Type a number to ride' : `Perfect is ${target - 5} to ${target + 5}`; num.classList.toggle('need', target == null); q('[data-do="voice"]').checked = voice.on; q('[data-do="voice"]').closest('label').classList.toggle('hidden', !voice.can); picks(); heart(); }
  const open = (what, sel) => { const b = q(`[data-do="${what}"]`), hid = q(sel).classList.toggle('hidden'); b.setAttribute('aria-expanded', String(!hid)); if (!hid) q(sel).scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; if (b === go) { if (devices.hrConnected || devices.get('hr', 5000) != null) manage(); else if (['connecting', 'reconnecting', 'looking'].includes(devices.hrm.state)) devices.disconnect('hr'); else if (devices.radio) manage(); else devices.connect('hr'); return; }
    if (b.dataset.d) { if (target == null) box.focus(); else set(target + +b.dataset.d); } else if (b.dataset.v) set(+b.dataset.v); else if (b.dataset.do === 'watch') open('watch', '.hs-watch'); else if (b.dataset.do === 'report') { manage(); const r = document.querySelector('#dvReport button'); if (r) r.click(); } else if (b.dataset.do === 'help') { picks(); open('help', '.hs-help'); }
  });
  q('[data-do="pretend"]').addEventListener('change', (e) => { pretend = e.target.checked; row.dataset.key = ''; heart(); changed(); }); q('[data-do="voice"]').addEventListener('change', (e) => { voice.on = e.target.checked; if (voice.on) voice.say('Perfect.'); });
  box.addEventListener('change', () => { const v = parseFloat(box.value); if (Number.isFinite(v)) set(v); else show(); }); box.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); box.blur(); } }); age.addEventListener('input', picks); age.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); } });
  devices.onChange(heart); setInterval(() => { if (!root.classList.contains('hidden') && root.offsetParent) heart(); }, 500); show();
  const flash = (el) => { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); };
  return {
    show, get target() { return target; }, get pretend() { return pretend && !devices.hrConnected && devices.get('hr', 5000) == null; },
    get hears() { return devices.hrConnected || devices.get('hr', 5000) != null; },
    /** what is still missing: 'heart', 'number' or null */
    get missing() { return !this.hears && !pretend ? 'heart' : target == null ? 'number' : null; },
    ask() { const m = this.missing; if (m === 'heart') flash(row); else if (m === 'number') { flash(num); setTimeout(() => box.focus({ preventScroll: true }), 350); } },
  };
}
