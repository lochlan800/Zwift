import * as THREE from 'three';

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

// a stack of n x n pictures filled one layer at a time: fill(l) gives the bytes of layer l (which may be the same block every time)
export function openStack(renderer, n, layers, format, set) {
  const t = new THREE.DataArrayTexture(null, n, n, layers); t.format = format; t.type = THREE.UnsignedByteType; Object.assign(t, set); t.generateMipmaps = true; t.source.dataReady = false; t.needsUpdate = true; renderer.initTexture(t);
  const gl = renderer.getContext(), st = renderer.state, h = () => renderer.properties.get(t).__webglTexture, F = format === THREE.RGFormat ? gl.RG : format === THREE.RedFormat ? gl.RED : gl.RGBA;
  const bind = () => { st.activeTexture(gl.TEXTURE0); st.bindTexture(gl.TEXTURE_2D_ARRAY, h()); };
  return { texture: t, layer(l, bytes) { bind(); for (const [k, v] of PLAIN) st.pixelStorei(gl[k], v); st.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, l, n, n, 1, F, gl.UNSIGNED_BYTE, bytes); }, done() { bind(); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); return t; } };
}

// shapes: everything under o that stays as it was built. Of the points of a shape the two far corners are kept: how big a shape is may
// still be asked later, by another shape that shares its points
const drop = function () { this.array = null; }, box = new THREE.Box3();
const dropPoints = function () {
  const { min: a, max: b } = box.setFromBufferAttribute(this), lo = [a.x, a.y, a.z], hi = [b.x, b.y, b.z], at = (k) => (i) => (i & 1 ? hi : lo)[k];
  this.array = null; this.getX = at(0); this.getY = at(1); this.getZ = at(2);
};
export function slim(o) {
  let n = 0; const seen = new Set();
  o.traverse((m) => {
    const g = m.geometry; if (!g || m.isSkinnedMesh || seen.has(g)) return; seen.add(g);   // (a body on bones is measured again as it moves)
    for (const a of [g.index, ...Object.values(g.attributes)]) if (a && a.isBufferAttribute && !a.isInstancedBufferAttribute && a.usage === THREE.StaticDrawUsage && a.array && a.array.byteLength > 16384 && !seen.has(a)) { seen.add(a); n += a.array.byteLength; a.onUpload(a === g.attributes.position && a.itemSize > 2 ? dropPoints : drop); }
  });
  return n;
}
