// Putting a ride on Strava: a small sheet with the steps. The file is made here, on this device (ride/fitfile.js); the rider saves it and puts it on
// Strava's own page. Nothing leaves the device by itself. (An app that uploads for you needs a paid Strava account of its maker and a secret key,
// and a page anyone can open cannot keep a secret.)
import { esc } from './stats.js';
import { opened, closed } from './backkey.js';
import { fitFile, fitName, own, GRID } from '../ride/fitfile.js';

export const UPLOAD = 'https://www.strava.com/upload/select';
const mins = (s) => { const m = Math.max(1, Math.round(s / 60)); return `${m} minute${m === 1 ? '' : 's'}`; };
/** T: the ride's seconds, or null when they are not on this device; R: the saved ride; name and area: of its course; kcal: what it burnt */
export function stravaSheet({ T, R, name, area, kcal }) {
  const box = document.createElement('div'), was = document.activeElement, mine = T ? own(T) : 0, made = area === 'made', can = mine >= 60 && (made || !!GRID[area]), file = fitName(name, R.start), left = T ? T.n - mine : 0; let link = null;
  const why = !T ? ['There is no file of this ride', R.by == null ? 'It is from before the game kept every second of a ride. Your next rides can go on Strava.' : 'Its second-by-second record is not on this device. Open the ride on the device you rode it on.']
    : mine < 60 ? ['This one can’t go on Strava', 'No trainer was connected, so the game’s own rider did the pedalling. Connect your trainer before you ride, and this button gives you the file of your own ride.'] : ['There is no file of this ride', 'The place it was ridden is not known here.'];
  box.className = 'ask'; box.innerHTML = `<div class="ask-c send" role="dialog" aria-modal="true" aria-labelledby="sendT"><h3 id="sendT">${can ? 'Put this ride on Strava' : why[0]}</h3>${can ? `<ol>
      <li><b>Save the ride file</b><span>It goes into your Downloads and is called <em>${esc(file)}</em></span><button class="big-btn" id="sendSave">Save the ride file</button></li>
      <li><b>Open Strava’s upload page</b><span>Sign in there if it asks you to. It opens next to the game.</span><a class="ghost-btn" id="sendOpen" href="${UPLOAD}" target="_blank" rel="noopener noreferrer">Open Strava</a></li>
      <li><b>Pick the file there</b><span>Press “Choose files”, take the ride file from your Downloads, and save. ${made ? 'Strava shows it as an indoor ride with your speed, power and heart rate. There is no map, because this road is made up.' : 'Strava shows it as a virtual ride with your map, hills, speed and power.'}</span></li></ol>
      <p>${left > 30 ? `The ${mins(left)} that the game’s own rider rode are left out. ` : ''}Nothing is sent until you do it yourself. The same file works in most other cycling apps too.</p>` : `<p>${why[1]}</p>`}<div><button class="tbl-btn" id="sendEnd">Close</button></div></div>`;
  const $ = (s) => box.querySelector(s), end = () => { closed(end); document.removeEventListener('keydown', key, true); box.remove(); if (link) setTimeout(() => URL.revokeObjectURL(link), 60000); if (was && was.focus) was.focus({ preventScroll: true }); };
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(); } else if (e.key === 'Tab') { const all = [...box.querySelectorAll('button, a')], i = all.indexOf(document.activeElement); e.preventDefault(); all[(i + (e.shiftKey ? all.length - 1 : 1)) % all.length].focus(); } };
  const save = () => {
    const b = $('#sendSave');
    try { if (!link) link = URL.createObjectURL(new Blob([fitFile(T, { grid: made ? null : GRID[area], kcal })], { type: 'application/octet-stream' })); const a = document.createElement('a'); a.href = link; a.download = file; document.body.append(a); a.click(); a.remove(); b.textContent = 'Saved. Save it again'; b.classList.add('did'); } catch (e) { console.error(e); b.textContent = 'That did not work. Try again'; }
  };
  box.addEventListener('click', (e) => { if (e.target === box || e.target.closest('#sendEnd')) end(); else if (e.target.closest('#sendSave')) save(); });
  document.addEventListener('keydown', key, true); document.body.append(box); opened(end); (can ? $('#sendSave') : $('#sendEnd')).focus({ preventScroll: true });
}
