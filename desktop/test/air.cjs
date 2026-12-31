// The laptop app with made-up Bluetooth devices around it (Chromium's own Bluetooth emulation), for the tests beside this file.
// Needs a screen (xvfb-run) and Playwright. On Linux only: Windows has no emulation, there a real trainer is needed.
'use strict';
const { chromium } = require('playwright'), { spawn } = require('node:child_process'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const T0 = Date.now(), say = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1).padStart(6), ...a), rest = (ms) => new Promise((r) => setTimeout(r, ms));
const full = (n) => `0000${n.toString(16).padStart(4, '0')}-0000-1000-8000-00805f9b34fb`, u16 = (v) => [v & 255, v >> 8 & 255], quiet = () => {};
const score = { bad: 0 }, check = (ok, what) => { say(ok ? 'ok  ' : 'BAD ', what); if (!ok) score.bad++; };
const until = async (fn, ms, what) => { const t = Date.now(); let v; while (Date.now() - t < ms) { try { v = await fn(); if (v) return v; } catch (e) { v = e; } await rest(100); } throw new Error('waited in vain for ' + what + (v instanceof Error ? ': ' + v.message : '')); };

class Air {
  constructor(session) {
    this.s = session; this.dev = {}; this.watts = 0; this.rpm = 0; this.bpm = 0; this.wrote = []; this.chars = {}; this.dead = new Set(); this.refuse = {}; this.orders = {};   // dead: does not answer; refuse: { address: so many orders to send its numbers are refused on every connection }
    session.on('BluetoothEmulation.gattOperationReceived', (q) => { const d = this.dev[q.address]; if (process.env.LOUD) say('gatt', q.address, q.type); if (d && q.type === 'connection') { d.links = (d.links || 0) + 1; this.orders[q.address] = 0; } if (this.dead.has(q.address)) return; this.cmd('simulateGATTOperationResponse', { address: q.address, type: q.type, code: 0 }).catch((e) => { if (process.env.LOUD) say('gatt answer', e.message); }); });
    session.on('BluetoothEmulation.descriptorOperationReceived', (q) => this.cmd('simulateDescriptorOperationResponse', { descriptorId: q.descriptorId, type: q.type, code: 0 }).catch(quiet));
    session.on('BluetoothEmulation.characteristicOperationReceived', (q) => {
      const c = this.chars[q.characteristicId]; if (c && this.dead.has(c.address)) return; if (q.type === 'write' && c) this.wrote.push([...Buffer.from(q.data || '', 'base64')]);
      const no = c && q.type === 'subscribeToNotifications' && ++this.orders[c.address] <= (this.refuse[c.address] || 0); if (process.env.LOUD) say('order', q.type, no ? 'refused' : '');   // 14: "unlikely error"
      this.cmd('simulateCharacteristicOperationResponse', { characteristicId: q.characteristicId, type: q.type, code: no ? 14 : 0, ...(q.type === 'read' ? { data: Buffer.from(c ? c.value() : [0]).toString('base64') } : {}) }).catch(quiet);
    });
  }
  cmd(m, q = {}) { return this.s.send('BluetoothEmulation.' + m, q); }
  async on() { await this.cmd('enable', { state: 'powered-on', leSupported: true }); this.t = setInterval(() => { for (const a in this.dev) if (this.dev[a].there) this.advert(a).catch(quiet); }, 500); }
  advert(address) { const d = this.dev[address]; return this.cmd('simulateAdvertisement', { entry: { deviceAddress: address, rssi: -50, scanRecord: { name: d.name, uuids: d.services.map((s) => full(s.uuid)), appearance: 0, txPower: 0, manufacturerData: [] } } }).then(() => this.build(address)); }
  // (a device only exists for the emulation once a search has seen it: until then this fails, and the next advertisement tries again)
  async build(address) {
    const d = this.dev[address]; if (d.built || d.building) return; d.building = true;
    try {
      for (const s of d.services) {
        const { serviceId } = await this.cmd('addService', { address, serviceUuid: full(s.uuid) });
        for (const c of s.chars) { const { characteristicId } = await this.cmd('addCharacteristic', { serviceId, characteristicUuid: full(c.uuid), properties: c.how }); this.chars[characteristicId] = { ...c, address }; if (c.how.notify || c.how.indicate) await this.cmd('addDescriptor', { characteristicId, descriptorUuid: full(0x2902) }); }
      }
      d.built = true; if (process.env.LOUD) say('built', address);
    } catch (e) { /* not seen yet */ }
    d.building = false;
  }
  trainer(address, name) {
    const ask = { notify: true, read: true };
    this.dev[address] = { name, there: true, services: [{ uuid: 0x1826, chars: [{ uuid: 0x2ad2, how: ask, value: () => [...u16(0x44), ...u16(3000), ...u16(this.rpm * 2), ...u16(this.watts)] }, { uuid: 0x2ad9, how: { write: true, indicate: true }, value: () => [0x80, 0, 1] }, { uuid: 0x2acc, how: { read: true }, value: () => [2, 64, 0, 0, 0, 32, 0, 0] }] }] };
  }
  strap(address, name) { this.dev[address] = { name, there: true, services: [{ uuid: 0x180d, chars: [{ uuid: 0x2a37, how: { notify: true, read: true }, value: () => [0, this.bpm] }] }, { uuid: 0x180f, chars: [{ uuid: 0x2a19, how: { read: true }, value: () => [77] }] }] }; }
  // the line is cut. (The emulation then forgets what the device can do: it is told again)
  async drop(address) { const d = this.dev[address]; await this.cmd('simulateGATTDisconnection', { address }); d.built = false; if (d.there) await this.build(address); }
}
// (the emulation has no way to send a number by itself: in the test, a stream that was asked for is read twice a second)
const STREAMS = `(() => { const P = BluetoothRemoteGATTCharacteristic.prototype, o = P.startNotifications; P.startNotifications = async function () { const r = await o.call(this); if (this.properties.read && !this.__t) this.__t = setInterval(() => { if (!this.service.device.gatt.connected) { clearInterval(this.__t); this.__t = 0; return; } this.readValue().catch(() => {}); }, 500); return r; }; })()`;

async function start({ electron, folder, data, query = '', prepare }) {
  const port = 9400 + Math.floor(Math.random() * 400), env = { ...process.env, HORBURY_TEST: '1', HORBURY_DATA: data, HORBURY_QUERY: query };
  const p = spawn(electron, ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-watchdog', '--enable-experimental-web-platform-features', '--enable-features=WebBluetooth', `--log-net-log=${path.join(data, 'net.json')}`, `--remote-debugging-port=${port}`, folder], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; for (const k of ['stdout', 'stderr']) p[k].on('data', (d) => { out = (out + d).slice(-20000); }); process.on('exit', () => { try { p.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const over = new Promise((r) => p.on('exit', (c) => r(c)));
  const b = await until(() => chromium.connectOverCDP(`http://127.0.0.1:${port}`), 20000, 'the app'), pages = () => b.contexts().flatMap((c) => c.pages());
  const radio = await until(() => pages().find((x) => x.url().startsWith('app://radio/')), 15000, 'the radio'), game = await until(() => pages().find((x) => x.url().startsWith('app://horbury/')), 15000, 'the game');
  const errors = []; game.on('pageerror', (e) => errors.push(String(e.stack || e).slice(0, 300))); game.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
  await radio.evaluate(STREAMS); const air = new Air(await b.newBrowserCDPSession()); prepare(air); await air.on();
  const close = async () => { const t = Date.now(); clearInterval(air.t); p.kill('SIGTERM'); const code = await Promise.race([over, rest(9000).then(() => 'hangs')]); await b.close().catch(quiet); return { code, s: (Date.now() - t) / 1000 }; };
  return { p, b, radio, game, air, over, errors, close, out: () => out };
}
const text = (g, sel) => g.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent.trim() : null; }, sel);
const press = (g, sel) => g.evaluate((s) => { const e = document.querySelector(s); if (!e) throw new Error('no ' + s); e.click(); }, sel);
// which addresses outside the app has asked for since it started (after it is closed): there must be none
const outside = (data) => { const t = fs.readFileSync(path.join(data, 'net.json'), 'utf8'); if (t.length < 1000) throw new Error('no notes of the network'); return [...new Set([...t.matchAll(/"(?:url|original_url)":"((?:https?|wss?|ftp):[^"]{0,120})/g)].map((m) => m[1]).filter((u) => !/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(u)))]; };
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'horbury-')), logOf = (data) => { try { return fs.readFileSync(path.join(data, 'log.txt'), 'utf8').split('\r\n'); } catch (e) { return []; } };
module.exports = { Air, STREAMS, start, say, rest, until, check, score, text, press, folder, logOf, outside };
