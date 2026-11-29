# Battle City 3D

> The 1985 NES classic, rebuilt in 3D — online co-op tank battles in your browser.

![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)
![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)
![Made with three.js](https://img.shields.io/badge/made%20with-three.js-white)

**🚧 Status: design frozen — M1 (single-player core) under development. Progress lives in the [milestones](https://github.com/vicfei/battle-city-3d/milestones).**

![Gameplay preview](docs/assets/preview-hero.png)

<sub>Preview renders generated from [`preview/`](preview) — design mockups; they will be replaced by real gameplay captures as the milestones land.</sub>

A fan remake of Namco's *Battle City* (1985) rendered with [three.js](https://threejs.org/). Defend the eagle, hunt down 20 enemy tanks, grab power-ups — solo, or with a friend on another laptop. The whole game ships as **one lightweight Node process** with **zero art assets**: every tank, brick and sound is generated procedurally in code.

## Features

- 🎮 **Faithful gameplay** — grid-locked tank movement, brick walls that crumble quarter-tile by quarter-tile, steel walls, bullet-vs-bullet cancels, fire-level upgrades
- 🌐 **Online co-op** — create a room, share the 4-character code, defend the base together from two laptops (server-authoritative simulation, no desync, no cheating)
- 👤 **Single-player built in** — a room with one player is a complete game; optionally add a **bot teammate** to test co-op mechanics solo
- 🧊 **3D presentation, 2D soul** — gameplay is a pure top-down 2D simulation (exactly like the original); three.js renders it as low-poly 3D with explosions, bullet trails and shield effects
- 🎵 **Chiptune audio, synthesized live** — opening jingle, stage BGM, fire/hit/explosion sounds, all generated with the WebAudio API — no audio files anywhere
- 🪶 **Featherweight server** — ≈60 MB RSS, no database, no `node_modules` at runtime; runs on the smallest VPS

![Close-up firefight](docs/assets/preview-closeup.png)

## 🤖 Watch the bots play

Both player tanks, driven by the built-in bot AI, clear stage 1 in a full co-op game — recorded from the real simulator and played back through the same renderer.

![AI co-op playthrough](docs/assets/demo.gif)

The demo is a compact snapshot log (`src/client/public/demo.json`, <0.5 MB) played by `replay.html`: run `npm start` and open <http://localhost:8410/replay.html> for the interactive version — click to pause, `1`/`2` for playback speed, `R` to restart. The same bot driver (`src/shared/sim/bot.ts`) will power the in-game teammate slot (#12), and the demo regenerates from scratch with `npm run record-demo && npm run capture-demo`.

## Quickstart

Requires Node.js ≥ 20.

```bash
git clone https://github.com/vicfei/battle-city-3d.git
cd battle-city-3d
npm install
npm run build   # client (Vite) + server (esbuild)
npm start       # → http://localhost:8410
```

Open `http://<server-ip>:8410` in any modern browser.

### Playing with a friend

1. Player 1 opens the site and **creates a room** — you get a 4-character code.
2. Player 2 opens the site on another laptop and **joins with the code**.
3. Either player hits **Start**; after a 3-second countdown, the battle begins.

Playing solo? Just create a room and start — no waiting. Optionally add a **bot teammate** to fill player 2's slot. Disconnects are forgiven: rejoin with the room code within 60 seconds and your tank is still there.

### Controls

Same for both players — you each have your own keyboard.

| Action | Keys |
|--------|------|
| Move | Arrow keys / WASD |
| Fire | Space / J |

## Documentation

- 🇺🇸 [Design document](docs/DESIGN.md) — full gameplay & architecture spec
- 🇨🇳 [设计文档（简体中文）](docs/zh-CN/DESIGN.md) · [中文说明](README.zh-CN.md)

## Roadmap

| Milestone | Scope |
|-----------|-------|
| [M1 — Single-player core](https://github.com/vicfei/battle-city-3d/milestones) | 2D simulation, three.js rendering, enemy AI, stage 1, all six power-ups, HUD, basic SFX |
| M2 — Online co-op | Rooms & lobby, 15 Hz state snapshots + interpolation, bot teammate |
| M3 — Polish | Client-side prediction, reconnect, BGM & full audio pack, presentation pass |
| M4 — Ship 1.0 | Simulation unit tests, deployment kit (systemd), release polish |

Development is **issue-driven**: every unit of work is a [tracked issue](https://github.com/vicfei/battle-city-3d/issues); code lands through pull requests linked to those issues.

## Contributing

Pull requests are welcome!

1. Pick an open issue (or [open one](https://github.com/vicfei/battle-city-3d/issues/new)).
2. Branch from `main` (`feat/…`, `fix/…`), keep the diff focused on the issue.
3. Open a PR referencing the issue (`Closes #N`); `npm test` must pass once tests exist.

English is the working language of this repository (code, commits, issues, PRs); Chinese translations live under `docs/zh-CN/`.

## Legal

This is an unofficial, non-commercial fan remake built for educational purposes and out of nostalgia. *Battle City* is a trademark of Namco; this project is not affiliated with, endorsed by, or connected to Namco in any way. All code and procedural assets in this repository are original.

## License

[MIT](LICENSE)
