# FNAF: Multimeter Night Shift — The Backrooms Electronics Workshop

A browser-based first-person 3D exploration game built with HTML, CSS, JavaScript and Three.js.

## Play

1. Download and extract `FNAF_Multimeter_Night_Shift_3D_Game.zip`.
2. Open `index.html` in Chrome, Firefox or Edge while connected to the internet.
3. Click **BEGIN NIGHT SHIFT**.
4. Click the game view if the mouse is released.

The project loads Three.js r160 from jsDelivr, so an internet connection is required. No Node.js installation or build step is required.

## Controls

- **W / A / S / D** — Move
- **Mouse** — Look around
- **Shift** — Sprint
- **E** — Inspect nearby equipment / pick up the flashlight / close a field note
- **F** — Toggle flashlight after picking it up
- **Esc** — Release the mouse / pause

## Project files

- `index.html` — Page structure and Three.js loader
- `styles.css` — Start screen and in-game interface
- `game.js` — Three.js scene, facility geometry, objects, lighting, sound, controls and interactions
- `CONTROLS.txt` — Quick control reference

## Included features

- First-person 3D scene and pointer-lock mouse look
- Floor plan-inspired facility with nine main zones and connecting passages
- Main workshop, storage, testing area, machinery section, repair bay, electronics lab, experimental projects, control room and entrance
- Procedurally built benches, multimeters, oscilloscopes, component racks, machinery, crates, server cabinets and control panels
- Walk/sprint movement with collision against walls and major furniture
- Flashlight pickup and toggle
- Four inspectable anomalies and environmental story notes
- Flickering industrial lights, concrete/grime textures, fog and drifting dust
- Procedural low electrical ambience and interaction beeps
- On-screen objective, interaction prompts and a live mini-map

## Notes

This is a playable prototype. The map follows the supplied floor plan's major zone placement and irregular connected layout, but it is a hand-built interpretation rather than a pixel-perfect architectural reconstruction. The geometry and props are generated procedurally in JavaScript.
