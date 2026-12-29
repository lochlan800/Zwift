// Cross-country course dressing: what a taped-out league course looks like on race day.
//  - red/white course tape strung between stakes along both edges (one merged mesh, flutters in the wind)
//  - stakes (one instanced mesh)
//  - an inflatable start/finish arch with a banner, and a chequered line across the grass (a course with a start section
//    ridden once gets two: START at its start, LAP LINE where the repeating lap begins)
//  - corner flags on the outside of the lettered turns (A-E)
// Everything is static, built once; a handful of draw calls.
import * as THREE from 'three';
import { sent } from '../render/diet.js';
import { patchMaterial, OCC_GLSL } from './shared.js';
// the side camera films across the course: the tape on its side of the rider is taken down for it
const CUT = { fragmentPars: `${OCC_GLSL} uniform vec4 uCut;`, fragment: { alphatest_fragment: '$\n if (uCut.x > 0.01 && vViewPosition.z < uCut.y - 0.7 && ign(gl_FragCoord.xy) < uCut.x) discard; { float o = occFade(vAerialWorld); if (ign(gl_FragCoord.xy) > o) discard; }' } };

const TAPE_H = 0.86, STAKE_H = 1.02, STEP = 5.5;

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4;
  return sent(t);
}

export function createXcCourse({ scene, route, def, hf, cfg, banner = '', crowd = false, tape = 'all', bIdx = null, trees = [], ground = (x, z) => hf.sample(x, z) }) {
  const hw = (def.width || 5) / 2, off = hw + 0.55;       // def.width: a park path, narrower than a taped lane
  const L = route.length;
  const P = new THREE.Vector3(), A = new THREE.Vector3(), Bv = new THREE.Vector3();
  const groundY = (x, z, yRoute) => Math.max(hf.sample(x, z), yRoute - 0.6);
  // course points for "is this spot on the course?" tests (the lap crosses itself near B)
  const cp = def.pts;
  const nearCourse = (x, z, r) => { const r2 = r * r; for (let i = 0; i < cp.length; i += 1) { const dx = cp[i][0] - x, dz = cp[i][2] - z; if (dx * dx + dz * dz < r2) return true; } return false; };
  // the end of a start section runs along the lap for the last stretch up to the lap line: dress that stretch once
  const i0 = route.i0 || 0, lead = route.lead || 0;
  const onLoop = (x, z) => { for (let i = i0; i < cp.length; i++) if ((cp[i][0] - x) ** 2 + (cp[i][2] - z) ** 2 < 1.3) return true; return false; };
  const frame = (s) => {
    route.at(s, P); route.at(s + 1.5, A); route.at(s - 1.5, Bv);
    const dx = A.x - Bv.x, dz = A.z - Bv.z, l = Math.hypot(dx, dz) || 1;
    return { x: P.x, y: P.y, z: P.z, tx: dx / l, tz: dz / l, lx: dz / l, lz: -dx / l };
  };

  // turns of 60 degrees or more within about 25 m, at least 40 m apart: [{ s, x, z, out }] (out = side of the outside)
  function sharpCorners() {
    const out = [], turn = (s) => { const a = frame(Math.max(0, s - 12)), b = frame(Math.min(L, s + 12)); return Math.atan2(a.tz * b.tx - a.tx * b.tz, a.tx * b.tx + a.tz * b.tz); };
    for (let s = 20; s < L - 20; s += 2) {
      const t = turn(s), m = Math.abs(t);
      if (m < 1.05 || Math.abs(turn(s - 2)) > m || Math.abs(turn(s + 2)) >= m || (lead && s < lead && s > lead - 30)) continue;
      if (out.length && s - out[out.length - 1].s < 40) continue;
      const f = frame(s); out.push({ s, x: f.x, z: f.z, out: t > 0 ? -1 : 1 });
    }
    return out;
  }

  // ---------------------------------------------------------------- stakes + tape
  const stakes = [];          // [x, y, z]
  const runs = [[], []];      // per side: current run of stake positions
  const allRuns = [];
  const startClear = 7;       // keep the start/finish arch area open
  for (let s = 0; s < L; s += STEP) {
    const f = frame(s);
    const nearStart = s < startClear || (lead ? Math.abs(s - lead) < startClear || s > L - startClear : s > L - startClear);
    const shared = (s < lead && onLoop(f.x, f.z)) || (tape === 'start' && s > 58 && s < L - 44);   // open path: tape only round the start
    for (let side = 0; side < 2; side++) {
      const sg = side ? -1 : 1;
      const x = f.x + f.lx * off * sg, z = f.z + f.lz * off * sg;
      // skip where the stake would stand on another part of the lap (the crossing west of B, the junction near C)
      const ok = !nearStart && !shared && !nearCourse(x, z, hw + 0.25);
      if (ok) {
        const y = groundY(x, z, f.y);
        stakes.push([x, y, z]); runs[side].push([x, y, z]);
      } else if (runs[side].length) { allRuns.push(runs[side]); runs[side] = []; }
    }
  }
  for (const r of runs) if (r.length) allRuns.push(r);

  const stakeGeo = new THREE.CylinderGeometry(0.018, 0.024, STAKE_H, 5, 1); stakeGeo.translate(0, STAKE_H / 2 - 0.05, 0);
  const stakeMat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.6, metalness: 0.35 }), { key: 'xcStake', ...CUT });
  const stakeMesh = new THREE.InstancedMesh(stakeGeo, stakeMat, Math.max(1, stakes.length));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), pv = new THREE.Vector3();
  stakes.forEach((p, i) => {
    const lean = new THREE.Euler(((i * 7919) % 13 - 6) * 0.006, 0, ((i * 104729) % 11 - 5) * 0.007);
    q.setFromEuler(lean); m4.compose(pv.set(p[0], p[1], p[2]), q, sc); stakeMesh.setMatrixAt(i, m4);
  });
  stakeMesh.count = stakes.length; stakeMesh.castShadow = cfg.tier !== 'low'; stakeMesh.receiveShadow = true; stakeMesh.name = 'xcStakes';
  scene.add(stakeMesh);

  // tape: a 5 cm vertical ribbon from stake to stake with a little sag, red/white bands every 0.25 m
  const pos = [], uv = [], nrm = [], idx = [], sway = [];
  let vi = 0;
  for (const run of allRuns) {
    let u = 0;
    for (let i = 0; i + 1 < run.length; i++) {
      const a = run[i], b = run[i + 1];
      const d = Math.hypot(b[0] - a[0], b[2] - a[2]); if (d > STEP * 2.2) { u = 0; continue; }
      const nx = (b[2] - a[2]) / d, nz = -(b[0] - a[0]) / d;
      const K = 4;
      for (let k = 0; k <= K; k++) {
        const t = k / K, sag = Math.sin(Math.PI * t) * 0.045 * d / STEP;
        const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, y = a[1] + (b[1] - a[1]) * t + TAPE_H - sag;
        for (const h of [-0.025, 0.025]) { pos.push(x, y + h, z); nrm.push(nx, 0, nz); uv.push((u + d * t) / 0.5, h > 0 ? 1 : 0); sway.push(Math.sin(Math.PI * t)); }
        if (k < K) { const o = vi + k * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
      }
      vi += (K + 1) * 2; u += d;
    }
  }
  const tapeGeo = new THREE.BufferGeometry();
  tapeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  tapeGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  tapeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  tapeGeo.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 1));
  tapeGeo.setIndex(idx);
  const tapeTex = canvasTex(64, 8, (g, w, h) => { g.fillStyle = '#d42a24'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f1ea'; g.fillRect(w / 2, 0, w / 2, h); });
  tapeTex.wrapS = THREE.RepeatWrapping; tapeTex.magFilter = THREE.LinearFilter;
  const tapeMat = patchMaterial(new THREE.MeshStandardMaterial({ map: tapeTex, roughness: 0.45, metalness: 0, side: THREE.DoubleSide }), {
    key: 'xcTape', ...CUT,
    vertexPars: 'attribute float aSway; uniform float uTime;',
    // a gentle flutter: the slack middle of each span moves most
    vertex: { begin_vertex: '$\n float ph = position.x * 0.9 + position.z * 0.7; transformed.y += aSway * (0.012 * sin(uTime * 7.0 + ph * 3.0) + 0.006 * sin(uTime * 13.0 + ph)); transformed.xz += normal.xz * aSway * 0.03 * sin(uTime * 5.0 + ph * 2.0);' },
  });
  const tapeMesh = new THREE.Mesh(tapeGeo, tapeMat);
  tapeMesh.castShadow = cfg.tier === 'high'; tapeMesh.receiveShadow = true; tapeMesh.name = 'xcTape';
  scene.add(tapeMesh);

  // ---------------------------------------------------------------- start / finish
  const sub = String(banner).toUpperCase();
  const gate = (at, title) => {
    const S0 = frame(at);
    const arch = new THREE.Group(); arch.name = 'xcArch';
    const yaw = Math.atan2(S0.tx, S0.tz);
    arch.position.set(S0.x, S0.y, S0.z); arch.rotation.y = yaw;
    // inflatable arch: a half torus spanning the course, blue with an orange crown band
    const span = Math.max(3.4, hw + 0.9);
    const torus = new THREE.TorusGeometry(span, 0.42, 14, 40, Math.PI);
    const archTex = canvasTex(512, 64, (g, w, h) => {
      g.fillStyle = '#1d4f91'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f39a2b'; g.fillRect(w * 0.36, 0, w * 0.28, h);
      g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(0, h * 0.46, w, h * 0.08);
    });
    const archMat = patchMaterial(new THREE.MeshStandardMaterial({ map: archTex, roughness: 0.55, metalness: 0 }), { key: 'xcArch' });
    const archMesh = new THREE.Mesh(torus, archMat);
    // torus lies in its xy plane: x across the course, y up
    archMesh.position.y = 0.05; archMesh.castShadow = true; archMesh.receiveShadow = true;
    arch.add(archMesh);
    // banner strapped across the front and back of the crown. It sits just proud of the tube (radius 0.42), so the arch
    // never cuts into the lettering, and its lower edge stays well above a rider's head.
    const fit = (g, text, weight, px, maxW) => {   // largest font up to px that keeps the line inside maxW
      g.font = `${weight} ${px}px system-ui, Arial, sans-serif`;
      const tw = g.measureText(text).width;
      if (tw > maxW) g.font = `${weight} ${Math.floor(px * maxW / tw)}px system-ui, Arial, sans-serif`;
  };
  const banTex = canvasTex(1024, 192, (g, w, h) => {
    g.fillStyle = '#0f2a52'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#f39a2b'; g.fillRect(0, h - 14, w, 14);
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(0, 0, w, 4);
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    fit(g, title, 900, 88, w * 0.86); g.fillText(title, w / 2, h * 0.41);
    g.fillStyle = '#cfe0ff'; fit(g, sub, 700, 28, w * 0.7); g.fillText(sub, w / 2, h * 0.79);
  });
  // two single-sided panels back to back, so the print reads the right way round from either direction
  const banMat = patchMaterial(new THREE.MeshStandardMaterial({ map: banTex, roughness: 0.7 }), { key: 'xcBanner' });
  const banW = span * 1.45, banH = banW * 192 / 1024;
  const banGeo = new THREE.PlaneGeometry(banW, banH);
  for (const face of [0, 1]) {
    const ban = new THREE.Mesh(banGeo, banMat);
    ban.position.set(0, span - 0.1, face ? -0.47 : 0.47); ban.rotation.y = face * Math.PI;
    ban.castShadow = !face; ban.receiveShadow = true; arch.add(ban);
  }
  scene.add(arch);
  // chequered line across the course on the grass
  {
    const tex = canvasTex(256, 32, (g, w, h) => { const n = 16, m = 2; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { g.fillStyle = (i + j) % 2 ? '#f2f2ee' : '#16181c'; g.fillRect(i * w / n, j * h / m, w / n, h / m); } });
    const g = new THREE.PlaneGeometry(hw * 2 + 0.2, 0.6, 12, 1); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i), lz = p.getZ(i);
      const wx = S0.x + Math.cos(yaw) * lx + Math.sin(yaw) * lz, wz = S0.z - Math.sin(yaw) * lx + Math.cos(yaw) * lz;
      p.setY(i, Math.max(hf.sample(wx, wz), S0.y - 0.3) + 0.06 - S0.y);
    }
    g.computeVertexNormals();
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { key: 'xcLine' });
    const line = new THREE.Mesh(g, mat); line.position.set(S0.x, S0.y, S0.z); line.rotation.y = yaw; line.receiveShadow = true; line.name = 'xcLine';
    scene.add(line);
  }
  };
  if (lead) { gate(0, 'START'); gate(lead + route.lap, 'LAP LINE'); } else gate(0, 'START · FINISH');

  // ---------------------------------------------------------------- corner flags (outside of each lettered turn)
  let marks = (def.marks || []).filter((m) => m.l !== 'Start');
  const corners = sharpCorners();
  if (!marks.length) marks = corners.map((c) => ({ l: '', x: c.x, z: c.z }));   // no lettered turns on this course: flag the real ones
  const flagGeo = new THREE.BufferGeometry();
  {
    const fp = [], fc = [];
    const pole = (x, y, z, col) => {
      const H = 1.9, r = 0.022, segs = 5;
      for (let k = 0; k < segs; k++) {
        const a0 = k / segs * Math.PI * 2, a1 = (k + 1) / segs * Math.PI * 2;
        const p0 = [x + Math.cos(a0) * r, z + Math.sin(a0) * r], p1 = [x + Math.cos(a1) * r, z + Math.sin(a1) * r];
        fp.push(p0[0], y, p0[1], p1[0], y, p1[1], p1[0], y + H, p1[1], p0[0], y, p0[1], p1[0], y + H, p1[1], p0[0], y + H, p0[1]);
        for (let v = 0; v < 6; v++) fc.push(0.85, 0.85, 0.82);
      }
      // pennant
      fp.push(x, y + H, z, x, y + H - 0.42, z, x + 0.62, y + H - 0.21, z + 0.12);
      for (let v = 0; v < 3; v++) fc.push(...col);
    };
    const cols = [[0.95, 0.75, 0.1], [0.85, 0.12, 0.1]];
    marks.forEach((m, i) => {
      // nearest course point, then out to the side the corner bends away from
      let bi = 0, bd = 1e9; for (let k = 0; k < cp.length; k++) { const d = (cp[k][0] - m.x) ** 2 + (cp[k][2] - m.z) ** 2; if (d < bd) { bd = d; bi = k; } }
      const f = frame(route.s ? route.s[bi] : bi * 2);
      const a = cp[(bi - 6 + cp.length) % cp.length], b = cp[(bi + 6) % cp.length];
      const turn = (f.tx * (b[2] - a[2]) - f.tz * (b[0] - a[0])) > 0 ? 1 : -1;
      for (const k of [-1, 1]) {
        const x = f.x + f.lx * (off + 0.3) * turn + f.tx * k * 1.6, z = f.z + f.lz * (off + 0.3) * turn + f.tz * k * 1.6;
        pole(x, groundY(x, z, f.y) - 0.05, z, cols[(i + (k > 0 ? 0 : 1)) % 2]);
      }
    });
    flagGeo.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    flagGeo.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
    flagGeo.computeVertexNormals();
  }
  const flagMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), { key: 'xcFlags' });
  const flags = new THREE.Mesh(flagGeo, flagMat); flags.castShadow = true; flags.name = 'xcFlags';
  scene.add(flags);

  // ---------------------------------------------------------------- spectators: standing behind the tape at the start, round
  // the lap line and in small groups on the sharp corners (drawn by climbfest.js, which owns the crowd meshes)
  const stand = [], zones = [];
  if (crowd) {
    let sd = 977; const rnd = () => { sd = (sd * 1103515245 + 12345) & 0x7fffffff; return sd / 0x7fffffff; };
    const tr = new Map(); for (const t of trees) { const k = Math.round(t[0] / 4) + ',' + Math.round(t[2] / 4); (tr.get(k) || tr.set(k, []).get(k)).push(t); }
    const byTree = (x, z) => { const i = Math.round(x / 4), j = Math.round(z / 4); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const t of tr.get((i + a) + ',' + (j + b)) || []) if ((t[0] - x) ** 2 + (t[2] - z) ** 2 < 0.8) return true; return false; };
    const zone = (s0, s1, rows, fill, sides) => {
      zones.push([s0, s1]);
      for (let s = s0; s < s1; s += 0.62) for (const sg of sides) for (let r = 0; r < rows; r++) {
        const edge = Math.min(1, (s - s0) / 8, (s1 - s) / 8);                 // the group thins out towards its ends
        if (rnd() > fill * (1 - 0.28 * r) * (0.35 + 0.65 * edge)) continue;
        const f = frame(Math.max(0, Math.min(L, s + (rnd() - 0.5) * 0.4))), o = off + 0.55 + r * 0.62 + rnd() * 0.25;
        const x = f.x + f.lx * sg * o, z = f.z + f.lz * sg * o;
        if (nearCourse(x, z, hw + 0.75) || (bIdx && bIdx.find(x, z)) || byTree(x, z)) continue;
        const look = 0.25 + rnd() * 0.5;                                       // towards the riders coming up the course
        stand.push({ x, y: ground(x, z), z, fx: -f.lx * sg - f.tx * look, fz: -f.lz * sg - f.tz * look, front: r === 0 });
      }
    };
    zone(0, 62, 3, 0.8, [-1, 1]);
    if (lead) zone(lead - 8, Math.min(L, lead + 46), 3, 0.8, [-1, 1]); else zone(L - 40, L, 3, 0.8, [-1, 1]);
    for (const c of corners) if (!zones.some(([a, b]) => c.s > a - 25 && c.s < b + 25)) zone(c.s - 9, c.s + 9, 2, 0.5, [c.out]);
  }

  console.info(`xc course: ${stakes.length} stakes, ${allRuns.length} tape runs, ${marks.length} marks, ${stand.length} spectators`);
  return { stakes: stakes.length, tapeRuns: allRuns.length, stand, zones, update() { /* animated in the shader via uTime */ } };
}
