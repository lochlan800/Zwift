// What Bluetooth cycling sensors say, and what a smart trainer understands. Pure functions, no connection: sensor.js does that.
//
// Supported standard GATT profiles (no vendor-specific protocols):
//   - Fitness Machine Service (FTMS, 0x1826): smart trainers (Wahoo KICKR, Tacx Neo/Flux, Elite, Saris, JetBlack,
//     Zwift Hub, Wattbike...). Indoor Bike Data gives power, cadence and speed; the control point lets us set the
//     road gradient so hills get harder ("SIM" mode).
//   - Cycling Power Service (0x1818): power meters and trainers without FTMS. Power (+ cadence from crank data).
//   - Cycling Speed and Cadence (0x1816): a speed sensor on a dumb/wheel-on trainer. Speed (+ cadence).
//   - Heart Rate (0x180D).

export const UUID = {
  FTMS: 0x1826, BIKE_DATA: 0x2ad2, FTMS_CP: 0x2ad9, FTMS_FEATURE: 0x2acc, FTMS_STATUS: 0x2ada,
  CPS: 0x1818, CP_MEAS: 0x2a63, CP_FEATURE: 0x2a65,
  CSC: 0x1816, CSC_MEAS: 0x2a5b, CSC_FEATURE: 0x2a5c,
  HRS: 0x180d, HR_MEAS: 0x2a37,
  BATTERY: 0x180f, BATTERY_LEVEL: 0x2a19,
};

// ---------------------------------------------------------------- parsers (pure; exported for tests)
// FTMS Indoor Bike Data (0x2AD2). Note bit 0 is inverted: 0 = instantaneous speed IS present.
export function parseIndoorBikeData(dv) {
  let o = 0; const f = dv.getUint16(o, true); o += 2; const r = {};
  if (!(f & 0x0001)) { r.speed = dv.getUint16(o, true) / 100 / 3.6; o += 2; }      // km/h*100 -> m/s
  if (f & 0x0002) o += 2;                                                            // average speed
  if (f & 0x0004) { r.cadence = dv.getUint16(o, true) / 2; o += 2; }                 // rpm*2
  if (f & 0x0008) o += 2;                                                            // average cadence
  if (f & 0x0010) o += 3;                                                            // total distance (uint24)
  if (f & 0x0020) o += 2;                                                            // resistance level
  if (f & 0x0040) { r.power = dv.getInt16(o, true); o += 2; }
  if (f & 0x0080) o += 2;                                                            // average power
  if (f & 0x0100) o += 5;                                                            // expended energy
  if (f & 0x0200) { r.hr = dv.getUint8(o); o += 1; }
  return r;
}

// crank/wheel revolution counters -> rates (handles 16/32-bit rollover and repeated packets)
function revRate(st, key, revs, time, revMax, timeRes) {
  const p = st[key];
  st[key] = { revs, time };
  if (!p) return undefined;
  let dr = revs - p.revs; if (dr < 0) dr += revMax;
  let dt = time - p.time; if (dt < 0) dt += 65536;
  if (dt === 0) return dr === 0 ? null : undefined;   // same event repeated: no new info (null = "no change yet")
  return dr / (dt / timeRes);                         // revolutions per second
}

// Cycling Power Measurement (0x2A63)
export function parseCyclingPower(dv, st) {
  let o = 0; const f = dv.getUint16(o, true); o += 2; const r = {};
  r.power = dv.getInt16(o, true); o += 2;
  if (f & 0x0001) o += 1;                                    // pedal power balance
  if (f & 0x0004) o += 2;                                    // accumulated torque
  if (f & 0x0010) {                                          // wheel revolution data
    const revs = dv.getUint32(o, true), t = dv.getUint16(o + 4, true); o += 6;
    const rps = revRate(st, 'wheel', revs, t, 4294967296, 2048);
    if (rps != null) r.speed = rps * (st.circ || 2.105);
  }
  if (f & 0x0020) {                                          // crank revolution data
    const revs = dv.getUint16(o, true), t = dv.getUint16(o + 2, true); o += 4;
    const rps = revRate(st, 'crank', revs, t, 65536, 1024);
    if (rps != null) r.cadence = rps * 60;
  }
  return r;
}

// CSC Measurement (0x2A5B)
export function parseCSC(dv, st) {
  let o = 0; const f = dv.getUint8(o); o += 1; const r = {};
  if (f & 0x01) {
    const revs = dv.getUint32(o, true), t = dv.getUint16(o + 4, true); o += 6;
    const rps = revRate(st, 'wheel', revs, t, 4294967296, 1024);
    if (rps != null) r.speed = rps * (st.circ || 2.105);
  }
  if (f & 0x02) {
    const revs = dv.getUint16(o, true), t = dv.getUint16(o + 2, true); o += 4;
    const rps = revRate(st, 'crank', revs, t, 65536, 1024);
    if (rps != null) r.cadence = rps * 60;
  }
  return r;
}

// Heart Rate Measurement (0x2A37)
export function parseHeartRate(dv) {
  const f = dv.getUint8(0);
  return { hr: (f & 0x01) ? dv.getUint16(1, true) : dv.getUint8(1) };
}

// FTMS control point: Set Indoor Bike Simulation Parameters (op 0x11)
export function simParamsPacket(grade, { wind = 0, crr = 0.004, cw = 0.51 } = {}) {
  const b = new DataView(new ArrayBuffer(7));
  b.setUint8(0, 0x11);
  b.setInt16(1, Math.round(wind * 1000), true);                                     // m/s * 1000
  b.setInt16(3, Math.round(Math.max(-0.4, Math.min(0.4, grade)) * 10000), true);    // percent * 100
  b.setUint8(5, Math.max(0, Math.min(255, Math.round(crr * 10000))));
  b.setUint8(6, Math.max(0, Math.min(255, Math.round(cw * 100))));
  return b.buffer;
}
