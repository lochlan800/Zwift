import * as THREE from 'three';
import { packWhole } from './bc.js';

// What has gone to the graphics chip does not have to stay in the page's own memory as well: laptops with 8 GB and phones have no
// room for everything twice, and when memory runs out the browser takes the drawing away from the page. Only for pictures and shapes
// that never change after they are made.
const PLAIN = [['UNPACK_FLIP_Y_WEBGL', false], ['UNPACK_PREMULTIPLY_ALPHA_WEBGL', false], ['UNPACK_ALIGNMENT', 1], ['UNPACK_ROW_LENGTH', 0], ['UNPACK_IMAGE_HEIGHT', 0], ['UNPACK_SKIP_ROWS', 0], ['UNPACK_SKIP_PIXELS', 0], ['UNPACK_SKIP_IMAGES', 0]];

// a picture: with the renderer it is sent at once, else when it is first drawn with
export function sent(t, renderer = null) {
  t.onUpdate = () => {
    t.onUpdate = null; const im = t.image; if (!im) return;
    if (im.data) im.data = null; else if (im.close) im.close(); else if (im.getContext && !im.isConnected) im.width = im.height = 1;
    for (const m of t.mipmaps || []) m.data = null;
  };
  if (renderer) renderer.initTexture(t); return t;
}

// ---- packed pictures (bc.js). how: 1 colour alone, 3 colour and one more channel, 5 two channels
const GL_FORMAT = { 1: 0x8c4c, 3: 0x8c4f, 5: 0x8dbd }, PLAIN_FORMAT = { 1: THREE.RGBAFormat, 3: THREE.RGBAFormat, 5: THREE.RGFormat }, PACKED = { 1: THREE.RGB_S3TC_DXT1_Format, 3: THREE.RGBA_S3TC_DXT5_Format, 5: THREE.RED_GREEN_RGTC2_Format };
let known = null;
export const packs = (renderer) => (known ??= ['WEBGL_compressed_texture_s3tc', 'WEBGL_compressed_texture_s3tc_srgb', 'EXT_texture_compression_rgtc'].every((n) => renderer.extensions.has(n)));
const shapes = (w, h) => { const L = []; for (;;) { L.push({ data: null, width: w, height: h }); if (w === 1 && h === 1) return L; w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); } };
const later = []; export const allPacked = () => Promise.all(later);

// a stack of pictures filled one layer at a time: layer(l, x) takes what bc.js gives (all sizes packed, or the plain bytes)
export function openStack(renderer, w, h, layers, how, set) {
  const packed = packs(renderer), t = packed ? new THREE.CompressedArrayTexture(shapes(w, h), w, h, layers, PACKED[how]) : new THREE.DataArrayTexture(null, w, h, layers);
  if (!packed) { t.format = PLAIN_FORMAT[how]; t.type = THREE.UnsignedByteType; t.generateMipmaps = true; } t.colorSpace = how === 5 ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; Object.assign(t, set); t.source.dataReady = false; t.needsUpdate = true; renderer.initTexture(t);
  const gl = renderer.getContext(), st = renderer.state, bind = () => { st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_2D_ARRAY, renderer.properties.get(t).__webglTexture); };
  return {
    texture: t, packed,
    layer(l, x) {
      bind(); if (packed) { x.forEach((m, i) => st.compressedTexSubImage3D(gl.TEXTURE_2D_ARRAY, i, 0, 0, l, m.width, m.height, 1, GL_FORMAT[how], m.data)); return; }
      for (const [k, v] of PLAIN) st.pixelStorei(gl[k], v); st.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, w, h, 1, how === 5 ? gl.RG : gl.RGBA, gl.UNSIGNED_BYTE, x);
    },
    done() { if (!packed) { bind(); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); } return t; },
  };
}
// one picture whose sizes come later (a promise of what bc.js gives); its place on the chip is there at once. Not for chips that cannot read packed ones
export function openPicture(renderer, w, h, count, how, set, coming) {
  const all = shapes(w, h), t = new THREE.CompressedTexture(count ? all.slice(0, count) : all, w, h, PACKED[how]); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; Object.assign(t, set); t.source.dataReady = false; t.needsUpdate = true; renderer.initTexture(t);
  const gl = renderer.getContext(), st = renderer.state; t.ready = coming.then((L) => { st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_2D, renderer.properties.get(t).__webglTexture); L.forEach((m, i) => st.compressedTexSubImage2D(gl.TEXTURE_2D, i, 0, 0, m.width, m.height, GL_FORMAT[how], m.data)); });
  t.ready.catch((e) => console.error('picture not packed', e)); later.push(t.ready); return t;
}

// a big sheet drawn on a canvas (no holes in it): the canvas is done with afterwards
export function sheetPicture(renderer, cv, anisotropy) {
  if (!packs(renderer)) { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = anisotropy; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return sent(t); }
  const w = cv.width, h = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, h).data; cv.width = cv.height = 1; return openPicture(renderer, w, h, 0, 1, { anisotropy }, packWhole(d, w, h, 1, true));
}

// a picture with see-through parts, packed: a canvas would forget the colours under them, so its bytes are fetched through the graphics chip
export function cutoutPicture(renderer, im, anisotropy) {
  const w = im.width, h = im.height; if (!packs(renderer) || w % 4 || h % 4) { const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = anisotropy; t.needsUpdate = true; return sent(t); }
  const gl = renderer.getContext(), st = renderer.state, t = gl.createTexture(), f = gl.createFramebuffer(), d = new Uint8Array(w * h * 4);
  st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of PLAIN) st.pixelStorei(gl[k], v); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im); im.close?.();
  st.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d);
  st.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(f); st.unbindTexture(); gl.deleteTexture(t); return openPicture(renderer, w, h, 0, 3, { anisotropy }, packWhole(d, w, h, 3, true));
}

// The picture of the sun's shadows. three.js keeps a colour picture beside the heights that nobody ever looks at: here it takes one byte a
// pixel instead of four, and the heights two (a step is about a centimetre, far less than what is allowed for anyway)
export function leanShadow(shadow) {
  const e = shadow.getFrameExtents(), w = shadow.mapSize.x * e.x, h = shadow.mapSize.y * e.y, map = new THREE.WebGLRenderTarget(w, h, { format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false }), d = new THREE.DepthTexture(w, h, THREE.UnsignedShortType);
  d.format = THREE.DepthFormat; d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; d.name = map.texture.name = 'sun shadows'; map.depthTexture = d; shadow.map = map; shadow.camera.updateProjectionMatrix();
}

// shapes: everything under o that stays as it was built. Of the points of a shape the two far corners are kept: how big a shape is may
// still be asked later, by another shape that shares its points
const drop = function () { this.array = null; }, box = new THREE.Box3();
const dropPoints = function () {
  const { min: a, max: b } = box.setFromBufferAttribute(this), lo = [a.x, a.y, a.z], hi = [b.x, b.y, b.z], at = (k) => (i) => (i & 1 ? hi : lo)[k];
  this.array = null; this.getX = at(0); this.getY = at(1); this.getZ = at(2);
};
export function slim(o) {
  if (/[?&]whole\b/.test(location.search)) return 0;   // (tests that look at the shapes themselves)
  let n = 0; const seen = new Set();
  o.traverse((m) => {
    const g = m.geometry; if (!g || m.isSkinnedMesh || seen.has(g)) return; seen.add(g);   // (a body on bones is measured again as it moves)
    for (const a of [g.index, ...Object.values(g.attributes)]) if (a && a.isBufferAttribute && !a.isInstancedBufferAttribute && a.usage === THREE.StaticDrawUsage && a.array && a.array.byteLength > 16384 && !seen.has(a)) { seen.add(a); n += a.array.byteLength; a.onUpload(a === g.attributes.position && a.itemSize > 2 ? dropPoints : drop); }
  });
  return n;
}
