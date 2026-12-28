// Packs the Windows app: node desktop/pack.mjs <built game> <folder with the Electron zip> <empty output folder>
//
// Out of it come `Horbury Ride/` (the program as it is installed) and, with makensis on the PATH, the installer. Works on Linux and Windows.
// First: npm install --prefix desktop/tools (or TOOLS=<folder with those packages>), and the zip named in electron.json, from there.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { stage } from './stage.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(HERE), NAME = 'Horbury Ride';
const need = createRequire(path.join(process.env.TOOLS ? path.resolve(process.env.TOOLS) : path.join(HERE, 'tools'), 'x.js')), load = (n) => import(pathToFileURL(need.resolve(n)).href);
const [game, zips, out] = process.argv.slice(2).map((p) => path.resolve(p)); if (!out) { console.error('node desktop/pack.mjs <built game> <folder with the Electron zip> <empty output folder>'); process.exit(1); }
const { version } = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')), electron = JSON.parse(fs.readFileSync(path.join(HERE, 'electron.json'), 'utf8')), sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error(out + ' is not empty');
const app = path.join(out, NAME), staged = path.join(out, 'staged'); fs.mkdirSync(app, { recursive: true });

// Electron itself, only if it is exactly the one we know
const zip = `electron-v${electron.version}-win32-x64.zip`, is = sha(fs.readFileSync(path.join(zips, zip))); if (is !== electron.sha256[zip]) throw new Error(`${zip} is not the official file (${is})`);
execFileSync('unzip', ['-q', path.join(zips, zip), '-d', app]);
for (const f of fs.readdirSync(path.join(app, 'locales'))) if (!/^en-(GB|US)\.pak$/.test(f)) fs.rmSync(path.join(app, 'locales', f));   // (the languages of Chromium's own menus and messages, which the app never shows)
fs.rmSync(path.join(app, 'resources', 'default_app.asar')); fs.rmSync(path.join(app, 'version'));
const lic = path.join(app, 'licences'); fs.mkdirSync(lic); fs.renameSync(path.join(app, 'LICENSE'), path.join(lic, 'Electron.txt')); fs.renameSync(path.join(app, 'LICENSES.chromium.html'), path.join(lic, 'Chromium.html')); fs.copyFileSync(path.join(ROOT, 'docs', 'third-party.md'), path.join(lic, 'Horbury Ride.txt'));

// the game, the radio and the program in one file, and its fingerprint in the .exe: changed files don't start
stage(game, staged); const asar = await load('@electron/asar'), pack = path.join(app, 'resources', 'app.asar'); await asar.createPackage(staged, pack);
const head = sha(asar.getRawHeader(pack).headerString), exe = path.join(app, NAME + '.exe'); fs.renameSync(path.join(app, 'electron.exe'), exe);

// icon, name and version, as Windows shows them
const { Data, NtExecutable, NtExecutableResource, Resource } = await load('resedit'), bytes = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const pe = NtExecutable.from(fs.readFileSync(exe)), res = NtExecutableResource.from(pe), icons = Resource.IconGroupEntry.fromEntries(res.entries), info = Resource.VersionInfo.fromEntries(res.entries); if (icons.length !== 1 || info.length !== 1) throw new Error('unexpected resources in electron.exe');
Resource.IconGroupEntry.replaceIconsForResource(res.entries, icons[0].id, icons[0].lang, Data.IconFile.from(bytes(fs.readFileSync(path.join(HERE, 'icon.ico')))).icons.map((i) => i.data));
const four = [...version.split('.').map(Number), 0, 0, 0].slice(0, 4), lang = info[0].getAllLanguagesForStringValues()[0]; info[0].setFileVersion(...four); info[0].setProductVersion(...four);
info[0].setStringValues(lang, { CompanyName: NAME, FileDescription: NAME, FileVersion: version, InternalName: 'horbury-ride', LegalCopyright: 'Built with Electron and Chromium; see the folder licences', OriginalFilename: NAME + '.exe', ProductName: NAME, ProductVersion: version }); info[0].outputToResourceEntries(res.entries);
res.entries.push({ type: 'INTEGRITY', id: 'ELECTRONASAR', bin: bytes(Buffer.from(JSON.stringify([{ file: 'resources\\app.asar', alg: 'sha256', value: head }]))), lang: lang.lang, codepage: lang.codepage });
res.outputResource(pe); fs.writeFileSync(exe, Buffer.from(pe.generate()));

// what an installed app must not do: run as a plain Node program, take orders from the outside, load other files than its own
const { flipFuses, FuseVersion, FuseV1Options: F } = await load('@electron/fuses');
await flipFuses(exe, { version: FuseVersion.V1, [F.RunAsNode]: false, [F.EnableNodeOptionsEnvironmentVariable]: false, [F.EnableNodeCliInspectArguments]: false, [F.EnableEmbeddedAsarIntegrityValidation]: true, [F.OnlyLoadAppFromAsar]: true, [F.GrantFileProtocolExtraPrivileges]: false, [F.EnableCookieEncryption]: false });
fs.rmSync(staged, { recursive: true });
const size = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0), kb = Math.round(size(app) / 1024); console.log(`${app}: ${(kb / 1024).toFixed(0)} MB`);

// the installer
let nsis = true; try { execFileSync('makensis', ['-VERSION'], { stdio: 'ignore' }); } catch (e) { nsis = false; console.log('no makensis: no installer made'); }
if (nsis) {
  const setup = path.join(out, `Horbury-Ride-Setup-${version}.exe`);
  execFileSync('makensis', ['-V2', `-DVERSION=${version}`, `-DVERSION4=${four.join('.')}`, `-DAPP=${app}`, `-DHERE=${HERE}`, `-DSIZE_KB=${kb}`, `-DOUT=${setup}`, path.join(HERE, 'installer.nsi')], { stdio: 'inherit' });
  console.log(`${setup}: ${(fs.statSync(setup).size / 1048576).toFixed(1)} MB, sha256 ${sha(fs.readFileSync(setup))}`);
}
