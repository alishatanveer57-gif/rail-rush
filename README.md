# 🚆 Rail Rush — Endless Runner

A **Subway Surfers–style** endless runner built with pure **HTML5 Canvas + vanilla JavaScript**.
No game engine, no libraries, no external assets, no network — everything (graphics, character,
sound) is drawn and synthesized at runtime, so it runs **100% offline**.

> **Note on the original:** Subway Surfers' characters (Jake, Tricky…), logos and art are
> copyrighted by SYBO/Kiloo, so they are **not** reproduced here. This game faithfully recreates
> the *gameplay, feel and controls* with original art: a pseudo-3D three-lane runner on railway
> tracks, dodging trains and barriers, grabbing coins, with ramping speed.

## ▶ How to run

Just open **`index.html`** in any modern browser — double-click it, or:

```powershell
start index.html
```

No install, no server needed.

## 🎮 Controls

| Action       | Keyboard                | Touch              |
|--------------|-------------------------|--------------------|
| Switch lane  | ← → or A / D            | Swipe left / right |
| Jump         | ↑ / W / Space           | Swipe up or tap    |
| Roll         | ↓ / S                   | Swipe down         |
| Pause        | P                       | ⏸ button           |

## 🕹️ Gameplay

- **Three lanes** on railway tracks with a pseudo-3D perspective.
- Dodge obstacles three ways (matching the original's feel):
  - 🚃 **Trains** — switch lanes to avoid (can't jump/roll through).
  - 🟥 **Low barriers** (▲) — **jump** over them.
  - 🟧 **Overhead barriers** (▼) — **roll** under them.
- Collect 🪙 **coins** (sometimes in jump-arcs) for bonus score.
- Speed **ramps up** the longer you survive.
- Best score is saved locally (`localStorage`).

## ✨ Effects & animation

- Animated running character (swinging arms/legs), jump arc with shrinking shadow, tucked spinning roll.
- Scrolling railroad ties + side speed-streaks for a strong sense of motion.
- Parallax sky: gradient sunset, glowing sun, city skyline with lit windows, drifting clouds.
- Glowing lamp posts whizzing past, spinning coins with glow + pickup particle bursts, running dust.
- Screen shake + white flash on crash, synthesized sound effects (jump/roll/coin/crash) via Web Audio.
- Lane-change lean, depth-sorted rendering, `prefers-reduced-motion`-friendly UI.

## 📁 Files

```
subway_runner/
├── index.html   # markup + HUD / menu / game-over overlays
├── style.css    # UI styling (glassy HUD, overlays, touch buttons)
└── game.js      # the whole engine: projection, physics, render, audio, input
```

## 🔧 Tweak it

Open `game.js` and adjust the constants near the top:

- `baseSpeed` / speed cap — overall pace
- `JUMP_V`, `GRAVITY`, `ROLL_DURATION` — movement feel
- `LANE_X`, `ROAD_HALF`, `ZNEAR`, `ZFAR` — track geometry/perspective
- `O_TYPES` and `spawnRow()` — obstacle mix and difficulty cadence
