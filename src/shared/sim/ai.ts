import type { Engine, EnemyInternal } from "./engine";
import type { Dir, PlayerInput } from "../types";
import { TANK_HALF } from "../constants";
import { Cell } from "../map";

const DIRS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0]
];

/**
 * Enemy driver (design §5): biased random wandering, drift toward the base or
 * the nearest player, and eager firing when a target is lined up. Player-
 * agnostic so the bot teammate slot (#12) can reuse it later. Returns the
 * desired direction — the engine applies it (snap + clamp), never mutates
 * `e.dir` here.
 */
export function driveEnemy(engine: Engine, e: EnemyInternal): PlayerInput {
  const rng = engine.rng;
  let dir: Dir = e.dir;

  if (e.aiTimer <= 0) {
    const target = pickTarget(engine, e);
    const roll = rng();
    if (roll >= 0.35 && roll < 0.65 && target) {
      const dx = target.x - e.x;
      const dz = target.z - e.z;
      dir = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0;
    } else if (roll >= 0.65) {
      dir = Math.floor(rng() * 4) as Dir;
    }
    e.aiTimer = 0.5 + rng() * 1.2;
  }

  // Stuck against a wall → pick any direction that opens up, right now.
  if (e.blockedFor > 0.1) {
    const options: Dir[] = [0, 1, 2, 3].filter((d) => d !== e.dir) as Dir[];
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [options[i], options[j]] = [options[j], options[i]];
    }
    for (const d of options) {
      if (engine.probeMove(e, d, 0.3) >= 0.25) {
        dir = d;
        break;
      }
    }
    e.blockedFor = 0;
    e.aiTimer = 0.3 + rng() * 0.6;
  }

  const los = looksAhead(engine, e);
  const fire = los === "target" ? true : rng() < 0.25;
  return { dir, fire };
}

function pickTarget(engine: Engine, e: EnemyInternal): { x: number; z: number } | null {
  if (engine.rng() < 0.4) return { x: 13, z: 25 }; // the base
  const players = engine.players.filter((p) => p.active);
  if (players.length === 0) return null;
  let best = players[0];
  let bestD = Infinity;
  for (const p of players) {
    const d = Math.abs(p.x - e.x) + Math.abs(p.z - e.z);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return { x: best.x, z: best.z };
}

/** Scan the cells ahead: is a player or the base lined up before a wall? */
function looksAhead(engine: Engine, e: EnemyInternal): "clear" | "blocked" | "target" {
  const [dx, dz] = DIRS[e.dir];
  let x = e.x + dx * (TANK_HALF + 0.2);
  let z = e.z + dz * (TANK_HALF + 0.2);
  for (let step = 0; step < 26; step++) {
    for (const p of engine.players) {
      if (p.active && Math.abs(p.x - x) < 1 && Math.abs(p.z - z) < 1) return "target";
    }
    if (Math.abs(x - 13) < 1.5 && Math.abs(z - 25) < 1.5) return "target";
    if (engine.cellAt(Math.floor(x), Math.floor(z)) !== Cell.Empty) return "blocked";
    x += dx;
    z += dz;
    if (x < 0 || x > 26 || z < 0 || z > 26) return "blocked";
  }
  return "clear";
}
