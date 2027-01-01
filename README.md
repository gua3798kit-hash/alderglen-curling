# alderglen-curling

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/gua3798kit-hash/alderglen-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/gua3798kit-hash/alderglen-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

**Alderglen Pavilion** is a sunlit alpine top-down curling championship game for desktop Chrome that runs 100% offline from static files with zero external dependencies or network requests. Built for make.fun's [Make the best curling game](https://make.fun/bounty/best-curling-game-20261228-2125) bounty.

![Alderglen Pavilion — End 6 Final Hammer Draw for 2 to Win](screenshots/1-cover.jpg)

## Highlights

- **4 Handcrafted Alpine Rinks & 4-Rink Bonspiel Circuit**: Compete across **Alderglen Glasshouse** (sunlit birch conservatory with skylight thaw bands), **Tarnmere Boathouse** (twilight alpine lake wharf with dock lanterns), **Kestrel Ridge Lodge** (snow-framed timber chalets & heavy curl), and **Cairnstone Grand Hall** (championship pennant arena) against 4 named Rival Skips (*Maren Lind*, *Sora Takahashi*, *Callum Reid*, *Henrik Solberg*) or in **2P Local Pass-and-Play**.
- **8 Last-Stone Hammer Puzzles**: Instant-action one-shot tactical scenarios (*Draw for the Win*, *Come-Around the Guard*, *Hammer Nose Takeout*, *The Grand Double*, *Thread the Narrow Port*, *Carve Freeze*, *Promote Your Guard*, *Bonspiel Final: Draw for 3*) with instant `[R]` retry and completion tracking.
- **Authentic 120 Hz Granite Physics & Persistent Glaze Lanes**: Velocity-dependent Stribeck pebble friction, sunlit thaw glide bands, spin-coupled asymmetric curl with late-break finish, and multi-pass rigid-body granite collisions with tangential spin transfer. Directional sweeping (**Carry Line** `Space`/LMB vs **Carve Curl** `Shift`/RMB) carves persistent end-long melted glaze lanes that affect later stones from either team, paired with real-time `NO SWEEP` vs `SWEEP NOW` score & line-bend telemetry.
- **Complete Curling Rules & Tactical Depth**: End-by-end flip-tile scoring, precision brass caliper measurements, **Hammer** (with blank-end retention), **Free Guard Zone (FGZ)** protection & automatic guard restoration, sudden-death **Extra Ends**, **Skip's Two-Plan Tactical Advisor (`[Z]` / `[X]`)**, **Hog-to-Hog Split Clock**, **Dynamic Full-Sheet ↔ 1.64× House Close-Up Camera (`[C]`)** with interactive corner minimap, **Instant Shot Replay (`[V]`)**, and pure procedural WebAudio foley.

## Run it

```sh
node serve.ts            # serves game/ at http://127.0.0.1:8080
```

Build the make.fun hand-in dossier locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Controls

| Input | Action |
| --- | --- |
| **Click / Drag** on sheet or corner minimap | Place Skip's broom & aim (auto-solves draw weight; preserves heavy weight on takeouts) |
| **Z / X** | Snap aim to Skip's Two-Plan Tactical Advisor recommendations |
| **← / →** or **A / D** | Fine-tune aim angle |
| **↑ / ↓**, **W / S**, or **Scroll Wheel** | Adjust delivery weight & Hog-to-Hog split speed |
| **1 – 5** | Quick weight presets (`Guard`, `Top 12`, `Button`, `Takeout`, `Peel`) |
| **Q / E** or **Right-Click** (while aiming) | Toggle **Out-Turn (↺)** / **In-Turn (↻)** handle spin |
| **Enter / Space** (while aiming) | Deliver granite stone |
| **Hold Space / Left-Click** (while sliding) | **Carry Line** sweep (extends glide & straightens curl) |
| **Hold Shift / Right-Click** (while sliding) | **Carve Curl** sweep (sharpens late-break hook) |
| **C** / **V** / **R** / **M** | Toggle Full ↔ House Camera · Instant Shot Replay · Retry Puzzle · Mute Audio |

## Architecture

| File | Responsibility |
| --- | --- |
| `game/index.html` | Offline HTML5 shell, hang-board scoreboard, Skip advisor, delivery deck & modals |
| `game/styles/rink.css` | Full-width timber & vintage slate styling |
| `game/src/config.js` | WCF-proportioned sheet dimensions, physics constants, presets & layout |
| `game/src/rinks.js` | 4 bespoke alpine rink themes, sun bands & 4 named rival skip profiles |
| `game/src/puzzles.js` | 8 handcrafted Last-Stone Hammer tactical curling challenges |
| `game/src/ice-field.js` | 2D spatial pebble & persistent broom-glaze grid |
| `game/src/physics.js` | Fixed-timestep 120 Hz granite dynamics, collisions, split clock & live finish rollout |
| `game/src/rules.js` | House measurement, scoring, FGZ restoration, hammer & extra-end rules |
| `game/src/ai-skip.js` | Forward-rollout AI Skip, rival styles & Skip's Two-Plan Tactical Advisor |
| `game/src/audio.js` | Procedural WebAudio ice rumble, broom swish, modal granite clack & chimes |
| `game/src/textures.js` | Procedural 160×160 speckled granite stone, seamless pebble ice & timber textures |
| `game/src/hud.js` | Hang-board scoreboard, circuit progress, puzzle selector & result cards |
| `game/src/input.js` | Unified mouse & keyboard aiming, advisor hotkeys, camera, replay & sweeping |
| `game/src/shots.js` | Deterministic real-engine 4-venue screenshot scenario staging |
| `game/src/renderer.js` | Full-width 4-venue pavilion renderer, illustrated sweepers, dual camera & brass calipers |
| `game/src/main.js` | Game state machine, circuit/puzzle progression, instant replay & 120 Hz loop |

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
