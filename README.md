# The Clockwork Conservatory — a three-lock escape room

[![make.fun](https://make.fun/badge/best-escape-room-game-20261221-1600.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)
[![rank](https://make.fun/badge/best-escape-room-game-20261221-1600/basecil/clockwork-conservatory-escape/rank.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600/leaderboard)
[![reward](https://make.fun/badge/best-escape-room-game-20261221-1600/basecil/clockwork-conservatory-escape/reward.svg)](https://make.fun/bounty/best-escape-room-game-20261221-1600)

Entry for the [make.fun bounty](https://make.fun/bounty/best-escape-room-game-20261221-1600)

You are a little robot gardener locked in an inventor's conservatory at dusk.
One room, one frame, three big locks on the door — a brass **padlock**, a
**keypad**, and a golden **dial** — and every clue hidden in plain sight:
a pinned note, a stopped clock, a colour banner over the bookshelf, and an
orrery that remembers the sky.

## How to play

- **Mouse:** click a hotspot and the robot walks over and uses it. Click an
  inventory item to select it, then click where to use it.
- **Keyboard:** `A`/`D` or arrow keys walk, `E` uses the nearest hotspot,
  `H` hint (tiered, costs score), `R` restart, `M` mute, `1`–`6` select an
  inventory item, digits type into an open keypad, `Esc` closes a panel.
- Timer, score, lock counter (0/3 → 3/3), objective banner, inventory bar,
  soft WebAudio sounds, and a full ending screen with time/hints/mistakes.

## Walkthrough (spoilers)

1. Read the **note**: "Thirsty roots hide brass." Click the **plant** → Brass Key.
2. **Brass Key** on the desk **drawer** → Crank Handle (+ a second note).
3. The wall **clock stopped at 7:42** → safe keypad code **0742** → Silver Key.
4. The banner over the shelf shows **red · gold · teal · violet** — press the
   four tall books in that order → secret panel → Star Gear + Moon Lens.
5. Fit **Crank + Star Gear** to the **orrery**, turn it three times → planets
   align **3 · 1 · 4** and a Golden Key drops out.
6. Door: **Silver Key** → padlock, **0742** → keypad, **Golden Key** opens the
   dial cover, set **3-1-4** → dial. All three locks green, door opens. 🎉

## Tech

Static `game/index.html` + ES modules, no network, no assets — every pixel is
vector art drawn in code on a 1280×720 canvas (arched moon window, bookshelf,
desk lamp, orrery, sleeping cat, fireflies). `main.ts` (Node 22) copies
`game/` and `screenshots/` to the output directory and writes `dossier.json`
with the vendored make.fun library:

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Serve `game/` with any static server to play.
