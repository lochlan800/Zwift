// Lists of numbers that grow in one typed block. An ordinary list takes twice the room, leaves copies of itself behind as it grows, and
// stays in memory for as long as anything near it is used; take() hands the numbers over and lets go of them.
export class Grow {
  constructor(Type = Float32Array, room = 6144) { this.T = Type; this.a = new Type(room); this.length = 0; }
  _room(need) { const b = new this.T(Math.max(need, Math.ceil(this.a.length * 1.7))); b.set(this.a.subarray(0, this.length)); this.a = b; }
  push(a, b, c, d, e, f) {
    const k = arguments.length, n = this.length; if (n + k > this.a.length) this._room(n + k); const A = this.a; A[n] = a;
    if (k > 1) { A[n + 1] = b; if (k > 2) { A[n + 2] = c; if (k > 3) { A[n + 3] = d; if (k > 4) { A[n + 4] = e; if (k > 5) { A[n + 5] = f; for (let i = 6; i < k; i++) A[n + i] = arguments[i]; } } } } }
    return (this.length = n + k);
  }
  take(Type = this.T) { const r = Type === this.T ? this.a.slice(0, this.length) : new Type(this.a.subarray(0, this.length)); this.a = new this.T(0); this.length = 0; return r; }
}
// corner numbers of triangles: small ones when they fit
export const takeIndex = (list, corners) => (corners > 65535 ? list.take(Uint32Array) : list.take(Uint16Array));
