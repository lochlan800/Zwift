import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { basename, dirname, join, resolve } from 'node:path';
import { packHeights } from './src/heightpack.js';

// Data directory: real data lives in src/data. HORBURY_DATA lets us point at a
// throwaway synthetic set while the real files are being produced.
const DATA_DIR = resolve(process.env.HORBURY_DATA || 'src/data');
// Every other area (docs/course-pipeline.md 2.2) is a folder of the same four files: src/areas/<bundle>/. HORBURY_AREAS
// points at a draft copy while a new area waits for approval.
const AREAS_DIR = resolve(process.env.HORBURY_AREAS || 'src/areas');

// `import b64 from '@data/height.bin?gz64'` -> gzip-compressed, base64 string.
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
      let raw = readFileSync(file);
      if (basename(file) === 'height.bin') raw = packHeights(raw, JSON.parse(readFileSync(join(dirname(file), 'meta.json'), 'utf8')).cols);   // about half the size; data.js unpacks it
      const gz = gzipSync(raw, { level: 9 });
      return `export default ${JSON.stringify(gz.toString('base64'))};`;
    },
  };
}

export default defineConfig({
  resolve: { alias: { '@data': DATA_DIR, '@areas': AREAS_DIR } },
  plugins: [gz64Plugin(), viteSingleFile()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 20000,
    assetsInlineLimit: 100000000,
    reportCompressedSize: false,
  },
  server: { host: true },
});
