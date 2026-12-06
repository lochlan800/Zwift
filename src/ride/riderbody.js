// ---------------------------------------------------------------------------------------------
// riderbody: builds the rider's skinned body geometry (one mesh) from anatomical SDF primitives.
//   - body (torso, pelvis, legs to the ankles, arms to the wrists) is one seamless smooth surface;
//     the head + neck is a second, finer surface that emerges from the jersey collar;
//     gloved hands and shoes are smaller SDF surfaces; helmet / glasses / straps are parametric.
//   - kit hems, panel edges and stripes are cut into the mesh so colours change crisply.
//   - skin weights come from per-bone surface proximity plus axial blends across each joint.
//   - morph targets hold muscle flex shapes (calf heads, quads, hamstrings per leg; breathing),
//     computed by re-projecting the surface onto the flexed SDF, so normals change too and
//     muscle separation lines appear when the rider pushes on the pedals.
// The kit is an original design (palette from rider.js).
// ---------------------------------------------------------------------------------------------
import * as THREE from 'three';
import { SDF, surfaceNets, cutMesh, simplify, evalPrim } from './sdfmesh.js';
import { MH_HEAD } from './mhhead.js';

export const MAT = { SKIN: 0, JERSEY: 1, LYCRA: 2, KNIT: 3, HAIR: 4, GLOVE: 5, SHOE: 6, GLOSS: 7, METAL: 8, HELMET: 9, LENS: 10, FACE: 11 };   // FACE: head skin, aLoc = head-local
export const NMORPH = 7;   // 0/1 calf R/L, 2/3 quad R/L, 4/5 hamstring R/L, 6 breathe

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildRiderBody(ctx) {
  const { Bm, B, NB, dims, pal, tier } = ctx;
  const t0 = performance.now();
  // h: surface-net grid spacing per part; n: vertex budgets after simplification
  const Q = {
    high: { body: 0.0095, head: 0.005, hand: 0.005, shoe: 0.0055, hel: [64, 24], fine: true, n: { body: 11900, head: 3400, hand: 1200, shoe: 1400, mh: 3200, neck: 650 } },
    medium: { body: 0.0115, head: 0.006, hand: 0.0065, shoe: 0.007, hel: [48, 18], fine: true, n: { body: 5000, head: 1700, hand: 600, shoe: 700, mh: 1500, neck: 320 } },
    low: { body: 0.0145, head: 0.0075, hand: 0.0085, shoe: 0.009, hel: [24, 9], fine: false, n: { body: 2120, head: 600, hand: 200, shoe: 240, mh: 640, neck: 150 } },
  }[tier] || null;
  const Binv = Bm.map((m) => m.clone().invert());

  // ------------------------------------------------------------- paint table
  const PT = [];
  const paint = (col, mat) => { PT.push({ c: col, m: mat }); return PT.length - 1; };
  const P_ = {
    skin: paint(pal.skin, MAT.SKIN), face: paint(pal.skin, MAT.FACE), jersey: paint(pal.jersey, MAT.JERSEY), jNavy: paint(pal.navy, MAT.JERSEY),
    accent: paint(pal.accent, MAT.JERSEY), piping: paint(pal.white, MAT.JERSEY), seam: paint(pal.seam, MAT.JERSEY),
    bibs: paint(pal.bibs, MAT.LYCRA), bibStripe: paint(pal.jersey, MAT.LYCRA), gripper: paint(pal.gripper, MAT.LYCRA),
    sock: paint(pal.sock, MAT.KNIT), sockBand: paint(pal.navy, MAT.KNIT), sockLine: paint(pal.jersey, MAT.KNIT),
    hair: paint(pal.hair, MAT.HAIR), lip: paint(pal.lip, MAT.SKIN),
    glove: paint(pal.glove, MAT.GLOVE), palm: paint(pal.palm, MAT.GLOVE), gloveTab: paint(pal.jersey, MAT.GLOVE),
    shoe: paint(pal.shoe, MAT.SHOE), strap: paint(pal.navy, MAT.SHOE), sole: paint(pal.sole, MAT.GLOSS), dial: paint(pal.alu, MAT.METAL),
    cleat: paint(pal.cleat, MAT.GLOSS), helmet: paint(pal.helmet, MAT.HELMET), rim: paint(pal.rimDark, MAT.GLOSS),
    lens: paint(pal.lens, MAT.LENS), frame: paint(pal.frameDark, MAT.GLOSS), hstrap: paint(pal.rimDark, MAT.GLOVE),
    buckle: paint(pal.rimDark, MAT.GLOSS), metal: paint(pal.alu, MAT.METAL), pedal: paint(pal.pedal, MAT.GLOSS),
    crank: paint(pal.crank, MAT.METAL), ring: paint(pal.frameDark, MAT.GLOSS), ringTeeth: paint(pal.chain, MAT.METAL),
  };

  // ------------------------------------------------------------- output accumulator
  const O = { P: [], N: [], C: [], M: [], L: [], SI: [], SW: [], I: [], MS: [], n: 0 };   // MS: sparse morph rows [vertex, target, dpos(3), dnormal(3), dcolor(3)]
  const pushV = (p, n, pid, loc, si, sw, col) => {
    O.P.push(p[0], p[1], p[2]); O.N.push(n[0], n[1], n[2]);
    const c = col || PT[pid].c; O.C.push(c.r, c.g, c.b); O.M.push(PT[pid].m); O.L.push(loc[0], loc[1], loc[2]);
    O.SI.push(si[0], si[1], si[2], si[3]); O.SW.push(sw[0], sw[1], sw[2], sw[3]);
    return O.n++;
  };

  // ------------------------------------------------------------- frames & helpers
  const F = (b) => Bm[b];
  const ID = new THREE.Matrix4();
  const toL = (b, x, y, z, out) => out.set(x, y, z).applyMatrix4(Binv[b]);
  const origin = (b) => new THREE.Vector3().setFromMatrixPosition(Bm[b]);
  const axisY = (b) => new THREE.Vector3().setFromMatrixColumn(Bm[b], 1).normalize();
  const _l = new THREE.Vector3();
  const { L_TH, L_SH, L_UA, L_FA } = dims;

  // ============================================================= BODY SDF
  const S = new SDF();
  // ---- pelvis (in a pelvis frame tilted ~27 deg from vertical, flatter than the lumbar spine)
  const PF = F(B.SPINE).clone().multiply(new THREE.Matrix4().makeRotationX(-0.5));
  const sp = B.SPINE, ch = B.CHEST;
  S.ell(PF, [0, 0.03, 0.0], [0.14, 0.1, 0.095], { k: 0.04, bone: sp });
  for (const s of [-1, 1]) S.ell(PF, [s * 0.056, -0.012, -0.05], [0.062, 0.076, 0.06], { k: 0.032, bone: sp });   // glutes
  S.cone(PF, [0, 0.05, -0.115], [0, -0.06, -0.1], 0.006, 0.006, { sub: true, k: 0.02, bone: sp });                 // cleft (soft, under the bibs)
  S.ell(PF, [0, 0.055, 0.055], [0.118, 0.075, 0.05], { k: 0.04, bone: sp });                                   // lower belly
  S.ell(PF, [0, -0.06, 0.012], [0.07, 0.045, 0.07], { k: 0.04, bone: sp });                                     // seat / perineum
  // ---- lumbar & abdomen
  S.ell(F(sp), [0, 0.15, 0.0], [0.143, 0.14, 0.092], { k: 0.05, bone: sp });
  for (const s of [-1, 1]) S.ell(F(sp), [s * 0.09, 0.21, -0.02], [0.054, 0.13, 0.07], { k: 0.05, bone: sp });   // obliques / lower lats into the hips
  for (const s of [-1, 1]) S.ell(F(sp), [s * 0.034, 0.15, -0.062], [0.037, 0.13, 0.034], { k: 0.03, bone: sp });   // erector spinae
  S.ell(F(sp), [0, 0.13, 0.05], [0.085, 0.11, 0.045], { k: 0.04, bone: sp });                                     // abdominals
  // rear pocket contents: phone (left), gel (centre), wrapped bar (right) -> subtle bulges in the jersey
  S.ell(F(sp), [0.058, 0.135, -0.092], [0.027, 0.048, 0.008], { k: 0.03, bone: sp, rot: [0, 0, 0.06] });
  S.ell(F(sp), [0.002, 0.118, -0.095], [0.016, 0.034, 0.006], { k: 0.026, bone: sp });
  S.ell(F(sp), [-0.057, 0.125, -0.093], [0.022, 0.042, 0.0075], { k: 0.03, bone: sp, rot: [0, 0, -0.1] });
  // ---- chest / upper back
  S.ell(F(ch), [0, 0.12, 0.005], [0.147, 0.165, 0.108], { k: 0.05, bone: ch, flex: 6, alt: { r: [0.15, 0.168, 0.113] } });
  S.ell(F(ch), [0, 0.09, -0.03], [0.166, 0.122, 0.086], { k: 0.045, bone: ch, flex: 6, alt: { r: [0.168, 0.124, 0.089] } });   // lats (V taper)
  for (const s of [-1, 1]) {
    S.ell(F(ch), [s * 0.064, 0.19, 0.066], [0.064, 0.056, 0.04], { k: 0.03, bone: ch, rot: [0, 0, s * 0.25] });                // pecs
    S.ell(F(ch), [s * 0.076, 0.18, -0.082], [0.058, 0.078, 0.028], { k: 0.026, bone: ch, rot: [0, 0, -s * 0.2] });              // scapulae / infraspinatus
    S.cone(F(ch), [0, 0.32, -0.02], [s * 0.132, 0.258, -0.03], 0.048, 0.032, { k: 0.04, bone: ch });                          // trapezius
    S.cone(F(ch), [s * 0.025, 0.29, 0.06], [s * 0.13, 0.27, 0.03], 0.016, 0.014, { k: 0.03, bone: ch });                        // collarbones
  }
  S.cone(F(ch), [0, 0.25, 0.0], [0, 0.335, 0.012], 0.06, 0.056, { k: 0.035, bone: ch, tag: 9 });                                // collar (jersey neck)

  // ---- legs (athletic build: full quads with a clear vastus medialis teardrop, two-headed calves)
  const grooves = [];   // [bone, flexId, from, to, radius] in limb-local coords, placed on the flexed surface below
  for (const k of [0, 1]) {
    const s = k ? 1 : -1, lat = -s;   // limb-local +x is the rider's right
    const th = B.TH[k], sh = B.SH[k];
    const T = F(th), H = F(sh);
    S.cone(T, [0, 0.02, -0.005], [0, 0.42, 0.0], 0.069, 0.05, { k: 0.03, bone: th });
    S.ell(T, [0, 0.2, 0.036], [0.04642, 0.165, 0.04114], { k: 0.03, bone: th, flex: 2 + k, alt: { c: [0, 0.205, 0.041], r: [0.04958, 0.158, 0.04642], k: 0.012 } });   // rectus femoris
    S.ell(T, [lat * 0.043, 0.21, 0.008], [0.04642, 0.17, 0.05169], { k: 0.03, bone: th, flex: 2 + k, alt: { r: [0.05064, 0.165, 0.05591], k: 0.011 } });               // vastus lateralis
    S.ell(T, [-lat * 0.038, 0.345, 0.022], [0.04114, 0.072, 0.04009], { k: 0.026, bone: th, rot: [0.12, 0, lat * 0.25], flex: 2 + k, alt: { c: [-lat * 0.041, 0.347, 0.027], r: [0.04536, 0.07, 0.04431], k: 0.009 } });   // vastus medialis
    S.ell(T, [0, 0.2, -0.032], [0.05169, 0.17, 0.04536], { k: 0.03, bone: th, flex: 4 + k, alt: { r: [0.0538, 0.16, 0.04958], k: 0.014 } });                          // hamstrings
    S.ell(T, [-lat * 0.03, 0.1, -0.01], [0.04472, 0.13, 0.05096], { k: 0.035, bone: th });                                                                      // adductors
    S.ell(T, [0, L_TH - 0.005, -0.002], [0.047, 0.045, 0.045], { k: 0.025, bone: th });
    S.ell(T, [0, L_TH, 0.04], [0.023, 0.027, 0.013], { k: 0.016, bone: th });                                   // patella
    // shin
    S.cone(H, [0, 0.02, 0.0], [0, L_SH - 0.03, -0.002], 0.049, 0.025, { k: 0.03, bone: sh });
    S.cone(H, [0, -0.005, 0.035], [0, 0.06, 0.031], 0.014, 0.011, { k: 0.02, bone: sh });                       // patellar tendon
    // gastrocnemius: medial head bigger and lower, lateral head higher -> the diamond seen from behind
    S.ell(H, [-lat * 0.024, 0.145, -0.041], [0.0357, 0.112, 0.04305], { k: 0.016, bone: sh, rot: [0, 0, -lat * 0.06], flex: k, alt: { c: [-lat * 0.026, 0.133, -0.049], r: [0.03885, 0.1, 0.04935], k: 0.004 } });
    S.ell(H, [lat * 0.025, 0.122, -0.035], [0.0315, 0.09, 0.03675], { k: 0.016, bone: sh, rot: [0, 0, lat * 0.06], flex: k, alt: { c: [lat * 0.028, 0.112, -0.042], r: [0.03465, 0.082, 0.042], k: 0.004 } });
    S.ell(H, [0, 0.24, -0.021], [0.0504, 0.12, 0.03255], { k: 0.026, bone: sh, flex: k, alt: { c: [0, 0.236, -0.024], r: [0.05355, 0.11, 0.0357], k: 0.006 } });     // soleus (shows either side below)
    S.cone(H, [0, 0.3, -0.027], [0, L_SH - 0.01, -0.032], 0.015, 0.011, { k: 0.026, bone: sh });                                                                // Achilles
    S.ell(H, [lat * 0.02, 0.17, 0.023], [0.021, 0.12, 0.021], { k: 0.02, bone: sh });                                                                         // tibialis anterior
    S.ell(H, [lat * 0.043, 0.15, -0.006], [0.014, 0.1, 0.018], { k: 0.018, bone: sh });                                                                       // peroneals
    S.ell(H, [0, L_SH - 0.005, 0.0], [0.032, 0.028, 0.03], { k: 0.02, bone: sh });
    for (const m of [-1, 1]) S.ell(H, [m * 0.026, L_SH - 0.008, m * lat * 0.004], [0.012, 0.016, 0.014], { k: 0.012, bone: sh });   // malleoli
    // separation lines that appear when the muscle contracts (inside-out capsules = no effect at rest)
    grooves.push([sh, k, [0, 0.1, -0.09], [0, 0.205, -0.08], 0.0075]);                         // between the gastrocnemius heads (deepens when flexed)
    grooves.push([sh, -1, [0, 0.11, -0.09], [0, 0.19, -0.08], 0.0045]);                      // ... and visible even when relaxed
    grooves.push([sh, k, [-lat * 0.046, 0.21, -0.035], [-lat * 0.014, 0.252, -0.066], 0.0055]); // medial head lower border
    grooves.push([sh, k, [lat * 0.048, 0.178, -0.025], [lat * 0.014, 0.23, -0.066], 0.0055]);   // lateral head lower border
    grooves.push([sh, k, [lat * 0.055, 0.07, -0.01], [lat * 0.052, 0.2, -0.016], 0.0049]);      // lateral head / peroneals
    grooves.push([sh, k, [-lat * 0.055, 0.08, -0.02], [-lat * 0.05, 0.22, -0.012], 0.0046]);    // medial head / soleus
    grooves.push([th, 2 + k, [-lat * 0.012, 0.29, 0.07], [-lat * 0.026, 0.38, 0.055], 0.0049]); // vastus medialis / rectus
    grooves.push([th, 2 + k, [lat * 0.03, 0.3, 0.065], [lat * 0.036, 0.4, 0.045], 0.0041]);       // vastus lateralis / rectus
    grooves.push([th, 4 + k, [lat * 0.004, 0.1, -0.08], [-lat * 0.004, 0.31, -0.066], 0.0045]);  // biceps femoris / semitendinosus (through the bibs)
  }
  {
    // broad, soft valleys: a fat capsule whose axis sits partly outside the surface (wide but shallow cut)
    const FF = {}, o = [0, 0, 0], gn = [0, 0, 0], A = new THREE.Vector3(), Bv = new THREE.Vector3();
    for (const [bone, fx, a0, b0, r0] of grooves) {
      const Fx = FF[fx] || (FF[fx] = S.field(0.01, fx));
      const M = F(bone), Mi = Binv[bone], r = r0 * 1.7, off = r * 0.5;
      const put = (v, p) => {
        v.set(p[0], p[1], p[2]).applyMatrix4(M); Fx.project(v.x, v.y, v.z, o, 6, 0.03, gn);
        return v.set(o[0] + gn[0] * off, o[1] + gn[1] * off, o[2] + gn[2] * off).applyMatrix4(Mi).toArray();
      };
      const a = put(A, a0), b = put(Bv, b0);
      if (fx < 0) S.cone(M, a, b, r, r * 0.75, { sub: true, k: 0.016, bone });
      else S.cone(M, a, b, -0.01, -0.01, { sub: true, k: 0.012, bone, flex: fx, alt: { ra: r, rb: r * 0.75, k: 0.012 } });
    }
  }
  // ---- arms
  for (const k of [0, 1]) {
    const s = k ? 1 : -1, lat = -s;
    const ua = B.UA[k], fa = B.FA[k], U = F(ua), A = F(fa);
    S.cone(U, [0, 0.02, 0], [0, L_UA - 0.01, 0], 0.041, 0.028, { k: 0.03, bone: ua });
    S.ell(U, [lat * 0.013, 0.045, 0.0], [0.056, 0.084, 0.055], { k: 0.033, bone: ua });                            // deltoid
    S.ell(U, [0, 0.15, 0.022], [0.032, 0.088, 0.032], { k: 0.025, bone: ua });                                       // biceps
    S.ell(U, [lat * 0.004, 0.13, -0.024], [0.034, 0.1, 0.033], { k: 0.025, bone: ua });                          // triceps
    S.ell(U, [0, L_UA - 0.008, -0.024], [0.017, 0.024, 0.013], { k: 0.016, bone: ua });                            // olecranon: the bony point of the elbow
    S.ell(U, [-lat * 0.026, L_UA - 0.02, -0.004], [0.012, 0.016, 0.012], { k: 0.014, bone: ua });               // medial epicondyle
    S.ell(A, [lat * 0.012, 0.05, 0.012], [0.03, 0.06, 0.026], { k: 0.025, bone: fa });                            // brachioradialis bulge below the elbow
    S.cone(A, [0, 0.01, 0], [0, L_FA - 0.015, 0], 0.028, 0.02, { k: 0.03, bone: fa });
    S.ell(A, [lat * 0.01, 0.075, 0.005], [0.035, 0.085, 0.03], { k: 0.03, bone: fa });
    S.ell(A, [-lat * 0.008, 0.08, -0.005], [0.029, 0.08, 0.027], { k: 0.03, bone: fa });
    S.ell(A, [0, L_FA - 0.01, 0], [0.024, 0.02, 0.018], { k: 0.02, bone: fa });
  }

  // ------------------------------------------------------------- joints (axial weight blends)
  const joints = [];
  const joint = (a, b, c, ax, hw, R) => joints.push({ a, b, c, ax: ax.clone().normalize(), hw, R });
  joint(sp, ch, origin(ch), axisY(sp).add(axisY(ch)), 0.075, 0.4);
  for (const k of [0, 1]) {
    joint(B.TH[k], B.SH[k], origin(B.SH[k]), axisY(B.TH[k]).add(axisY(B.SH[k])), 0.055, 0.17);
    joint(B.SH[k], B.SHOE[k], origin(B.SH[k]).addScaledVector(axisY(B.SH[k]), L_SH - 0.02), axisY(B.SH[k]), 0.025, 0.1);
    joint(B.UA[k], B.FA[k], origin(B.FA[k]), axisY(B.UA[k]).add(axisY(B.FA[k])), 0.03, 0.15);
    joint(B.FA[k], B.HAND[k], origin(B.FA[k]).addScaledVector(axisY(B.FA[k]), L_FA - 0.03), axisY(B.FA[k]), 0.025, 0.1);
  }

  const dist = new Float64Array(NB), wv = new Float64Array(NB);
  function weightsAt(Fd, x, y, z, js, si, sw) {
    Fd.boneDist(x, y, z, dist);
    let dmin = 1e9;
    for (let b = 0; b < NB; b++) if (dist[b] < dmin) dmin = dist[b];
    for (let b = 0; b < NB; b++) { const e = dist[b] - dmin; wv[b] = e < 0.045 ? Math.exp(-e / 0.011) : 0; }
    for (const j of js) {
      const m = wv[j.a] + wv[j.b];
      if (m <= 0) continue;
      const dx = x - j.c.x, dy = y - j.c.y, dz = z - j.c.z;
      if (dx * dx + dy * dy + dz * dz > j.R * j.R) continue;
      const t = smooth(-j.hw, j.hw, dx * j.ax.x + dy * j.ax.y + dz * j.ax.z);
      wv[j.a] = m * (1 - t); wv[j.b] = m * t;
    }
    // top four
    for (let q = 0; q < 4; q++) { si[q] = 0; sw[q] = 0; }
    for (let b = 0; b < NB; b++) {
      const w = wv[b];
      if (w <= 0.004) continue;
      let q = 3;
      if (w <= sw[3]) continue;
      while (q > 0 && sw[q - 1] < w) { sw[q] = sw[q - 1]; si[q] = si[q - 1]; q--; }
      sw[q] = w; si[q] = b;
    }
    const tot = sw[0] + sw[1] + sw[2] + sw[3] || 1;
    for (let q = 0; q < 4; q++) sw[q] /= tot;
  }

  // generic: polygonise, cut, paint, then emit with weights + morphs
  // opts: { h, keep, cuts: [fn(x,y,z,dom)], paintTri(cx,cy,cz,dom) -> pid, rigid: bone | null, joints, morph: bool, locBone, tint(p, pid) }
  function emitSDF(Sd, opts) {
    const tA = performance.now();
    const Fd = Sd.field(opts.h);
    const M = surfaceNets(Fd, opts.h, { keep: opts.keep });
    const nv0 = M.P.length / 3;
    if (opts.target) simplify(M, opts.target, opts.imp);
    const tB = performance.now(), nq = M.I.length / 3;
    const si = [0, 0, 0, 0], sw = [0, 0, 0, 0];
    const domA = [];
    const dom = (i) => {
      let d = domA[i];
      if (d === undefined) {
        if (opts.rigid != null) d = opts.rigid;
        else { weightsAt(Fd, M.P[i * 3], M.P[i * 3 + 1], M.P[i * 3 + 2], opts.joints, si, sw); d = si[0]; }
        domA[i] = d;
      }
      return d;
    };
    const tC0 = performance.now();
    for (const fn of opts.cuts || []) cutMesh(M, Fd, (x, y, z, i) => fn(x, y, z, dom(i), Fd));
    const nv = M.P.length / 3;
    const tC1 = performance.now();
    // per-vertex skin weights + normals
    const VI = new Uint8Array(nv * 4), VW = new Float32Array(nv * 4), VN = new Float32Array(nv * 3);
    const g = [0, 0, 0];
    for (let i = 0; i < nv; i++) {
      const x = M.P[i * 3], y = M.P[i * 3 + 1], z = M.P[i * 3 + 2];
      if (opts.rigid != null) { si[0] = opts.rigid; sw[0] = 1; si[1] = si[2] = si[3] = 0; sw[1] = sw[2] = sw[3] = 0; }
      else weightsAt(Fd, x, y, z, opts.joints, si, sw);
      for (let q = 0; q < 4; q++) { VI[i * 4 + q] = si[q]; VW[i * 4 + q] = sw[q]; }
      Fd.grad(x, y, z, g); VN[i * 3] = g[0]; VN[i * 3 + 1] = g[1]; VN[i * 3 + 2] = g[2];
    }
    const tW = performance.now();
    // cavity: depth below a filled-in (blurred) version of the surface -> soft occlusion in creases
    const BLUR = 0.009;
    const CAV = new Float32Array(nv);
    if (opts.ao) { const Fb = Sd.field(opts.h, -1, BLUR); for (let i = 0; i < nv; i++) CAV[i] = Math.max(0, -Fb.eval(M.P[i * 3], M.P[i * 3 + 1], M.P[i * 3 + 2])); }
    // morph deltas (per vertex, in bind space)
    const tAO = performance.now();
    let MD = null, MCV = null;
    if (opts.morph) {
      MD = []; MCV = [];
      for (let j = 0; j < NMORPH; j++) {
        const fp = Sd.P.filter((p) => p.flex === j);
        if (!fp.length) { MD.push(null); MCV.push(null); continue; }
        const Fj = Sd.field(opts.h, j), Fjb = opts.ao ? Sd.field(opts.h, j, BLUR) : null, D = new Float32Array(nv * 6), o = [0, 0, 0], gn = [0, 0, 0];
        const CJ = new Float32Array(nv).fill(-1);
        for (let i = 0; i < nv; i++) {
          const x = M.P[i * 3], y = M.P[i * 3 + 1], z = M.P[i * 3 + 2];
          let near = false;
          for (const p of fp) {
            if (Math.hypot(x - p.bcx, y - p.bcy, z - p.bcz) > p.br + 0.06) continue;
            if (evalPrim(p, x, y, z) < 0.022 || (p.alt && evalPrim(p.alt, x, y, z) < 0.022)) { near = true; break; }
          }
          if (!near) continue;
          Fj.project(x, y, z, o, 2, 0.02, gn);
          D[i * 6] = o[0] - x; D[i * 6 + 1] = o[1] - y; D[i * 6 + 2] = o[2] - z;
          D[i * 6 + 3] = gn[0] - VN[i * 3]; D[i * 6 + 4] = gn[1] - VN[i * 3 + 1]; D[i * 6 + 5] = gn[2] - VN[i * 3 + 2];
          if (Fjb) CJ[i] = Math.max(0, -Fjb.eval(o[0], o[1], o[2]));
        }
        MD.push(D); MCV.push(CJ);
      }
    }
    const tM = performance.now();
    // paint per triangle, then split vertices per paint
    const I = M.I, map = new Map(), loc = [0, 0, 0], ACC = new Float64Array(NB);
    const base = O.n, i0 = O.I.length;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      const cx = (M.P[a * 3] + M.P[b * 3] + M.P[c * 3]) / 3, cy = (M.P[a * 3 + 1] + M.P[b * 3 + 1] + M.P[c * 3 + 1]) / 3, cz = (M.P[a * 3 + 2] + M.P[b * 3 + 2] + M.P[c * 3 + 2]) / 3;
      // dominant bone of the triangle: largest summed weight
      let db = 0, dw = -1;
      ACC.fill(0);
      for (let q = 0; q < 4; q++) { ACC[VI[a * 4 + q]] += VW[a * 4 + q]; ACC[VI[b * 4 + q]] += VW[b * 4 + q]; ACC[VI[c * 4 + q]] += VW[c * 4 + q]; }
      for (let kk = 0; kk < NB; kk++) if (ACC[kk] > dw) { dw = ACC[kk]; db = kk; }
      const pid = opts.paintTri(cx, cy, cz, db, Fd);
      // orientation check against the analytic normal
      const ux = M.P[b * 3] - M.P[a * 3], uy = M.P[b * 3 + 1] - M.P[a * 3 + 1], uz = M.P[b * 3 + 2] - M.P[a * 3 + 2];
      const vx = M.P[c * 3] - M.P[a * 3], vy = M.P[c * 3 + 1] - M.P[a * 3 + 1], vz = M.P[c * 3 + 2] - M.P[a * 3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-16) continue;   // degenerate sliver
      const sx = VN[a * 3] + VN[b * 3] + VN[c * 3], sy = VN[a * 3 + 1] + VN[b * 3 + 1] + VN[c * 3 + 1], sz = VN[a * 3 + 2] + VN[b * 3 + 2] + VN[c * 3 + 2];
      const tri = nx * sx + ny * sy + nz * sz < 0 ? [a, c, b] : [a, b, c];
      for (const v of tri) {
        const key = v * 64 + pid;
        let o = map.get(key);
        if (o === undefined) {
          const p = [M.P[v * 3], M.P[v * 3 + 1], M.P[v * 3 + 2]];
          if (opts.locBone != null) { toL(opts.locBone, p[0], p[1], p[2], _l); loc[0] = _l.x; loc[1] = _l.y; loc[2] = _l.z; } else { loc[0] = p[0]; loc[1] = p[1]; loc[2] = p[2]; }
          let col = opts.tint ? opts.tint(p, pid) : null;
          const isSkin = PT[pid].m === MAT.SKIN || PT[pid].m === MAT.FACE;
          const aoK = (isSkin ? 0.4 : 0.38) * (opts.aoK || 1);
          const ao = isSkin ? (c) => 1 - aoK * smooth(0.0004, 0.006, c) : (c) => 1 - aoK * smooth(0.0002, 0.003, c);
          if (opts.ao) col = (col || PT[pid].c).clone().multiplyScalar(ao(CAV[v]));
          o = pushV(p, [VN[v * 3], VN[v * 3 + 1], VN[v * 3 + 2]], pid, loc, VI.subarray(v * 4, v * 4 + 4), VW.subarray(v * 4, v * 4 + 4), col);
          if (MD) for (let j = 0; j < NMORPH; j++) {
            const D = MD[j]; if (!D) continue;
            const CJ = MCV[j];
            if (CJ[v] < 0 && D[v * 6] === 0 && D[v * 6 + 3] === 0) continue;
            let cr = 0, cg = 0, cb = 0;
            if (CJ[v] >= 0) { const base = (opts.tint ? opts.tint(p, pid) : null) || PT[pid].c, f = ao(CJ[v]) - ao(CAV[v]); cr = base.r * f; cg = base.g * f; cb = base.b * f; }
            O.MS.push(o, j, D[v * 6], D[v * 6 + 1], D[v * 6 + 2], D[v * 6 + 3], D[v * 6 + 4], D[v * 6 + 5], cr, cg, cb);
          }
          map.set(key, o);
        }
        O.I.push(o);
      }
    }
    (O.dbg = O.dbg || []).push([opts.name || '?', 'nets', nv0, nq, (tB - tA).toFixed(0), 'simp', (M.simpMs || 0).toFixed(0), 'tot', (performance.now() - tA).toFixed(0), 'out', O.n - base, 'tris', (O.I.length - i0) / 3, 'cuts', (tC1 - tC0).toFixed(0), 'wn', (tW - tC1).toFixed(0), 'ao', (tAO - tW).toFixed(0), 'morph', (tM - tAO).toFixed(0), 'split', (performance.now() - tM).toFixed(0)]);
    return { F: Fd, verts: O.n - base, vStart: base, iStart: i0, iCount: O.I.length - i0 };
  }

  // ------------------------------------------------------------- body kit fields
  const HEM = 0.345, GRIP = 0.03, SOCK = 0.29, SLEEVE = 0.165;
  const isLeg = (d, k) => d === B.TH[k] || d === B.SH[k];
  const angLat = (q, lat) => Math.atan2(q.z, lat * q.x);       // 0 on the outer side of the limb
  const yoke = (q) => 0.29 - 0.035 * (q.x / 0.15) ** 2 + 0.025 * Math.max(0, q.z) / 0.1;   // chest-local: navy shoulder yoke above
  const cuts = [];
  const qv = new THREE.Vector3();
  for (const k of [0, 1]) {
    const lat = k ? -1 : 1;
    const th = B.TH[k], sh = B.SH[k], ua = B.UA[k];
    const onTh = (x, y, z, d) => (d === th || d === sh || d === B.SPINE ? toL(th, x, y, z, qv) : null);
    cuts.push((x, y, z, d) => { const q = onTh(x, y, z, d); return q && q.y > 0.15 && q.y < 0.44 ? q.y - HEM : NaN; });
    cuts.push((x, y, z, d) => { const q = onTh(x, y, z, d); return q && q.y > 0.15 && q.y < 0.44 ? q.y - (HEM - GRIP) : NaN; });
    cuts.push((x, y, z, d) => { const q = d === th ? toL(th, x, y, z, qv) : null; return q && q.y > 0.02 && q.y < HEM - GRIP + 0.001 ? 0.2 - Math.abs(angLat(q, lat)) : NaN; });
    for (const yy of Q.fine ? [SOCK, SOCK + 0.02, SOCK + 0.027, SOCK + 0.032] : [SOCK, SOCK + 0.02]) cuts.push((x, y, z, d) => (d === sh || d === B.SHOE[k] ? toL(sh, x, y, z, qv).y - yy : NaN));
    for (const yy of [SLEEVE, SLEEVE - 0.012, SLEEVE - 0.02]) cuts.push((x, y, z, d) => (d === ua || d === B.CHEST ? (toL(ua, x, y, z, qv), qv.y > 0.05 ? qv.y - yy : NaN) : NaN));
  }
  const onTorso = (d) => d === B.SPINE || d === B.CHEST;
  // angular distance from the lateral side line of the torso (side panels run armpit -> hem)
  const sideA = (d, x, y, z) => { const q = toL(d === B.SPINE ? B.SPINE : B.CHEST, x, y, z, qv); return Math.abs(Math.atan2(Math.abs(q.x), q.z) - 1.68); };
  const jhem = (q) => 0.075 - 0.025 * smooth(-0.05, -0.1, q.z);   // spine-local jersey hem (lower at the back)
  cuts.push((x, y, z, d) => (d === B.SPINE ? (toL(B.SPINE, x, y, z, qv), qv.y - jhem(qv)) : NaN));
  cuts.push((x, y, z, d) => (onTorso(d) ? 0.33 - sideA(d, x, y, z) : NaN));
  if (Q.fine) cuts.push((x, y, z, d) => (onTorso(d) ? 0.29 - sideA(d, x, y, z) : NaN));
  cuts.push((x, y, z, d) => (d === B.CHEST ? (toL(B.CHEST, x, y, z, qv), qv.y - yoke(qv)) : NaN));
  if (Q.fine) cuts.push((x, y, z, d) => (d === B.CHEST ? (toL(B.CHEST, x, y, z, qv), qv.y - (yoke(qv) - 0.008)) : NaN));
  // front zip, centre-back seam, hem gripper, three rear pockets, collar trim, bib rear seam
  const POCK = 0.2, inPock = (q) => q.z < -0.03 && Math.abs(q.x) < 0.125;
  cuts.push((x, y, z, d) => (d === B.SPINE ? (toL(B.SPINE, x, y, z, qv), qv.y - jhem(qv) - 0.013) : NaN));
  cuts.push((x, y, z, d) => (d === B.SPINE ? (toL(B.SPINE, x, y, z, qv), inPock(qv) ? qv.y - POCK : NaN) : NaN));
  if (Q.fine) {
    // narrow seams need one signed cut per edge (a |x| - w field never changes sign across a coarse edge)
    for (const e of [-0.0022, 0.0022]) {
      cuts.push((x, y, z, d) => (onTorso(d) ? (toL(B.CHEST, x, y, z, qv), qv.z > 0.02 ? x - e : NaN) : NaN));
      cuts.push((x, y, z, d) => (onTorso(d) ? (toL(d === B.SPINE ? B.SPINE : B.CHEST, x, y, z, qv), qv.z < -0.03 ? qv.x - e : NaN) : NaN));
    }
    cuts.push((x, y, z, d) => (d === B.SPINE ? (toL(B.SPINE, x, y, z, qv), inPock(qv) ? qv.y - (POCK - 0.007) : NaN) : NaN));
    for (const e of [-0.0022, 0.0022]) cuts.push((x, y, z, d) => (d === B.SPINE ? (toL(B.SPINE, x, y, z, qv), inPock(qv) && qv.y > 0.04 && qv.y < POCK + 0.004 ? Math.abs(qv.x) - 0.042 + e : NaN) : NaN));
    for (const yy of [0.336, 0.344]) cuts.push((x, y, z, d) => (d === B.CHEST ? (toL(B.CHEST, x, y, z, qv), qv.y - yy) : NaN));
  }

  function paintBody(x, y, z, d) {
    for (const k of [0, 1]) {
      const lat = k ? -1 : 1;
      if (d === B.TH[k]) {
        const q = toL(B.TH[k], x, y, z, qv);
        if (q.y > HEM) return P_.skin;
        if (q.y > HEM - GRIP) return P_.gripper;
        return Math.abs(angLat(q, lat)) < 0.2 && q.y > 0.02 ? P_.bibStripe : P_.bibs;
      }
      if (d === B.SH[k] || d === B.SHOE[k]) {
        const qy = toL(B.SH[k], x, y, z, qv).y;
        if (qy < 0 && toL(B.TH[k], x, y, z, qv).y < HEM) return P_.bibs;
        if (qy < SOCK) return P_.skin;
        if (qy < SOCK + 0.02) return P_.sockBand;
        if (Q.fine && qy > SOCK + 0.027 && qy < SOCK + 0.032) return P_.sockLine;
        return P_.sock;
      }
      if (d === B.UA[k]) {
        const q = toL(B.UA[k], x, y, z, qv);
        if (q.y < 0.05) return P_.jNavy;
        if (q.y > SLEEVE) return P_.skin;
        if (q.y > SLEEVE - 0.012) return P_.jNavy;
        if (q.y > SLEEVE - 0.02) return P_.accent;
        return P_.jNavy;
      }
      if (d === B.FA[k] || d === B.HAND[k]) return P_.skin;
    }
    if (d === B.SPINE) {
      const q = toL(B.SPINE, x, y, z, qv);
      // thighs that are dominated by the pelvis near the hip stay bibs
      if (q.y < jhem(q)) return Q.fine && q.z < -0.03 && Math.abs(q.x) < 0.0022 ? P_.gripper : P_.bibs;   // bib rear panel seam
      if (q.y < jhem(q) + 0.013) return P_.gripper;                                                        // jersey hem gripper
      const sa = sideA(d, x, y, z);
      if (inPock(q) && q.y < POCK && sa > 0.33) {
        if (Q.fine && q.y > POCK - 0.007) return P_.jNavy;                                                 // pocket top band
        if (Q.fine && Math.abs(Math.abs(q.x) - 0.042) < 0.0022) return P_.seam;                             // pocket dividers
        return P_.jersey;
      }
      if (Q.fine && q.z < -0.03 && Math.abs(q.x) < 0.0022 && sa > 0.33) return P_.seam;                    // centre-back seam
      if (sa < 0.29 || (!Q.fine && sa < 0.33)) return P_.jNavy;
      if (!Q.fine) return P_.jersey;
      if (sa < 0.33) return P_.piping;
      if (q.z > 0.02 && Math.abs(x) < 0.0022) return P_.seam;
      return P_.jersey;
    }
    // chest
    const q = toL(B.CHEST, x, y, z, qv);
    const ax = Math.abs(x), yk = yoke(q), sa = sideA(d, x, y, z);
    if (Q.fine && q.y > 0.336 && q.y < 0.344) return P_.accent;                                                           // collar trim
    if (Q.fine && q.y > yk && q.z < -0.03 && ax < 0.0022) return P_.seam;
    if (q.y > yk) return P_.jNavy;
    if (sa < 0.29 || (!Q.fine && sa < 0.33)) return P_.jNavy;
    if (!Q.fine) return P_.jersey;
    if (q.y > yk - 0.008) return P_.accent;
    if (sa < 0.33) return P_.piping;
    if (q.z > 0.02 && ax < 0.0022) return P_.seam;
    if (q.z < -0.03 && ax < 0.0022) return P_.seam;
    return P_.jersey;
  }
  const impBody = (x, y, z) => {
    for (const k of [0, 1]) {
      const q = toL(B.SH[k], x, y, z, qv);
      if (q.y > -0.06 && q.y < L_SH && q.x * q.x + q.z * q.z < 0.012) return q.y < 0.33 ? 3.5 : 2;    // calves, knees
      const t = toL(B.TH[k], x, y, z, qv);
      if (t.y > 0.25 && t.y < L_TH + 0.05 && t.x * t.x + t.z * t.z < 0.015) return 2.5;                 // quads above the knee
      const f = toL(B.FA[k], x, y, z, qv);
      if (f.y > -0.04 && f.y < L_FA + 0.02 && f.x * f.x + f.z * f.z < 0.005) return 1.6;                // elbows, forearms
    }
    return 1;
  };
  // calf definition in the vertex colour: darker split / lower V border and slightly lighter heads (bind-pose shin space)
  const segD = (px, py, ax, ay, bx, by) => { const vx = bx - ax, vy = by - ay, t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy))); return Math.hypot(px - ax - vx * t, py - ay - vy * t); };
  const tintBody = (p, pid) => {
    if (pid === P_.jersey) {
      // soft fabric folds bunching across the lower back (shading only)
      const q = toL(sp, p[0], p[1], p[2], qv);
      if (q.z > -0.04 || q.y < 0.08 || q.y > 0.24) return null;
      const w = Math.sin((q.y + 0.03 * Math.sin(q.x * 30)) * 2 * Math.PI / 0.045);
      return pal.jersey.clone().multiplyScalar(1 - 0.07 * Math.max(0, w) ** 3 * smooth(0.08, 0.11, q.y) * (1 - smooth(0.2, 0.24, q.y)) * (1 - smooth(0.06, 0.11, Math.abs(q.x))));
    }
    if (pid !== P_.skin) return null;
    for (const k of [0, 1]) {
      const lat = k ? -1 : 1, q = toL(B.SH[k], p[0], p[1], p[2], qv);
      if (q.y < 0.02 || q.y > 0.3 || q.z > -0.005 || q.x * q.x + q.z * q.z > 0.01) continue;
      const back = smooth(-0.005, -0.04, q.z);
      const split = Math.exp(-((q.x / 0.009) ** 2)) * smooth(0.095, 0.125, q.y) * (1 - smooth(0.19, 0.22, q.y));
      const lx = q.x * lat;   // + lateral
      const vEdge = Math.min(segD(lx, q.y, -0.046, 0.21, -0.012, 0.252), segD(lx, q.y, 0.048, 0.178, 0.012, 0.23));
      const edge = Math.exp(-((vEdge / 0.0095) ** 2));
      const head = Math.exp(-(((lx + 0.026) / 0.022) ** 2 + ((q.y - 0.135) / 0.055) ** 2)) + Math.exp(-(((lx - 0.028) / 0.02) ** 2 + ((q.y - 0.115) / 0.045) ** 2));
      const c = pal.skin.clone();
      return c.multiplyScalar((1 - 0.13 * Math.max(split, edge) * back) * (1 + 0.07 * head * back));
    }
    return null;
  };
  const bodyRes = emitSDF(S, { name: 'body', tint: tintBody, ao: true, h: Q.body, target: Q.n.body, imp: impBody, joints, cuts, paintTri: paintBody, morph: true });

  // ============================================================= HEAD + NECK SDF
  const HS = new SDF();
  const hd = B.HEAD, HF = F(hd);
  // head features are authored at a reference size and scaled down so the head sits properly in the helmet
  const HSC = 0.92, HEL = 0.95, hv = (v) => v.map((t) => t * HSC);
  const HSs = {
    ell: (fr, c, r, o) => HS.ell(fr, hv(c), hv(r), { ...o, k: o.k * HSC }),
    cone: (fr, a0, b0, ra, rb, o) => HS.cone(fr, hv(a0), hv(b0), ra * HSC, rb * HSC, { ...o, k: o.k * HSC }),
  };
  const toH = (x, y, z) => toL(hd, x, y, z, qv).multiplyScalar(1 / HSC);   // head-local, reference units
  HSs.ell(HF, [0, 0.012, -0.006], [0.077, 0.094, 0.096], { k: 0.03, bone: hd });                 // cranium
  HSs.ell(HF, [0, -0.04, 0.016], [0.046, 0.058, 0.07], { k: 0.035, bone: hd });                  // face mass (set back so the features project)
  HSs.ell(HF, [0, -0.064, 0.062], [0.029, 0.03, 0.032], { k: 0.03, bone: hd });                  // muzzle / teeth arch
  HSs.ell(HF, [0, 0.024, 0.082], [0.054, 0.016, 0.0145], { k: 0.026, bone: hd });                  // brow ridge
  for (const s of [-1, 1]) {
    HSs.ell(HF, [s * 0.053, -0.02, 0.056], [0.022, 0.0135, 0.021], { k: 0.015, bone: hd, rot: [0, s * 0.35, 0] });   // cheekbones
    HSs.cone(HF, [s * 0.052, -0.03, -0.018], [s * 0.044, -0.08, -0.012], 0.0125, 0.0115, { k: 0.014, bone: hd });       // ramus
    HSs.cone(HF, [s * 0.044, -0.08, -0.012], [s * 0.016, -0.113, 0.066], 0.0115, 0.01, { k: 0.012, bone: hd });       // jaw line
    HSs.ell(HF, [s * 0.0785, -0.014, -0.014], [0.0055, 0.028, 0.017], { k: 0.006, bone: hd, tag: 1, rot: [0.12, s * 0.16, 0] });   // ear
    HSs.ell(HF, [s * 0.077, -0.04, -0.01], [0.0055, 0.0085, 0.0075], { k: 0.006, bone: hd, tag: 1 });                                // lobe
    HSs.ell(HF, [s * 0.0845, -0.011, -0.012], [0.0042, 0.015, 0.0095], { sub: true, k: 0.004, bone: hd, rot: [0.12, s * 0.16, 0] }); // concha
    HSs.ell(HF, [s * 0.0094, -0.04, 0.1], [0.0062, 0.0052, 0.0064], { k: 0.009, bone: hd });
    HSs.cone(HF, [s * 0.025, -0.045, 0.085], [s * 0.03, -0.066, 0.079], 0.0062, 0.0055, { k: 0.01, bone: hd });     // cheek pad lateral to the nasolabial fold     // nostril wings
    HSs.ell(HF, [s * 0.023, -0.067, 0.081], [0.0075, 0.0085, 0.0075], { k: 0.01, bone: hd });          // mouth corners
  }
  HSs.ell(HF, [0, -0.111, 0.073], [0.018, 0.015, 0.016], { k: 0.016, bone: hd });                 // chin
  HSs.cone(HF, [0, 0.002, 0.095], [0, -0.031, 0.112], 0.0047, 0.0068, { k: 0.011, bone: hd });     // nose bridge
  HSs.ell(HF, [0, -0.035, 0.11], [0.0073, 0.0072, 0.0074], { k: 0.007, bone: hd });               // nose tip
  const lipU = HSs.ell(HF, [0, -0.0605, 0.096], [0.0225, 0.0052, 0.008], { k: 0.008, bone: hd });   // upper lip
  const lipL = HSs.ell(HF, [0, -0.0728, 0.0935], [0.019, 0.006, 0.0082], { k: 0.008, bone: hd }); // lower lip
  HSs.ell(HF, [0, -0.0668, 0.099], [0.0165, 0.0026, 0.012], { sub: true, k: 0.003, bone: hd });                   // parted lips (breathing hard)
  HSs.cone(HF, [0, -0.046, 0.108], [0, -0.056, 0.103], 0.0022, 0.0026, { sub: true, k: 0.004, bone: hd });            // philtrum
  // neck from inside the collar to the skull base
  const nb = V3(0, 0.27, -0.004).applyMatrix4(F(ch)), nt = V3(0, -0.06 * HSC, -0.032 * HSC).applyMatrix4(HF);
  const neckPrims = (D) => {
    D.cone(ID, [nb.x, nb.y, nb.z], [nt.x, nt.y, nt.z], 0.047, 0.041, { k: 0.016, bone: ch });
    const fw = new THREE.Vector3().setFromMatrixColumn(HF, 2).normalize(), ap = nb.clone().lerp(nt, 0.42).addScaledVector(fw, 0.041);
    D.ell(ID, [ap.x, ap.y, ap.z], [0.0085, 0.012, 0.008], { k: 0.01, bone: ch });   // Adam's apple
    for (const s of [-1, 1]) {   // sternocleidomastoid
      const a = V3(s * 0.055 * HSC, -0.042 * HSC, -0.03 * HSC).applyMatrix4(HF), b = V3(s * 0.016, 0.275, 0.055).applyMatrix4(F(ch));
      D.cone(ID, [a.x, a.y, a.z], [b.x, b.y, b.z], 0.0135, 0.011, { k: 0.011, bone: hd });
    }
  };
  neckPrims(HS);
  const headJ = [{ a: ch, b: hd, c: nb.clone().lerp(nt, 0.55), ax: nt.clone().sub(nb).normalize(), hw: 0.045, R: 0.2 }];
  // helmet shell (head-local) for culling hidden skull and shaping the helmet
  const HC = V3(0, 0.016 * HEL, -0.014 * HEL);
  const LC = V3(0, -0.006 * HSC, 0.0), LR = [0.094 * HSC, 0.092 * HSC, 0.111 * HSC];
  let mhSurf = null;   // head-mesh surface (head-local) for strap fitting
  const rimEl = (az) => { const c = Math.cos(az); return c > 0 ? -0.07 + 0.42 * c * c : -0.07 - 0.15 * c * c; };
  const helR = (dx, dy, dz) => {
    let r = 1 / Math.sqrt((dx / 0.105) ** 2 + (dy / 0.099) ** 2 + (dz / (dz > 0 ? 0.128 : 0.123)) ** 2);
    if (dz < 0) r *= 1 + 0.2 * dz * dz * (1 - 0.7 * Math.abs(dy));
    return r * HEL;
  };
  const hl = new THREE.Vector3();
  const underHelmet = (x, y, z) => {
    toL(hd, x, y, z, hl); hl.sub(HC);
    const L = hl.length(); if (L < 1e-6) return true;
    const el = Math.asin(hl.y / L), az = Math.atan2(hl.x, hl.z);
    return el > rimEl(az) + 0.3 && L < helR(hl.x / L, hl.y / L, hl.z / L) * 0.97;
  };
  const tagField = (Fd, x, y, z, tag) => {
    const L = Fd.cand(x, y, z); let a = 1e3, b = 1e3;
    for (const q of L) { const p = Fd.P[q]; if (p.op) continue; const d = evalPrim(p, x, y, z); if (p.tag === tag) a = Math.min(a, d); else b = Math.min(b, d); }
    return b - a;   // > 0 where the tagged primitive is the surface
  };
  const hairF1 = (q) => q.y - (-0.074 + 0.03 * (q.x / 0.065) ** 2);                       // nape line
  const hairF2 = (q) => -0.04 + 0.075 * smooth(-0.005, 0.03, q.y) - q.z;                 // behind the ears, up over the temples
  const headCuts = [
    (x, y, z, d, Fd) => tagField(Fd, x, y, z, 1),
    (x, y, z, d) => (toH(x, y, z), qv.y > -0.12 && qv.z < 0.02 ? hairF1(qv) : NaN),
    (x, y, z, d) => (toH(x, y, z), qv.y > -0.1 && qv.y < 0.06 ? hairF2(qv) : NaN),
  ];
  const paintHead = (x, y, z, d, Fd) => {
    if (tagField(Fd, x, y, z, 1) > 0) return P_.face;
    toH(x, y, z);
    if (hairF1(qv) > 0 && hairF2(qv) > 0 && qv.y > -0.11) return P_.hair;
    return P_.face;
  };
  // warmer cheeks, nose and ears; slightly darker stubble on the jaw
  const tintHead = (p, pid) => {
    if (pid !== P_.face) return null;
    toH(p[0], p[1], p[2]);
    const c = pal.skin.clone().multiply(new THREE.Color(0.8, 0.68, 0.585)).lerp(pal.blush, 0.1);   // match the sun-warmed limbs
    const red = Math.exp(-(((Math.abs(qv.x) - 0.045) / 0.025) ** 2 + ((qv.y + 0.035) / 0.025) ** 2 + ((qv.z - 0.07) / 0.03) ** 2))
      + Math.exp(-((qv.x / 0.015) ** 2 + ((qv.y + 0.035) / 0.02) ** 2 + ((qv.z - 0.11) / 0.02) ** 2))
      + 0.8 * Math.exp(-(((Math.abs(qv.x) - 0.08) / 0.015) ** 2 + ((qv.y + 0.015) / 0.03) ** 2));
    c.lerp(pal.blush, Math.min(1, red) * 0.35);
    // nasolabial folds and eyebrows (above the glasses)
    const nl = Math.min(...[-1, 1].map((sg) => {
      const ax = sg * 0.014, ay = -0.043, bx = sg * 0.03, by = -0.072, vx = bx - ax, vy = by - ay;
      const t = Math.max(0, Math.min(1, ((qv.x - ax) * vx + (qv.y - ay) * vy) / (vx * vx + vy * vy)));
      return Math.hypot(qv.x - ax - vx * t, qv.y - ay - vy * t);
    }));
    if (qv.z > 0.07) c.multiplyScalar(1 - 0.12 * Math.exp(-((nl / 0.004) ** 2)));
    // soft hollow below the cheekbones and a little temple shading: breaks up the flat planes of the face
    const ax = Math.abs(qv.x);
    const hol = Math.exp(-(((ax - 0.047 + 0.25 * (qv.y + 0.055)) / 0.009) ** 2 + ((qv.y + 0.058) / 0.016) ** 2)) * smooth(0.02, 0.05, qv.z);
    const tmp = Math.exp(-(((ax - 0.07) / 0.012) ** 2 + ((qv.y - 0.005) / 0.02) ** 2)) * smooth(0.0, 0.04, qv.z);
    c.multiplyScalar(1 - 0.13 * hol - 0.08 * tmp);
    const nos = Math.exp(-(((ax - 0.0085) / 0.004) ** 2 + ((qv.y + 0.045) / 0.0028) ** 2)) * smooth(0.095, 0.105, qv.z);   // nostrils
    c.multiplyScalar(1 - 0.35 * nos);
    const lip = Math.max(0, 1 - Math.max(0, Math.min(evalPrim(lipU, p[0], p[1], p[2]), evalPrim(lipL, p[0], p[1], p[2])) + 0.0015) / 0.003);
    c.lerp(pal.lip, lip * 0.9);
    return c;
  };
  const impHead = (x, y, z) => { toH(x, y, z); return qv.z > 0.03 && qv.y < 0.03 ? 3 : Math.abs(qv.x) > 0.06 && qv.z < 0.02 && qv.y > -0.05 ? 2.5 : 1; };
  // The visible head is the CC0 MakeHuman-derived mesh (mhhead.js); the procedural SDF head above is kept for skin weights,
  // strap fitting fallbacks and as a switchable alternative (USE_MH = false).
  const USE_MH = !!MH_HEAD;
  const headRes = USE_MH ? emitMHHead() : emitSDF(HS, { name: 'head', locBone: hd, ao: true, aoK: 0.45, target: Q.n.head, imp: impHead, h: Q.head, joints: headJ, cuts: headCuts, paintTri: paintHead, keep: (x, y, z) => !underHelmet(x, y, z), tint: tintHead });

  function emitMHHead() {
    const HSF = HS.field(Q.head);
    // 1) decode the head mesh (head-bone local, metres), decimate for the tier
    const dec = (b64, T) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new T(u.buffer); };
    const q16 = dec(MH_HEAD.p, Int16Array), k = MH_HEAD.scale / 32767;
    let M = { P: Array.from(q16, (v) => v * k), I: Array.from(dec(MH_HEAD.i, Uint16Array)) };
    if (Q.n.mh < MH_HEAD.nv) simplify(M, Q.n.mh, (x, y, z) => (z > 0.02 && y < 0.04 && y > -0.12 ? 3 : Math.abs(x) > 0.06 && y > -0.07 ? 2 : 1));
    const P = M.P, nv = P.length / 3, Hm = Bm[hd], w = new THREE.Vector3();
    // lips slightly parted (breathing hard): lower lip and chin drop a little
    for (let i = 0; i < nv; i++) {
      const x = Math.abs(P[i * 3]), y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (y > -0.0712 || z < 0.06) continue;
      P[i * 3 + 1] -= 0.0026 * (1 - smooth(0.012, 0.027, x)) * (1 - smooth(-0.08, -0.115, y));
    }
    // 2) bend the neck: the head is extended (looking up the road from a forward-leaning torso), so the neck below the
    //    skull curves back and down into the jersey collar along a Bezier spine; the face and jaw stay as modelled
    const ramp = new Float32Array(nv);
    {
      const YB = -0.045, ZC = -0.03;
      let ymin = 0; for (let i = 0; i < nv; i++) ymin = Math.min(ymin, P[i * 3 + 1]);
      const Lmh = YB - ymin;
      const C = V3(0, YB, ZC), E = toL(hd, ...V3(0, 0.27, 0.01).applyMatrix4(F(ch)).toArray(), V3());
      const cy = V3().setFromMatrixColumn(F(ch), 1).normalize().transformDirection(Binv[hd]);
      const T0 = V3(0, -1, 0), dL = C.distanceTo(E);
      const P1 = C.clone().addScaledVector(T0, dL * 0.42), P2 = E.clone().addScaledVector(cy, dL * 0.42);
      const bz = (t, o) => { const u = 1 - t; return o.set(0, 0, 0).addScaledVector(C, u * u * u).addScaledVector(P1, 3 * u * u * t).addScaledVector(P2, 3 * u * t * t).addScaledVector(E, t * t * t); };
      const NS = 64, pts = [], cum = [0];
      for (let j = 0; j <= NS; j++) { pts.push(bz(j / NS, V3())); if (j) cum.push(cum[j - 1] + pts[j].distanceTo(pts[j - 1])); }
      const Lc = cum[NS], at = V3(), tg = V3();
      for (let i = 0; i < nv; i++) {
        const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
        if (y >= YB) continue;
        const wb = smooth(0.06, 0.025, z + 0.25 * (y - YB));
        if (wb <= 0) continue;
        const d = YB - y, sL = (d / Lmh) * Lc;
        let j = 0; while (j < NS - 1 && cum[j + 1] < sL) j++;
        const f = Math.min(1, (sL - cum[j]) / (cum[j + 1] - cum[j] || 1));
        at.lerpVectors(pts[j], pts[j + 1], f); tg.subVectors(pts[j + 1], pts[j]).normalize();
        const sc = 1 - 0.16 * smooth(0.35, 1, d / Lmh);
        const nx = x * sc, ny = at.y + (z - ZC) * sc * tg.z, nz = at.z - (z - ZC) * sc * tg.y;
        P[i * 3] = x + (nx - x) * wb; P[i * 3 + 1] = y + (ny - y) * wb; P[i * 3 + 2] = z + (nz - z) * wb;
        ramp[i] = wb * smooth(0.5, 1, d / Lmh);
      }
    }
    // keep the face inside the glasses and the skull inside the helmet shell
    for (let i = 0; i < nv; i++) {
      const lx = P[i * 3] - LC.x, ly = P[i * 3 + 1] - LC.y, lz = P[i * 3 + 2] - LC.z;
      if (lz > 0.03 && Math.abs(ly) < 0.03 && !(Math.abs(lx) < 0.022 && ly < -0.006)) {   // (the nose passes under the lens notch)
        const e = Math.sqrt((lx / LR[0]) ** 2 + (ly / LR[1]) ** 2 + (lz / LR[2]) ** 2), lim = 0.955;
        if (e > lim) { const f = lim / e; P[i * 3 + 2] = LC.z + lz * f; P[i * 3] = LC.x + lx * (0.3 + 0.7 * f); }
      }
      const hx = P[i * 3] - HC.x, hy = P[i * 3 + 1] - HC.y, hz = P[i * 3 + 2] - HC.z, L = Math.hypot(hx, hy, hz);
      const el = Math.asin(hy / L), az = Math.atan2(hx, hz), Rm = helR(hx / L, hy / L, hz / L) * 0.965;
      if (el > rimEl(az) + 0.08 && L > Rm) { const f = Rm / L; P[i * 3] = HC.x + hx * f; P[i * 3 + 1] = HC.y + hy * f; P[i * 3 + 2] = HC.z + hz * f; }
    }
    // 4) drop triangles hidden under the helmet or fully merged into the neck
    const I0 = M.I, I = [];
    const hidden = new Uint8Array(nv);
    for (let i = 0; i < nv; i++) { w.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(Hm); hidden[i] = underHelmet(w.x, w.y, w.z) ? 1 : 0; }
    for (let t = 0; t < I0.length; t += 3) if (!(hidden[I0[t]] && hidden[I0[t + 1]] && hidden[I0[t + 2]])) I.push(I0[t], I0[t + 1], I0[t + 2]);
    // 5) smooth normals, eyeball components, cavity shading
    const N = new Float32Array(nv * 3), nb2 = Array.from({ length: nv }, () => new Set());
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t + 1], c = I[t + 2];
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
      const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const v of [a, b, c]) { N[v * 3] += nx; N[v * 3 + 1] += ny; N[v * 3 + 2] += nz; }
      nb2[a].add(b).add(c); nb2[b].add(a).add(c); nb2[c].add(a).add(b);
    }
    for (let i = 0; i < nv; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; N[i * 3] /= l; N[i * 3 + 1] /= l; N[i * 3 + 2] /= l; }
    const comp = new Int32Array(nv).fill(-1), csize = [];
    for (let i = 0; i < nv; i++) {
      if (comp[i] >= 0 || !nb2[i].size) continue;
      const id = csize.length, st = [i]; comp[i] = id; let n = 0;
      while (st.length) { const v = st.pop(); n++; for (const u of nb2[v]) if (comp[u] < 0) { comp[u] = id; st.push(u); } }
      csize.push(n);
    }
    const skinC = csize.indexOf(Math.max(...csize));
    // 6) emit: weights from the procedural head/neck field, head-local loc for the face shader, tinted vertex colours
    const base = O.n, i0 = O.I.length, remap = new Int32Array(nv).fill(-1), si = [0, 0, 0, 0], sw = [0, 0, 0, 0], loc = [0, 0, 0];
    const nrmH = new THREE.Matrix3().getNormalMatrix(Hm);
    const nn = new THREE.Vector3(), eyeCol = new THREE.Color(0.05, 0.045, 0.045);
    for (const v of I) {
      if (remap[v] < 0) {
        const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
        w.set(x, y, z).applyMatrix4(Hm);
        weightsAt(HSF, w.x, w.y, w.z, headJ, si, sw);
        nn.set(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]).applyMatrix3(nrmH).normalize();
        let lx = 0, ly = 0, lz = 0; for (const u of nb2[v]) { lx += P[u * 3]; ly += P[u * 3 + 1]; lz += P[u * 3 + 2]; }
        const nN = nb2[v].size || 1; lx = lx / nN - x; ly = ly / nN - y; lz = lz / nN - z;
        const cav = Math.max(0, Math.min(1, (lx * N[v * 3] + ly * N[v * 3 + 1] + lz * N[v * 3 + 2]) / 0.0011));
        let col;
        if (comp[v] !== skinC) col = eyeCol;
        else { col = tintMH(x, y, z); col.multiplyScalar(1 - 0.32 * cav * (1 - 0.6 * ramp[v])); }
        loc[0] = x; loc[1] = y; loc[2] = z;
        remap[v] = pushV([w.x, w.y, w.z], [nn.x, nn.y, nn.z], P_.face, loc, si, sw, col);
      }
      O.I.push(remap[v]);
    }
    // dark mouth interior behind the parted lips
    {
      const mg = new THREE.SphereGeometry(1, 12, 8).scale(0.022, 0.009, 0.012).translate(0, -0.0725, 0.083), mp = mg.attributes.position, mn = mg.attributes.normal;
      const mb = O.n, mcol = new THREE.Color(0.11, 0.035, 0.035);
      for (let i = 0; i < mp.count; i++) {
        loc[0] = mp.getX(i); loc[1] = mp.getY(i); loc[2] = mp.getZ(i);
        w.set(loc[0], loc[1], loc[2]).applyMatrix4(Hm); nn.set(mn.getX(i), mn.getY(i), mn.getZ(i)).applyMatrix3(nrmH).normalize();
        pushV([w.x, w.y, w.z], [nn.x, nn.y, nn.z], P_.face, loc, [hd, 0, 0, 0], [1, 0, 0, 0], mcol);
      }
      for (let i = 0; i < mg.index.count; i++) O.I.push(mb + mg.index.getX(i));
    }
    // straps and the cradle project onto this surface
    mhSurf = { P, N, I, nv };
    return { F: HSF, verts: O.n - base, vStart: base, iStart: i0, iCount: O.I.length - i0 };
  }
  // vertex tint of the head mesh (head-local metres): sun-warmed base, lip vermilion, darker nostrils
  function tintMH(x, y, z) {
    const c = pal.skin.clone().multiply(new THREE.Color(0.8, 0.68, 0.585)).lerp(pal.blush, 0.1);
    const ax = Math.abs(x);
    const lipE = (ax / 0.0235) ** 2 + ((y + 0.0715 + 0.006 * (ax / 0.024) ** 2) / 0.0108) ** 2;
    const lip = (1 - smooth(0.7, 1.0, lipE)) * smooth(0.084, 0.092, z);
    c.lerp(pal.lip, lip * 0.75);
    const nos = Math.exp(-(((ax - 0.0095) / 0.0045) ** 2 + ((y + 0.053) / 0.0035) ** 2)) * smooth(0.09, 0.1, z);
    c.multiplyScalar(1 - 0.3 * nos);
    return c;
  }

  // ============================================================= HANDS (gloves)
  for (const k of [0, 1]) {
    const s = k ? 1 : -1, hb = B.HAND[k], HFk = F(hb);
    const GS = new SDF();
    const med = -s;   // world-x sign of the thumb side (towards the stem); hand-local x is world-ish x
    GS.ell(HFk, [0, -0.002, 0.045], [0.04, 0.021, 0.052], { k: 0.02, bone: hb });                    // palm / back of hand
    GS.ell(HFk, [0, 0.008, 0.035], [0.034, 0.012, 0.04], { k: 0.02, bone: hb });                     // back of hand dome
    GS.ell(HFk, [0, 0.0, -0.004], [0.03, 0.024, 0.026], { k: 0.025, bone: hb, tag: 3 });             // cuff
    const fx = [0.025, 0.009, -0.008, -0.024].map((v) => v * med);   // index .. little finger
    const flen = [1, 1.06, 1.0, 0.86];
    for (let f = 0; f < 4; f++) {
      const x = fx[f], L = flen[f];
      const pts = [[x, 0.004, 0.088], [x * 1.04, 0.0, 0.088 + 0.027 * L], [x * 1.06, -0.026 * L, 0.115 + 0.018 * L], [x * 1.06, -0.052 * L, 0.112 + 0.006 * L]];
      const r = [0.0098, 0.0092, 0.0085, 0.0078].map((v) => v * (f === 3 ? 0.88 : 1));
      for (let i = 0; i + 1 < pts.length; i++) GS.cone(HFk, pts[i], pts[i + 1], r[i], r[i + 1], { k: 0.007, bone: hb, tag: i === 2 ? 4 : 0 });
    }
    GS.cone(HFk, [med * 0.03, -0.004, 0.03], [med * 0.04, -0.03, 0.066], 0.012, 0.0105, { k: 0.012, bone: hb });   // thumb
    GS.cone(HFk, [med * 0.04, -0.03, 0.066], [med * 0.036, -0.044, 0.09], 0.0105, 0.0095, { k: 0.008, bone: hb, tag: 4 });
    GS.box(HFk, [-med * 0.012, 0.022, -0.002], [0.016, 0.004, 0.012], 0.003, { k: 0.004, bone: hb, tag: 5 });         // cuff tab
    const hcuts = [(x, y, z, d, Fd) => tagField(Fd, x, y, z, 4), (x, y, z, d, Fd) => tagField(Fd, x, y, z, 5),
      (x, y, z) => (toL(hb, x, y, z, qv), qv.y + 0.012)];
    emitSDF(GS, {
      name: 'hand', h: Q.hand, target: Q.n.hand, rigid: hb, cuts: hcuts, locBone: hb,
      paintTri: (x, y, z, d, Fd) => {
        if (tagField(Fd, x, y, z, 4) > 0) return P_.skin;       // fingerless gloves: fingertips show
        if (tagField(Fd, x, y, z, 5) > 0) return P_.gloveTab;
        toL(hb, x, y, z, qv);
        return qv.y < -0.012 ? P_.palm : P_.glove;
      },
    });
  }

  // ============================================================= SHOES
  for (const k of [0, 1]) {
    const s = k ? 1 : -1, sb = B.SHOE[k], SF = F(sb);
    const SS = new SDF();
    // carbon sole: rounded heel block + forefoot that narrows to a pointed toe
    SS.box(SF, [0, 0.012, -0.115], [0.035, 0.0065, 0.08], 0.008, { k: 0.012, bone: sb, tag: 1 });
    SS.ell(SF, [0, 0.012, -0.005], [0.046, 0.0068, 0.112], { k: 0.012, bone: sb, tag: 1 });
    SS.ell(SF, [0, 0.036, 0.0], [0.044, 0.031, 0.08], { k: 0.022, bone: sb });                                // forefoot
    SS.cone(SF, [0, 0.03, 0.045], [-s * 0.004, 0.024, 0.098], 0.03, 0.01, { k: 0.02, bone: sb });               // tapered toe box
    SS.ell(SF, [0, 0.052, -0.075], [0.04, 0.047, 0.08], { k: 0.025, bone: sb });                               // instep
    SS.ell(SF, [0, 0.054, -0.152], [0.035, 0.05, 0.042], { k: 0.025, bone: sb });                              // heel cup
    SS.cone(SF, [0, 0.07, -0.118], [0, 0.104, -0.122], 0.041, 0.039, { k: 0.03, bone: sb });                 // ankle collar
    SS.cone(SF, [s * 0.025, 0.094, -0.07], [s * 0.032, 0.101, -0.07], 0.0115, 0.0105, { k: 0.003, bone: sb, tag: 3 }); // dial
    SS.box(SF, [0, 0.0015, 0.0], [0.024, 0.0045, 0.038], 0.003, { k: 0.002, bone: sb, tag: 4 });              // cleat
    const scuts = [(x, y, z, d, Fd) => tagField(Fd, x, y, z, 3), (x, y, z) => (toL(sb, x, y, z, qv), qv.y - 0.019),
      (x, y, z) => { toL(sb, x, y, z, qv); return qv.y < 0.03 ? NaN : 0.013 - Math.abs(qv.z + 0.5 * qv.y - 0.045); },
      (x, y, z) => { toL(sb, x, y, z, qv); return qv.y < 0.03 ? NaN : 0.015 - Math.abs(qv.z + 0.75 * qv.y - 0.01); }];
    emitSDF(SS, {
      name: 'shoe', h: Q.shoe, target: Q.n.shoe, rigid: sb, cuts: scuts, locBone: sb,
      paintTri: (x, y, z, d, Fd) => {
        if (tagField(Fd, x, y, z, 3) > 0) return P_.dial;
        if (tagField(Fd, x, y, z, 4) > 0) return P_.cleat;
        toL(sb, x, y, z, qv);
        if (qv.y >= 0.03 && (0.013 - Math.abs(qv.z + 0.5 * qv.y - 0.045) > 0 || 0.015 - Math.abs(qv.z + 0.75 * qv.y - 0.01) > 0)) return P_.strap;
        return qv.y < 0.019 ? P_.sole : P_.shoe;
      },
    });
  }

  // ============================================================= parametric pieces (rigid)
  const nrm = new THREE.Matrix3();
  function addGeo(geo, bone, pidOf) {
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const pos = geo.attributes.position, nor = geo.attributes.normal, n = pos.count, base = O.n;
    nrm.getNormalMatrix(Bm[bone]);
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i); q.fromBufferAttribute(nor, i).applyMatrix3(nrm).normalize();
      const pid = typeof pidOf === 'function' ? pidOf(p) : pidOf;
      const loc = [p.x, p.y, p.z];
      p.applyMatrix4(Bm[bone]);
      pushV([p.x, p.y, p.z], [q.x, q.y, q.z], pid, loc, [bone, 0, 0, 0], [1, 0, 0, 0]);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) O.I.push(base + geo.index.getX(i));
    else for (let i = 0; i < n; i++) O.I.push(base + i);
  }
  function grid(nu, nv, fn, wrap) {   // parametric surface; fn(u, v) -> Vector3; wraps in u if asked
    const pos = [], idx = [], cols = wrap ? nu : nu + 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) { const p = fn(i / nu, j / nv); pos.push(p.x, p.y, p.z); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * cols + i, b = j * cols + (wrap ? (i + 1) % nu : i + 1), c = a + cols, d = b + cols;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  // ---- helmet: shell with a long tapered tail, rim lip turned under, retention cradle at the back
  const [nu, nvH] = Q.hel;
  const helDir = (az, el) => V3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const helPt = (az, el, scale) => { const d = helDir(az, el), r = helR(d.x, d.y, d.z) * scale; return d.multiplyScalar(r).add(HC); };
  const shell = grid(nu, nvH, (u, v) => { const az = u * Math.PI * 2, el = Math.PI / 2 - 0.02 - v * (Math.PI / 2 - 0.02 - rimEl(az)); return helPt(az, el, 1.0); }, true);
  // flip winding if needed (grid winding depends on parametrisation)
  { const p = shell.attributes.position, n = shell.attributes.normal; const a = V3(p.getX(nu * 4), p.getY(nu * 4), p.getZ(nu * 4)).sub(HC); if (a.dot(V3(n.getX(nu * 4), n.getY(nu * 4), n.getZ(nu * 4))) < 0) { const I = shell.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } shell.computeVertexNormals(); } }
  addGeo(shell, hd, P_.helmet);
  // cap at the very top
  addGeo(new THREE.SphereGeometry(1, nu, 2, 0, Math.PI * 2, 0, 0.03).scale(0.098, 0.098, 0.098).translate(HC.x, HC.y + 0.0, HC.z), hd, P_.helmet);
  const lip = grid(nu, 3, (u, v) => {
    const az = u * Math.PI * 2, el = rimEl(az), o = helPt(az, el, 1.0), d = helDir(az, el);
    if (v < 0.34) return o.addScaledVector(V3(0, 1, 0), -0.004 * Math.sin(v * 3 * Math.PI));
    const inward = (v - 0.34) / 0.66;
    return o.addScaledVector(d, -0.011 * Math.min(1, inward * 1.6)).addScaledVector(V3(0, 1, 0), 0.012 * inward);
  }, true);
  { const p = lip.attributes.position, n = lip.attributes.normal; const a = V3(p.getX(0), p.getY(0), p.getZ(0)).sub(HC); if (a.dot(V3(n.getX(0), n.getY(0), n.getZ(0))) < 0) { const I = lip.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } lip.computeVertexNormals(); } }
  addGeo(lip, hd, P_.rim);
  // ---- sunglasses: wrap shield lens with nose notch, top frame bar, temple arms
  const lensPt = (az, el, off = 0) => V3(Math.sin(az) * Math.cos(el) * (LR[0] + off), Math.sin(el) * (LR[1] + off), Math.cos(az) * Math.cos(el) * (LR[2] + off)).add(LC);
  const AZ = 1.08, elTop = (az) => 0.2 - 0.05 * (az / AZ) ** 2, elBot = (az) => -0.29 + 0.25 * Math.exp(-((az / 0.2) ** 2)) + 0.08 * (az / AZ) ** 4;
  const lens = grid(28, 6, (u, v) => { const az = (u - 0.5) * 2 * AZ; return lensPt(az, elBot(az) + (elTop(az) - elBot(az)) * v); }, false);
  { const p = lens.attributes.position, n = lens.attributes.normal; const i0 = 3 * 29 + 14; if (V3(p.getX(i0), p.getY(i0), p.getZ(i0)).sub(LC).dot(V3(n.getX(i0), n.getY(i0), n.getZ(i0))) < 0) { const I = lens.index.array; for (let i = 0; i < I.length; i += 3) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } lens.computeVertexNormals(); } }
  addGeo(lens, hd, P_.lens);
  const tubeAlong = (pts, r, seg, closed = false) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, closed, 'centripetal'), Math.max(8, pts.length * 4), r, seg, closed);
  const topBar = []; for (let i = 0; i <= 16; i++) { const az = (i / 16 - 0.5) * 2 * AZ; topBar.push(lensPt(az, elTop(az) + 0.012, 0.002)); }
  addGeo(tubeAlong(topBar, 0.0022, 6), hd, P_.frame);
  for (const s of [-1, 1]) {
    const a = lensPt(s * AZ, 0.12, 0.001);
    addGeo(tubeAlong([a, V3(s * 0.083, 0.01, 0.02).multiplyScalar(HSC), V3(s * 0.084, 0.004, -0.02).multiplyScalar(HSC), V3(s * 0.08, -0.01, -0.045).multiplyScalar(HSC)], 0.0019, 5), hd, P_.frame);
  }
  // ---- helmet straps: projected onto the face surface, buckle under the chin
  const headF = headRes.F, o3 = [0, 0, 0], g3 = [0, 0, 0];
  const onSkin = (lp, off) => {
    if (mhSurf) {   // closest point on the head mesh, pushed out along the interpolated normal
      const { P, N, I } = mhSurf, pt = V3(lp.x * HSC, lp.y * HSC, lp.z * HSC), tri = new THREE.Triangle(), cp = V3(), best = V3(), bc = V3(), nOut = V3();
      let bd = 1e9, bt = 0;
      const A = V3(), Bv = V3(), Cv = V3();
      for (let t = 0; t < I.length; t += 3) {
        A.fromArray(P, I[t] * 3); Bv.fromArray(P, I[t + 1] * 3); Cv.fromArray(P, I[t + 2] * 3);
        tri.set(A, Bv, Cv).closestPointToPoint(pt, cp);
        const d = cp.distanceToSquared(pt); if (d < bd) { bd = d; best.copy(cp); bt = t; }
      }
      A.fromArray(P, I[bt] * 3); Bv.fromArray(P, I[bt + 1] * 3); Cv.fromArray(P, I[bt + 2] * 3);
      THREE.Triangle.getBarycoord(best, A, Bv, Cv, bc);
      for (let q = 0; q < 3; q++) nOut.addScaledVector(V3().fromArray(N, I[bt + q] * 3), bc.getComponent(q));
      return best.addScaledVector(nOut.normalize(), off);
    }
    const w = lp.clone().multiplyScalar(HSC).applyMatrix4(HF);
    headF.project(w.x, w.y, w.z, o3, 5, 0.03); headF.grad(o3[0], o3[1], o3[2], g3);
    return V3(o3[0] + g3[0] * off, o3[1] + g3[1] * off, o3[2] + g3[2] * off).applyMatrix4(Binv[hd]);
  };
  for (const s of [-1, 1]) {
    const join = onSkin(V3(s * 0.066, -0.066, 0.004), 0.004);
    const front = [V3(s * 0.088, 0.012, 0.04).multiplyScalar(HEL), onSkin(V3(s * 0.08, -0.03, 0.03), 0.004), join];
    const back = [V3(s * 0.084, -0.02, -0.06).multiplyScalar(HEL), onSkin(V3(s * 0.075, -0.045, -0.035), 0.004), join];
    const chin = [join, onSkin(V3(s * 0.05, -0.1, 0.03), 0.004), onSkin(V3(s * 0.02, -0.122, 0.045), 0.004), V3(0, -0.126, 0.048).multiplyScalar(HSC)];
    for (const pts of [front, back, chin]) addGeo(tubeAlong(pts, 0.0026, 5), hd, P_.hstrap);
    addGeo(new THREE.SphereGeometry(1, 8, 6).scale(0.007, 0.005, 0.007).translate(join.x, join.y, join.z), hd, P_.buckle);
  }
  addGeo(new THREE.BoxGeometry(0.02, 0.008, 0.012).translate(0, -0.127 * HSC, 0.048 * HSC), hd, P_.buckle);
  // retention cradle around the back of the skull with a fit dial at the centre
  {
    const cr = [];
    for (let i = 0; i <= 8; i++) { const a = (i / 8 - 0.5) * 2.3; cr.push(onSkin(V3(Math.sin(a) * 0.08, -0.045 - 0.012 * Math.cos(a), -Math.cos(a) * 0.09 - 0.01), 0.004)); }
    addGeo(tubeAlong(cr, 0.0035, 5), hd, P_.hstrap);
    const c = cr[4], dirN = c.clone().sub(V3(0, -0.02, -0.01)).normalize();
    const dial = new THREE.CylinderGeometry(0.0125, 0.0135, 0.009, Q.fine ? 16 : 8).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), dirN));
    addGeo(dial.translate(c.x + dirN.x * 0.004, c.y + dirN.y * 0.004, c.z + dirN.z * 0.004), hd, (p) => (p.clone().sub(c).dot(dirN) > 0.007 ? P_.accent : P_.buckle));
  }

  // ---- pedals and crank arms
  for (const k of [0, 1]) {
    const s = k ? 1 : -1;
    const pg = new THREE.BoxGeometry(0.068, 0.014, 0.088, 1, 1, 1).translate(0, -0.002, 0.004);
    addGeo(pg, B.PEDAL[k], P_.pedal);
    addGeo(new THREE.CylinderGeometry(0.0065, 0.0065, 0.06, 8).rotateZ(Math.PI / 2).translate(-s * 0.03, 0, 0), B.PEDAL[k], P_.metal);
    // crank: tapered arm with a rounded profile, flattened sideways
    const cg = new THREE.CylinderGeometry(0.011, 0.016, dims.CRANK_ARM, 12, 4).translate(0, dims.CRANK_ARM / 2, 0).scale(0.62, 1, 1);
    addGeo(cg, B.CRANK[k], P_.crank);
    addGeo(new THREE.SphereGeometry(1, 12, 8).scale(0.012, 0.016, 0.016).translate(0, dims.CRANK_ARM, 0), B.CRANK[k], P_.crank);
  }

  // ---- crankset on the right (drive-side) crank: two chainrings on a four-arm spider; rotates with the crank.
  // Crank-local frame: +y along the arm, +x = world -x (outboard on the drive side), origin on the axle.
  {
    const cb = B.CRANK[0];
    const ringGeo = (R, teeth, depth, hole, ax) => {
      const sh = new THREE.Shape(), n = teeth * 2;
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * Math.PI * 2, r = i % 2 ? R - 0.0045 : R;
        if (i === 0) sh.moveTo(Math.cos(t) * r, Math.sin(t) * r); else sh.lineTo(Math.cos(t) * r, Math.sin(t) * r);
      }
      const hp = new THREE.Path(); hp.absarc(0, 0, hole, 0, Math.PI * 2, true); sh.holes.push(hp);
      return new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, curveSegments: 24 }).rotateY(Math.PI / 2).translate(ax, 0, 0);
    };
    const ringPaint = (R) => (p) => (Math.hypot(p.y, p.z) > R - 0.006 ? P_.ringTeeth : P_.ring);
    if (Q.fine) {
      addGeo(ringGeo(0.1, 52, 0.0045, 0.082, 0.0085).toNonIndexed(), cb, ringPaint(0.1));
      addGeo(ringGeo(0.077, 36, 0.0035, 0.06, 0.0015).toNonIndexed(), cb, ringPaint(0.077));
    } else {
      addGeo(new THREE.CylinderGeometry(0.098, 0.098, 0.0045, 24, 1).rotateZ(Math.PI / 2).translate(0.0105, 0, 0), cb, P_.ring);
    }
    // spider: hub boss plus four arms out to the big ring, offset 45 deg from the crank arm
    addGeo(new THREE.CylinderGeometry(0.028, 0.03, 0.012, Q.fine ? 20 : 10).rotateZ(Math.PI / 2).translate(0.008, 0, 0), cb, P_.ring);
    for (let a = 0; a < 4; a++) {
      const t = Math.PI / 4 + (a * Math.PI) / 2;
      const arm = new THREE.BoxGeometry(0.008, 0.066, 0.016).translate(0, 0.055, 0).applyMatrix4(new THREE.Matrix4().makeRotationX(t)).translate(0.0095, 0, 0);
      addGeo(arm.toNonIndexed(), cb, P_.ring);
      addGeo(new THREE.CylinderGeometry(0.0045, 0.0045, 0.013, 8).rotateZ(Math.PI / 2).translate(0.006, Math.cos(t) * 0.086, Math.sin(t) * 0.086), cb, P_.ringTeeth);
    }
  }

  O.dbg.push(['all-sdf tris', O.I.length / 3]);
  // ------------------------------------------------------------- geometry
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(O.P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(O.N, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(O.C, 3));
  g.setAttribute('aMat', new THREE.Float32BufferAttribute(O.M, 1));
  g.setAttribute('aLoc', new THREE.Float32BufferAttribute(O.L, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(O.SI, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(O.SW, 4));
  const MP = [], MN = [], MC = [];
  for (let j = 0; j < NMORPH; j++) { MP.push(new Float32Array(O.n * 3)); MN.push(new Float32Array(O.n * 3)); MC.push(new Float32Array(O.n * 3)); }
  for (let r = 0; r < O.MS.length; r += 11) {
    const v = O.MS[r] * 3, j = O.MS[r + 1];
    MP[j][v] = O.MS[r + 2]; MP[j][v + 1] = O.MS[r + 3]; MP[j][v + 2] = O.MS[r + 4];
    MN[j][v] = O.MS[r + 5]; MN[j][v + 1] = O.MS[r + 6]; MN[j][v + 2] = O.MS[r + 7];
    MC[j][v] = O.MS[r + 8]; MC[j][v + 1] = O.MS[r + 9]; MC[j][v + 2] = O.MS[r + 10];
  }
  g.morphAttributes.position = MP.map((a) => new THREE.BufferAttribute(a, 3));
  g.morphAttributes.normal = MN.map((a) => new THREE.BufferAttribute(a, 3));
  g.morphAttributes.color = MC.map((a) => new THREE.BufferAttribute(a, 3));
  g.morphTargetsRelative = true;
  g.setIndex(O.n > 65535 ? new THREE.Uint32BufferAttribute(O.I, 1) : new THREE.Uint16BufferAttribute(O.I, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6);
  g.userData.buildMs = performance.now() - t0;
  g.userData.dbg = O.dbg; g.userData.verts = O.n; g.userData.tris = O.I.length / 3; g.userData.bodyVerts = bodyRes.verts; g.userData.headVerts = headRes.verts;
  // the head + neck surface is its own contiguous range (skinned to HEAD, blending into CHEST at the neck seam inside the collar):
  // hide it with geometry groups / drawRange or swap in another head mesh parented to the HEAD bone
  g.userData.headRange = { vStart: headRes.vStart, vCount: headRes.verts, iStart: headRes.iStart, iCount: headRes.iCount };
  return g;
}
