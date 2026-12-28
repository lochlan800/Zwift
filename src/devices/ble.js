// Bluetooth turbo trainers, power meters, speed/cadence sensors and heart-rate straps, by the standard profiles only (profiles.js).
//
//   sensor.js  one connection: its numbers, its hills, and whether it is still there
//   line.js    keeps one sensor connected
//   live.js    the freshest numbers and what drives the rider (what the game talks to)
//   browser.js in a browser: the browser's own list of devices. web.js: the game holds the connections itself
//   keeper.js  in the laptop and phone app: finds, remembers and gets back by itself
//   applink.js the game's end of the wire when something around it holds the connections: the app, or the page of page/shell.js

import { SUPPORT_TEXT } from './browser.js';
import { webDevices } from './web.js';
import { appDevices } from './applink.js';

export { SUPPORT_TEXT };
export const createDevices = () => (typeof window !== 'undefined' && window.horbury && window.horbury.radio ? appDevices(window.horbury.radio) : webDevices());
