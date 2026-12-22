// Test page for the people (not part of the game): npx vite, then /lab/people.html?scene=lineup&chars=f01,m05&clip=...
import * as THREE from 'three';
import { SunLight } from 'three/examples/jsm/lights/SunLight.js';
import { createSky } from '../src/world/sky.js';
import { U, makeNoiseTexture } from '../src/world/shared.js';
import { createPost } from '../src/render/post.js';
import { createHumans } from '../src/people/humans.js';

const q = new URLSearchParams(location.search), num = (k, d) => (q.has(k) ? +q.get(k) : d);
const tier = q.get('q') || 'high', cfg = { tier, mobile: false, dprCap: 1, smaa: true, fxaa: false, bloom: false, ao: tier === 'high' ? 10 : 6, godrays: false, msaa: 0 };
const W = num('w', 1600), H = num('h', 900), renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: false, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(num('fov', 40), W / H, 0.1, 2000);
const sky = createSky(renderer); scene.add(sky.dome); scene.environment = sky.envMap; scene.environmentIntensity = 0.92; U.uNoise.value = makeNoiseTexture(256);
const sun = new SunLight(0xffffff, 6.6); sun.color.copy(sky.sunColor); sun.position.copy(sky.sunDir); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.far = num('sf', 60); sun.shadow.camera.near = 0.5; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04; sun.shadow.radius = 2.5; scene.add(sun);
if (q.has('shade')) sun.intensity = 0.0;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6d6f6c, roughness: 0.95 })); ground.receiveShadow = true; scene.add(ground);
const bytes = new Uint8Array(await (await fetch(q.get('pack') || '/lab/people.bin')).arrayBuffer());
const t0 = performance.now(), H_ = await createHumans({ scene, renderer, cfg, bytes, cap: num('cap', 256) }); window.H = H_; window.THREE = THREE; window.cam = cam; window.scene = scene;
console.info('people ready in', Math.round(performance.now() - t0), 'ms');
const post = createPost(renderer, scene, cam, cfg); post.composer.setSize(W, H);
// sun direction as an angle about the person: people look at +z
const sa = num('sun', 40) * Math.PI / 180, se = num('sunel', 32) * Math.PI / 180; if (q.has('sun')) { sun.position.set(Math.sin(sa) * Math.cos(se), Math.sin(se), Math.cos(sa) * Math.cos(se)); U.uSunDir.value.copy(sun.position); }
window.look = (x, y, z, tx, ty, tz, fov) => { cam.position.set(x, y, z); if (fov) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.lookAt(tx, ty, tz); cam.updateMatrixWorld(); };
let clock = 0; window.draw = (t = clock) => { clock = t; H_.dirty(); H_.update(t, cam); for (let i = 0; i < H_.T.slices; i++) H_.update(t, cam); post.composer.render(0.016); };
window.ready = true;
