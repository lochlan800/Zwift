import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const V = (a) => (a instanceof THREE.Vector3 ? a : new THREE.Vector3(a[0], a[1], a[2]));

// cylinder from point a to b (arrays or Vector3), radius r0 at a, r1 at b
export function tubeGeo(a, b, r0, r1 = r0, seg = 8) {
  a = V(a); b = V(b);
  const len = a.distanceTo(b);
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, false).translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3().subVectors(b, a).normalize());
  return g.applyMatrix4(new THREE.Matrix4().compose(a, q, ONE));
}
