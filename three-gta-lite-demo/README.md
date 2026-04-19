# Three.js GTA-Lite District Demo

Small browser-playable district demo inspired by a GTA-style loop:

- walk around a compact city block
- steal the orange coupe with `E`
- drive to the green drop zone
- avoid police heat while escaping
- restart the run with `R`

## Run

```bash
npm install
npm run dev
```

Then open the local Vite URL in your browser.

### One-Click Windows Launch

If you want the easy path, just double-click `start-demo.bat`.

- It installs packages if needed.
- It starts the local dev server in a new PowerShell window.
- It opens the browser automatically.

### Production-Like One-Click Launch

If you want the cleaner launcher, double-click `play-demo.bat`.

- It checks dependencies.
- It builds the current project if `dist` is missing.
- It serves the built files with Python on a local port.
- It opens the browser automatically.

## Controls

- On foot: `WASD`, `Shift`, `E`
- In car: `WASD`, `Space`, `E`
- Camera: Mouse after clicking the canvas
- Reset mission: `R`

## Notes

- The world is generated from simple geometry, so there are no external model assets.
- HUD lives in DOM while gameplay renders in Three.js.
- This is meant to be a compact, installation-light prototype rather than a full sandbox.
