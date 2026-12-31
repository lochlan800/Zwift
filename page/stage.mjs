// Puts together the game as a page of its own, for Edge and Chrome: node page/stage.mjs <built game> <empty folder>
// (the game exactly as built for the web, plus the line at its top that reaches for the page around it; that page with the Bluetooth
// parts it shares with the game; the icons; and sw.js with the list of all files)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(HERE);
const DEVICES = ['browser.js', 'line.js', 'sensor.js', 'trouble.js', 'profiles.js'], ICONS = ['icon-192.png', 'icon-512.png', 'icon-full-512.png'];
const WIRE = '<script>try { if (parent !== window && parent.horburyPage) window.horbury = parent.horburyPage(window); } catch (e) { /* the game alone */ }</script>';
const manifest = {
  id: './', name: 'Horbury Ride', short_name: 'Horbury Ride', description: 'Four real West Yorkshire rides in 3D, with your own turbo trainer.', lang: 'en-GB',
  start_url: './', scope: './', display: 'fullscreen', background_color: '#0a0f18', theme_color: '#0d1420', categories: ['games', 'sports'],
  icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-full-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }],
};
const read = (f) => fs.readFileSync(f, 'utf8'), walk = (dir, at = '') => fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name), at + e.name + '/') : [at + e.name]));

export function stage(game, out) {
  if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error(out + ' is not empty');
  fs.mkdirSync(path.join(out, 'devices'), { recursive: true });
  for (const f of ['index.html', 'shell.js', ...ICONS]) fs.copyFileSync(path.join(HERE, f), path.join(out, f));
  for (const f of DEVICES) { const text = read(path.join(ROOT, 'src', 'devices', f)); for (const m of text.matchAll(/from '\.\/([\w.-]+)'/g)) if (!DEVICES.includes(m[1])) throw new Error(`${f} needs ${m[1]}, which is not on the page`); fs.writeFileSync(path.join(out, 'devices', f), text); }
  fs.writeFileSync(path.join(out, 'manifest.webmanifest'), JSON.stringify(manifest, null, 1) + '\n');
  fs.cpSync(game, path.join(out, 'game'), { recursive: true, filter: (f) => path.basename(f) !== 'thumb.jpg' });
  const page = path.join(out, 'game', 'index.html'), html = read(page), top = '<meta charset="utf-8" />'; if (html.split(top).length !== 2) throw new Error('the game’s page does not begin as expected'); fs.writeFileSync(page, html.replace(top, () => top + '\n  ' + WIRE));
  // the list for sw.js
  const files = {}; for (const f of walk(out)) files[f] = crypto.createHash('sha256').update(fs.readFileSync(path.join(out, f))).digest('hex').slice(0, 16);
  const first = Object.keys(files).filter((f) => !/^game\/(data|hd)\//.test(f)), version = crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 12), blank = "const FILES = {}, FIRST = [], VERSION = '';   // (written by stage.mjs)", sw = read(path.join(HERE, 'sw.js')); if (!sw.includes(blank)) throw new Error('sw.js has no place for the list');
  fs.writeFileSync(path.join(out, 'sw.js'), sw.replace(blank, () => `const VERSION = '${version}', FIRST = ${JSON.stringify(first)};\nconst FILES = ${JSON.stringify(files, null, 1)};`));
  return { version, files: Object.keys(files).length };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) { const [, , game, out] = process.argv; if (!game || !out) { console.error('node page/stage.mjs <built game> <empty folder>'); process.exit(1); } console.log('ready in', out, stage(path.resolve(game), path.resolve(out))); }
