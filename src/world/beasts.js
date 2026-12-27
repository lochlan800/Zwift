import * as THREE from 'three';
import { patchMaterial, U } from './shared.js';

// ---------------------------------------------------------------------------------------------
// The bodies of farm and wild animals, and how they move: roe deer, horse, cow, sheep, squirrel; duck and swan.
//   * each body is drawn from a few dozen measurements (how high, how deep, how wide at each place along the back, the neck, the
//     head and the legs), as one would draw it from the side and then from the front; smooth curves are laid through them.
//   * 25 bones. Walking is worked out as for the dogs (people/dogs.js): a hoof stands still on the ground while it carries weight, then
//     swings forward, and shoulder, elbow, knee, hip, stifle and hock follow from where it is.
//   * grazing: the neck goes down just as far as the mouth needs to reach the grass.
// Local frame: x to the left, y up, z ahead; the ground is at y = 0.
// ---------------------------------------------------------------------------------------------
const REAR = 0, FORE = 1, NECK1 = 2, NECK2 = 3, HEAD = 4, EARS = [5, 6], TAIL1 = 7, TAIL2 = 8, LEG = [{ hind: false, s: 1, b: 9 }, { hind: false, s: -1, b: 13 }, { hind: true, s: 1, b: 17 }, { hind: true, s: -1, b: 21 }];
export const NB = 25, T_TINT = NB * 3, T_LOOK = T_TINT + 1, TEXELS = NB * 3 + 2;
const COAT = 0, SKIN = 1, HAIR = 2, EYE = 3, HORN = 4, WOOL = 5;                    // what a place is covered with
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t, mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const hash = (n) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };

// trunk: from the tail root forward and up the neck. [z, y of the middle line, how far it reaches up, down, sideways, squareness (1 round, lower boxier), place on the chain rear body - fore body - lower neck - upper neck - head]
// fore, hind: joints [z, y] shoulder, elbow, knee, fetlock, toe / hip, stifle, hock, fetlock, toe; x: how far out they stand. legF, legH: [place on the chain body - upper - lower - cannon - hoof, z, y, half fore and aft, half across]
const KINDS = {
  deer: {
    tall: 0.74, x: [0.062, 0.070], fore: [[0.245, 0.505], [0.165, 0.425], [0.185, 0.245], [0.178, 0.082], [0.205, 0]], hind: [[-0.235, 0.560], [-0.150, 0.430], [-0.300, 0.290], [-0.268, 0.085], [-0.240, 0]],
    trunk: [[-0.415, 0.635, 0.020, 0.022, 0.018, 1, 0], [-0.385, 0.620, 0.060, 0.080, 0.055, 1, 0], [-0.300, 0.602, 0.098, 0.128, 0.092, 1, 0], [-0.170, 0.585, 0.098, 0.128, 0.098, 1, 0.1], [-0.020, 0.565, 0.108, 0.150, 0.108, 1, 0.6], [0.110, 0.560, 0.120, 0.160, 0.104, 1, 1], [0.215, 0.575, 0.128, 0.150, 0.086, 1, 1], [0.295, 0.625, 0.100, 0.115, 0.062, 1, 1.35], [0.355, 0.715, 0.064, 0.072, 0.044, 1, 2], [0.400, 0.815, 0.048, 0.054, 0.036, 1, 2.75], [0.432, 0.890, 0.040, 0.044, 0.034, 1, 3.5], [0.455, 0.925, 0.012, 0.012, 0.012, 1, 4]],
    neck: [[0.285, 0.640], [0.375, 0.770], [0.432, 0.892]], head: { ang: 0.62, len: 0.205, st: [[-0.10, 0.012, 0.012, 0.010], [0, 0.040, 0.044, 0.036], [0.22, 0.046, 0.056, 0.044], [0.45, 0.036, 0.046, 0.036], [0.70, 0.024, 0.031, 0.024], [0.92, 0.021, 0.024, 0.021], [1.0, 0.008, 0.010, 0.010]], eye: [0.33, 0.45, 0.0105] },
    ear: { at: [0.02, 0.035, 0.020], len: 0.125, wide: 0.030, out: 0.75, back: 0.25 }, tail: { st: [[-0.420, 0.650, 0.016, 0.018], [-0.446, 0.628, 0.018, 0.020], [-0.452, 0.596, 0.006, 0.008]] }, headDown: 0.80, graze: 1.9,
    legF: [[0.35, 0.190, 0.545, 0.060, 0.026], [0.9, 0.180, 0.470, 0.050, 0.030], [1.5, 0.170, 0.405, 0.032, 0.025], [2, 0.176, 0.330, 0.021, 0.019], [2.45, 0.184, 0.262, 0.018, 0.017], [2.7, 0.186, 0.235, 0.0165, 0.016], [3, 0.182, 0.165, 0.0105, 0.0095], [3.4, 0.179, 0.100, 0.0125, 0.0115], [3.75, 0.182, 0.070, 0.0125, 0.0115], [4, 0.190, 0.040, 0.0130, 0.0120], [4, 0.200, 0.004, 0.0200, 0.0145], [4, 0.202, 0, 0.004, 0.004]],
    legH: [[0.2, -0.255, 0.600, 0.080, 0.028], [0.8, -0.232, 0.520, 0.088, 0.040], [1.35, -0.205, 0.440, 0.062, 0.034], [2, -0.232, 0.368, 0.036, 0.024], [2.4, -0.278, 0.312, 0.023, 0.018], [2.75, -0.298, 0.275, 0.020, 0.0165], [3, -0.288, 0.190, 0.0125, 0.0105], [3.4, -0.270, 0.105, 0.0135, 0.0120], [3.75, -0.262, 0.072, 0.0130, 0.0115], [4, -0.254, 0.040, 0.0130, 0.0120], [4, -0.244, 0.004, 0.0200, 0.0145], [4, -0.242, 0, 0.004, 0.004]],
    gait: { walk: 0.95, run: 2.9, lift: 0.07, bob: 0.007, leap: 0.24, pitch: 0.17 },
    paint: (b, u, up, p) => { const back = [0.104, 0.050, 0.023], belly = [0.215, 0.150, 0.092], dark = [0.026, 0.021, 0.018]; if (b === 'trunk') { let c = mix(belly, back, ss(-0.75, -0.25, up)); c = mix([0.62, 0.56, 0.46], c, ss(-0.375, -0.325, p[2] + (up > 0.5 ? -0.05 : 0))); return mix(c, [0.40, 0.33, 0.24], ss(0.33, 0.40, p[2]) * ss(0.2, -0.6, up) * 0.6); } if (b === 'head') return u > 0.90 ? dark : mix(mix([0.52, 0.46, 0.38], back, ss(-0.8, -0.2, up)), [0.075, 0.045, 0.026], ss(0.55, 0.85, u) * ss(-0.2, 0.4, up) * 0.7); if (b === 'ear') return mix(back, dark, ss(0.82, 1, u) * 0.8); if (b === 'tail') return [0.55, 0.48, 0.38]; return p[1] < 0.036 ? dark : mix(back, [0.200, 0.110, 0.055], ss(0.45, 0.2, p[1])); },
  },
  horse: {
    tall: 1.52, x: [0.150, 0.155], fore: [[0.600, 1.020], [0.450, 0.870], [0.490, 0.480], [0.480, 0.175], [0.535, 0]], hind: [[-0.500, 1.140], [-0.330, 0.870], [-0.665, 0.560], [-0.610, 0.195], [-0.560, 0]],
    trunk: [[-0.835, 1.290, 0.030, 0.035, 0.030, 1, 0], [-0.790, 1.250, 0.110, 0.150, 0.110, 1, 0], [-0.660, 1.185, 0.215, 0.250, 0.215, 1, 0], [-0.470, 1.150, 0.265, 0.290, 0.262, 0.95, 0], [-0.200, 1.130, 0.262, 0.340, 0.262, 1, 0.1], [0.080, 1.105, 0.278, 0.385, 0.285, 1, 0.6], [0.320, 1.105, 0.332, 0.365, 0.255, 1, 1], [0.500, 1.130, 0.312, 0.330, 0.205, 1, 1], [0.640, 1.215, 0.300, 0.290, 0.150, 1, 1.35], [0.780, 1.370, 0.222, 0.225, 0.105, 1, 2], [0.905, 1.530, 0.160, 0.170, 0.082, 1, 2.6], [1.010, 1.675, 0.115, 0.125, 0.074, 1, 3.3], [1.065, 1.755, 0.050, 0.050, 0.045, 1, 4]],
    neck: [[0.640, 1.260], [0.860, 1.480], [1.020, 1.690]], head: { ang: 0.88, len: 0.600, st: [[-0.12, 0.020, 0.020, 0.020], [0, 0.085, 0.110, 0.072], [0.16, 0.098, 0.175, 0.098], [0.34, 0.090, 0.165, 0.090], [0.55, 0.070, 0.110, 0.064], [0.76, 0.060, 0.078, 0.054], [0.90, 0.062, 0.070, 0.057], [0.98, 0.045, 0.052, 0.045], [1.02, 0.010, 0.012, 0.012]], eye: [0.30, 0.42, 0.0230] },
    ear: { at: [-0.02, 0.085, 0.040], len: 0.165, wide: 0.036, out: 0.22, back: 0.05 }, tail: { st: [[-0.820, 1.315, 0.030, 0.032], [-0.905, 1.290, 0.042, 0.040], [-0.965, 1.180, 0.056, 0.050], [-0.985, 0.980, 0.070, 0.060], [-0.965, 0.760, 0.072, 0.062], [-0.940, 0.560, 0.052, 0.046], [-0.925, 0.430, 0.012, 0.012]], hair: true }, mane: true, headDown: 0.66, graze: 2.2,
    legF: [[0.35, 0.480, 1.080, 0.135, 0.060], [0.9, 0.470, 0.930, 0.108, 0.066], [1.5, 0.460, 0.830, 0.078, 0.058], [2, 0.474, 0.660, 0.054, 0.048], [2.45, 0.488, 0.515, 0.045, 0.044], [2.7, 0.491, 0.465, 0.043, 0.043], [3, 0.486, 0.330, 0.029, 0.026], [3.4, 0.480, 0.205, 0.035, 0.032], [3.75, 0.488, 0.155, 0.036, 0.032], [4, 0.508, 0.090, 0.032, 0.031], [4, 0.520, 0.062, 0.050, 0.046], [4, 0.530, 0.004, 0.064, 0.056], [4, 0.530, 0, 0.012, 0.012]],
    legH: [[0.2, -0.520, 1.220, 0.190, 0.080], [0.8, -0.480, 1.050, 0.205, 0.105], [1.35, -0.440, 0.890, 0.145, 0.088], [2, -0.510, 0.740, 0.082, 0.058], [2.4, -0.610, 0.620, 0.056, 0.046], [2.75, -0.655, 0.545, 0.054, 0.044], [3, -0.638, 0.370, 0.034, 0.030], [3.4, -0.612, 0.225, 0.039, 0.034], [3.75, -0.604, 0.170, 0.038, 0.033], [4, -0.588, 0.095, 0.034, 0.032], [4, -0.576, 0.062, 0.050, 0.046], [4, -0.566, 0.004, 0.064, 0.056], [4, -0.566, 0, 0.012, 0.012]],
    gait: { walk: 1.75, run: 3.4, lift: 0.11, bob: 0.016, leap: 0.06, pitch: 0.05 },
    paint: (b, u, up, p) => { const c = [1, 1, 1], pts = [0.13, 0.13, 0.14]; if (b === 'head') return u > 0.93 ? [0.16, 0.14, 0.14] : mix(c, pts, ss(0.72, 0.95, u) * 0.8); if (b === 'ear') return mix(c, pts, ss(0.6, 1, u)); if (b === 'leg') return p[1] < 0.066 ? [0.10, 0.085, 0.070] : mix(pts, c, ss(0.48, 0.80, p[1])); return mix([0.92, 0.90, 0.86], c, ss(-0.9, -0.3, up)); },
  },
  cow: {
    tall: 1.42, x: [0.150, 0.170], fore: [[0.600, 0.930], [0.470, 0.780], [0.500, 0.420], [0.490, 0.150], [0.540, 0]], hind: [[-0.520, 1.080], [-0.360, 0.800], [-0.690, 0.520], [-0.640, 0.170], [-0.590, 0]],
    trunk: [[-0.870, 1.330, 0.030, 0.030, 0.030, 1, 0], [-0.850, 1.270, 0.115, 0.140, 0.130, 0.8, 0], [-0.760, 1.190, 0.195, 0.250, 0.205, 0.75, 0], [-0.500, 1.110, 0.285, 0.330, 0.290, 0.72, 0], [-0.180, 1.040, 0.335, 0.420, 0.330, 0.85, 0.1], [0.140, 1.025, 0.350, 0.415, 0.325, 0.85, 0.6], [0.400, 1.045, 0.350, 0.370, 0.262, 0.9, 1], [0.590, 1.090, 0.300, 0.340, 0.200, 0.95, 1], [0.740, 1.160, 0.215, 0.290, 0.140, 1, 1.35], [0.900, 1.240, 0.155, 0.220, 0.108, 1, 2], [1.040, 1.310, 0.130, 0.165, 0.098, 1, 2.7], [1.150, 1.360, 0.110, 0.120, 0.095, 1, 3.4], [1.215, 1.390, 0.040, 0.040, 0.040, 1, 4]],
    neck: [[0.720, 1.170], [0.950, 1.270], [1.150, 1.370]], head: { ang: 0.80, len: 0.500, st: [[-0.12, 0.030, 0.030, 0.050], [0, 0.100, 0.120, 0.105], [0.18, 0.100, 0.150, 0.110], [0.40, 0.085, 0.135, 0.092], [0.64, 0.072, 0.100, 0.074], [0.84, 0.072, 0.082, 0.082], [0.96, 0.060, 0.066, 0.076], [1.02, 0.015, 0.020, 0.025]], eye: [0.30, 0.38, 0.0215] },
    ear: { at: [0.04, 0.050, 0.085], len: 0.185, wide: 0.050, out: 1.42, back: 0.25 }, tail: { st: [[-0.840, 1.345, 0.030, 0.034], [-0.955, 1.300, 0.026, 0.028], [-1.005, 1.160, 0.019, 0.020], [-1.000, 0.900, 0.016, 0.017], [-0.985, 0.640, 0.017, 0.018], [-0.980, 0.500, 0.042, 0.040], [-0.975, 0.400, 0.034, 0.032], [-0.975, 0.330, 0.008, 0.008]] }, udder: [-0.520, 0.700, 0.175], headDown: 0.72, graze: 2.0,
    legF: [[0.35, 0.500, 0.980, 0.140, 0.070], [0.9, 0.490, 0.840, 0.115, 0.075], [1.5, 0.480, 0.730, 0.080, 0.062], [2, 0.490, 0.580, 0.058, 0.052], [2.45, 0.500, 0.455, 0.053, 0.052], [2.7, 0.500, 0.405, 0.050, 0.049], [3, 0.495, 0.280, 0.034, 0.031], [3.4, 0.490, 0.175, 0.040, 0.037], [3.75, 0.497, 0.130, 0.040, 0.036], [4, 0.515, 0.080, 0.036, 0.034], [4, 0.525, 0.060, 0.052, 0.045], [4, 0.532, 0.004, 0.066, 0.056], [4, 0.532, 0, 0.012, 0.012]],
    legH: [[0.2, -0.560, 1.160, 0.180, 0.080], [0.8, -0.530, 0.990, 0.180, 0.100], [1.35, -0.490, 0.830, 0.125, 0.082], [2, -0.560, 0.690, 0.078, 0.056], [2.4, -0.645, 0.580, 0.058, 0.048], [2.75, -0.680, 0.505, 0.055, 0.046], [3, -0.665, 0.330, 0.037, 0.033], [3.4, -0.642, 0.195, 0.042, 0.037], [3.75, -0.635, 0.145, 0.041, 0.036], [4, -0.615, 0.085, 0.036, 0.034], [4, -0.603, 0.060, 0.052, 0.045], [4, -0.596, 0.004, 0.066, 0.056], [4, -0.596, 0, 0.012, 0.012]],
    gait: { walk: 1.55, run: 2.6, lift: 0.09, bob: 0.013, leap: 0.05, pitch: 0.04 },
    paint: (b, u, up, p) => { const c = [1, 1, 1]; if (b === 'head') return u > 0.90 ? [0.34, 0.26, 0.25] : c; if (b === 'leg') return p[1] < 0.062 ? [0.12, 0.10, 0.08] : c; if (b === 'udder') return [0.70, 0.40, 0.34]; if (b === 'tail') return u > 0.72 ? [1.1, 1.1, 1.1] : c; return c; },
  },
  sheep: {
    tall: 0.74, x: [0.095, 0.095], fore: [[0.250, 0.480], [0.185, 0.400], [0.205, 0.225], [0.200, 0.080], [0.225, 0]], hind: [[-0.270, 0.520], [-0.185, 0.400], [-0.330, 0.260], [-0.300, 0.085], [-0.275, 0]], wool: 0.020,
    trunk: [[-0.480, 0.560, 0.030, 0.040, 0.040, 1, 0], [-0.455, 0.550, 0.110, 0.130, 0.120, 1, 0], [-0.360, 0.540, 0.180, 0.185, 0.185, 0.95, 0], [-0.180, 0.530, 0.205, 0.205, 0.215, 0.95, 0.1], [0.020, 0.525, 0.205, 0.210, 0.215, 0.95, 0.6], [0.200, 0.535, 0.205, 0.200, 0.185, 0.95, 1], [0.310, 0.575, 0.170, 0.180, 0.145, 1, 1.2], [0.390, 0.650, 0.120, 0.130, 0.105, 1, 2], [0.440, 0.715, 0.090, 0.090, 0.080, 1, 2.9], [0.470, 0.755, 0.030, 0.030, 0.030, 1, 3.8]],
    neck: [[0.330, 0.600], [0.400, 0.680], [0.450, 0.745]], head: { ang: 0.72, len: 0.235, st: [[-0.12, 0.020, 0.020, 0.020], [0, 0.052, 0.058, 0.050], [0.22, 0.056, 0.070, 0.053], [0.48, 0.046, 0.058, 0.044], [0.74, 0.034, 0.042, 0.033], [0.93, 0.030, 0.034, 0.030], [1.0, 0.008, 0.010, 0.010]], eye: [0.33, 0.42, 0.0110] },
    ear: { at: [0.03, 0.030, 0.045], len: 0.105, wide: 0.026, out: 1.45, back: 0.20 }, tail: { st: [[-0.470, 0.590, 0.028, 0.032], [-0.510, 0.545, 0.030, 0.036], [-0.518, 0.460, 0.028, 0.034], [-0.510, 0.385, 0.010, 0.012]] }, headDown: 0.70, graze: 1.9,
    legF: [[0.6, 0.195, 0.440, 0.070, 0.050], [1.2, 0.190, 0.370, 0.050, 0.040], [2, 0.196, 0.300, 0.026, 0.024], [2.6, 0.205, 0.225, 0.021, 0.021], [3, 0.202, 0.150, 0.0145, 0.0140], [3.4, 0.200, 0.095, 0.0175, 0.0165], [3.75, 0.203, 0.068, 0.0170, 0.0160], [4, 0.212, 0.038, 0.0175, 0.0165], [4, 0.220, 0.004, 0.0250, 0.0210], [4, 0.220, 0, 0.004, 0.004]],
    legH: [[0.5, -0.270, 0.480, 0.095, 0.058], [1.2, -0.245, 0.400, 0.070, 0.046], [2, -0.272, 0.325, 0.036, 0.030], [2.6, -0.325, 0.262, 0.024, 0.021], [3, -0.318, 0.170, 0.0150, 0.0145], [3.4, -0.302, 0.100, 0.0180, 0.0165], [3.75, -0.296, 0.070, 0.0170, 0.0160], [4, -0.284, 0.038, 0.0175, 0.0165], [4, -0.276, 0.004, 0.0250, 0.0210], [4, -0.276, 0, 0.004, 0.004]],
    gait: { walk: 0.80, run: 1.30, lift: 0.05, bob: 0.007, leap: 0.05, pitch: 0.05 },
    paint: (b, u, up, p) => { const face = [0.026, 0.023, 0.021]; if (b === 'head') return mix(face, [0.30, 0.27, 0.23], ss(0.62, 0.85, u) * 0.75); if (b === 'ear') return face; if (b === 'leg') return p[1] > 0.33 ? [0.40, 0.36, 0.29] : p[1] < 0.034 ? [0.05, 0.045, 0.04] : mix([0.055, 0.050, 0.046], [0.20, 0.18, 0.155], hash(Math.floor(p[1] * 60)) * 0.5); return mix([0.30, 0.26, 0.20], [0.47, 0.43, 0.35], ss(-0.9, 0.2, up)); },
  },
  squirrel: {
    tall: 0.115, x: [0.022, 0.030], fore: [[0.060, 0.062], [0.044, 0.046], [0.056, 0.022], [0.056, 0.008], [0.070, 0]], hind: [[-0.045, 0.066], [-0.018, 0.046], [-0.060, 0.024], [-0.040, 0.008], [-0.020, 0]],
    trunk: [[-0.092, 0.062, 0.006, 0.006, 0.006, 1, 0], [-0.080, 0.064, 0.026, 0.028, 0.026, 1, 0], [-0.050, 0.068, 0.034, 0.036, 0.036, 1, 0], [-0.010, 0.066, 0.032, 0.036, 0.034, 1, 0.3], [0.030, 0.062, 0.028, 0.032, 0.028, 1, 0.8], [0.060, 0.064, 0.024, 0.026, 0.023, 1, 1.2], [0.082, 0.072, 0.019, 0.020, 0.019, 1, 2], [0.098, 0.080, 0.016, 0.016, 0.017, 1, 3], [0.108, 0.084, 0.006, 0.006, 0.006, 1, 4]],
    neck: [[0.066, 0.066], [0.082, 0.074], [0.096, 0.080]], head: { ang: 0.35, len: 0.052, st: [[-0.2, 0.006, 0.006, 0.006], [0, 0.017, 0.016, 0.018], [0.35, 0.018, 0.017, 0.018], [0.7, 0.012, 0.012, 0.012], [0.95, 0.007, 0.007, 0.007], [1.0, 0.002, 0.002, 0.002]], eye: [0.42, 0.35, 0.0042] },
    ear: { at: [0.02, 0.012, 0.010], len: 0.018, wide: 0.007, out: 0.35, back: 0.10 }, tail: { st: [[-0.076, 0.068, 0.009, 0.009], [-0.100, 0.080, 0.016, 0.013], [-0.120, 0.106, 0.023, 0.018], [-0.124, 0.142, 0.027, 0.021], [-0.117, 0.178, 0.027, 0.021], [-0.119, 0.206, 0.022, 0.017], [-0.138, 0.222, 0.014, 0.011], [-0.156, 0.214, 0.003, 0.003]], up: true }, headDown: 0.5, graze: 0.9,
    legF: [[0.6, 0.046, 0.054, 0.014, 0.010], [1.5, 0.044, 0.044, 0.010, 0.008], [2.4, 0.052, 0.026, 0.0065, 0.006], [3.2, 0.056, 0.012, 0.005, 0.005], [4, 0.060, 0.005, 0.009, 0.006], [4, 0.066, 0.002, 0.008, 0.005], [4, 0.068, 0, 0.001, 0.001]],
    legH: [[0.4, -0.046, 0.064, 0.026, 0.016], [1.2, -0.036, 0.050, 0.022, 0.014], [2.2, -0.048, 0.032, 0.012, 0.009], [2.8, -0.056, 0.020, 0.007, 0.006], [3.5, -0.046, 0.009, 0.007, 0.006], [4, -0.034, 0.005, 0.014, 0.007], [4, -0.026, 0.002, 0.012, 0.006], [4, -0.022, 0, 0.001, 0.001]],
    gait: { walk: 0.26, run: 0.62, lift: 0.022, bob: 0.004, leap: 0.055, pitch: 0.34 },
    paint: (b, u, up, p) => { const back = [0.115, 0.092, 0.070], belly = [0.52, 0.49, 0.44]; if (b === 'tail') return mix([0.10, 0.082, 0.064], [0.42, 0.40, 0.36], Math.abs(up) < 0.45 ? 0.65 : 0.1); if (b === 'trunk') return mix(belly, back, ss(-0.7, -0.25, up)); if (b === 'head') return mix([0.45, 0.42, 0.36], mix(back, [0.16, 0.095, 0.045], 0.5), ss(-0.6, 0, up)); return mix(back, [0.17, 0.10, 0.05], 0.5); },
  },
  // birds on the water: no legs to be seen. The drake has a green head and a white ring
  duck: {
    tall: 0.32, bird: true, trunk: [[-0.290, 0.150, 0.006, 0.006, 0.012, 1, 0], [-0.230, 0.120, 0.022, 0.030, 0.050, 1, 0], [-0.140, 0.080, 0.062, 0.080, 0.090, 0.95, 0.2], [-0.020, 0.062, 0.088, 0.100, 0.108, 0.95, 0.6], [0.090, 0.066, 0.080, 0.095, 0.094, 1, 1], [0.150, 0.100, 0.052, 0.065, 0.056, 1, 1.4], [0.170, 0.160, 0.032, 0.034, 0.030, 1, 2], [0.176, 0.215, 0.026, 0.028, 0.026, 1, 3], [0.186, 0.250, 0.010, 0.010, 0.010, 1, 4]],
    neck: [[0.150, 0.115], [0.172, 0.180], [0.180, 0.232]], head: { ang: 0.10, len: 0.120, st: [[-0.24, 0.006, 0.006, 0.006], [-0.08, 0.028, 0.028, 0.024], [0.14, 0.034, 0.032, 0.028], [0.36, 0.024, 0.024, 0.020], [0.46, 0.013, 0.014, 0.014], [0.70, 0.007, 0.009, 0.014], [0.95, 0.005, 0.007, 0.015], [1.0, 0.002, 0.002, 0.008]], eye: [0.22, 0.45, 0.0050] }, headDown: 0.9, graze: 1.6, x: [0, 0], fore: null, hind: null,
    paint: (b, u, up, p) => { if (b === 'head') return u > 0.44 ? [0.42, 0.34, 0.06] : [1, 1, 1]; if (b === 'wing') return [2.2, 2.2, 2.2]; return p[1] > 0.150 && p[2] > 0.13 ? (p[1] < 0.175 ? [3, 3, 3] : [1, 1, 1]) : [2, 2, 2]; },
  },
  heron: {
    tall: 0.95, bird: true, wade: 0.42, trunk: [[-0.340, 0.430, 0.006, 0.006, 0.016, 1, 0], [-0.270, 0.470, 0.030, 0.034, 0.052, 1, 0], [-0.130, 0.540, 0.072, 0.080, 0.080, 1, 0.2], [0.010, 0.600, 0.082, 0.092, 0.086, 1, 0.6], [0.110, 0.650, 0.062, 0.078, 0.062, 1, 1], [0.165, 0.710, 0.034, 0.040, 0.034, 1, 1.4], [0.150, 0.790, 0.022, 0.024, 0.021, 1, 2], [0.125, 0.865, 0.019, 0.020, 0.019, 1, 2.6], [0.150, 0.925, 0.018, 0.018, 0.018, 1, 3.4], [0.185, 0.950, 0.008, 0.008, 0.008, 1, 4]],
    neck: [[0.130, 0.665], [0.150, 0.800], [0.160, 0.930]], head: { ang: 0.12, len: 0.225, st: [[-0.34, 0.003, 0.003, 0.003], [-0.12, 0.014, 0.012, 0.011], [0.06, 0.022, 0.022, 0.018], [0.30, 0.018, 0.019, 0.015], [0.44, 0.011, 0.012, 0.009], [0.75, 0.007, 0.008, 0.006], [1.0, 0.002, 0.002, 0.002]], eye: [0.27, 0.35, 0.0045] }, headDown: 0.9, graze: 1.5, x: [0, 0], fore: null, hind: null,
    paint: (b, u, up, p) => { const grey = [0.105, 0.125, 0.155], pale = [0.33, 0.33, 0.32], black = [0.020, 0.021, 0.026]; if (b === 'head') return u > 0.42 ? [0.42, 0.27, 0.05] : u < 0.16 && up > -0.2 ? black : up > 0.5 ? black : pale; if (b === 'wing') return mix(grey, black, ss(0.62, 0.95, u) * 0.85); if (b === 'shank') return [0.20, 0.16, 0.085]; return p[2] > 0.10 ? (up < -0.80 ? mix(pale, black, 0.7) : pale) : mix(pale, grey, ss(-0.6, 0.1, up)); },
  },
  swan: {
    tall: 1.00, bird: true, trunk: [[-0.620, 0.330, 0.010, 0.010, 0.020, 1, 0], [-0.500, 0.270, 0.070, 0.080, 0.110, 1, 0], [-0.300, 0.190, 0.170, 0.180, 0.200, 0.95, 0.2], [-0.040, 0.150, 0.215, 0.220, 0.235, 0.95, 0.6], [0.200, 0.160, 0.180, 0.210, 0.200, 1, 1], [0.330, 0.210, 0.110, 0.140, 0.120, 1, 1.3], [0.375, 0.330, 0.058, 0.062, 0.056, 1, 1.8], [0.330, 0.500, 0.042, 0.044, 0.042, 1, 2.3], [0.310, 0.680, 0.037, 0.038, 0.038, 1, 2.9], [0.360, 0.830, 0.036, 0.036, 0.036, 1, 3.5], [0.420, 0.890, 0.016, 0.016, 0.016, 1, 4]],
    neck: [[0.350, 0.260], [0.330, 0.500], [0.375, 0.850]], head: { ang: 0.38, len: 0.235, st: [[-0.16, 0.012, 0.012, 0.012], [-0.04, 0.042, 0.042, 0.036], [0.16, 0.046, 0.044, 0.038], [0.36, 0.032, 0.034, 0.028], [0.50, 0.022, 0.022, 0.020], [0.80, 0.013, 0.016, 0.018], [0.96, 0.009, 0.011, 0.017], [1.0, 0.003, 0.003, 0.008]], eye: [0.26, 0.40, 0.0075] }, headDown: 0.9, graze: 1.9, x: [0, 0], fore: null, hind: null,
    paint: (b, u, up, p) => { if (b === 'head') return u > 0.94 || (u > 0.40 && u < 0.50) ? [0.02, 0.02, 0.02] : u >= 0.50 ? [0.55, 0.15, 0.03] : [0.50, 0.48, 0.43]; return [0.50, 0.49, 0.455]; },
  },
};

// ---------------------------------------------------------------------------------------------- shapes
class Body {
  constructor() { this.p = []; this.c = []; this.b = []; this.i = []; }
  v(x, y, z, c, b0, b1, w, kind) { this.p.push(x, y, z); this.c.push(c[0], c[1], c[2], kind); this.b.push(b0, b1, w); return this.p.length / 3 - 1; }
  // a closed skin over rings of points: st = [x, y, z, up, down, half, square, chain], chain: bones, paint(u, up, p)
  loft(st, rings, seg, chain, paint, kind, bump) {
    const n = st.length - 1, at = (i, k) => st[clamp(i, 0, n)][k], S = (t) => { const f = t * n, i = Math.min(n - 1, Math.floor(f)), u = f - i, o = []; for (let k = 0; k < 8; k++) { const a = at(i - 1, k), b = at(i, k), c = at(i + 1, k), d = at(i + 2, k), e = i > 0 ? (c - a) / 2 : c - b, g = i < n - 1 ? (d - b) / 2 : c - b, u2 = u * u, u3 = u2 * u; o.push((2 * u3 - 3 * u2 + 1) * b + (u3 - 2 * u2 + u) * e + (3 * u2 - 2 * u3) * c + (u3 - u2) * g); } for (const k of [3, 4, 5]) o[k] = Math.max(o[k], 1e-4); return o; };
    const R = []; for (let r = 0; r <= rings; r++) R.push(S(r / rings)); const first = this.p.length / 3;
    for (let r = 0; r <= rings; r++) {
      const q = R[r], a = R[Math.max(0, r - 1)], b = R[Math.min(rings, r + 1)]; let ty = b[1] - a[1], tz = b[2] - a[2], tx = b[0] - a[0]; const l = Math.hypot(tx, ty, tz) || 1; ty /= l; tz /= l; tx /= l;
      const sl = Math.hypot(ty, tz) || 1, uy = tz / sl, uz = -ty / sl, c = clamp(q[7], 0, chain.length - 1), j = Math.max(0, Math.min(chain.length - 2, Math.floor(c))), w = chain.length > 1 ? ss(0.12, 0.88, c - j) : 0;
      for (let s = 0; s < seg; s++) {
        const f = (s + 0.5 * (r & 1) * 0) / seg * Math.PI * 2, cs = Math.cos(f), sn = Math.sin(f), e = q[6], ex = Math.sign(cs) * Math.pow(Math.abs(cs), e), ey = Math.sign(sn) * Math.pow(Math.abs(sn), e), h = ey > 0 ? q[3] : q[4]; let k = 1; if (bump) k += bump * (Math.sin(f * 5 + r * 1.9) * Math.sin(r * 1.3 + f * 2) + 0.7 * Math.sin(f * 9 - r * 2.7));
        const x = q[0] + ex * q[5] * k, y = q[1] + uy * ey * h * k, z = q[2] + uz * ey * h * k; this.v(x, y, z, paint(r / rings, ey, [x, y, z]), chain[j], chain[Math.min(chain.length - 1, j + 1)], w, kind);
      }
    }
    for (let r = 0; r < rings; r++) for (let s = 0; s < seg; s++) { const a = first + r * seg + s, b = first + r * seg + (s + 1) % seg, c = a + seg, d = b + seg; this.i.push(a, b, c, c, b, d); }
    for (const r of [0, rings]) { const q = R[r], k = this.p.length / 3, o = first + r * seg, c = clamp(q[7], 0, chain.length - 1), j = Math.max(0, Math.min(chain.length - 2, Math.floor(c))); this.v(q[0], q[1], q[2], paint(r / rings, 0, [q[0], q[1], q[2]]), chain[j], chain[Math.min(chain.length - 1, j + 1)], chain.length > 1 ? ss(0.12, 0.88, c - j) : 0, kind); for (let s = 0; s < seg; s++) if (r) this.i.push(k, o + s, o + (s + 1) % seg); else this.i.push(k, o + (s + 1) % seg, o + s); }
    this.line = R.map((q, r) => { const a = R[Math.max(0, r - 1)], b = R[Math.min(rings, r + 1)], ty = b[1] - a[1], tz = b[2] - a[2], l = Math.hypot(ty, tz) || 1; return [q[2] - ty / l * q[3], q[1] + tz / l * q[3], clamp(q[7], 0, chain.length - 1)]; });      // the top line: z, y, place on the chain
  }
  ball(x, y, z, r, c, bone, kind, n = 6) { const f = this.p.length / 3; for (let a = 0; a <= n; a++) for (let b = 0; b < n * 2; b++) { const t = a / n * Math.PI, q = b / n * Math.PI, s = Math.sin(t); this.v(x + r[0] * s * Math.cos(q), y + r[1] * Math.cos(t), z + r[2] * s * Math.sin(q), c, bone, bone, 0, kind); } for (let a = 0; a < n; a++) for (let b = 0; b < n * 2; b++) { const p = f + a * n * 2 + b, q = f + a * n * 2 + (b + 1) % (n * 2); this.i.push(p, q, p + n * 2, q, q + n * 2, p + n * 2); } }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setIndex(this.i); g.computeVertexNormals(); g.setAttribute('aCol', new THREE.Float32BufferAttribute(this.c, 4)); g.setAttribute('aBone', new THREE.Float32BufferAttribute(this.b, 3)); return g; }
}

// joints of every bone, from the measurements
function skeleton(K) {
  const J = new Float32Array(NB * 3), set = (i, x, y, z) => { J[i * 3] = x; J[i * 3 + 1] = y; J[i * 3 + 2] = z; }, T = K.trunk, H = K.head, mid = T[Math.floor(T.length * 0.4)], hy = K.neck[2][1], hz = K.neck[2][0], s = Math.sin(H.ang), c = Math.cos(H.ang);
  set(REAR, 0, T[3][1], T[3][0]); set(FORE, 0, mid[1], mid[0]); set(NECK1, 0, K.neck[0][1], K.neck[0][0]); set(NECK2, 0, K.neck[1][1], K.neck[1][0]); set(HEAD, 0, hy, hz);
  if (K.ear) EARS.forEach((e, i) => { const [a, u, o] = K.ear.at; set(e, i ? -o : o, hy + u * c - a * s * H.len, hz + u * s + a * c * H.len); });
  if (K.tail) { const q = K.tail.st, h = q[q.length >> 1]; set(TAIL1, 0, q[0][1], q[0][0]); set(TAIL2, 0, h[1], h[0]); }
  if (K.fore) LEG.forEach((l) => { const P = l.hind ? K.hind : K.fore, x = K.x[l.hind ? 1 : 0] * l.s; for (let k = 0; k < 4; k++) set(l.b + k, x, P[k][1], P[k][0]); });
  return J;
}

/** the skin of one kind of animal; fine: 0 close by, 1, 2 far off. buck: a stag's antlers */
export function beastShape(name, fine, buck) {
  const K = KINDS[name], B = new Body(), J = skeleton(K), H = K.head, D = [[34, 20, 16, 10], [18, 11, 9, 7], [10, 7, 6, 4]][fine], hy = K.neck[2][1], hz = K.neck[2][0], cs = Math.cos(H.ang), sn = Math.sin(H.ang), kind = K.wool ? WOOL : COAT;
  B.loft(K.trunk.map((t) => [0, t[1], t[0], t[2], t[3], t[4], t[5], t[6]]), D[0], D[1], [REAR, FORE, NECK1, NECK2, HEAD], (u, up, p) => K.paint('trunk', u, up, p), kind, fine < 2 ? K.wool || 0 : 0); const crest = B.line;
  // the head: its middle line starts at the top of the neck and points a little down
  const hp = (t, u) => [hy + u * cs - t * H.len * sn, hz + u * sn + t * H.len * cs]; B.loft(H.st.map((q) => { const [y, z] = hp(q[0], 0); return [0, y, z, q[1], q[2], q[3], 1, 0]; }), Math.max(6, D[2]), Math.max(6, D[1] - 4), [HEAD], (u, up, p) => { const t = ((p[2] - hz) * cs - (p[1] - hy) * sn) / H.len; return K.paint('head', t, up, p); }, name === 'swan' || name === 'heron' ? SKIN : COAT);
  if (fine < 2) { const [t, u, r] = H.eye; let hw = 0.03, up = 0.03; for (let i = 0; i + 1 < H.st.length; i++) if (t >= H.st[i][0] && t <= H.st[i + 1][0]) { const f = (t - H.st[i][0]) / (H.st[i + 1][0] - H.st[i][0]); hw = lerp(H.st[i][3], H.st[i + 1][3], f); up = lerp(H.st[i][1], H.st[i + 1][1], f); } const [y, z] = hp(t, up * u); for (const s of [1, -1]) B.ball(s * hw * 0.86, y, z, [r * 0.8, r, r], [0.012, 0.009, 0.008], HEAD, EYE, fine ? 3 : 5); }
  if (K.ear) EARS.forEach((e, i) => {
    const s = i ? -1 : 1, E = K.ear, x0 = J[e * 3], y0 = J[e * 3 + 1], z0 = J[e * 3 + 2], ox = Math.sin(E.out) * s, uy = Math.cos(E.out) * cs, uz = -E.back + Math.cos(E.out) * sn * 0.3, l = Math.hypot(ox, uy, uz), first = B.p.length / 3, n = fine ? 3 : 6; if (fine > 1) return;
    // a leaf, hollow in front
    for (let k = 0; k <= n; k++) { const t = k / n, w = E.wide * Math.sin(Math.PI * Math.pow(0.14 + 0.86 * t, 0.62)) * (t < 1 ? 1 : 0.1), x = x0 + ox / l * E.len * t, y = y0 + uy / l * E.len * t, z = z0 + uz / l * E.len * t, ax = Math.abs(ox) > 0.8 * l ? 0 : 1, c = K.paint('ear', t, 1, [x, y, z]), inn = mix(c, name === 'sheep' ? c : [0.30, 0.20, 0.15], 0.55); for (const [q, d, col] of [[-1, 0, c], [0, -0.45, c], [1, 0, c], [0, 0.10, inn]]) B.v(x + (ax ? q * w * 0.9 : 0), y + (ax ? 0 : q * w * 0.9), z + d * w, col, e, e, 0, COAT); }
    for (let k = 0; k < n; k++) for (let q = 0; q < 4; q++) { const a = first + k * 4 + q, b = first + k * 4 + (q + 1) % 4; B.i.push(a, a + 4, b, b, a + 4, b + 4); }
  });
  if (K.tail) { const T = K.tail, n = T.st.length - 1; B.loft(T.st.map((q, i) => [0, q[1], q[0], q[2], q[2], q[3], 1, i / n]), fine > 1 ? 5 : fine ? 9 : 16, fine > 1 ? 4 : fine ? 6 : 9, [TAIL1, TAIL2], (u, up, p) => (T.hair ? [1, 1, 1] : K.paint('tail', u, up, p)), T.hair ? HAIR : kind === WOOL ? WOOL : COAT); }
  if (K.udder && fine < 2) { const [z, y, r] = K.udder; B.ball(0, y, z, [r, r * 0.72, r * 1.2], K.paint('udder', 0, 0, [0, y, z]), REAR, SKIN, 6); for (const a of [-1, 1]) for (const b of [-1, 1]) B.ball(a * r * 0.42, y - r * 0.78, z + b * r * 0.45, [0.016, 0.040, 0.016], K.paint('udder', 0, 0, [0, y, z]), REAR, SKIN, 3); }
  if (K.mane && fine < 2) {   // hangs down the left side of the neck, a lock falls on the forehead
    const Q = crest.filter((q) => q[2] > 1.05 && q[2] < 3.9), CH = [REAR, FORE, NECK1, NECK2, HEAD], first = B.p.length / 3, n = fine ? 10 : 30;
    for (let k = 0; k <= n; k++) { const f = k / n * (Q.length - 1), i = Math.min(Q.length - 2, Math.floor(f)), t = f - i, z = lerp(Q[i][0], Q[i + 1][0], t), y = lerp(Q[i][1], Q[i + 1][1], t), c = lerp(Q[i][2], Q[i + 1][2], t), j = Math.min(3, Math.floor(c)), b0 = CH[j], b1 = CH[j + 1], w = ss(0.12, 0.88, c - j), g = 0.75 + 0.45 * hash(k * 3.1), e = ss(0, 0.14, k / n) * (1 - 0.3 * ss(0.85, 1, k / n)), v = (x, dy, dz, m) => B.v(x, y + dy, z + dz, [m, m, m], b0, b1, w, HAIR); v(-0.022, -0.012, 0, 0.9); v(0.006, 0.012, 0, 1); v(0.052, -0.030 * e, -0.012, 0.95); v(0.088, -0.105 * e, -0.024, 0.85); v(0.104, -0.195 * e * g, -0.034, 0.75); }
    for (let k = 0; k < n; k++) for (let q = 0; q < 4; q++) { const p = first + k * 5 + q; B.i.push(p, p + 1, p + 5, p + 5, p + 1, p + 6); }
    const [fy, fz] = hp(0.02, 0.10), [gy, gz] = hp(0.36, 0.105); B.loft([[0, fy + 0.02, fz, 0.02, 0.02, 0.035, 1, 0], [0.01, (fy + gy) / 2, (fz + gz) / 2, 0.016, 0.012, 0.045, 1, 0], [0.015, gy, gz, 0.004, 0.004, 0.012, 1, 0]], 4, 6, [HEAD], () => [1, 1, 1], HAIR);
  }
  if (buck) for (const s of [1, -1]) { const [y, z] = hp(0.03, 0.036), P = (a, b, r0, r1) => B.loft([[a[0], a[1], a[2], r0, r0, r0, 1, 0], [(a[0] + b[0]) / 2 + 0.004 * s, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 - 0.008, (r0 + r1) / 2, (r0 + r1) / 2, (r0 + r1) / 2, 1, 0], [b[0], b[1], b[2], r1, r1, r1, 1, 0]], fine ? 2 : 5, fine ? 4 : 6, [HEAD], (u) => mix([0.070, 0.048, 0.032], [0.24, 0.20, 0.155], u), HORN), o = [0.020 * s, y, z], m = [0.044 * s, y + 0.105, z - 0.004], t = [0.052 * s, y + 0.190, z - 0.010]; P(o, m, 0.0105, 0.0080); P(m, t, 0.0080, 0.0022); P([0.038 * s, y + 0.080, z], [0.050 * s, y + 0.128, z + 0.050], 0.0062, 0.0020); P(m, [0.060 * s, y + 0.150, z - 0.052], 0.0062, 0.0020); }
  if (K.bird) for (const s of [1, -1]) {   // folded wings: a flat shell on each side, its tip crossing over the tail
    const T = K.trunk, q = T[3], k = q[4]; B.loft([[s * k * 0.55, T[4][1] + T[4][2] * 0.45, T[4][0] + 0.02 * K.tall, k * 0.10, k * 0.12, k * 0.10, 1, 0], [s * k * 0.86, q[1] + q[2] * 0.38, q[0] + 0.05 * K.tall, k * 0.52, k * 0.60, k * 0.24, 1, 0], [s * k * 0.74, T[2][1] + T[2][2] * 0.55, T[2][0], k * 0.40, k * 0.46, k * 0.20, 1, 0], [s * k * 0.34, T[1][1] + T[1][2] * 1.5, T[1][0], k * 0.14, k * 0.14, k * 0.10, 1, 0], [s * k * 0.08, T[0][1] + 0.05 * K.tall, T[0][0] + 0.02 * K.tall, 0.004, 0.004, 0.006, 1, 0]], fine ? 6 : 12, fine ? 6 : 10, [FORE], (u, up, p) => K.paint('wing', u, up, p), COAT);
  }
  if (K.wade) for (const s of [1, -1]) B.loft([[s * 0.026, K.wade + 0.10, -0.030, 0.026, 0.026, 0.020, 1, 0], [s * 0.030, K.wade - 0.02, -0.020, 0.0085, 0.0085, 0.0080, 1, 0], [s * 0.031, K.wade * 0.52, -0.052 + s * 0.012, 0.0080, 0.0080, 0.0075, 1, 0], [s * 0.032, 0.02, -0.018 + s * 0.02, 0.0055, 0.0055, 0.0055, 1, 0], [s * 0.032, -0.06, -0.016 + s * 0.02, 0.0050, 0.0050, 0.0050, 1, 0]], 10, 5, [REAR], () => K.paint('shank', 0, 0, [0, 0, 0]), SKIN);
  if (K.fore) for (const l of LEG) { const L = l.hind ? K.legH : K.legF, x = K.x[l.hind ? 1 : 0]; B.loft(L.map((q, i) => [l.s * (x + (i < 3 ? -0.10 * x * (2 - i) * 0 : 0)), q[2], q[1], q[3], q[3], q[4], 1, q[0]]), D[2], D[3], [l.hind ? REAR : FORE, l.b, l.b + 1, l.b + 2, l.b + 3], (u, up, p) => K.paint('leg', u, up, p), COAT); }
  return { geo: B.geometry(), J, K };
}

// ---------------------------------------------------------------------------------------------- how it is painted
export function beastMaterial(uPal, low) {
  const PAL = 'uniform highp sampler2D uPal; attribute float aRow; vec4 bt(int x) { return texelFetch(uPal, ivec2(x, int(aRow + 0.5)), 0); }\n', SKINNED = PAL + /* glsl */`
attribute vec3 aBone; vec4 bs0, bs1, bs2;
void beast() { int a = int(aBone.x + 0.5) * 3, b = int(aBone.y + 0.5) * 3; bs0 = mix(bt(a), bt(b), aBone.z); bs1 = mix(bt(a + 1), bt(b + 1), aBone.z); bs2 = mix(bt(a + 2), bt(b + 2), aBone.z); }
`, PLACE = 'vec4 bp = vec4(position, 1.0); vec3 transformed = vec3(dot(bs0, bp), dot(bs1, bp), dot(bs2, bp));', VARY = 'varying vec4 vCol; varying vec3 vP; flat varying vec4 vTint; flat varying vec4 vLook;\n';
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }), {
    key: 'beasts' + (low ? 'L' : ''), uniforms: { uPal }, vertexPars: SKINNED + VARY + 'attribute vec4 aCol;', fragmentPars: VARY + 'uniform sampler2D uNoise; uniform float uWet; float bsGloss, bsFur, bsH;',
    vertex: { beginnormal_vertex: 'beast(); vec3 objectNormal = normalize(vec3(dot(bs0.xyz, normal), dot(bs1.xyz, normal), dot(bs2.xyz, normal)));', begin_vertex: `${PLACE} vCol = aCol; vP = position; vTint = bt(${T_TINT}); vLook = bt(${T_LOOK});` },
    fragment: {
      // vTint: colour of the coat, how patched it is; vLook: colour of mane, tail and points, where the pattern starts
      map_fragment: /* glsl */`{
        float k = vCol.w; vec3 c = vCol.rgb; vec2 q = vP.zy; float along = texture2D(uNoise, vec2(q.x * 1.3 + vP.x, q.y * 9.0)).b, fine = texture2D(uNoise, q * vec2(2.2, 6.5) + vP.x).a; bsFur = 1.0; bsGloss = 0.80; bsH = along * 0.6 + fine * 0.4;
        if (k > 2.5 && k < 3.5) { bsGloss = 0.08; bsFur = 0.0; } else if (k > 3.5 && k < 4.5) { bsGloss = 0.6; bsFur = 0.0; } else if (k > 0.5 && k < 1.5) { c *= mix(vec3(1.0), vTint.rgb, step(0.95, vTint.a) * step(0.9, min(c.r, min(c.g, c.b)))); bsGloss = 0.6; bsFur = 0.3; }
        else if (k > 1.5 && k < 2.5) { c *= vLook.rgb * (0.45 + 0.9 * texture2D(uNoise, vec2(vP.z * 7.0 + vP.x * 5.0, vP.y * 0.7)).a); bsGloss = 0.55; }
        else if (k > 4.5) { float w = texture2D(uNoise, vP.zy * 1.9 + vP.x).b, w2 = texture2D(uNoise, vP.xz * 2.7).a; c *= 0.52 + 0.62 * w + 0.22 * w2; bsH = w; bsGloss = 0.95; }
        else {
          float dark = step(max(c.r, max(c.g, c.b)), 0.30) * step(1.5, vTint.a);                                    // (points of a horse take the colour of its mane)
          if (vTint.a > 2.5) { vec3 bird = vTint.rgb, head = vLook.rgb; float wing = smoothstep(2.05, 2.15, c.r); c = c.r > 2.5 ? mix(vec3(0.42), bird, step(0.5, vLook.a)) : c.r > 1.5 ? bird * (0.62 + 0.75 * texture2D(uNoise, q * vec2(9.0, 3.0)).a) * mix(vec3(1.0), vec3(0.62, 0.60, 0.58), wing) * mix(vec3(1.0), vec3(0.36, 0.20, 0.13), smoothstep(0.06, 0.11, vP.z) * step(vLook.a, 0.5) * (1.0 - wing)) : mix(vec3(0.42, 0.33, 0.055), head, smoothstep(0.60, 0.88, c.r)); bsGloss = 0.6; }
          else if (vTint.a > 0.5) { vec3 coat = vTint.rgb; float n = texture2D(uNoise, vec2(vP.z * 0.30 + (vP.x > 0.0 ? 0.31 : 0.0), vP.y * 0.27) + vLook.a).r + 0.16 * (texture2D(uNoise, vP.zy * 0.9 + vLook.a).g - 0.5); float white = fract(vTint.a) < 0.05 ? 0.0 : smoothstep(0.495, 0.515, n + (fract(vTint.a) - 0.5) * 0.35); c = dark > 0.5 ? c / 0.13 * vLook.rgb * 0.8 : c * coat; c = mix(c, vec3(0.43, 0.415, 0.38) * vCol.rgb / max(max(vCol.r, vCol.g), 0.3), white); }
          c *= 0.80 + 0.22 * along + 0.18 * fine;
        }
        diffuseColor.rgb = c * (1.0 - 0.30 * uWet * bsFur);
      }`,
      roughnessmap_fragment: 'float roughnessFactor = mix(bsGloss, 0.5, uWet * 0.4 * bsFur);',
      ...(low ? {} : { normal_fragment_maps: `{ float k = (vCol.w > 4.5 ? 0.013 : 0.0008) * bsFur * clamp(1.5 - 0.06 * length(vViewPosition), 0.0, 1.0); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection; vec3 gr = sign(det) * (dFdx(bsH) * r1 + dFdy(bsH) * r2) * k; normal = normalize(abs(det) * normal - gr); }` }),
      emissivemap_fragment: `{ vec3 V = normalize(vViewPosition); float e = pow(1.0 - clamp(dot(normal, V), 0.0, 1.0), 2.5); diffuseColor.rgb *= 1.0 + (vCol.w > 4.5 ? 0.9 : 0.55) * e * bsFur; }`,   // light catches the tips of the hair
      opaque_fragment: '$\n gl_FragColor.a = 0.6;',
    },
  });
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); depth.onBeforeCompile = (sh) => { sh.uniforms.uPal = uPal; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + SKINNED).replace('#include <begin_vertex>', 'beast(); ' + PLACE); }; depth.customProgramCacheKey = () => 'beasts-depth';
  return { mat, depth };
}

// ---------------------------------------------------------------------------------------------- how it moves
const mul = (o, i, a, j, b, k) => { for (let r = 0; r < 3; r++) { const x = a[j + r * 4], y = a[j + r * 4 + 1], z = a[j + r * 4 + 2], w = a[j + r * 4 + 3], q = i + r * 4; o[q] = x * b[k] + y * b[k + 4] + z * b[k + 8]; o[q + 1] = x * b[k + 1] + y * b[k + 5] + z * b[k + 9]; o[q + 2] = x * b[k + 2] + y * b[k + 6] + z * b[k + 10]; o[q + 3] = x * b[k + 3] + y * b[k + 7] + z * b[k + 11] + w; } };
const L = new Float64Array(12);
// turn about a joint (jx, jy, jz) that has moved to (px, py, pz): first across (z), then nod (x, + = forwards and down), then sideways (y)
function turn(jx, jy, jz, px, py, pz, x, y, z) {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z);
  L[0] = c * e + d * b * f; L[1] = -c * f + d * b * e; L[2] = d * a; L[4] = a * f; L[5] = a * e; L[6] = -b; L[8] = -d * e + c * b * f; L[9] = d * f + c * b * e; L[10] = c * a;
  L[3] = px - (L[0] * jx + L[1] * jy + L[2] * jz); L[7] = py - (L[4] * jx + L[5] * jy + L[6] * jz); L[11] = pz - (L[8] * jx + L[9] * jy + L[10] * jz); return L;
}
const read = (c, t) => { const x = (t - Math.floor(t)) * c.length, i = x | 0, f = x - i; return c[i % c.length] * (1 - f) + c[(i + 1) % c.length] * f; };
function curve(pts, n = 64) { const k = pts.length, out = new Float32Array(n), P = (i) => { const w = Math.floor(i / k), p = pts[i - w * k]; return [p[0] + w, p[1]]; }; for (let s = 0; s < n; s++) { let t = s / n, i = 0; if (t < pts[0][0]) t += 1; while (P(i + 1)[0] <= t) i++; const a = P(i), b = P(i + 1), u = (t - a[0]) / (b[0] - a[0]), q = u * u * (3 - 2 * u); out[s] = lerp(a[1], b[1], q); } return out; }
// a leg's cycle, 0 = the hoof lands: lean of the cannon bone, lean of the hoof, height of the toe
const cyc = (down, hind) => { const on = (s) => down * s, up = (s) => down + (1 - down) * s; return hind ? { p: curve([[0, -0.12], [on(0.4), 0.02], [on(1), 0.52], [up(0.35), 0.95], [up(0.75), 0.20]]), t: curve([[0, 0], [on(0.75), 0], [on(1), 0.55], [up(0.35), 1.15], [up(0.85), 0.05]]), y: curve([[0, 0], [on(1), 0], [up(0.38), 1], [up(0.92), 0.12]]) } : { p: curve([[0, -0.16], [on(0.5), 0.03], [on(1), 0.45], [up(0.38), 1.35], [up(0.80), 0.12]]), t: curve([[0, 0], [on(0.75), 0], [on(1), 0.55], [up(0.38), 1.55], [up(0.88), 0.05]]), y: curve([[0, 0], [on(1), 0], [up(0.42), 1], [up(0.92), 0.15]]) }; };
const WALK = { down: 0.64, at: [0.25, 0.75, 0, 0.5] }, RUN = { down: 0.30, at: [0.44, 0.52, 0, 0.08] }; for (const g of [WALK, RUN]) g.c = [cyc(g.down, false), cyc(g.down, true)];

export class Mover {
  constructor(J, K) {
    this.J = J; this.K = K; const y = (i) => J[i * 3 + 1], z = (i) => J[i * 3 + 2], len = (a, b) => Math.hypot(y(a) - y(b), z(a) - z(b)), ang = (a, b) => Math.atan2(z(b) - z(a), y(b) - y(a)); this.M = new Float64Array(NB * 12); this.W = new Float64Array(12);
    this.legs = K.fore ? LEG.map((l) => { const b = l.b, toe = (l.hind ? K.hind : K.fore)[4]; return { ...l, l1: len(b, b + 1), l2: len(b + 1, b + 2), a1: ang(b, b + 1), a2: ang(b + 1, b + 2), py: y(b + 2) - y(b + 3), pz: z(b + 2) - z(b + 3), ty: y(b + 3), tz: z(b + 3) - toe[0], x: J[b * 3], stand: toe[0] }; }) : [];
    // how far the neck has to go down for the mouth to reach the grass (tried out)
    const muzzle = [K.neck[2][1] - Math.sin(K.head.ang) * K.head.len * 0.98, K.neck[2][0] + Math.cos(K.head.ang) * K.head.len * 0.98], low = K.bird ? -0.04 * K.tall : 0.035 * K.tall; let a = 0, b = K.graze * 1.15;
    for (let i = 0; i < 18; i++) { const m = (a + b) / 2; this.neck(m, 0, 0, K.headDown); const h = this.M[HEAD * 12 + 5] * muzzle[0] + this.M[HEAD * 12 + 6] * muzzle[1] + this.M[HEAD * 12 + 7]; if (h > low) a = m; else b = m; } this.reach = a;
  }
  joint(i, par, x, y, z) { const J = this.J, a = J[i * 3], b = J[i * 3 + 1], c = J[i * 3 + 2]; turn(a, b, c, a, b, c, x, y, z); mul(this.M, i * 12, this.M, par * 12, L, 0); }
  neck(a, ly, lx, face) { const M = this.M; if (!this.live) { for (let i = 0; i < 2 * 12; i++) M[i] = 0; for (const o of [0, 12]) M[o] = M[o + 5] = M[o + 10] = 1; } this.joint(NECK1, FORE, a * 0.60 + lx * 0.4, ly * 0.30, 0); this.joint(NECK2, NECK1, a * 0.40 + lx * 0.3, ly * 0.35, 0); const k = this.reach ? clamp(a / this.reach, 0, 1) : 1; this.joint(HEAD, NECK2, (-a + face * k) + lx * 0.3, ly * 0.35, -ly * 0.06); }
  /** a: { x, y, z, yaw, slope, scale, v, k (0 stands, 1 goes), run (0 walks, 1 leaps), ph, stride, down (0 head up, 1 grazes), lookX, lookY, hash }; out: 12 numbers per bone from o on */
  pose(a, t, out, o) {
    const { K, J, M } = this, w = 2 * Math.PI, ph = a.ph, k = a.k, G = K.gait, big = K.tall, c = Math.cos(a.yaw), s = Math.sin(a.yaw), e = a.scale, sl = Math.atan(a.slope), ca = Math.cos(sl), sa = Math.sin(sl), W = this.W, tt = t + a.hash * 91; this.live = true;
    W[0] = c * e; W[1] = -s * sa * e; W[2] = s * ca * e; W[3] = a.x; W[4] = 0; W[5] = ca * e; W[6] = sa * e; W[7] = a.y; W[8] = -s * e; W[9] = -c * sa * e; W[10] = c * ca * e; W[11] = a.z;
    if (K.bird) { const roll = 0.03 * Math.sin(tt * 1.1), nod = 0.03 * Math.sin(tt * 1.7) + a.k * 0.05 * Math.sin(tt * 6), tip = a.tip || 0; turn(0, 0, 0, 0, 0, 0, nod * 0.4 + tip, 0.02 * Math.sin(tt * 0.7), roll); M.set(L, 0); M.set(L, 12); this.neck(a.down * this.reach + nod, a.lookY, a.lookX, K.headDown); for (const i of [...EARS, TAIL1, TAIL2]) M.copyWithin(i * 12, 0, 12); }
    else {
      const r = a.run, breath = Math.sin(tt * 1.6) * 0.0022 * big * (1 + 2 * r), sway = Math.cos(w * (ph + 0.02)) * k * (1 - r), bob = G.bob * k * (1 - r) * Math.cos(2 * w * (ph - 0.18)), leap = r * k * G.leap, up = leap * (0.35 + 0.65 * Math.sin(w * (ph - 0.62))), pitch = -r * k * G.pitch * Math.sin(w * (ph - 0.30)), mid = [0, J[FORE * 3 + 1], (J[REAR * 3 + 2] + J[FORE * 3 + 2]) / 2], sink = 0.012 * big * k;
      turn(mid[0], mid[1], mid[2], 0, mid[1] + bob + up + breath - sink, mid[2], pitch, 0.018 * sway, 0.016 * Math.sin(w * (ph - 0.1)) * k); M.set(L, 0); M.set(L, FORE * 12); this.joint(REAR, FORE, 0, -0.030 * sway, 0.020 * Math.sin(w * ph) * k); { const fl = r * k * 0.26 * Math.sin(w * (ph - 0.05)); this.joint(REAR, FORE, fl, -0.030 * sway, 0); }
      this.legs.forEach((l, q) => {
        const g = r > 0.5 ? RUN : WALK, f = (ph - g.at[q] + 2) % 1, cy = g.c[l.hind ? 1 : 0], par = l.hind ? REAR : FORE, on = f < g.down, A = a.stride / e * g.down * 0.5; let z;
        if (on) z = A * (1 - 2 * f / g.down); else { const h = (f - g.down) / (1 - g.down), m = -2 * A * (1 - g.down) / g.down, h2 = h * h, h3 = h2 * h; z = -A * (2 * h3 - 3 * h2 + 1) + m * (h3 - 2 * h2 + h) + A * (3 * h2 - 2 * h3) + m * (h3 - h2); }
        z = clamp(z, -0.44 * big, 0.44 * big) * k;
        const lift = (read(cy.y, f) * (on ? 0 : 1) * G.lift * (1 + 1.2 * r) + (r > 0.5 && !on ? up * 0.9 : 0)) * k, at = read(cy.t, f) * k * (1 - 0.25 * r), ap = read(cy.p, f) * k, idle = (a.shift[q] || 0) * (1 - k) * big, tipZ = l.stand + z + idle, tipX = l.x * (1 - 0.14 * k);
        const ty = lift + l.ty * Math.cos(at) - l.tz * Math.sin(at), tz = tipZ + l.ty * Math.sin(at) + l.tz * Math.cos(at); let cyy = ty + l.py * Math.cos(ap) - l.pz * Math.sin(ap), cz = tz + l.py * Math.sin(ap) + l.pz * Math.cos(ap);
        const m = par * 12, B = (x, y, zz) => { const p = x - M[m + 3], h = y - M[m + 7], d = zz - M[m + 11]; return [M[m] * p + M[m + 4] * h + M[m + 8] * d, M[m + 1] * p + M[m + 5] * h + M[m + 9] * d, M[m + 2] * p + M[m + 6] * h + M[m + 10] * d]; }, Q = B(tipX, cyy, cz), F = B(tipX, ty, tz); cyy = Q[1]; cz = Q[2];
        const b = l.b; let sy = J[b * 3 + 1], sz = J[b * 3 + 2]; const dy = cyy - sy, dz = cz - sz, h0 = Math.hypot(dy, dz) || 1, uy = dy / h0, uz = dz / h0, d = clamp(h0, Math.abs(l.l1 - l.l2) + 1e-3, (l.l1 + l.l2) * 0.998), slip = h0 - d; if (slip > 0) { sy += uy * slip; sz += uz * slip; }
        const p = (l.l1 * l.l1 - l.l2 * l.l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l.l1 * l.l1 - p * p)) * (l.hind ? -1 : 1), my = sy + uy * p - uz * h, mz = sz + uz * p + uy * h, ey = sy + uy * d, ez = sz + uz * d, lean = (Q[0] - l.x) / Math.max(0.2 * big, sy);
        const jx = l.x, bone = (i, py, pz, an) => { turn(jx, J[i * 3 + 1], J[i * 3 + 2], jx + lean * (J[b * 3 + 1] - py), py, pz, an, 0, lean); mul(M, i * 12, M, m, L, 0); };
        bone(b, sy, sz, Math.atan2(mz - sz, my - sy) - l.a1); bone(b + 1, my, mz, Math.atan2(ez - mz, ey - my) - l.a2); bone(b + 2, ey, ez, ap); bone(b + 3, F[1], F[2], at);
      });
      const nod = 0.05 * k * (1 - r) * Math.sin(2 * w * (ph - 0.12)), chew = a.down > 0.8 ? 0.035 * Math.sin(tt * 7.5) * ss(-0.3, 0.2, Math.sin(tt * 0.6)) : 0; this.neck(a.down * this.reach + nod + r * k * 0.10 * Math.sin(w * (ph - 0.2)) + pitch * -0.6 + chew, a.lookY, a.lookX, K.headDown);
      EARS.forEach((x, i) => { const q = i ? -1 : 1, fl = 0.35 * ss(0.965, 1, Math.sin(tt * 1.9 + i * 2.4)) - 0.20 * r; this.joint(x, HEAD, -fl * 0.6, q * (fl + 0.25 * a.lookEar), 0); });
      const sw = 0.30 * Math.sin(tt * 2.1) * ss(0.1, 0.7, Math.sin(tt * 0.43 + 1)); this.joint(TAIL1, REAR, r * k * (K.tail.up ? -1.1 : 0.7) + 0.04 * Math.sin(tt * 1.3), sw * 0.6, sw * 0.5); this.joint(TAIL2, TAIL1, r * k * 0.2, sw * 0.7, sw * 0.4);
    }
    for (let i = 0; i < NB; i++) mul(out, o + i * 12, W, 0, M, i * 12);
  }
}
export { KINDS as BEASTS };
void U;
