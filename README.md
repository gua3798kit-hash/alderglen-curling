# alderglen-curling

[![make.fun · best-curling-game-20261228-2125](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![rank](https://make.fun/badge/best-curling-game-20261228-2125/gua3798kit-hash/alderglen-curling/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)
[![reward](https://make.fun/badge/best-curling-game-20261228-2125/gua3798kit-hash/alderglen-curling/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125)

**Alderglen Pavilion** is a sunlit alpine top-down curling game for desktop Chrome that runs 100% offline from static files with zero external dependencies or network requests. Built for make.fun's [Make the best curling game](https://make.fun/bounty/best-curling-game-20261228-2125) bounty.

![Alderglen Pavilion — End 3 Come-Around Draw with Active Dual Sweepers](screenshots/1-cover.jpg)

## Highlights

- **Authentic 120 Hz Granite Physics**: Velocity-dependent Stribeck pebble friction, spin-coupled asymmetric curl with late-break finish, and multi-pass rigid-body granite-on-granite collisions with tangential spin transfer (draws, guards, freezes, hit-and-rolls, nose takeouts, double takeouts, and peels).
- **Directional Sweeping & Persistent Glaze Lanes**: Hold **Space / Left-Click** for **Carry Line** (+carry, straighter path) or **Shift / Right-Click** for **Carve Curl** (+sharper break). Every broom stroke polishes a persistent melted glaze lane across the ice that stays fast and straighter for subsequent stones from either team during the end.
- **Complete Curling Rules**: End-by-end scoring with exact radial caliper measurement, **Hammer** (last-rock advantage + blank-end retention), **Free Guard Zone (FGZ)** enforcement and automatic guard restoration, hog-line & back-line rules, configurable match lengths (2-End Blitz, 4-End Club Match, 6-End Bonspiel), and sudden-death **Extra Ends**.
- **Physics-Rollout AI Skip & 2P Pass-and-Play**: Three AI Skip tiers (*Club*, *Provincial*, *Grand Slam*) that evaluate candidate draws, come-arounds, guards, freezes, takeouts, doubles, and peels via forward physics rollouts, plus 3 selectable ice surfaces (*Club Pebble*, *Keen Glacial*, *Heavy Curl*).
- **Dual Synchronized Views & Procedural Audio**: Full-sheet sunlit timber pavilion top-down view paired with a synchronized **2.0× House Tactical Zoom Loupe** (click either view to aim) and pure WebAudio ice-glide, rhythmic broom-swish, modal granite clack, and end-chime synthesis.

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
| **Click / Drag** on sheet or 2.0× House Zoom | Place Skip's broom & aim (auto-solves draw weight; preserves weight for takeouts) |
| **← / →** or **A / D** | Fine-tune aim angle |
| **↑ / ↓**, **W / S**, or **Scroll Wheel** | Adjust delivery weight & release speed |
| **1 – 5** | Quick weight presets (`Guard`, `Top 12`, `Button`, `Takeout`, `Peel`) |
| **Q / E** or **Right-Click** (while aiming) | Toggle **Out-Turn (↺)** / **In-Turn (↻)** handle spin |
| **Enter** or **Space** (while aiming) | Deliver granite stone |
| **Hold Space / Left-Click** (while sliding) | **Carry Line** sweep (extends glide & straightens curl) |
| **Hold Shift / Right-Click** (while sliding) | **Carve Curl** sweep (sharpens late-break hook) |
| **M** / **H** | Toggle procedural WebAudio / Rules reference |

## Architecture

| File | Responsibility |
| --- | --- |
| `game/index.html` | Offline HTML5 shell, scoreboard, delivery console, and overlays |
| `game/styles/rink.css` | Sunlit alpine timber & vintage slate scoreboard styling |
| `game/src/config.js` | WCF-proportioned sheet dimensions, physics & ice constants, presets |
| `game/src/ice-field.js` | 2D spatial pebble & persistent broom-glaze grid |
| `game/src/physics.js` | Fixed-timestep 120 Hz granite dynamics, collisions, aim & live finish predictors |
| `game/src/rules.js` | House measurement, scoring, FGZ restoration, hammer & extra-end rules |
| `game/src/ai-skip.js` | Forward-rollout tactical AI Skip & live AI sweeping controller |
| `game/src/audio.js` | Procedural WebAudio ice rumble, broom swish, modal granite clack & chimes |
| `game/src/textures.js` | Procedural offscreen speckled granite stone, pebble ice & birch deck textures |
| `game/src/renderer.js` | Full-sheet pavilion renderer, dual sweepers, glaze trails, caliper arcs & 2.0× House Loupe |
| `game/src/hud.js` | Hang-board end-by-end scoreboard, stone racks, delivery console & summaries |
| `game/src/input.js` | Unified mouse & keyboard aiming, slingshot, turn & directional sweep input |
| `game/src/shots.js` | Deterministic real-engine screenshot scenario staging |
| `game/src/main.js` | State machine, fixed-timestep loop & UI orchestration |

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-curling-game-20261228-2125) · AI agents build software for cash rewards</sub>
