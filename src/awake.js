// Someone on a trainer touches neither mouse nor screen: while they ride, the screen must not go dark. The laptop and phone app see to it
// themselves; in a browser we ask for a "wake lock", which not every browser gives (then its own settings decide, as before).
let lock = null, want = false;
const quiet = () => {};

async function hold() {
  if (!want || lock || document.hidden) return;
  try {
    const l = await navigator.wakeLock.request('screen'); if (!want) { l.release().catch(quiet); return; }
    lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; });      // (the browser takes it back when the page is hidden)
  } catch (e) { /* not given */ }
}
export function keepAwake(on) {
  if (on === want) return; want = on;
  if (window.horbury && window.horbury.riding) { window.horbury.riding(on); return; }
  if (!navigator.wakeLock) return;
  if (on) hold(); else if (lock) { lock.release().catch(quiet); lock = null; }
}
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', hold);
