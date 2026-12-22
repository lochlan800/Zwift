// Ground heights (one 16-bit number per metre) pack much smaller as "how far is this one from what its neighbours suggest".
// Lossless: unpackHeights(packHeights(x)) gives back exactly the same bytes. Used by vite.config.js (packing) and data.js (unpacking).

/** raw little-endian Uint16 grid -> same number of bytes: all the low bytes of the zigzagged differences, then all the high bytes */
export function packHeights(bytes, cols) {
  const n = bytes.length >> 1, v = new Uint16Array(n), out = new Uint8Array(n * 2);
  for (let i = 0; i < n; i++) v[i] = bytes[i * 2] | (bytes[i * 2 + 1] << 8);
  for (let i = 0; i < n; i++) {
    const x = i % cols, up = i >= cols, guess = x && up ? v[i - 1] + v[i - cols] - v[i - cols - 1] : x ? v[i - 1] : up ? v[i - cols] : 0;
    const d = ((v[i] - guess) << 16) >> 16, z = ((d << 1) ^ (d >> 15)) & 0xffff;
    out[i] = z & 255; out[n + i] = z >> 8;
  }
  return out;
}

export function unpackHeights(b, cols) {
  const n = b.length >> 1, v = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    const x = i % cols, up = i >= cols, guess = x && up ? v[i - 1] + v[i - cols] - v[i - cols - 1] : x ? v[i - 1] : up ? v[i - cols] : 0;
    const z = b[i] | (b[n + i] << 8);
    v[i] = guess + ((z >>> 1) ^ -(z & 1));
  }
  return v;
}
