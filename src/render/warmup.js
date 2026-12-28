import * as THREE from 'three';
// Gets everything onto the graphics chip a little at a time. All at once is too much for a laptop: its driver works on dozens of drawing
// programs together, the picture stands still for many seconds, and the browser then takes the graphics away from the page.
const rest = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const signature = (o, m) => [m.uuid, o.isInstancedMesh ? 1 : 0, o.instanceColor ? 1 : 0, o.isSkinnedMesh ? 1 : 0, o.receiveShadow ? 1 : 0, o.isPoints ? 1 : 0, o.isLine ? 1 : 0, o.geometry ? Object.keys(o.geometry.attributes).join() : ''].join('|');

// the drawing programs, two at a time; tell(share)
export async function makePrograms(renderer, scene, camera, target, tell, gone) {
  const jobs = [], seen = new Set(), shade = new Set(); scene.updateMatrixWorld(); scene.getObjectByName('shades')?.traverse((o) => shade.add(o));   // (those are never drawn themselves)
  scene.traverse((o) => { if (shade.has(o) || !(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material) return; for (const m of [].concat(o.material)) { const k = signature(o, m); if (!seen.has(k)) { seen.add(k); jobs.push([o, camera, scene]); break; } } });
  let done = 0;
  const one = async () => {
    while (jobs.length && !gone()) {
      const [o, cam, world] = jobs.shift(), was = renderer.getRenderTarget(), kids = o.children; let made;
      renderer.setRenderTarget(target); if (o !== world) o.children = []; try { made = renderer.compileAsync(o, cam, world); } catch (e) { /* made when first needed */ } finally { o.children = kids; renderer.setRenderTarget(was); }
      if (made) await Promise.race([made, rest(60000)]); tell(++done / (done + jobs.length)); if (done % 6 === 0) await rest();
    }
  };
  await Promise.all([one(), one()]);
}

// waits until the chip has finished what it was given
async function finished(renderer) {
  const gl = renderer.getContext(), f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); if (!f) return;
  for (let i = 0; i < 1000; i++) { await rest(4); const s = gl.clientWaitSync(f, 0, 0); if (s !== gl.TIMEOUT_EXPIRED) break; } gl.deleteSync(f);
}

// the shapes: one part of the world after the other is drawn for the first time, into a corner of a few pixels
export async function sendShapes(renderer, scene, camera, tell, gone, screen = false) {   // screen: everything is drawn straight to the screen (render/lite.js)
  const parts = scene.children.filter((c) => { let lit = !c.visible || c.name === 'shades'; c.traverse((o) => { if (o.isLight || o.isCamera) lit = true; }); return !lit; }), rt = screen ? null : new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType }), was = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate;
  const view = renderer.getViewport(new THREE.Vector4()); if (!rt) { renderer.setViewport(0, 0, 16, 16); renderer.setScissor(0, 0, 16, 16); renderer.setScissorTest(true); }
  for (const p of parts) p.visible = false; renderer.shadowMap.autoUpdate = false;
  try {
    for (let i = 0; i < parts.length && !gone(); i++) {
      const p = parts[i], kids = p.children.filter((c) => c.visible), step = kids.length > 24 ? Math.ceil(kids.length / 6) : 0; p.visible = true;
      if (step) { for (const k of kids) k.visible = false; for (let a = 0; a < kids.length && !gone(); a += step) { for (const k of kids.slice(a, a + step)) k.visible = true; renderer.setRenderTarget(rt); renderer.render(scene, camera); await finished(renderer); for (const k of kids.slice(a, a + step)) k.visible = false; } for (const k of kids) k.visible = true; }
      else { renderer.setRenderTarget(rt); renderer.render(scene, camera); await finished(renderer); }
      p.visible = false; tell((i + 1) / parts.length);
    }
    for (const p of parts) p.visible = true; renderer.shadowMap.autoUpdate = auto;
    if (!gone()) { renderer.setRenderTarget(rt); renderer.render(scene, camera); await finished(renderer); }   // the first shadows, on their own
  } finally { for (const p of parts) p.visible = true; renderer.shadowMap.autoUpdate = auto; renderer.setRenderTarget(was); if (rt) rt.dispose(); else { renderer.setScissorTest(false); renderer.setViewport(view); } }
}

// the rest (shadows, picture effects): one picture is made without drawing anything, only to see what it would draw with; those
// programs are then made one after the other, while the page goes on (`look`: what the shadow picture changes on one shared material)
export async function makeRest(renderer, scene, draw, gone) {
  const list = [], seen = new Set(), real = renderer.renderBufferDirect, add = (cam, world, material, object, t, look) => { const k = signature(object, material) + (t ? t.texture.colorSpace + t.textures.length : 'screen') + look.side + !!look.alphaMap + !!look.map + look.alphaTest; if (!seen.has(k)) { seen.add(k); list.push([cam, world || scene, material, object, t, look]); } };
  renderer.renderBufferDirect = (cam, world, geometry, material, object) => add(cam, world, material, object, renderer.getRenderTarget(), { side: material.side, alphaMap: material.alphaMap, map: material.map, alphaTest: material.alphaTest });
  try { draw(); } finally { renderer.renderBufferDirect = real; }
  // whatever throws a shadow but was not to be seen in that picture (people and their things, cars, birds): its shadow's program too, chosen as three.js does it
  const shade = list.find((e) => e[2].isMeshDepthMaterial), plain = list.find((e) => e[2].isMeshDepthMaterial && !e[3].customDepthMaterial && !(e[3].material.alphaTest > 0)), turned = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };
  if (shade) scene.traverse((o) => { const own = o.material, m = o.customDepthMaterial || (plain && plain[2]); if (o.isMesh && o.castShadow && own && !Array.isArray(own) && m) add(shade[0], shade[1], m, o, shade[4], { side: own.shadowSide ?? turned[own.side], alphaMap: own.alphaMap ?? null, map: own.map ?? null, alphaTest: own.alphaTest }); });
  for (const [cam, world, material, o, t, look] of list) {
    if (gone()) return; const was = renderer.getRenderTarget(), kids = o.children, mine = o.material; let made;
    renderer.setRenderTarget(t); o.children = []; o.material = material; for (const k in look) if (look[k] !== undefined) material[k] = look[k]; try { made = renderer.compileAsync(o, cam, world); } catch (e) { /* made when first needed */ } finally { o.children = kids; o.material = mine; renderer.setRenderTarget(was); }
    if (made) await Promise.race([made, rest(60000)]);
  }
}
