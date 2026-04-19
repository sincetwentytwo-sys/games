# Unity GTA-Lite Prototype

This project is a playable Unity prototype for a small open-world heist loop:

- walk around a city block
- steal the orange getaway car with `E`
- drive to the green delivery zone
- avoid police heat while escaping
- restart the run with `R`

## Recommended Editor

- Unity 6 or a recent 2022.3+ editor
- URP package is already listed in `Packages/manifest.json`

## How To Run

1. Open the `unity-gta-lite` folder in Unity Hub or the Unity Editor.
2. Let Unity import packages and compile scripts.
3. The editor bootstrap script will create and open `Assets/Scenes/GtaLiteBootstrap.unity`.
4. Press Play.

## Controls

- On foot: `WASD`, `Left Shift`, `Space`, `E`
- Driving: `WASD`, `Space`, `E`
- Camera: Mouse
- Toggle cursor lock: `Tab`
- Restart mission after success or bust: `R`

## Notes

- The city, player, getaway car, police, mission logic, and HUD are all generated at runtime.
- No art assets are required for the first playable version.
- If your editor upgrades packages automatically, Unity may rewrite package or project metadata on first open.
