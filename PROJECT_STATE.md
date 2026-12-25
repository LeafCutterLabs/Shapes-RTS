# Project state

**Project name** Family RTS (working title)

**Current objective** Explore a browser RTS for siblings and kids ages 8+, with multiplayer and map creation at its center.

**Coordinator during parallel work**

## Model preferences

| Task type | Preferred model | User's reason or comparison |
| --- | --- | --- |

## Tasks

| Task | Owner | Status | Files or scope | Done when | Work so far | Dependencies or blockers | Next action |
| --- | --- | --- | --- | --- | --- | --- | --- |


















## Decisions

| Date | Decision | Reason |
| --- | --- | --- |

| 2026-12-14 | Watercolor miniature art, pre-rendered isometric sprites (media/style-2.png and media/style-4.png) | User selected for consistency and responsiveness |
| 2026-12-14 | Greek, Egyptian, Germanic/Nordic with optional fourth. One ranged, mounted, infantry and magic unit each | User V1 scope |

| 2026-12-14 | 80% shared mechanics, 20% civilization differences | User approved for familiarity and variety |

| 2026-12-14 | Greek terrain and building sheet approved | User confirmed |
| 2026-12-14 | Color-coded isometric blocks replace resource and structure artwork in Olive Bay. Finite resources shrink as harvested. | User changed visual direction only. Terrain and villagers retained. |
| 2026-12-14 | Team hue for structures, distinct shapes for functions. Blue for current single-player village. | User reference. Resource block colors remain independent. |
| 2026-12-14 | Reduced structures, matching house/farm widths, plain gable and storage bay. No building shadows or visible stumps. Stable shrub/tree/tall tree mix with provisional 30/60/90 wood. | Playtest feedback. Keep detailed terrain and villager shadows. Graph paper deferred. |
| 2026-12-14 | Upgraded Olive Bay to a 72x72 half-house grid with proportional multi-cell footprints (Tree/Wall 1x1, House/Lumber Camp/Stone 2x2, Gold 2x3, Farm 3x3, Town Center 5x5, Gatehouse 5x1 or 1x5), smaller villager collision, vertical-only resource depletion, auto-snapping click-drag walls (5 stone/tile), and uniform colored carry cubes. | User approved Retold sizing study recommendations plus click-drag snapping walls and cube cargo. |
| 2026-12-14 | Replaced villager walk sprites in Olive Bay with uniform team-colored isometric cylinders matching the structure hue and shading. | User requested consistent geometric placeholders for villagers right now. |
| 2026-12-14 | Implemented default Age of Mythology mouse controls on desktop (while preserving touch controls on iPad) and allowed Gatehouses to auto-align and replace existing Wall segments (crediting 5 stone per replaced wall). | User requested AoM mouse behaviors and wall-to-gate replacement. |
| 2026-12-14 | Implemented full economy loop (TC+House pop cap, TC/Barracks unit training + rally flags), strict AoM wall-only Gatehouse conversion (requires 5 straight friendly wall tiles, 30w+15s), Barracks (4x4) + Hoplite/Toxotes/Hippeus geometric units with RPS bonuses, diegetic Fuel-Gauge vertical fill/drain for construction and HP, and Red enemy outpost + skirmish AI (160s first-raid grace period). | User approved milestones 1 & 2 and requested AoM wall-only gate conversion and fuel-gauge visual language. |
| 2026-12-14 | Added 2-4 player LAN Multiplayer & Lobby to Olive Bay via zero-dependency Node HTTP + SSE deterministic lockstep relay (80ms turns, mulberry32 PRNG), 4 team hues (Blue/Red/Gold/Purple) with FFA and Co-op vs AI alliances, and Twin Shores 4-corner symmetric map plus Custom Map broadcast. | User prioritized LAN multiplayer with brothers and kids across PC and iPad on home Wi-Fi. |
| 2026-12-15 | Converted all AI opponents to a fair, equal-start resource-gathering economy (10 starting villagers, 0 free soldiers, 0 free spawns). Each AI harvests real Food/Wood/Stone/Gold with style-specific villager ratios, spends from `stocks[team]` to build Houses/Farms/Barracks/Watch Towers, trains villagers/soldiers/Colossi through real TC & Barracks queues, researches Age II/III fairly, and dispatches only trained soldiers in raids. Added balanced personal Gold mines & Red Farm to Olive Bay Classic. | User asked whether AI opponents gather resources like a normal player and confirmed they should. |
| 2026-12-16 | Split the Olive Bay engine into modules under software/world/src. Simulation modules never touch the page (they report through events.ts) and must stay deterministic for LAN: use nextRand(), never Math.random, the clock or local-player state. Refactors must pass `npm run golden`. | User asked for a refactor and optimization. |
| 2026-12-17 | Easy AI, smooth LAN movement and a minimap chosen as the next features. Easy opponents deal 30% damage, keep at most about 6 soldiers, raid late in groups of 3 after a 20 s warning, and go for outlying buildings before the Town Center. Normal is unchanged. | User request, for an 8-year-old player. The first version without the damage cut still beat a simulated beginner every time. |
| 2026-12-17 | Every player, human or AI, on every map and level, starts with 5 villagers, a Town Center, no resources and no other buildings or soldiers. Replaces the 10-villager start and pre-built villages. Custom maps keep whatever buildings their maker placed. Normal raids start 60 s later than before, because everyone now sets up from nothing; Easy raid timing is unchanged. | User request. The raid delay was the assistant's choice. |
| 2026-12-18 | Arrow-firing buildings (Watch Towers and Town Centers) now auto-target opposing buildings in range when no enemy units are present, and can be selected to manually focus-fire any opposing building or unit in range (via deterministic `buildingTarget` command, with isometric range ring and red dashed target line). | User requested buildings be able to target opposing buildings. |
## Open questions

Persia as fourth? Nordic myth styling proposed.
Design idea (unimplemented, user leaning toward): **Fuel-gauge diegetic health & construction** — units and buildings drain team-colored fill downward inside a translucent/outlined shell as they lose HP (keeping full silhouette/hitbox readable) and fill upward from 0% to 100% during construction instead of floating bars.

## Completed work

| Date | Task and owner | Output paths | Verification |
| --- | --- | --- | --- |

| 2026-12-14 | Initial planning, Astra | Chat | User confirmed gathering and building priorities |
| 2026-12-14 | Gold Coast, Astra | software/index.html, software/server.cjs, software/test.cjs, media/style-1.png through style-6.png | Six concepts previewed. Node simulation passed 2100 ticks, denial, depletion and result. HTTP two joins passed. |

| 2026-12-14 | V1 roster planning, Astra | Chat | Four roles per row, Persia optional. Prototype unchanged. |

| 2026-12-14 | V1 sheets, Astra and ChatGPT Images | media/characters/*.png, docs/characters.md | Visually checked four sheets, five designs each, and CC0 listings. No imports or gameplay changes. |

| 2026-12-14 | CC0 adaptation, Astra | media/Family.blend, media/source, media/sprites, software/art, docs/characters.md | Both rigs loaded, five motions retained, 80 walk frames and ten static mounts packed. Preview checked on grass and sand. |

| 2026-12-14 | Greek world sheet, ChatGPT Images | media/Greece-terrain-buildings.png | Verified 4 terrain tiles, 4 resource groups, 6 buildings and settlement. Review team flag colors before production. |
| 2026-12-14 | Olive Bay, Astra | software/world, media/world/atlas.png | TypeScript build and smoke.cjs passed. Chrome mouse, box selection, gathering, save/reload and simulated 1366x1024 touch delivery passed. Old multiplayer simulation passed. |
| 2026-12-14 | Villager controls and alignment, Astra | software/world/main.ts, software/world/smoke.cjs | Build, direct mouse and emulated touch drag selection, gathering and map persistence passed. Checked gate shear and 50px sprites visually. Group steering is soft, overlaps possible. |
| 2026-12-14 | Forest harvesting, Astra | software/world/main.ts, software/world/forest.cjs | Build, smoke and accelerated Chrome logging test passed. One order delivered 420 wood, grove brush and undo exercised. Finite 60 wood per tree tile, reachable camps and passable stumps. Saved layouts preserved. |
| 2026-12-14 | Block art, Astra | software/world/main.ts, software/world/index.html, software/world/blocks.cjs | Build, smoke, forest and rendered depletion tests passed for wood, stone and gold. |
| 2026-12-14 | Team buildings, Astra | software/world/structures.ts, software/world/main.ts, software/world/index.html | Checked map rendering and selection, build and gathering tests. No new building types. |
| 2026-12-14 | Playtest refinements, Astra | software/world/main.ts, software/world/structures.ts, software/world/blocks.cjs | Build, smoke, depletion and forest tests passed. Inspect wood balance on next playtest. |
| 2026-12-14 | Construction, Astra | software/world/main.ts, structures.ts, index.html, construction.cjs under software/world | TypeScript, Chrome touch construction on cleared ground, costs, invalid placement, food production, smoke, blocks and forest passed. Smaller two-plane roofs and taller town center checked visually. |
| 2026-12-14 | Printable grid, Astra | docs/Olive-Bay-Sketchbook.pdf, software/art/sketchbook.py | Rendered and checked 3 landscape US Letter pages at 792 x 612 points. |
| 2026-12-14 | Sizing study, Astra | docs/retold-sizing.md | Read local prototype obstruction values and estimated transformed model bounds. No game edits. |
| 2026-12-14 | Greek asset reference sheet, Gemini 4 Neon | docs/greek-reference-sheet.html | Built self-contained interactive reference sheet from local AoM: Retold install (19 buildings in true-to-scale 2:1 isometric 3D + official UI icons, TC/House Age I-IV evolution, Gold 100%-0% depletion, 4 Mediterranean trees, 43 Greek units in team blue, master sizing table). Verified light and dark modes via html_preview and rendered inline via html_render. |
| 2026-12-14 | Olive Bay proportional grid & snapping walls, Gemini 4 Neon (fallback while Astra rate-limited) | software/world/structures.ts, software/world/main.ts, software/world/index.html, software/world/smoke.cjs, software/world/blocks.cjs, software/world/forest.cjs, software/world/construction.cjs | TypeScript + esbuild build passed. Chrome Playwright smoke.cjs (60 FPS, mouse/touch drag select, gold delivery, v2 editor save/reload), blocks.cjs (vertical-only depletion for wood/stone/gold with constant base), forest.cjs (420+ wood auto-clearing), construction.cjs (2x2 House, 3x3 Farm, 2x2 Lumber Camp, 5x1 Gatehouse, click-drag snapping walls, auto-chaining builders, food harvest) all passed with zero page errors. Visually checked live screenshots. |
| 2026-12-14 | Team-colored cylinder villagers, Gemini 4 Neon (fallback while Astra rate-limited) | software/world/structures.ts, software/world/main.ts | Added cached 2x isometric villagerCylinder() matching teamHue and building shading; updated person(), hit-testing, and Block key. Changed harvested Wood cargo cube color to brown (#8b5a2b) while trees remain green. Restarted serve.cjs on port 8788. TypeScript/esbuild build, smoke.cjs (60 FPS), and live Chrome verification passed with zero errors. |
| 2026-12-14 | AoM mouse controls & gate wall replacement, Gemini 4 Neon (fallback while Astra rate-limited) | software/world/main.ts | Added default AoM mouse controls (left-click select/inspect/deselect, double-click select visible villagers, Shift-click toggle, left-drag marquee, right-click move/gather/build/drop-off/cancel with animated command pings, right-drag & middle-drag pan, Shift+Scroll/R gate rotation, WASD/Arrows pan, H home, '.' idle villager, Esc cancel/deselect) and Gatehouse wall-replacement with auto-orientation and 5-stone-per-wall credit. Verified via TypeScript/esbuild build, verify_aom_controls.cjs, smoke.cjs, construction.cjs, and live Chrome screenshots. |
| 2026-12-14 | Economy loop, combat, fuel-gauge HP & strict AoM gates, Gemini 4 Neon (fallback while Astra rate-limited) | software/world/structures.ts, software/world/main.ts, software/world/index.html, software/world/smoke.cjs, software/world/construction.cjs, software/world/combat.cjs | TypeScript/esbuild build passed. All 5 Chrome Playwright test suites passed with zero errors: smoke.cjs, blocks.cjs, forest.cjs, construction.cjs (pop cap 10/20->10/25, Barracks 4x4, strict wall-only Gatehouse conversion rejecting open grass and converting 5-tile wall), and combat.cjs (TC villager training + rally-to-gold, Barracks Hoplite/Toxotes/Hippeus training, live combat vs Red Outpost with fuel-gauge HP draining). Fixed Build menu panel state and in-place DOM updates so active resource drop-offs and Town Center selection never swallow Build clicks; verified repro in Chrome. |
| 2026-12-14 | 2-4 Player LAN Multiplayer & Lobby, Gemini 4 Neon (fallback while Astra rate-limited) | software/world/serve.cjs, software/world/main.ts, software/world/index.html, software/world/multiplayer.cjs | Upgraded serve.cjs to a live SSE lobby + 80ms deterministic command relay server on port 8788. Added 4-team simulation (Blue/Red/Gold/Purple), FFA & Co-op vs AI alliances, Twin Shores symmetric 4-corner map, custom map broadcast, and Lobby UI. Verified TypeScript/esbuild build, 2-browser live LAN lockstep sync test (multiplayer.cjs: exact 350===350 gold sync across both browsers at 60 FPS), smoke.cjs, construction.cjs, combat.cjs, and live screenshots of Lobby + Blue/Red views. |
| 2026-12-15 | FPS diagnosis & render hot-path optimization, Claude Sonnet 5.5 (delegated) + Gemini 4 Neon (verification) | software/world/main.ts, software/world/structures.ts, software/world/world.js | Diagnosed ~32 FPS cap as Windows Remote Desktop (`Microsoft Remote Display Adapter`, `CurrentRefreshRate: 32 Hz`) vsyncing Chrome's `requestAnimationFrame` (even `about:blank` caps at 31-32 FPS in RDP; local GTX 1080 is 60 Hz). Optimized hot paths anyway for iPad/late-game headroom: output-sensitive screen-y sweep + packed Int32Array sortIso, pooled DrawItems, tighter exact sprite-bounds culling, per-object resource prism & cargo cube caching, numeric packed cache keys in structures.ts, and per-frame hover coalescing. Unlocked Chrome perf improved from 354 FPS (1.97 ms JS) -> 568 FPS (0.96 ms JS) default idle, and 314 FPS (2.09 ms JS) -> 471 FPS (1.13 ms JS) zoomed out + gathering + mouse. TypeScript build and all 6 Playwright suites (smoke, blocks, forest, construction, combat, multiplayer) passed with zero errors. |
| 2026-12-15 | Solo Skirmish (0-5 AI enemies with 5 distinct styles), Gemini 4 Neon | software/world/index.html, software/world/main.ts, software/world/world.js, software/world/solo.cjs | Expanded engine to 6 teams (Blue, Red, Gold, Purple, Teal, Orange), added Solo Setup modal (0-5 enemies, Free-for-All vs All AI vs You, map selector, per-AI style picker + Randomize), built 6-base Six Shores ring map (`skirmishRingLayout`), peaceful 0-AI sandbox mode, and 5 distinct per-team AI styles (Standard, Rusher, Defender, Marksman, Conqueror) with independent wave timers, base defense rallying, style-tailored bases, and target preferences. TypeScript/esbuild build + all 7 Playwright suites (solo, smoke, blocks, forest, construction, combat, multiplayer) passed with zero errors. Visually verified modal and 6-base island screenshots. |
| 2026-12-15 | AoM-style top bar HUD & Idle Villager Flag, Gemini 4 Neon | software/world/index.html, software/world/main.ts, software/world/world.js, software/world/hud.cjs, software/world/smoke.cjs, software/world/forest.cjs | Replaced text resource labels with color-coded 3D isometric cube icons (Red Food, Brown Wood, Gray Stone, Gold) + cylinder Pop icon, added live per-resource villager counters with click-to-cycle & Shift/right-click select-all, Builders chip when constructing/repairing, and a pulsing visual Idle Villager pennant flag that rotates through every idle villager without skips and hides automatically at 0 idle. TypeScript/esbuild build + all 8 Playwright suites (hud, smoke, blocks, forest, construction, combat, multiplayer, solo) passed with zero errors. Visually verified top bar screenshot. |
| 2026-12-15 | AoM Auto-queue (TC villagers & Barracks units), Gemini 4 Neon | software/world/index.html, software/world/main.ts, software/world/world.js, software/world/autoqueue.cjs | Added deterministic per-building Auto-queue (`toggleAuto` command, works in Solo and LAN Multiplayer) for Town Center villagers and Barracks Hoplite/Toxotes/Hippeus. Supports both right-click on unit button and tactile `↻` loop toggle for iPad/kids, multi-unit rotation without stalling if one unit is temporarily short on resources, graceful waiting on pop/resource shortage, and roof-level green/amber `↻` loop badge on buildings. TypeScript/esbuild build + all 9 Playwright suites (autoqueue, hud, smoke, blocks, forest, construction, combat, multiplayer, solo) passed with zero errors. Visually verified Barracks screenshot. |
| 2026-12-15 | Public GitHub repo (`Shapes-RTS`) & GitHub Pages deployment, Gemini 4 Neon | .gitignore, README.md, .github/workflows/pages.yml, software/world/index.html, software/world/main.ts | Initialized Git repo on `main`, excluded `node_modules/`, `media/source/` (123 MB archive), and local-only `docs/greek-reference-sheet.html` (Retold UI icons), created public repo `https://github.com/LeafCutterLabs/Shapes-RTS`, enabled GitHub Pages Actions workflow, and verified live HTTPS deployment (`200 OK` on `https://leafcutterlabs.github.io/Shapes-RTS/` and `world.js`). |
| 2026-12-15 | Armed unit redesign & relative asset scale sheet, Gemini 4 Neon | software/world/structures.ts, software/world/main.ts, software/world/world.js, docs/asset-scale-sheet.html, docs/unit-weapons-concepts.html | Redesigned Toxotes (cylinder body + smaller cylinder head matching Hoplite cap + Option A wooden bow with Option B nocked arrow), centered Hippeus upper block + Option A angled lance, added Option A wood/steel spear + Option C monochrome team-colored shield to Hoplite, expanded sprite boxes + sortIso unit bounds + Fuel-Gauge wireframe weapon shells. Verified TypeScript/esbuild build, combat.cjs, and interactive asset-scale-sheet.html preview. |
| 2026-12-15 | Watch Towers, Age-Up I-III, Colossus Myth Unit, God Powers & Web Audio SFX, Gemini 4 Neon | software/world/sfx.ts, software/world/structures.ts, software/world/main.ts, software/world/index.html, software/world/world.js, software/world/ages.cjs, software/world/solo.cjs | Added 2x2 Watch Tower (40w+40s, 340 HP, 7.5-cell defensive arrows), Age I->II->III progression at Town Center (TC visibly grows taller with terrace columns & golden crown each Age; +20%/+45% combat HP & damage; AI opponents age up late game), Heroic Age Colossus Myth Unit (golden-trimmed siege titan, 1.8x vs buildings, auto-queueable), deterministic Healing Spring (Age II, 25s aura) & Meteor Strike (Age III, AoE impact + shockwave) God Powers, and zero-dependency Web Audio procedural SFX (13 distinct sounds + mute button persisted in localStorage). TypeScript/esbuild build + all 10 Chrome Playwright suites (ages, autoqueue, hud, smoke, blocks, forest, construction, combat, multiplayer, solo) passed with zero errors; visually verified Heroic Age screenshot. |
| 2026-12-15 | True resource-gathering AI economy, Gemini 4 Neon | software/world/main.ts, software/world/world.js, software/world/ai_economy.cjs, software/world/solo.cjs, software/world/ages.cjs | Replaced timer-based AI unit spawning with real villager gathering, style-specific resource ratios (`Standard`, `Rusher`, `Defender`, `Marksman`, `Conqueror`), fair equal starts (10 villagers, 0 free soldiers), real resource-funded construction (Houses, Farms, Barracks, Watch Towers), real TC/Barracks training queues (including Heroic Age Colossi), fair Age II/III research, and Healing Spring casting. TypeScript/esbuild build + all 11 Chrome Playwright suites (`ai_economy`, `ages`, `solo`, `autoqueue`, `hud`, `smoke`, `blocks`, `forest`, `construction`, `combat`, `multiplayer`) passed with zero errors. |
| 2026-12-16 | Engine refactor and optimization, Claude Opus 5.5 | software/world/src/*.ts, software/world/tests/*.cjs, software/world/package.json, software/world/tsconfig.json, README.md | No intended gameplay or art changes. golden.cjs: 5 scripted matches (3 solo, 2 LAN) identical to commit 8e93b9b in state and pixels at every checkpoint. 119 scripted mouse, keyboard and editor steps identical. All 11 suites passed. Script time with drawing stubbed: solo frame mean 0.36 to 0.16 ms, longest 392-438 to 12 ms; LAN turn mean 0.41 to 0.19 ms. Not tested on a physical iPad. |
| 2026-12-17 | Easy AI (solo and LAN), smooth LAN movement, minimap, Claude Opus 5.5 | software/world/src (config.ts, ai.ts, match.ts, lobby.ts, solo.ts, smooth.ts, minimap.ts), software/world/index.html, software/world/serve.cjs, software/world/tests/easy.cjs, minimap.cjs, smooth.cjs | All 14 suites passed. golden.cjs: Normal identical to commit 8e93b9b in 5 matches (LAN pixels compared with the glide turned off). Simulated beginner on Easy: 0 losses in 18 matches; doing nothing lost no sooner than 13.7 min. Minimap checked at 1280x760, 1180x820, 1024x768 and 390x844 with mouse and emulated touch. Also fixed a negative first time step at page load. Not tested with children or on a physical iPad. |
| 2026-12-17 | Equal bare starts for AI and players, Claude Opus 5.5 | software/world/src (config.ts STARTING_VILLAGERS, match.ts, maps.ts, ai.ts), software/world/tests (village.js fixture and updated suites) | AI opens with wood, a Farm, then Stone for its Barracks, moves villagers between jobs and builds Lumber Camps. Two groves added near the top and bottom Six Shores bases. Simulated all 5 styles on both solo maps: each built a Farm, Barracks and army. A player who does nothing loses at 2.5-8.3 min on Normal (was 1.5-7) and no sooner than 10 min on Easy (was 13.7). All 14 suites passed. golden.cjs differs from 3397dbb by design. Not tested by a person. |
| 2026-12-18 | Building-to-building targeting, Gemini 4 Neon | software/world/src/state.ts, software/world/src/combat.ts, software/world/src/production.ts, software/world/src/commands.ts, software/world/src/input.ts, software/world/src/render.ts, software/world/src/debug.ts, software/world/tests/building_target.cjs | Watch Towers (7.5 tiles) and Town Centers (6.5 tiles) automatically fire at opposing buildings in range when no enemy units are in range, and support manual focus-fire by selecting the building and right-clicking (or tapping on touch) an opposing building or unit in range. Added isometric range ring and red dashed target line. TypeScript/esbuild build + all 15 Playwright suites (`npm test`) passed with zero errors. |
| 2026-12-25 | Villager QoL (idle flag double-click, exhausted rally meander, post-build auto-gather), Gemini 4 Neon | software/world/src/toolbar.ts, software/world/src/hud.ts, software/world/src/state.ts, software/world/src/commands.ts, software/world/src/production.ts, software/world/src/units.ts, software/world/index.html, software/world/world.js, software/world/tests/hud.cjs, software/world/tests/construction.cjs, software/world/tests/villager_behavior.cjs | Double-clicking `#idleFlag` selects all idle villagers (with touch double-tap support and pointerdown reset). Town Center rally points remember their resource type (`rally.resource`) and villagers spawned to an exhausted rally point deterministically meander outward (using `nextRand()`, 8-tile sight scan) until finding another deposit of the same resource (or go idle if none remain on the map). Villagers finishing a Farm, Lumber Camp, or Town Center automatically start harvesting for that structure if no adjacent construction site remains. All 16 Playwright suites passed. |
| 2026-12-25 | God Power & Watch Tower targeting previews, Gemini 4 Neon | software/world/src/combat.ts, software/world/src/ui.ts, software/world/src/toolbar.ts, software/world/src/menus.ts, software/world/src/match.ts, software/world/src/input.ts, software/world/src/render.ts, software/world/src/debug.ts, software/world/world.js, software/world/tests/ages.cjs | Added live targeting previews for Healing Spring (exact AoE ellipse, center crosshair, pulsing ripple, allied unit highlights) and Meteor Strike (exact blast AoE ellipse, inner impact bullseye, enemy unit rings, enemy building footprint highlights) before clicking to cast, with mouse hover tracking (including pan/zoom updates and pointerleave cleanup) and touch two-tap preview/confirm. Also added firing range ring preview when placing a Watch Tower. TypeScript/esbuild build + all 16 Playwright suites (`npm test`, including updated `ages.cjs`) passed. |
| 2026-12-25 | Click building to destroy or upgrade, Gemini 4 Neon | software/world/src/{config,state,production,units,commands,menus,input,render,debug}.ts, software/world/index.html, software/world/world.js, software/world/tests/building_actions.cjs | Clicking (or tapping on touch with no units selected) any own building now opens the bottom action bar with deterministic **Upgrade** (Lv 1→2→3 with per-building bonuses, progress bar, and golden level pips) and **Destroy / Cancel build** (2-click confirmation + Delete key shortcut + 50% wood/stone refund + queued unit/upgrade refund; Town Center protected). TypeScript/esbuild build + all 17 Playwright suites (including new `building_actions.cjs`) passed. |
| 2026-12-25 | AoM Army Controls & Map Control (Attack-Move, Control Groups, Fog of War, Settlements, Relics), Gemini 4 Neon | software/world/src/{config,state,fog,sprites,placement,maps,commands,units,combat,production,scene,render,minimap,input,ui,hud,menus,toolbar,main,debug}.ts, software/world/index.html, software/world/world.js, software/world/tests/{aom_controls_map,solo,ages}.cjs | Added deterministic **Attack-Move** (`Q` hotkey, `⚔ Attack` button, `Ctrl+Right-click`), **Control Groups 1–9** (`Ctrl+1..9` assign, `Shift+1..9` add, `1..9` select, double-tap center + HUD pills), **Fog of War & Scouting** (shared 72×72 GPU-transformed `ImageData` shroud/explored/visible overlay on map & minimap, hiding enemy units outside live vision), **Expandable Settlements** (neutral 5×5 TC foundations on all maps, Settlement-only TC placement with snapping, destroyed TCs leave Settlements, MAX_POP raised to 80, multi-TC drop-off), and **Relics** (4 AoM-style passive buffs carried by soldiers to any TC, dropped on death, `#relicChip` HUD badge). TypeScript/esbuild build + all 18 Playwright suites passed. |
| 2026-12-25 | Ability upgrades (Power Recharge, Healing Spring+, Meteor Strike+), Gemini 4 Neon | software/world/src/{config,state,combat,commands,render,hud,menus,toolbar,debug}.ts, software/world/index.html, software/world/world.js, software/world/tests/ages.cjs | Added 3-tier deterministic ability upgrades at the Town Center: **Power Recharge** (Age II+, up to 2× faster cooldowns for all God Powers, immediately speeding up active cooldowns and HUD timers), **Healing Spring+** (Age II+, up to +90% heal rate, +52% radius, +15s duration), and **Meteor Strike+** (Age III+, up to +105% unit/building damage and +60% blast radius). Targeting previews, active spring/meteor visuals, shockwaves, and tooltips dynamically reflect upgraded radii and rates. TypeScript/esbuild build + all 18 Playwright suites (`npm test`, including updated `ages.cjs`) passed. |
## Next steps and handoff

Olive Bay is a 2-4 player LAN multiplayer and solo Canvas 2D RTS on a 72x72 half-house construction grid (`localStorage.oliveBayV3`) with a live Lobby (`Multiplayer` button), Twin Shores symmetric 4-corner map, Olive Bay Classic map, Custom Map sharing, FFA & Co-op vs AI modes, proportional multi-cell footprints, pop cap, TC/Barracks unit training + rally points, strict AoM wall-only Gatehouse conversion, Hoplite/Toxotes/Hippeus geometric combat units, and diegetic Fuel-Gauge vertical fill/drain for construction and HP. Code is in software/world/src (main.ts is the entry point); older rows above use the previous file paths. From software/world run `npm.cmd run build` and `npm.cmd start` (port 8788), `npm.cmd test` for all suites (Chrome required), and `npm.cmd run golden` after any change that should not alter the game. Next milestones: army controls (attack-move), LAN sync check, Family Map Workshop (drag brushes, symmetry, named map library, multi-team spawns), Watch Tower & Myth unit, and physical iPad LAN playtest.

Known issues found during the refactor, left unchanged: On Normal, LAN computer players can destroy an undefended village in about 3 minutes. LAN has no check that devices are still in sync. The map editor repaints all terrain on every tap.

Refine villager costumes, add horse gait and other roles before gameplay integration. Workbench colors are provisional.

Run node software/server.cjs on a trusted LAN, port 8787. Two players, three ancient civilizations, 35 min, two layouts. Grid influence models resource denial before art selection. No map editor or combat yet. Test actual iPad, Mac, ThinkPad, gaming PC and optional TV. Balance untested with humans.






























