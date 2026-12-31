// Puts together what goes into the app: node desktop/stage.mjs <built game> <empty folder>
// (the game exactly as built for the web, the radio's page with the Bluetooth parts it shares with the game, the program, licences)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(HERE);
export const DEVICES = ['profiles.js', 'sensor.js', 'trouble.js', 'line.js', 'keeper.js'];
export function stage(game, out) {
  if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error(out + ' is not empty');
  if (!fs.existsSync(path.join(game, 'index.html'))) throw new Error('no built game in ' + game);
  fs.mkdirSync(path.join(out, 'radio', 'devices'), { recursive: true });
  for (const f of ['main.cjs', 'log.cjs', 'preload-game.cjs', 'preload-radio.cjs', 'package.json', 'icon.png']) if (fs.existsSync(path.join(HERE, f))) fs.copyFileSync(path.join(HERE, f), path.join(out, f));
  for (const f of ['index.html', 'radio.js']) fs.copyFileSync(path.join(HERE, 'radio', f), path.join(out, 'radio', f));
  for (const f of DEVICES) fs.copyFileSync(path.join(ROOT, 'src', 'devices', f), path.join(out, 'radio', 'devices', f));
  // what the shared parts import must be there too
  for (const f of DEVICES) for (const m of fs.readFileSync(path.join(out, 'radio', 'devices', f), 'utf8').matchAll(/from '\.\/([\w.-]+)'/g)) if (!DEVICES.includes(m[1])) throw new Error(`${f} needs ${m[1]}, which is not in the app`);
  fs.cpSync(game, path.join(out, 'game'), { recursive: true, filter: (f) => path.basename(f) !== 'thumb.jpg' });
  return out;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const [, , game, out] = process.argv; if (!game || !out) { console.error('node desktop/stage.mjs <built game> <empty folder>'); process.exit(1); } stage(path.resolve(game), path.resolve(out)); console.log('ready in', out); }
