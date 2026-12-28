// Bluetooth turbo trainers, power meters, speed/cadence sensors and heart-rate straps, by the standard profiles only (profiles.js).
//
//   sensor.js  one connection: its numbers, its hills, and whether it is still there
//   line.js    keeps one sensor connected
//   live.js    the freshest numbers and what drives the rider (what the game talks to)
//   web.js     in a browser: the browser's own list of devices
//   keeper.js  in the laptop and phone app: finds, remembers and gets back by itself; applink.js is the game's end of the wire to it

import { webDevices, bluetoothSupport, SUPPORT_TEXT } from './web.js';
import { appDevices } from './applink.js';

export { bluetoothSupport, SUPPORT_TEXT };
export const inApp = () => typeof window !== 'undefined' && !!(window.horbury && window.horbury.radio);
export const createDevices = () => (inApp() ? appDevices(window.horbury.radio) : webDevices());
