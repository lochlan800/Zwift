import * as THREE from 'three';
import { SDF, surfaceNets } from './src/ride/sdfmesh.js';
const S = new SDF(); const I = new THREE.Matrix4();
S.ell(I, [0,0,0], [0.077,0.094,0.096], {k:0.03});
const F = S.field(0.0042); const M = surfaceNets(F, 0.0042);
console.log('ellipsoid nets verts', M.P.length/3, 'quads', M.I.length/6, 'expected area', 4*Math.PI*Math.pow((0.077*0.094+0.077*0.096+0.094*0.096)/3,1)/(0.0042**2));
let mn=[9,9,9], mx=[-9,-9,-9]; for (let i=0;i<M.P.length;i+=3) for (let c=0;c<3;c++){mn[c]=Math.min(mn[c],M.P[i+c]);mx[c]=Math.max(mx[c],M.P[i+c]);}
console.log(mn, mx);
