import type { Engine, PlayerInternal } from "./engine";
import type { Dir, PlayerInput } from "../types";
import { DT, TANK_HALF } from "../constants";
import { Cell } from "../map";

/**
 * Bot driver for a player tank (foundation of the in-game teammate slot,
 * #12; also used by scripts/record-demo.ts to produce the README demo).
 * Hunts enemies, grabs nearby power-ups, intercepts threats near the base,
 * and never fires down a lane that would hit our own base.
 */
interface BotState {
  stick: number; // current direction choice
  stickFor: number; // seconds until re-considering the axis
}

const states = new WeakMap<PlayerInternal, BotState>();

export function drivePlayer(engine: Engine, p: PlayerInternal): PlayerInput {
  if (!p.active) return { dir: -1, fire: false };
  let st = states.get(p);
  if (!st) {
    st = { stick: 0, stickFor: 0 };
    states.set(p, st);
  }
  st.stickFor -= DT;

  // ---- pick a target: nearby power-up > threatening enemy > nearest enemy ----
  let tx = 13;
  let tz = 20; // idle patrol point above the base
  let best = 0;
  if (engine.powerup) {
    const d = Math.abs(engine.powerup.cx + 0.5 - p.x) + Math.abs(engine.powerup.cz + 0.5 - p.z);
    const w = 140 - d * 4;
    if (w > best) {
      best = w;
      tx = engine.powerup.cx + 0.5;
      tz = engine.powerup.cz + 0.5;
    }
  }
  for (const e of engine.enemies) {
    const d = Math.abs(e.x - p.x) + Math.abs(e.z - p.z);
    const w = 110 - d * 3 + (e.z > 15 ? 60 : 0); // enemies deep in our half get priority
    if (w > best) {
      best = w;
      tx = e.x;
      tz = e.z;
    }
  }

  // ---- steering with axis hysteresis (no per-tick flip-flopping) ----
  const dx = tx - p.x;
  const dz = tz - p.z;
  if (st.stickFor <= 0) {
    const needH = Math.abs(dx) > 0.6;
    const needV = Math.abs(dz) > 0.6;
    if (needH && (!needV || Math.abs(dx) > Math.abs(dz) * 0.6)) st.stick = dx > 0 ? 1 : 3;
    else if (needV) st.stick = dz > 0 ? 2 : 0;
    st.stickFor = 0.15;
  }
  // stuck against terrain/another tank → re-route
  if (engine.probeMove(p, st.stick as Dir, 0.25) < 0.2) {
    const horiz = st.stick === 1 || st.stick === 3;
    const alt = horiz ? (dz > 0 ? 2 : 0) : dx > 0 ? 1 : 3;
    if (engine.probeMove(p, alt as Dir, 0.25) >= 0.2) st.stick = alt;
    else st.stick = Math.floor(engine.rng() * 4);
    st.stickFor = 0.25;
  }

  // ---- fire discipline: enemies in the lane yes, our own base never ----
  let fire = false;
  let baseInLane = false;
  const [vx, vz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][st.stick] ?? [0, -1];
  let lx = p.x + vx * (TANK_HALF + 0.3);
  let lz = p.z + vz * (TANK_HALF + 0.3);
  for (let step = 0; step < 44; step++) {
    for (const e of engine.enemies) {
      if (Math.abs(e.x - lx) < 1.3 && Math.abs(e.z - lz) < 1.3) {
        fire = true;
        break;
      }
    }
    if (fire) break;
    const c = engine.cellAt(Math.floor(lx), Math.floor(lz));
    if (c === Cell.Base) {
      baseInLane = true;
      break;
    }
    if (c !== Cell.Empty) break; // wall ends the lane
    lx += vx * 0.5;
    lz += vz * 0.5;
  }
  if (!fire && !baseInLane && engine.rng() < 0.015) fire = true; // lively pot-shots

  return { dir: st.stick as Dir | -1, fire };
}
