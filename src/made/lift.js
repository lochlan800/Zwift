import * as THREE from 'three';

// Hills that grow while you ride. The land of the heart rate ride (land.js) is built once, with a level road, and everything on it (sums, shade,
// who stands where, what the cameras see) stays as built. Only at the very end, when the corners of all shapes are laid out on the screen, they
// are lifted: by how high the road is now in the direction that corner lies in, as seen from the middle of the land. The rider's own place counts
// as zero, so the rider, the shadows round them and the air are where the sums think they are, and one can climb for ever.
//
// The heights are 512 numbers round the middle, the same for the chip (hbLift in the programs) and here (Lift.at). The programs of the game know
// nothing of this: a few lines are added to each one of them on its way to the chip, on this ride only.

export const N = 512;
const FROM = 330, FULL = 800, LESS = 1470, NONE = 1880;    // how far from the middle: nothing, all of it, less again, nothing at the edge of the map
const ease = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
/** the direction of a place as seen from the middle, from 0 round to 4 (a square's way of counting it: no sines) */
export function way(x, z) { const p = z / Math.max(Math.abs(x) + Math.abs(z), 1e-3); return x >= 0 ? (z >= 0 ? p : 4 + p) : 2 - p; }

const LIFT = /* glsl */`
layout(std140) uniform HbLift { highp vec4 hbL[132]; };
float hbAt(int i) { i &= ${N - 1}; return hbL[i >> 2][i & 3]; }
float hbLift(highp vec2 p) {
  highp float r = length(p); if (r < ${FROM}.0 || r > ${NONE}.0) return 0.0;
  highp float q = p.y / (abs(p.x) + abs(p.y)); q = p.x >= 0.0 ? (p.y >= 0.0 ? q : 4.0 + q) : 2.0 - q;
  highp float f = q * ${N / 4}.0; int i = int(floor(f)); float t = f - floor(f);
  return (0.5 * (1.0 - t) * (1.0 - t) * hbAt(i - 1 + ${N}) + (0.5 + t * (1.0 - t)) * hbAt(i + ${N}) + 0.5 * t * t * hbAt(i + 1)) * smoothstep(${FROM}.0, ${FULL}.0, r) * (1.0 - smoothstep(${LESS}.0, ${NONE}.0, r));
}
// the camera looks up or down with the road: hbL[129].xy
highp vec3 hbPitch(highp vec3 v) { return vec3(v.x, v.y * hbL[129].x + v.z * hbL[129].y, v.z * hbL[129].x - v.y * hbL[129].y); }
`;
const MAIN = (sky) => /* glsl */`
${LIFT}void main() {
  hbMain();
  if (projectionMatrix[2][3] > -0.5) return;   // (the sun's own view, for the shadows: as built)
  highp float z = -gl_Position.w; highp vec3 v = vec3((gl_Position.x - projectionMatrix[2][0] * z) / projectionMatrix[0][0], (gl_Position.y - projectionMatrix[2][1] * z) / projectionMatrix[1][1], z);
  ${sky ? '' : 'highp vec3 rel = v * mat3(viewMatrix); v += viewMatrix[1].xyz * (hbLift(hbL[128].yz + rel.xz) - hbL[128].x);'}
  v = hbPitch(v);
  gl_Position = vec4(projectionMatrix[0][0] * v.x + projectionMatrix[2][0] * v.z, projectionMatrix[1][1] * v.y + projectionMatrix[2][1] * v.z, ${sky ? '-v.z' : 'gl_Position.z + projectionMatrix[2][2] * (v.z - z)'}, -v.z);
}
`;
const bare = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
/** a corner program with the lift added, or as it was if it lays nothing out through the camera */
export function lifted(src) {
  const code = bare(src); if (code.split(/\bprojectionMatrix\b/).length <= code.split(/uniform\s+(?:highp\s+)?mat4\s+projectionMatrix\s*;/).length) return src;   // (named only where it is announced)
  const glare = /viewMatrix\s*\*\s*vec4\(\s*cameraPosition\s*\+\s*uSunW\s*\*\s*1000\.0\s*,\s*1\.0\s*\)/; if (glare.test(src)) return src.replace(glare, (m) => `vec4(hbPitch((${m}).xyz), 1.0)`).replace(/void\s+main\s*\(/, (m) => LIFT + m);   // where the sun stands in the picture
  const sky = /gl_Position\.z\s*=\s*gl_Position\.w/.test(code) || /\.xyww/.test(code); return src.replace(/void\s+main\s*\(\s*(?:void)?\s*\)/g, 'void hbMain()') + MAIN(sky);
}

/** from now on every program made for this renderer lifts what it draws. Once, before the first shape is drawn */
export function liftPrograms(gl) {
  const buf = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, buf); gl.bufferData(gl.UNIFORM_BUFFER, 132 * 16, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, buf); gl.bindBuffer(gl.UNIFORM_BUFFER, null);
  const make = gl.createShader.bind(gl), give = gl.shaderSource.bind(gl), corner = new WeakSet(); gl.createShader = (type) => { const s = make(type); if (s && type === gl.VERTEX_SHADER) corner.add(s); return s; }; gl.shaderSource = (s, src) => give(s, corner.has(s) ? lifted(src) : src);
  // what counts as in sight is settled for the land as it was built. A hill can bring more of it into the picture, above and below
  const F = THREE.Frustum.prototype, plain = F.setFromProjectionMatrix, m = new THREE.Matrix4(); F.setFromProjectionMatrix = function (M, ...more) { const e = M.elements; if (e[3] === 0 && e[7] === 0 && e[11] === 0) return plain.call(this, M, ...more); m.copy(M); for (const [k, by] of [[0, 0.94], [1, 0.70]]) for (let i = 0; i < 4; i++) m.elements[i * 4 + k] *= by; return plain.call(this, m, ...more); };
  return (data) => { gl.bindBuffer(gl.UNIFORM_BUFFER, buf); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, data); gl.bindBuffer(gl.UNIFORM_BUFFER, null); };
}

/** The heights themselves. v: 512 of them round the middle (metres above the rider), then what the programs need to know of the camera */
export class Lift {
  constructor(send = null) { this.v = new Float32Array(132 * 4); this.send = send; this.f = new THREE.Vector3(); this.c = new THREE.Vector3(); }
  /** how much higher than built a place is now */
  at(x, z) {
    const r = Math.hypot(x, z); if (r < FROM || r > NONE) return 0; const v = this.v, f = way(x, z) * N / 4, i = Math.floor(f), t = f - i, a = v[(i - 1 + N) & (N - 1)], b = v[(i + N) & (N - 1)], c = v[(i + 1) & (N - 1)];
    return (0.5 * (1 - t) * (1 - t) * a + (0.5 + t * (1 - t)) * b + 0.5 * t * t * c) * ease(FROM, FULL, r) * (1 - ease(LESS, NONE, r));
  }
  /** heights: up(q) for each direction q (see way). The place (x, z), where the rider is, becomes 0 */
  set(up, x, z) { const v = this.v; for (let i = 0; i < N; i++) v[i] = up[i]; const d = this.at(x, z); for (let i = 0; i < N; i++) v[i] -= d; }
  /** once a frame, before drawing: the camera goes up with the land it is over, and looks at what it looked at (`far` metres away) */
  look(camera, far) {
    const v = this.v, { c, f } = this; camera.getWorldPosition(c); camera.getWorldDirection(f); far = Math.max(8, far); const up = this.at(c.x, c.z), h = Math.max(1e-3, Math.hypot(f.x, f.z)), more = this.at(c.x + f.x * far, c.z + f.z * far) - up, d = Math.atan2(f.y * far + more, h * far) - Math.atan2(f.y, h);
    v[N] = up; v[N + 1] = c.x; v[N + 2] = c.z; v[N + 3] = 0; v[N + 4] = Math.cos(d); v[N + 5] = Math.sin(d); if (this.send) this.send(v);
  }
}
