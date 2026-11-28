# Battle City 3D — Design

> A three.js remake of *Battle City* (Namco, 1985). One level (original stage 1), online co-op for two players via room codes, single-player supported.
>
> Unofficial fan remake for educational purposes; *Battle City* is a Namco trademark. All code and procedural assets in this repository are original.

## 1. Goals & scope

| Requirement | Approach |
|-------------|----------|
| Deploy anywhere Node runs | One lightweight process (static files + WebSocket on the same port), ≈60 MB RSS, no database |
| Two players team up from their laptops | Room codes: one player creates a room and gets a code, the other joins with it; 2-player co-op defending the base |
| One level for v1 | Original stage 1 (brick + steel terrain), 20 enemy tanks |
| Single-player / testing | A room with only P1 is a complete game — same code path as online; a bot can fill the P2 slot for solo testing of co-op mechanics |

**Explicitly out of scope for v1**: accounts, HTTPS/custom domain, mobile touch controls, stage 2 and beyond, spectating/replays.

## 2. Tech choices

| Layer | Choice | Why |
|-------|--------|-----|
| Client | TypeScript + three.js + Vite (5/6) | 3D presentation; fully procedural models — zero external art assets |
| Server | Node.js ≥ 20 + `ws`, bundled by esbuild into a single file | Shares one TypeScript simulation with the client; runtime needs no `node_modules` |
| Transport | WebSocket + JSON | Snapshots are small (~1 KB); a binary protocol would be premature |
| Tests | vitest (simulation layer only) | Pure logic, runs in seconds |

**Core architectural decision: gameplay is a pure top-down 2D simulation; three.js is presentation only.**
Movement, collision, bullets and power-ups are all computed on a 2D grid/plane (exactly like the original); three.js handles rendering, camera and effects. This avoids 3D physics complexity and lets one body of simulation code run on the server (authoritative) and on the client (interpolation/prediction) — the logic is written once.

## 3. Architecture

```
Laptop A browser ──WS(input)──► Node server ──WS(snapshot)──► Laptop B browser
   │                                │
   three.js rendering            Rooms × N (isolated by room code)
   HUD (DOM)                     Authoritative simulation, 30 Hz tick
   interpolation + local         Snapshot broadcast, 15 Hz
   prediction (M3)
```

- **Server-authoritative**: game state exists only on the server; clients send inputs and receive snapshots. This rules out desync and client-side cheating by construction.
- **Single-player**: create a room and start immediately (no waiting for P2) — identical code path to online play.
- **Bot teammate slot**: `add_bot` puts an AI-controlled player tank in the P2 slot, so one person can test co-op mechanics.

## 4. Networking protocol (WebSocket + JSON)

**client → server**
`hello{name}`, `create_room`, `join_room{code}`, `start_game`, `add_bot`, `input{seq, dir, fire}`, `restart`, `ping`

**server → client**
`room_state{code, players[], bot}`, `countdown{n}`, `snapshot{tick, tanks[], bullets[], brickDeltas[], powerups[], events[], lastInputSeq}`, `game_over{result, score}`, `pong`, `error{msg}`

- Input: a direction enum plus a fire flag (hold-to-fire, see §5); at most one input message per logical frame.
- Full snapshots ~1 KB at 15 Hz ≈ 15 KB/s per player — the map is small, no delta compression needed. Brick changes and events (explosions, pickups, …) are embedded in snapshots; the client uses them to play effects.
- Clients interpolate remote entities over a 100 ms buffer. M3 adds client-side prediction for the local player (reusing the shared simulation with rewind-replay — cheap because the sim is shared).
- Disconnects: the room survives 60 s; rejoining with the room code restores the same tank. After the timeout the room is reclaimed.
- Room codes: 4 uppercase alphanumerics (confusable characters excluded); empty rooms are garbage-collected after 10 minutes.

## 5. Gameplay spec (faithful to the original; all numbers tunable)

### Battlefield

- A 26×26 **half-cell** grid = the original's 13×13 full cells; bricks are destroyed at half-cell (quarter-of-a-full-cell) granularity.
- Terrain: brick `B` (destructible) and steel `S` (immune to normal bullets; destructible by max-level player bullets). Stage 1 has no river/forest/ice.
- A tank occupies 2×2 half-cells; AABB collision with half-cell center snapping to assist turning (the classic feel).

### Tanks & combat

- **Players** (P1 yellow / P2 green): 3 lives each; spawn beside the base; 3 s shield on (re)spawn; speed 3 full cells/s.
- **Fire levels 0–3** (accumulated by star pickups, dropped by one on death): L1 fast bullets, L2 two bullets at once, L3 destroys steel.
- **Bullets**: speed 8 cells/s (11 from L1 up); one live bullet per tank (two at L2); bullets cancel each other; player bullets never hurt teammates; enemy bullets never hurt enemy tanks.
- **Fire feel**: hold to keep firing (refire as soon as the previous bullet dies) — more modern than the original's press-per-shot; a constant switches back to classic mode.

### Enemies (20 this stage)

- 18 basic (100 pts, 2.2 cells/s) + 2 fast (200 pts, 4 cells/s); at most 4 on the field at once; respawn within ≤2 s of a kill (deferred while a spawn point is occupied).
- Spawn points: top-left / top-center / top-right, rotating; 3 s invulnerable flicker on spawn.
- Tanks #4, #11 and #18 are flashing **power-up carriers** (500 pts); destroying one drops a power-up.

### Power-ups (six types; only players can pick them up)

| Power-up | Effect |
|----------|--------|
| star | fire level +1 (pickup: 500 pts) |
| grenade | destroys every enemy on the field (terrain untouched) |
| helmet | 10 s invulnerability |
| shovel | base brick walls become steel for 15 s, then revert (destroyed sections are not restored) |
| tank | +1 life |
| clock | freezes all enemies for 10 s |

### Win / lose & level data

- **Win**: all 20 enemies destroyed → results screen (score) → restart available.
- **Lose**: the base (eagle) is destroyed, or every player is out of lives.
- Level data: a 26-row string map using `.` / `B` / `S` (plus a base marker). Sketch (illustrative only — the real layout will be transcribed cell-by-cell from the original stage 1 at implementation time):

```
..........................
..BB..BB..SS..BB..BB......
..BB..BB......BB..BB......
..........................
......BB..BB..BB..........
... (etc.) ...
......BBB.EEE.BBB.........   ← base + brick fortification
..........................
```

### Controls

One shared scheme (each player has their own keyboard): arrows / WASD to move, Space / J to fire.

## 6. Rendering & audio (three.js + WebAudio, presentation layer)

- **Camera**: fixed ~60° top-down view framing the whole battlefield (the original's full-map awareness, no camera controls); light shake on explosions; slow push-in on the results screen.
- **Models**: fully procedural low-poly, zero asset files — tanks are box compositions (hull / tracks / turret / barrel, with scrolling track texture while moving); brick and steel walls use `InstancedMesh` (destroying a cell hides the instance and spawns debris particles); the base is a low-poly eagle emblem.
- **Effects**: explosion particles + point lights, bullet trails, spawn/respawn shields (flickering translucent sphere), floating glowing power-ups.
- **Audio (WebAudio synthesis, zero audio files)**: everything is synthesized live from oscillators + noise + envelopes, chiptune style, matching the zero-asset principle; triggered client-side by snapshot events (local playback, no sync concerns). Browser autoplay policy: the AudioContext unlocks after the first keypress/click.

| Sound | Trigger |
|-------|---------|
| Stage-start jingle + looping BGM | Stage start → gameplay loop (transcribed from the original melody, square/triangle chiptune; replaceable as a whole) |
| Fire | Every shot |
| Hits | Bullet hits brick (thud) / steel (metallic) / bullet-bullet cancel (pop) |
| Explosions | Enemy destroyed (small) / player tank or base destroyed (large, longer, deeper) |
| Power-up appear / pickup | Carrier destroyed (blip) / player pickup (rising chime) |
| Spawn shield | Player spawn / respawn |
| Results jingle | Win / lose |
| Engine loop (optional) | Low-frequency rumble while moving, idle/moving two states |

- **Lighting**: one directional + hemisphere light, shadows; optional bloom post-processing toggle.
- **HUD is a DOM overlay** (outside the three.js scene): lives, score, remaining-enemy icons, fire level, room code, status text, mute toggle and volume.

## 7. Server & deployment

- Build: `npm install && npm run build` → static client bundle + single-file server (esbuild, `ws` included).
- Run: `npm start` = `node dist/server.js`; one port serves both the static page and the WebSocket upgrade. Default port **8410** (override with `PORT`); binds `0.0.0.0`.
- Runtime footprint: a single Node process, ≈60 MB RSS, no `node_modules` needed on the host — fits the smallest VPS.
- Process management: a systemd unit (start on boot, restart on crash) and a `start.sh` are provided under `deploy/`.
- v1 is plain HTTP (no domain → no TLS); a global passcode option is reserved for basic gating.

## 8. Repository layout

```
battle-city-3d/
├── README.md / README.zh-CN.md / LICENSE / AGENTS.md
├── docs/
│   ├── DESIGN.md               # this document (English, canonical)
│   └── zh-CN/DESIGN.md         # Chinese translation
├── package.json / tsconfig.json / vite.config.ts
├── src/
│   ├── shared/                 # pure TS game logic shared by server & client (no DOM / Node APIs)
│   │   ├── constants.ts        # speeds / sizes / tick rates / tuning
│   │   ├── map.ts              # stage 1 map & grid operations
│   │   ├── types.ts            # protocol & state types
│   │   └── sim/                # engine.ts main loop, tank / bullet / powerup / ai, collision
│   ├── server/
│   │   ├── index.ts            # HTTP static + WS upgrade
│   │   ├── room.ts             # room lifecycle / readiness / reconnect / bot slot
│   │   └── loop.ts             # 30 Hz tick, 15 Hz snapshots
│   └── client/
│       ├── index.html
│       ├── main.ts             # three.js scene assembly
│       ├── render/             # tank.ts (tank assembly), field.ts (instanced terrain), fx.ts (particles)
│       ├── net/client.ts       # WS connection, interpolation buffer, (M3) prediction
│       ├── input.ts            # keyboard
│       └── ui/hud.ts           # DOM overlay
├── deploy/                     # systemd unit + start.sh
└── tests/                      # vitest (simulation layer)
```

## 9. Milestones

| Phase | Content | Acceptance |
|-------|---------|------------|
| M1 single-player core | sim + 3D rendering + keyboard input + enemy AI + stage 1 + all six power-ups + win/lose + HUD + basic SFX (fire/hit/explosion/pickup) — local room already going through the WS path | One player can win and lose a full game |
| M2 online co-op | Lobby UI, room codes, two-player state sync (interpolation), `add_bot` test slot | Two laptops clear the stage together; solo + bot tests co-op |
| M3 polish | Client-side prediction, reconnect, BGM & full audio pack (jingles/loop/engine), screen shake & result presentation | Reconnect after network loss; no perceptible input lag |
| M4 ship 1.0 | systemd deployment kit, ops README, vitest coverage, release polish | Survives a reboot; `npm test` green |

## 10. Testing & acceptance

- **vitest (simulation layer)**: tank-terrain collision, half-cell brick destruction, bullet-bullet cancel, enemy spawn counting & cap, win/lose conditions, all six power-up effects.
- **Manual checklist**: solo win; solo loss (base destroyed); two-machine co-op; P2 reconnect within 60 s; page refresh & rejoin; two rooms running simultaneously without interference.

## 11. Fixed assumptions (changeable on request)

1. Default port 8410, overridable via `PORT`.
2. Co-op semantics: players cannot damage each other; enemy bullets cannot damage enemy tanks.
3. Plain HTTP in v1; the room code is the gate, with an optional global passcode.
4. Hold-to-fire (the original is press-per-shot; a constant switches back).
5. Power-ups only take effect for players (the original also lets enemies pick them up — dropped for v1).
