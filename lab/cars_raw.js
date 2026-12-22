// First look at cars straight from the library (not part of the game)
import * as THREE from 'three';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { createSky } from '../src/world/sky.js';
import { U, makeNoiseTexture } from '../src/world/shared.js';
import { createPost } from '../src/render/post.js';
const q = new URLSearchParams(location.search), num = (k, d) => (q.has(k) ? +q.get(k) : d), tier = q.get('q') || 'high', cfg = { tier, mobile: false, dprCap: 1, smaa: true, fxaa: false, bloom: false, ao: 10, godrays: false, msaa: 0 };
const W = num('w', 1600), H = num('h', 900), renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: false, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(num('fov', 30), W / H, 0.1, 2000), sky = createSky(renderer); scene.add(sky.dome); scene.environment = sky.envMap; scene.environmentIntensity = 0.92; U.uNoise.value = makeNoiseTexture(256);
const sun = new SunLight(0xffffff, 6.6); sun.color.copy(sky.sunColor); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.far = 60; sun.shadow.camera.near = 0.5; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 2; scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5a5b5a, roughness: 0.95 })); ground.receiveShadow = true; scene.add(ground);
const TL = new THREE.TextureLoader(), tx = {}, tex = (n, srgb) => { if (!n) return null; const k = n + srgb; if (!tx[k]) { const t = TL.load('/carsee/' + n + '.png'); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; tx[k] = t; } return tx[k]; };
const COL = [0x8f979e, 0x1b2f5e, 0x7e1218, 0xd9dcde, 0x15171a, 0x3e4c57, 0x20552f, 0x5a5f66];
function mat(g, col) {
  const s = (g.slot + ' ' + g.file).toLowerCase(), t = g.tex, pick = (r) => { for (const k in t) if (r.test(k) || r.test(t[k] || '')) return t[k]; return null; }, d = pick(/diffuse|basecolor|_d$/i), n = pick(/normal|_n$/i), o = pick(/orm|roughness|_orm$/i), P = (p) => new THREE.MeshPhysicalMaterial(p), nm = n ? { normalMap: tex(n, false), normalScale: new THREE.Vector2(1, -1) } : {};
  if (/body.?w|bodywork|exterior|carpaint/.test(s) && !/down|edge/.test(s)) return P({ color: col, metalness: 0.35, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.03, ...nm });
  if (/glass/.test(s) && !/edge/.test(s)) return P({ color: 0x0b0f10, metalness: 0, roughness: 0.04, transparent: true, opacity: /light|back|front/.test(s) ? 0.25 : 0.62, envMapIntensity: 1.4 });
  if (/plate/.test(s)) return P({ color: 0xe8c512, roughness: 0.5 });
  if (d) return P({ map: tex(d, true), roughness: 1, metalness: o ? 1 : 0, ...(o ? { roughnessMap: tex(o, false), metalnessMap: tex(o, false), aoMap: tex(o, false) } : { roughness: 0.4 }), ...nm });
  if (/tyre|tire|rubber/.test(s)) return P({ color: 0x101011, roughness: 0.85 });
  if (/chrom|alumin|metal|mirror/.test(s)) return P({ color: /black/.test(s) ? 0x2a2b2d : 0xc4c6c8, metalness: 1, roughness: 0.22 });
  if (/white/.test(s)) return P({ color: 0xdedede, roughness: 0.4 });
  if (/red/.test(s)) return P({ color: 0x8c0a0a, roughness: 0.2 });
  return P({ color: /grey|interior/.test(s) ? 0x26282a : 0x0e0f10, roughness: 0.55, ...nm });
}
const ids = (q.get('cars') || 'micra').split(','), gap = num('gap', 2.6), all = []; let i = 0;
for (const id of ids) {
  const j = await (await fetch(`/carsee/${id}.json`)).json(), b = new Float32Array(await (await fetch(`/carsee/${id}.bin`)).arrayBuffer()), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(b.slice(0, j.n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(b.slice(j.n * 3, j.n * 6), 3)); g.setAttribute('uv', new THREE.BufferAttribute(b.slice(j.n * 6), 2));
  const ms = j.groups.map((x, k) => { g.addGroup(x.start, x.count, k); return mat(x, COL[(i + num('col', 0)) % COL.length]); }), m = new THREE.Mesh(g, ms); m.castShadow = m.receiveShadow = true; m.position.x = (ids.length - 1) * gap / 2 - i * gap; m.rotation.y = num('turn', 0); scene.add(m); all.push(m); i++;
}
const post = createPost(renderer, scene, cam, cfg); post.composer.setSize(W, H); const sa = num('sun', 50) * Math.PI / 180, se = num('sunel', 38) * Math.PI / 180; sun.position.set(Math.sin(sa) * Math.cos(se), Math.sin(se), Math.cos(sa) * Math.cos(se)); U.uSunDir.value.copy(sun.position);
window.look = (x, y, z, tx, ty, tz, fov) => { cam.position.set(x, y, z); if (fov) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(); }; window.draw = () => post.composer.render(0.016); Object.assign(window, { all, scene, THREE }); await new Promise((r) => { THREE.DefaultLoadingManager.onLoad = r; setTimeout(r, 8000); }); window.ready = true;
