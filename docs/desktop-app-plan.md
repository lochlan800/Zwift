# Plan: Horbury Ride as an installable desktop program

Goal: a program you install on a Windows PC or laptop (macOS second). It should get:

- a reliable Bluetooth connection to the turbo trainer;
- less memory overhead than a full Chrome window.

The web version stays as it is and keeps working.

## Recommendation: Tauri 2, with Bluetooth done natively

| Option | Memory | Bluetooth | Effort |
|---|---|---|---|
| Installable web app (PWA) | Same as Chrome | Same Web Bluetooth as now | Hours |
| **Tauri 2 (recommended)** | Lighter shell (uses the system web view) | **Native Bluetooth via Rust (`btleplug`): more reliable than Web Bluetooth** | A few sessions |
| Electron | Same as Chrome (ships its own Chromium) | Web Bluetooth works, with our own device picker | A couple of sessions |
| Rebuild in Unity / Godot | Best | Native | Weeks; a rewrite |

Points to be honest about:

- **Tauri cannot use the app's current Bluetooth code.**
  - Its web views (WebView2 on Windows, WebKit on macOS) do not provide Web Bluetooth.
  - So the Bluetooth connection moves into a small Rust layer. This is also where the reliability gain comes from:
    - Rust talks to the OS Bluetooth stack directly (WinRT on Windows, CoreBluetooth on macOS);
    - it can reconnect without a click;
    - it can remember your trainer between sessions.
- **The packaging alone won't shrink the game's own memory much.**
  - On Windows, WebView2 is Chromium underneath.
  - The 3D world, textures and data take the same space in any wrapper.
  - The real memory savings come from the game-side work in phase 1, which also helps the web version.

## Phases

### Phase 1: make the game lighter (helps web and desktop)

1. **Load world data from files of its own. (Done 2026-12-27.)**
   - About 12.5 MB of gzip+base64 used to sit inside the page, in memory for the whole visit.
   - Now each area's map, the people, the rider, the dogs and the cars are files beside the page (`data/*.json`, written by `vite.config.js`, fetched by `src/files.js`). The page is about 3.3 MB.
   - Only the map of the ride that is picked is fetched. The text is let go once it is unpacked.
   - They are JSON with gzip+base64 inside because the page's host serves that kind of file; the desktop app can load the same files.
2. **Graphics setting on the home page.**
   - Auto / Low / Medium / High already exist (`src/render/quality.js`, `?q=`) but are hidden.
   - Show them on the home page and remember the choice.
3. **Free what isn't needed after loading.**
   - Raw arrays used only during the build (feature JSON, land cover copies).
   - Then measure memory with Chrome's performance tools on a typical laptop, before and after.

### Phase 2: desktop shell

1. Add `src-tauri/` (Tauri 2).
   - The window loads the same Vite build: `index.html` with `data/` and `hd/` beside it, all inside the app, so it needs no internet to ride.
   - Full-screen toggle and a remembered window size.
2. Detect the desktop build in the page (`window.__TAURI__`) and switch the Bluetooth layer (phase 3).
3. Ride history and weight:
   - Stored on the PC, in the web view's local storage.
   - The online stats sync used inside claude.ai is not available in the desktop app.
   - Optional later: export/import of ride history.

### Phase 3: native Bluetooth

1. Split `src/devices/ble.js` in two:
   - the **parsers**: Indoor Bike Data, Cycling Power, CSC and Heart Rate. They are pure functions and stay as they are;
   - a **transport**: scan, connect, subscribe, write.
2. Add two transports:
   - `WebBluetoothTransport`: today's code, for the browser;
   - `TauriBleTransport`: Rust commands and events built on `btleplug`.
     - scan for FTMS (0x1826), Cycling Power (0x1818), CSC (0x1816) and Heart Rate (0x180D);
     - connect, subscribe, and pass raw notification bytes to the same JS parsers;
     - write to the FTMS control point (SIM gradient);
     - auto-reconnect.
3. Our own device picker, with signal strength, in the existing Pair devices sheet.
4. Remember the last trainer and heart-rate strap, and offer "Reconnect" on launch.
5. Testing:
   - A mock transport replays recorded trainer data in automated tests.
   - Real-device testing has to be done by you on your PC with your trainer, because the cloud container has no Bluetooth.
6. Later and optional: ANT+ USB dongles. These are possible natively but not in a browser.

### Phase 4: installers, signing, updates

1. GitHub Actions builds the installers on Windows and macOS runners (`tauri-action`) when a version tag is pushed:
   - `.msi` / `.exe` for Windows;
   - `.dmg` for macOS.
2. **Code signing**, which needs decisions and costs from you:
   - **Windows:** unsigned installers show "Windows protected your PC" (More info, then Run anyway). Signing removes the warning. Microsoft's Trusted Signing costs about $10 a month; a classic certificate costs about £100–£400 a year.
   - **macOS:** an Apple Developer account ($99 a year) and notarisation. Without them, macOS blocks the app by default.
3. Auto-update through the Tauri updater plugin, with signed update files on GitHub Releases.

## What I need from you

- Windows only first, or Windows and Mac together?
- Whether to pay for code signing now, or ship unsigned while it's only you and a few testers.
- Your PC and trainer for the real Bluetooth test in phase 3. I'll send a build to try.

## Rough size

- Phase 1: one to two sessions.
- Phase 2: one session.
- Phase 3: two to three sessions, plus your trainer testing.
- Phase 4: one to two sessions, plus any signing sign-ups.
