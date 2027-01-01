// What to tell a rider whose watch, strap or trainer was picked but does not connect: what to do, in plain words, and in small print
// what happened, so that a picture of the screen is enough to find the fault.

/** a watch, by its name: it is told to send its heart rate, and shows its own battery */
export const WATCH = /watch|forerunner|f[eē]nix|venu|v[ií]vo|instinct|epix|enduro|marq|descent|coros|pace\b|apex|vertix|vantage|pacer|grit x|ignite|suunto|amazfit|fitbit|\bfr ?\d{2,3}\b/i;

/** one of Garmin's: it has a second way to send its heart rate */
export const GARMIN = /garmin|forerunner|f[eē]nix|venu|v[ií]vo|instinct|epix|enduro|marq|descent|\bfr ?\d{2,3}\b/i;

/** the last steps with the devices, each with its second; the same line again is only counted. Copied into a message, it shows where things go wrong */
export class Diary {
  constructor(clock, most = 160) { this.clock = clock; this.most = most; this.list = []; }
  add(text) {
    const t = this.clock.now() / 1000, l = this.list[this.list.length - 1]; if (l && l.text === text) { l.n++; l.till = t; return; }
    this.list.push({ t, text, n: 1, till: t }); if (this.list.length > this.most) this.list.shift();
  }
  text() { return this.list.map((l) => `${l.t.toFixed(1)}  ${l.text}${l.n > 1 ? `  (${l.n} times, until ${l.till.toFixed(1)})` : ''}`).join('\n'); }
}

let about = '';
/** which version of the game this is: stands at the end of the small print */
export function setAbout(text) { about = text || ''; }

const agent = () => (globalThis.navigator && globalThis.navigator.userAgent) || '';
const NAMES = [[/Edg\w*\/(\d+)/, 'Edge'], [/SamsungBrowser\/(\d+)/, 'Samsung Internet'], [/OPR\/(\d+)/, 'Opera'], [/Chrome\/(\d+)/, 'Chrome']], SYSTEMS = [[/Android/, 'Android'], [/Windows/, 'Windows'], [/CrOS/, 'ChromeOS'], [/Mac OS/, 'Mac'], [/Linux/, 'Linux']];
/** the browser and the system it runs on: "Edge 144, Windows" */
export function where(ua = agent()) {
  const b = NAMES.find(([re]) => re.test(ua)), s = SYSTEMS.find(([re]) => re.test(ua)); return [b && `${b[1]} ${b[0].exec(ua)[1]}`, s && s[1], about].filter(Boolean).join(', ');
}

/** while it is being tried. tale: see line.js */
export function trying(kind, name, tale) {
  const it = name || (kind === 'hr' ? 'Your watch or strap' : 'The trainer');
  if (tale.last === 'list') return `${it} answers, but does not offer its ${kind === 'hr' ? 'heart rate' : 'watts'} yet. Trying again…`;
  if (tale.last === 'numbers') return `${it} answers, but sends no numbers yet. If you are asked whether to pair it, say yes. Trying again…`;
  if (tale.last === 'mute') return `${it} answers, but does not say what it can do yet. Trying again…`;
  if (tale.last === 'drop') return `${it} answered and hung up again. Trying again…`;
  return `No answer from ${name || (kind === 'hr' ? 'your watch or strap' : 'the trainer')} yet. Trying again…`;
}

/** what to do now that it has not worked */
export function advice(kind, name, tale, ua = agent()) {
  if (kind !== 'hr') return tale.last === 'list' ? 'This device is not a trainer, a power meter or a speed sensor.' : 'Could not connect. Wake the trainer by pedalling a few strokes, and close any other app that may be connected to it.';
  if (!WATCH.test(name)) return tale.last === 'list' ? 'This device sends no heart rate.' : 'Could not connect. A strap: wet its contacts and put it on. A watch: start its heart rate broadcast again. Close any other app that may be connected to it.';
  const phone = /Android/.test(ua), windows = /Windows/.test(ua), again = 'On the watch, stop the broadcast and start it again, and leave that screen open.', forget = windows ? ' If the watch is in the Bluetooth list of Windows, remove it there: the game finds it by itself.' : '';
  if (tale.last === 'list') return `Your ${name} is there, but does not offer its heart rate to this ${phone ? 'phone' : 'computer'} yet. ${again}${phone ? ' Switch the phone’s Bluetooth off and on.' : ''} Then press Connect.`;
  if (tale.last === 'mute') return `Your ${name} is connected, but this ${phone ? 'phone' : 'computer'} hears nothing from it. Switch ${phone ? 'the phone’s Bluetooth' : 'Bluetooth'} off and on. ${again} Then press Connect.`;
  const other = GARMIN.test(name) ? ' Still nothing? Use its other way: press START on the watch, pick Virtual Run, and press Connect while it waits.' : '';
  if (tale.links) return `Your ${name} answered, but ${tale.last === 'numbers' ? 'would not send its heart rate' : 'the connection did not hold'}. ${again} Close other apps that talk to it${GARMIN.test(name) ? ' (Garmin Connect too)' : ''}, and press Connect.${forget}${other}`;
  return `Your ${name} did not answer. ${again} Hold it close, and press Connect.${forget}`;
}

/** what happened, in small print */
export function details(tale, ua = agent()) {
  const n = (k, one, more) => `${k} ${k === 1 ? one : more}`, step = { link: 'no connection', list: 'not in its list', mute: 'no list', numbers: 'no numbers', drop: 'hung up' }[tale.last] || '';
  const why = [[tale.error, String(tale.text || '').slice(0, 90).replace(/\.$/, '')].filter(Boolean).join(': '), tale.times > 1 && `refused ${tale.times} times`].filter(Boolean).join(', ');
  return [`${n(tale.tries, 'try', 'tries')} in ${tale.secs} s`, `connected ${n(tale.links, 'time', 'times')}`, `last: ${step}${why ? ` (${why})` : ''}`, where(ua)].filter(Boolean).join(' · ');
}

/** the same for one that is connected and sends nothing: how long already, and what was done about it */
export const silence = ({ secs, asked, links }, ua = agent()) => [`connected${links > 1 ? ` ${links} times` : ''}, but no heartbeat for ${secs} s`, asked && `asked again ${asked} ${asked === 1 ? 'time' : 'times'}`, where(ua)].filter(Boolean).join(' · ');
