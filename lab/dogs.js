// Test page for the dogs (not part of the game): npx vite, then /lab/dogs.html?q=high&dogs=labrador:0,terrier:0&v=1.3
import * as THREE from 'three';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { createSky } from '../src/world/sky.js';
import { U, makeNoiseTexture } from '../src/world/shared.js';
import { createPost } from '../src/render/post.js';
import { createDogs } from '../src/people/dogs.js';

const q = new URLSearchParams(location.search), num = (k, d) => (q.has(k) ? +q.get(k) : d);
const tier = q.get('q') || 'high', cfg = { tier, mobile: false, dprCap: 1, smaa: true, fxaa: false, bloom: false, ao: tier === 'high' ? 10 : 6, godrays: false, msaa: 0 };
const W = num('w', 1600), H = num('h', 900), renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: false, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(num('fov', 30), W / H, 0.1, 2000);
const sky = createSky(renderer); scene.add(sky.dome); scene.environment = sky.envMap; scene.environmentIntensity = 0.92; U.uNoise.value = makeNoiseTexture(256);
const sun = new SunLight(0xffffff, 6.6); sun.color.copy(sky.sunColor); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.far = 60; sun.shadow.camera.near = 0.5; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 2; scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6d6f6c, roughness: 0.95 })); ground.receiveShadow = true; scene.add(ground); const slope = num('slope', 0); ground.rotation.x = -Math.atan(slope);
const D = await createDogs({ scene, renderer, cfg, bytes: new Uint8Array(await (await fetch('/src/people/dogs.bin')).arrayBuffer()), cap: 16, rnd: ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(num('seed', 7)) });
const pack = (q.get('dogs') || 'labrador:0,shepherd:0,lurcher:0,terrier:0').split(',').map((s, i, a) => { const [n, c] = s.split(':'), g = D.claim({ breed: n, coat: +c }); g.x = (a.length - 1) * 0.5 * num('gap', 1.0) - i * num('gap', 1.0); g.y = 0; g.z = 0; g.yaw = 0; g.scale = 1; if (q.has('pant')) g.pant = q.get('pant') === '1'; if (q.has('ph')) g.ph = num('ph', 0); return g; });
const post = createPost(renderer, scene, cam, cfg); post.composer.setSize(W, H);
const sa = num('sun', 50) * Math.PI / 180, se = num('sunel', 38) * Math.PI / 180; sun.position.set(Math.sin(sa) * Math.cos(se), Math.sin(se), Math.cos(sa) * Math.cos(se)); U.uSunDir.value.copy(sun.position);
window.look = (x, y, z, tx, ty, tz, fov) => { cam.position.set(x, y, z); if (fov) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(); };
let clock = 0; const v = num('v', 1.3);
window.walk = (dt) => { clock += dt; for (const g of pack) { g.v = v; g.z += v * dt; g.y = g.z * slope; g.slope = slope; } D.update(clock, dt, cam); };
window.draw = () => post.composer.render(0.016); Object.assign(window, { D, pack, THREE, cam, scene, renderer }); window.ready = true;
