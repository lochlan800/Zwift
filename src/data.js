// Data loading: all data is embedded in the bundle as gzip+base64 strings
// (see vite.config.js gz64 plugin) and decoded at startup. No network.
// One set of files per area ("bundle"): the original Wakefield area in src/data, every other one in src/areas/<bundle>/.
// Only the picked ride's area is ever decoded; the others stay as compressed text.
import { unpackHeights } from './heightpack.js';
import wfMeta from '@data/meta.json';
import wfHeight from '@data/height.bin?gz64';
import wfLandcover from '@data/landcover.bin?gz64';
import wfFeatures from '@data/features.json?gz64';

const AREAS = new Map([['wakefield', { meta: wfMeta, height: wfHeight, landcover: wfLandcover, features: wfFeatures }]]);
{
  const meta = import.meta.glob('@areas/*/meta.json', { eager: true, import: 'default' });
  const bin = import.meta.glob('@areas/*/{height.bin,landcover.bin,features.json}', { eager: true, import: 'default', query: '?gz64' });
  for (const [path, m] of Object.entries(meta)) {
    const dir = path.slice(0, path.lastIndexOf('/')), id = dir.slice(dir.lastIndexOf('/') + 1);
    AREAS.set(id, { meta: m, height: bin[`${dir}/height.bin`], landcover: bin[`${dir}/landcover.bin`], features: bin[`${dir}/features.json`] });
  }
}

export function b64ToBytes(b64) {
  const bin = atob(b64);
  const n = bin.length;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function gunzip(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser lacks DecompressionStream (needs Chrome 80+/Safari 16.4+).');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function loadData(bundle = 'wakefield', onProgress = () => {}) {
  const area = AREAS.get(bundle);
  if (!area || !area.height || !area.landcover || !area.features) throw new Error(`The map for this ride (${bundle}) isn't in this build.`);
  const { meta, height: heightB64, landcover: landcoverB64, features: featuresB64 } = area;
  onProgress(0.02, 'Decoding terrain');
  const hBytes = await gunzip(b64ToBytes(heightB64));
  const n = meta.cols * meta.rows;
  const raw = unpackHeights(hBytes, meta.cols);
  const height = new Float32Array(n);
  const { hMin, hScale } = meta;
  for (let i = 0, k = Math.min(n, raw.length); i < k; i++) height[i] = hMin + raw[i] * hScale;

  onProgress(0.05, 'Decoding land cover');
  const lcBytes = await gunzip(b64ToBytes(landcoverB64));
  const landcover = lcBytes.length >= n ? lcBytes.subarray(0, n) : (() => { const a = new Uint8Array(n); a.set(lcBytes); return a; })();

  onProgress(0.08, 'Decoding map features');
  const fBytes = await gunzip(b64ToBytes(featuresB64));
  const features = JSON.parse(new TextDecoder().decode(fBytes));
  for (const k of ['buildings', 'roads', 'rail', 'water', 'waterways', 'trees', 'walls']) {
    if (!Array.isArray(features[k])) features[k] = [];
  }
  return { meta, height, landcover, features };
}
