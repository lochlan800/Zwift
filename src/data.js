// World data for each ride area ("bundle"): the original Wakefield area in src/data, every other one in src/areas/<bundle>/.
// The page carries only each area's meta.json; its map (heights, land cover, features) is a file of its own beside the page, fetched
// by files.js once a ride there is picked (vite.config.js writes them).
import { unpackHeights } from './heightpack.js';
import areas from 'virtual:areas';

/** the file to fetch for an area */
export function mapFile(bundle) {
  if (!areas[bundle]) throw new Error(`The map for this ride (${bundle}) isn't in this build.`);
  return areas[bundle].map;
}

/** map: the unpackers of that file's parts, as files.js hands them over */
export async function loadData(bundle, map, onProgress = () => {}) {
  const { meta } = areas[bundle];
  onProgress(0.1, 'Decoding terrain');
  const hBytes = await map.height();
  const n = meta.cols * meta.rows;
  const raw = unpackHeights(hBytes, meta.cols);
  const height = new Float32Array(n);
  const { hMin, hScale } = meta;
  for (let i = 0, k = Math.min(n, raw.length); i < k; i++) height[i] = hMin + raw[i] * hScale;

  onProgress(0.11, 'Decoding land cover');
  const lcBytes = await map.landcover();
  const landcover = lcBytes.length >= n ? lcBytes.subarray(0, n) : (() => { const a = new Uint8Array(n); a.set(lcBytes); return a; })();

  onProgress(0.12, 'Decoding map features');
  const fBytes = await map.features();
  const features = JSON.parse(new TextDecoder().decode(fBytes));
  for (const k of ['buildings', 'roads', 'rail', 'water', 'waterways', 'trees', 'walls']) {
    if (!Array.isArray(features[k])) features[k] = [];
  }
  return { meta, height, landcover, features };
}
