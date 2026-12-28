// Which picture suits this device. It is found out by itself, in two goes, and remembered for the next time:
//   1. before anything is built the bare graphics chip gets a small drawing to do and is timed (chip()): that decides between the full way of drawing
//      and the light one (render/lite.js, some twenty times less work for every dot),
//   2. when the ride stands, still behind the loading screen, the ride itself is drawn a few times in three places (tryOut()): that decides how sharp and
//      how far, on the ladder of quality.js, and takes back the first choice when even the lowest step of it is too much.
// While riding the ladder goes on by itself. Nothing of this leaves the device.
const KEY = 'hb.fit', OLD = 45 * 864e5, now = () => performance.now();
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }, write = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { /* storage blocked: found out anew each time */ } };

// chosen by hand in the speed check: '' (found out by itself), 'lite' or 'full'
const WISH = 'hb.want';
export const wish = () => { try { const w = localStorage.getItem(WISH); return w === 'lite' || w === 'full' ? w : ''; } catch (e) { return ''; } };
export function setWish(w) { try { if (w) localStorage.setItem(WISH, w); else localStorage.removeItem(WISH); } catch (e) { /* storage blocked */ } }

export const WAYS = ['lite', 'low', 'medium', 'high'], lower = (a, b) => (WAYS.indexOf(a) < WAYS.indexOf(b) ? a : b);

// ---------------------------------------------------------------- the bare chip
const VERT = '#version 300 es\nout vec2 v; void main() { vec2 p = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0; v = p * 0.5; gl_Position = vec4(p - 1.0, 0.0, 1.0); }';
// some 1400 small sums and 16 looks at a picture for every dot, mixed about as the game mixes them
const FRAG = `#version 300 es
precision highp float; uniform sampler2D t; uniform float k; in vec2 v; out vec4 o;
void main() {
  vec2 p = v * 2.0 + k; vec4 a = vec4(v, k, 0.5); vec3 n = vec3(p, 1.0);
  for (int i = 0; i < 16; i++) {
    vec4 c = texture(t, p); n = normalize(n * (c.xyz + 0.5) + vec3(a.zw, 0.7)); float d = max(dot(n, vec3(0.36, 0.48, 0.80)), 0.0), e = pow(d + 0.01, 5.0);
    vec3 r = reflect(n, normalize(vec3(c.yz, 1.0))); a = mix(a, vec4(r * d + c.rgb * e, d), 0.4 + 0.2 * c.w); a.xyz = a.xyz / (a.xyz * 0.6 + 0.8) + smoothstep(0.1, 0.9, c.zxy) * 0.1; p = p * 1.02 + n.xy * 0.07 + a.xy * 0.05;
  }
  o = a;
}`, SUMS = 1400, SIDE = 512;
const SOFT = /SwiftShader|llvmpipe|Basic Render|Software|softpipe/i;
let found = null;
/** the chip's name and how many millions of small sums it does in a thousandth of a second (0: not timed). time: whether to time it */
export function chip(time) {
  if (found && (found.speed || !time)) return found; const out = { gpu: '', speed: 0, soft: false }; found = out;
  try {
    const c = document.createElement('canvas'); c.width = c.height = 4; const gl = c.getContext('webgl2', { powerPreference: 'high-performance', antialias: false, depth: false }) || c.getContext('webgl'); if (!gl) return out;
    const ext = gl.getExtension('WEBGL_debug_renderer_info'); out.gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); out.soft = SOFT.test(out.gpu);
    if (time && !out.soft && gl.createVertexArray) out.speed = speedOf(gl);
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
  } catch (e) { /* no 3D here: main.js says so */ }
  return out;
}
function speedOf(gl) {
  const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }, p = gl.createProgram(); gl.attachShader(p, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return 0;
  const d = new Uint8Array(256 * 256 * 4); let r = 7; for (let i = 0; i < d.length; i++) { r = (r * 1103515245 + 12345) & 0x7fffffff; d[i] = r >> 16; }
  const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, d); gl.generateMipmap(gl.TEXTURE_2D);
  const to = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, to); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, SIDE, SIDE); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to, 0);
  gl.bindTexture(gl.TEXTURE_2D, tex); gl.useProgram(p); gl.bindVertexArray(gl.createVertexArray()); gl.viewport(0, 0, SIDE, SIDE); const at = gl.getUniformLocation(p, 'k'), px = new Uint8Array(4);
  const go = (n) => { const t0 = now(); for (let i = 0; i < n; i++) { gl.uniform1f(at, i * 0.013); gl.drawArrays(gl.TRIANGLES, 0, 3); } gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return Math.max(now() - t0, 0.05); };
  // a chip that has been idle needs a moment to wake up: the best of what it does in a quarter of a second counts
  let n = 1, best = 0; for (let i = 0, t0 = now(); i < 40 && now() - t0 < 260; i++) { const ms = go(n); if (i) best = Math.max(best, n * SIDE * SIDE * SUMS / 1e6 / ms); if (ms < 14) n = Math.min(64, n * 2); }
  return best;
}

/** the way of drawing for this device. byName: what its kind and its chip's name say, never more than that */
export function choose(byName, { mobile }) {
  const c = chip(false), k = read(), w = wish(); if (w) return w === 'lite' ? 'lite' : byName; if (c.soft) return 'lite';
  if (k.way && k.gpu === c.gpu && Date.now() - k.at < OLD) return lower(byName, k.way);
  if (mobile) return byName;   // (a phone's chip draws in quite another manner: the ride itself decides, tryOut below)
  const s = chip(true).speed; if (!s) return byName;
  // millions of small sums for one picture, on the step of the ladder that should do: the full way must leave room to spare, it is no use blurred
  const dots = Math.max(innerWidth * innerHeight, screen.width * screen.height * 0.75) / 1e6, d = Math.min(devicePixelRatio || 1, 2), m = Math.min(d, 1.5), high = dots * (12000 * (d * 0.83) ** 2 + 1500 * d * d), medium = dots * (9000 * Math.max(m * 0.67, 0.75) ** 2 + 1200 * m * m);
  const way = lower(byName, s * 10 > high ? 'high' : s * 11 > medium ? 'medium' : 'lite'); write({ way, gpu: c.gpu, at: Date.now(), speed: Math.round(s) }); return way;
}
/** from now on this device draws the light way */
export function goLight(why) { write({ ...read(), way: 'lite', gpu: chip(false).gpu, at: Date.now(), why }); }
/** forgets it all: the next start finds out anew */
export function forget() { try { for (const k of [KEY, 'hb.steps', 'hb.speed', 'hb.lite']) localStorage.removeItem(k); } catch (e) { /* storage blocked */ } }
/** what the ride itself said (tryOut) */
export function tried(way, r) { const k = read(); write({ ...k, way: k.way || way, gpu: chip(false).gpu, at: k.at || Date.now(), tried: { way, ms: Math.round(r.ms * 10) / 10, look: r.look, level: r.level, at: Date.now() } }); }
export const known = () => read();

// ---------------------------------------------------------------- the ride itself
const GOAL = 13.5, MOST = 23;   // ms a picture should take, and may take at the very most on the lowest step of the full way
/**
 * draw(): one picture, logic and all · at(share of the ride): goes there · q: the ladder (quality.js) · rest(): lets the page breathe · gone(): the drawing was taken away
 * gives { ms, look, level, places } or null; ms: what a picture takes now, in the busiest of the places
 */
export async function tryOut({ renderer, draw, at, q, places, rest, gone }) {
  const gl = renderer.getContext(), px = new Uint8Array(4), top = q.steps.length - 1;
  const pace = (n) => { const t0 = now(); for (let i = 0; i < n; i++) draw(); renderer.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return (now() - t0) / n; };
  let worst = 0, last = 60; const seen = [];
  for (const p of places) {
    at(p); q.set(q.look, q.level); let t = pace(1), first = now(); await rest(); if (gone()) return null;
    // what is new here has to be sent first, and the chip has to wake up: until two pictures take about the same time
    for (let i = 0; i < 12 && now() - first < 700; i++) { const a = pace(1); const same = Math.abs(a - t) < 0.15 * a; t = a; if (same && i) break; await rest(); if (gone()) return null; }
    for (let i = 0; i < 6; i++) {
      t = Math.min(...[0, 1].map(() => pace(t > 50 ? 1 : t > 20 ? 2 : 4))); await rest(); if (gone()) return null; if (t <= GOAL || (q.look >= top && q.level >= top)) break;
      const n = t > GOAL * 2.3 ? 3 : t > GOAL * 1.5 ? 2 : 1; q.set(q.look + n, q.level + n); pace(1);
    }
    last = t; worst = Math.max(worst, t); seen.push(Math.round(t * 10) / 10); if (t > MOST * 1.6) break;
  }
  q.keep(); return { ms: worst, last, seen, look: q.look, level: q.level, tooMuch: worst > MOST && q.look >= top };
}
