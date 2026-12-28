# The laptop app (Windows)

The same game as on the web, installed as a program of its own. It gives:

- **Bluetooth that looks after itself:** it finds the trainer and the heart-rate strap, remembers them, and gets them back on its own, at the start and after a drop.
- **All four rides without the internet.**
- **A window of its own:** full screen (button, F11 or Alt+Enter), remembered size, and a screen that stays on during a ride.

The web version stays, and shares nearly all the code.

## Why Electron, and not Tauri

The first plan was Tauri. Trials in December 2026 changed that:

- **The picture must be the one we know.** The game leans on one browser engine's way of drawing. Electron brings its own Chromium, so an update of Windows can't change it. Tauri uses the web view of the system.
- **Bluetooth works in it.** Electron has Web Bluetooth, and lets the app choose the device itself, without the browser's list and without a click. So the parts that read trainers (`src/devices`) serve the web, the laptop and the phone.
- **It could be tested here.** Chromium can pretend to be a Bluetooth radio, so a made-up trainer rides through the whole app in an automatic test. The Windows build runs in Wine.

The price is size: about 345 MB on the disk, against about 40 MB. Memory in use is about the same as in a browser tab.

## How it is built

| Part | What it does |
|---|---|
| `desktop/main.cjs` | The program: window, files, permissions, log, closing |
| `desktop/radio/` | A page that is never shown. It holds the Bluetooth connections, so they last while the game loads another ride |
| `desktop/preload-*.cjs` | The few words the two pages may say to the program |
| `src/devices/sensor.js` | One connection: numbers, hills, and whether it is still there |
| `src/devices/line.js` | Keeps one sensor connected |
| `src/devices/keeper.js` | Finds, remembers, gets back (laptop and phone app) |
| `src/devices/live.js`, `browser.js`, `web.js`, `applink.js` | What the game sees, whichever way the sensors are reached |
| `src/ui/devsheet.js` | The sheet "Pair devices" |

Safety: both pages run in Chromium's sandbox without Node, load only the app's own files (`app://`), and can't reach the internet. The
program does only what is on its short list (connect, hills, full screen, …). Changed files don't start (fingerprint of `app.asar` in the `.exe`).

The rides and settings are in `%APPDATA%\Horbury Ride`. The game's address `app://horbury/` must never change, or they would be lost.

## Making the installer

1. `npm run build` (or any folder with the built game).
2. Fetch the zip named in `desktop/electron.json` into a folder.
3. `npm install --prefix desktop/tools`, and have `makensis` (NSIS 3) on the PATH.
4. `node desktop/pack.mjs dist <folder with the zip> <empty folder>`

The new version number is in `desktop/package.json`. Running a newer installer over an older app keeps the rides.

## Tests

- `npm test`: the Bluetooth parts with made-up sensors and a made-up clock (`tests/devices.test.js`).
- `xvfb-run node desktop/test/radio.cjs <electron> <staged app>`: the app's Bluetooth, about a minute.
- `xvfb-run node desktop/test/ride.cjs <electron> <staged app>`: first start, ride, drop, another ride, the next day.
- `xvfb-run node desktop/test/rides.cjs <electron> <staged app> <rides>`: every ride once. `desktop/test/move.cjs`: full screen, copying and pasting rides.
- A real trainer can only be tried on a real laptop.

## Not done

- **Signing.** Windows shows "Windows protected your PC" (More info, then Run anyway) until the installer is signed. That costs money every year, so it waits until more people use it.
- **Laptops with Smart App Control** (many newer Windows 11 laptops) block every program that isn't signed, with no way to let a single one through. There the game runs as a page in Edge instead: [page.md](page.md).
- **Updates by themselves.** A new version is a new installer.
- **Stats from the web page** don't come over by themselves: My stats has "Copy my rides" in one place and "Paste rides" in the other.
- **Mac.** The same code would do; it needs Apple's paid signing.
