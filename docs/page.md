# The page for Edge and Chrome

The game as a page of its own, for anybody whose computer or phone doesn't take the app. It needs no installer: the browser itself runs it,
so Windows' Smart App Control has nothing to block. Compared with the version inside Claude it adds:

- **Bluetooth.** The browser shows its list of devices; the trainer and the heart-rate strap then stay connected, also while the game loads another ride.
- **Full screen** that stays, also while the game loads another ride.
- **An icon and a window of its own** ("Put it on this computer", or the browser's own "Install this site as an app").
- **Riding without internet,** once it has been put on the computer.

What it can't do as well as the app: the browser wants the trainer picked in its list again each time the page is opened. The home page
makes that one press ("Connect" and the trainer's name). Edge and Chrome can remember devices, but only when their experimental switch
`#enable-web-bluetooth-new-permissions-backend` is on; then the trainer comes back by itself.

## How it is built

| Part | What it does |
|---|---|
| `page/index.html`, `page/shell.js` | The page around the game. It holds the Bluetooth connections and the full screen, and offers the icon |
| `page/sw.js` | Keeps the files (a "service worker"), each checked by its fingerprint. A newer version replaces them, never in the middle of a ride |
| `page/stage.mjs` | Puts it all together from a built game, and writes the list of files into `sw.js` |
| `src/devices/browser.js` | The browser's Bluetooth, used by this page and by the plain web version |
| `src/devices/applink.js` | The game's end of the wire, the same as in the laptop app |

`npx vite build --outDir <built>`, then `node page/stage.mjs <built> <empty folder>`. The folder works on any https site, in any subfolder.
In this project it is the folder `play/`, which GitHub Pages shows at https://lochlan800.github.io/Zwift/play/ (a minute or two after a push).
Rides and settings are kept by the browser under the site's address, so the address must stay the same.

## Newer versions

The page looks for a newer version when it opens and every time somebody comes back to it (an app on a phone is rarely closed, it only lies in the
background). If nobody is doing anything on the first page it changes over by itself. It never does while a watch or a trainer is being connected or is
held, or during a ride: then the first page offers it ("Get it now"). The version in use stands at the very end of the first page.

## When a device does not connect

`src/devices/trouble.js` keeps the last steps with every device in words ("offers its heart rate after 0.9 s", "Turning on 0x2a37: refused").
"Copy a report", at the bottom of "Pair devices" and in the heart rate ride, copies them and shows them in a box. Nothing is sent anywhere.

## Tests

- `npm test`: the Bluetooth parts with made-up sensors.
- `node page/test/offline.cjs <folder> <empty folder>`: can it be made an app, does it ride without internet, do newer versions come by themselves.
- `xvfb-run node page/test/trainer.cjs <address> days|remember|ride`: a made-up trainer, picked in the browser's list, lost, found again, and the next day.
- `node page/test/rides.cjs <address> <rides> <quality> laptop|phone`: every ride once.
- `report.cjs`, `send.cjs`, `goals.cjs <address> …`: the page after a ride, the file for Strava, the goal for the week with badges and news.
- `node page/test/heart.cjs <address> pretend <quality> laptop|phone` and `xvfb-run node page/test/heart.cjs <address> strap <quality> laptop`: the heart rate ride (docs/heart-ride.md).
- `node page/test/monkey.cjs <address> <quality> laptop|phone <seed>`: presses everything at random and looks for mistakes.
