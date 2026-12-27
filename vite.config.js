import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { join, resolve } from 'node:path';
import { packHeights } from './src/heightpack.js';

// Data directory: real data lives in src/data. HORBURY_DATA lets us point at a
// throwaway synthetic set while the real files are being produced.
const DATA_DIR = resolve(process.env.HORBURY_DATA || 'src/data');
// Every other area (docs/course-pipeline.md 2.2) is a folder of the same four files: src/areas/<bundle>/. HORBURY_AREAS
// points at a draft copy while a new area waits for approval.
const AREAS_DIR = resolve(process.env.HORBURY_AREAS || 'src/areas');

// The heavy parts go into files of their own beside the page (read by src/files.js): data/<name>.<fingerprint>.json =
// { about, <part>: gzip in base64, … }. The page gets { url, bytes }. The fingerprint changes with the content, so a page and its files
// always belong together, whatever a browser has kept.
//   import people from './people/cast.bin?file=people'   -> one file with one part, `data`
//   import areas from 'virtual:areas'                    -> { <bundle>: { meta, map: { url, bytes } } }, a map = height, landcover, features
// `vite dev` has no such files: there the parts come along inside the module ({ url, bytes, parts }).
const zip64 = (raw) => gzipSync(raw, { level: 9 }).toString('base64');
const ROCKETBOX = 'made from the Microsoft Rocketbox avatar library, © 2020 Microsoft (MIT License)';
const CREDIT = {
  people: `The people of Horbury Ride, ${ROCKETBOX}, changed.`,
  rider: `The rider of Horbury Ride, ${ROCKETBOX}, changed.`,
  dogs: 'The dogs of Horbury Ride, made from the dog in dm_control, © 2020 The dm_control Authors (Apache License 2.0), reshaped and repainted.',
  cars: `The vehicles of Horbury Ride, made from vehicles of the CARLA simulator (CC BY 4.0, https://creativecommons.org/licenses/by/4.0/), changed; the drivers are ${ROCKETBOX}, changed.`,
};
function filesPlugin() {
  let dev = false;
  const make = (ctx, name, about, parts) => {
    const text = JSON.stringify({ about, ...parts }), url = `data/${name}.${createHash('sha256').update(text).digest('hex').slice(0, 10)}.json`, bytes = Buffer.byteLength(text);
    if (dev) return { url, bytes, parts };
    ctx.emitFile({ type: 'asset', fileName: url, source: text }); return { url, bytes };
  };
  return {
    name: 'horbury-files',
    enforce: 'pre',
    configResolved(c) { dev = c.command === 'serve'; },
    async resolveId(id, importer) {
      if (id === 'virtual:areas') return '\0areas';
      const m = /^(.*)\?file=([a-z]+)$/.exec(id); if (!m) return null;
      const r = await this.resolve(m[1], importer, { skipSelf: true });
      return r ? `\0file:${m[2]}:${r.id}.file` : null;
    },
    load(id) {
      if (id === '\0areas') {
        const dirs = [['wakefield', DATA_DIR], ...(existsSync(AREAS_DIR) ? readdirSync(AREAS_DIR, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => [d.name, join(AREAS_DIR, d.name)]) : [])], out = {};
        for (const [name, dir] of dirs) {
          const f = (n) => { const p = join(dir, n); if (!existsSync(p)) return null; this.addWatchFile(p); return readFileSync(p); }, m = f('meta.json'); if (!m) continue;
          const meta = JSON.parse(m), height = f('height.bin'), landcover = f('landcover.bin'), features = f('features.json'); if (!height || !landcover || !features) { this.warn(`area ${name} is not complete`); continue; }
          out[name] = { meta, map: make(this, 'map-' + name, `The ${name} map of Horbury Ride (ground heights, land cover, streets and buildings). ${meta.attribution || ''} Each part is gzip in base64.`, { height: zip64(packHeights(height, meta.cols)), landcover: zip64(landcover), features: zip64(features) }) };   // (heights: about half the size when packed; data.js unpacks them)
        }
        return `export default ${JSON.stringify(out)};`;
      }
      const m = /^\0file:([a-z]+):(.*)\.file$/.exec(id); if (!m) return null;
      this.addWatchFile(m[2]); return `export default ${JSON.stringify(make(this, m[1], `${CREDIT[m[1]] || `The ${m[1]} of Horbury Ride.`} The licence notices are in index.html. The data is gzip in base64.`, { data: zip64(readFileSync(m[2])) }))};`;
    },
  };
}

// `import b64 from '@data/far.bin?gz64'` -> gzip-compressed, base64 string inside the page, for small things.
// Decoded at startup with DecompressionStream (no network requests).
function gz64Plugin() {
  return {
    name: 'gz64',
    enforce: 'pre',
    async resolveId(id, importer) {
      if (!id.endsWith('?gz64')) return null;
      const bare = id.slice(0, -5);
      const r = await this.resolve(bare, importer, { skipSelf: true });
      return r ? '\0gz64:' + r.id + '.gz64' : null;
    },
    load(id) {
      if (!id.startsWith('\0gz64:')) return null;
      const file = id.slice(6, -5);
      this.addWatchFile(file);
      return `export default ${JSON.stringify(zip64(readFileSync(file)))};`;
    },
  };
}

export default defineConfig({
  resolve: { alias: { '@data': DATA_DIR, '@areas': AREAS_DIR } },
  plugins: [filesPlugin(), gz64Plugin(), viteSingleFile()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 20000,
    assetsInlineLimit: 100000000,
    reportCompressedSize: false,
  },
  server: { host: true },
});
