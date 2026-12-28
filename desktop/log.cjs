// What happened, for the case that something does not work: the last few hundred lines, in memory and in one small file. No names,
// folders or addresses of the person go into it, and of a Bluetooth address only its last two figures.
'use strict';
const fs = require('node:fs');
const MOST = 400, SIZE = 300000;

function cleaner(secrets) {
  const words = secrets.filter((w) => typeof w === 'string' && w.length > 2).sort((a, b) => b.length - a.length).map((w) => new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'));
  return (text) => { let t = String(text).replace(/\b(?:[0-9a-f]{2}[:-]){5}([0-9a-f]{2})\b/gi, '…$1').replace(/[\r\n]+/g, ' / '); for (const w of words) t = t.replace(w, '~'); return t; };
}
function createLog(file, secrets = [], now = () => new Date()) {
  const clean = cleaner(secrets), lines = []; let waiting = [], timer = null;
  const flush = () => { clearTimeout(timer); timer = null; if (!waiting.length) return; const add = waiting.join('\r\n') + '\r\n'; waiting = []; try { try { if (fs.statSync(file).size > SIZE) fs.renameSync(file, file + '.old'); } catch (e) { /* no file yet */ } fs.appendFileSync(file, add); } catch (e) { /* a full disk must not stop a ride */ } };
  const log = (...a) => { const l = now().toISOString().slice(5, 19).replace('T', ' ') + '  ' + clean(a.map((x) => (typeof x === 'string' ? x : x instanceof Error ? x.message : JSON.stringify(x))).join(' ')); lines.push(l); if (lines.length > MOST) lines.shift(); waiting.push(l); if (!timer) timer = setTimeout(flush, 2000); };
  log.last = (n) => lines.slice(-n); log.flush = flush; return log;
}
module.exports = { createLog, cleaner };
