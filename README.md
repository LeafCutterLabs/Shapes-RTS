# Shapes RTS

A fast, family-friendly isometric browser RTS inspired by *Age of Mythology*, built with crisp geometric block art, proportional multi-cell building footprints, diegetic fuel-gauge health & construction, Solo Skirmish (0–5 AI rivals), a built-in Map Editor, and 2–4 player LAN multiplayer.

## Play Online

**[Play Shapes RTS on GitHub Pages](https://leafcutterlabs.github.io/Shapes-RTS/)**

- Works on desktop (mouse + keyboard) and tablets/iPads (touch controls).
- **Solo Skirmish (0–5 AI):** Click **Solo setup** to choose a Peaceful Sandbox (`0` AI) or battle `1–5` AI enemies with distinct playstyles (**Standard**, **Rusher**, **Defender**, **Marksman**, **Conqueror**) in Free-for-All or All AI vs You.
- **Map Editor:** Paint terrain, place forests/gold/stone/buildings, save locally, or export/import JSON maps.

## Controls (Desktop)

- **Left-click / Left-drag:** Select units, double-click to select all visible of the same type, Shift+click to toggle.
- **Right-click:** Move, gather, build, repair, attack, set rally point, or cancel placement.
- **Right-drag / Middle-drag / WASD / Arrows:** Pan camera. Scroll wheel zooms (`Shift+Scroll` or `R` rotates Gatehouse).
- **`.` (or top-bar red flag):** Rotate through idle villagers (`Shift+click` selects all idle). Click any resource cube in the top bar to cycle its gatherers.
- **Auto-queue:** Click `↻` or right-click any unit button in a Town Center or Barracks.

## Local Development & LAN Multiplayer

LAN multiplayer (`2–4` players over home Wi-Fi across laptops & iPads) uses the zero-dependency Node SSE lockstep server:

```bash
cd software/world
npm install
npm run build
npm start
```

Then open `http://localhost:8788` (and share your LAN IP shown in the **Multiplayer** lobby).

Checks (Google Chrome required):

```bash
npm test         # all browser test suites
npm run golden   # proves a refactor left gameplay and pixels unchanged
```
