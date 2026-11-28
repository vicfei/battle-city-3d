import { GRID, TANK_HALF } from "../constants";
import { Cell } from "../map";
import { DIR_VEC, type Dir } from "../types";

const EPS = 1e-9;

/** Anything the collision code needs to know about a tank. */
export interface MoveTank {
  id: number;
  x: number;
  z: number;
  dir: Dir;
}

/** Grid + tank roster for collision. `tanks` includes the moving tank. */
export interface MoveWorld {
  grid: Uint8Array;
  tanks: MoveTank[];
}

export function cellAt(grid: Uint8Array, cx: number, cz: number): number {
  if (cx < 0 || cx >= GRID || cz < 0 || cz >= GRID) return Cell.Steel; // border blocks
  return grid[cz * GRID + cx];
}

function blocksTank(c: number): boolean {
  return c === Cell.Brick || c === Cell.Steel || c === Cell.Base;
}

export function tankOverlapsSolid(world: MoveWorld, tank: MoveTank): boolean {
  for (let cz = Math.floor(tank.z - TANK_HALF); cz <= Math.floor(tank.z + TANK_HALF - EPS); cz++) {
    if (cz + 1 <= tank.z - TANK_HALF || cz >= tank.z + TANK_HALF) continue;
    for (let cx = Math.floor(tank.x - TANK_HALF); cx <= Math.floor(tank.x + TANK_HALF - EPS); cx++) {
      if (cx + 1 <= tank.x - TANK_HALF || cx >= tank.x + TANK_HALF) continue;
      if (blocksTank(cellAt(world.grid, cx, cz))) return true;
    }
  }
  for (const other of world.tanks) {
    if (other === tank) continue;
    if (Math.abs(other.x - tank.x) < 2 * TANK_HALF - EPS && Math.abs(other.z - tank.z) < 2 * TANK_HALF - EPS) {
      return true;
    }
  }
  return false;
}

/**
 * Snap the cross-axis coordinate to the half-cell grid when turning — the
 * classic feel that lets tanks slip through 2-wide corridors.
 */
export function snapForTurn(world: MoveWorld, tank: MoveTank, newDir: Dir): void {
  const horizontal = newDir === 1 || newDir === 3;
  const before = horizontal ? tank.z : tank.x;
  const candidates = [Math.round(before), Math.floor(before), Math.ceil(before)];
  for (const c of candidates) {
    const ox = tank.x;
    const oz = tank.z;
    if (horizontal) tank.z = c;
    else tank.x = c;
    if (!tankOverlapsSolid(world, tank)) return;
    tank.x = ox;
    tank.z = oz;
  }
}

/**
 * Move `tank` along `dir` by `dist`, clamped against terrain and other tanks.
 * Returns the distance actually moved. Shared by the authoritative server
 * engine and the client-side predictor — identical feel on both ends.
 */
export function moveTank(world: MoveWorld, tank: MoveTank, dir: Dir, dist: number): number {
  const [dx, dz] = DIR_VEC[dir];
  const startX = tank.x;
  const startZ = tank.z;
  let nx = tank.x + dx * dist;
  let nz = tank.z + dz * dist;

  const spanRows: number[] = [];
  for (let cz = Math.floor(tank.z - TANK_HALF); cz <= Math.floor(tank.z + TANK_HALF - EPS); cz++) {
    if (cz + 1 > tank.z - TANK_HALF && cz < tank.z + TANK_HALF) spanRows.push(cz);
  }
  const spanCols: number[] = [];
  for (let cx = Math.floor(tank.x - TANK_HALF); cx <= Math.floor(tank.x + TANK_HALF - EPS); cx++) {
    if (cx + 1 > tank.x - TANK_HALF && cx < tank.x + TANK_HALF) spanCols.push(cx);
  }

  if (dx !== 0) {
    for (const cz of spanRows) {
      if (dx > 0) {
        for (let cx = Math.ceil(tank.x + TANK_HALF - EPS); cx <= Math.floor(nx + TANK_HALF); cx++) {
          if (blocksTank(cellAt(world.grid, cx, cz))) {
            nx = Math.min(nx, cx - TANK_HALF - EPS);
            break;
          }
        }
      } else {
        for (let cx = Math.floor(tank.x - TANK_HALF); cx >= Math.floor(nx - TANK_HALF); cx--) {
          if (blocksTank(cellAt(world.grid, cx, cz))) {
            nx = Math.max(nx, cx + 1 + TANK_HALF + EPS);
            break;
          }
        }
      }
    }
    for (const other of world.tanks) {
      if (other === tank) continue;
      if (other.z + TANK_HALF <= tank.z - TANK_HALF || other.z - TANK_HALF >= tank.z + TANK_HALF) continue;
      if (dx > 0 && other.x - TANK_HALF >= tank.x + TANK_HALF - EPS) {
        nx = Math.min(nx, other.x - 2 * TANK_HALF - EPS);
      } else if (dx < 0 && other.x + TANK_HALF <= tank.x - TANK_HALF + EPS) {
        nx = Math.max(nx, other.x + 2 * TANK_HALF + EPS);
      }
    }
    nx = dx > 0 ? Math.max(nx, startX) : Math.min(nx, startX);
  } else {
    for (const cx of spanCols) {
      if (dz > 0) {
        for (let cz = Math.ceil(tank.z + TANK_HALF - EPS); cz <= Math.floor(nz + TANK_HALF); cz++) {
          if (blocksTank(cellAt(world.grid, cx, cz))) {
            nz = Math.min(nz, cz - TANK_HALF - EPS);
            break;
          }
        }
      } else {
        for (let cz = Math.floor(tank.z - TANK_HALF); cz >= Math.floor(nz - TANK_HALF); cz--) {
          if (blocksTank(cellAt(world.grid, cx, cz))) {
            nz = Math.max(nz, cz + 1 + TANK_HALF + EPS);
            break;
          }
        }
      }
    }
    for (const other of world.tanks) {
      if (other === tank) continue;
      if (other.x + TANK_HALF <= tank.x - TANK_HALF || other.x - TANK_HALF >= tank.x + TANK_HALF) continue;
      if (dz > 0 && other.z - TANK_HALF >= tank.z + TANK_HALF - EPS) {
        nz = Math.min(nz, other.z - 2 * TANK_HALF - EPS);
      } else if (dz < 0 && other.z + TANK_HALF <= tank.z - TANK_HALF + EPS) {
        nz = Math.max(nz, other.z + 2 * TANK_HALF + EPS);
      }
    }
    nz = dz > 0 ? Math.max(nz, startZ) : Math.min(nz, startZ);
  }

  tank.x = nx;
  tank.z = nz;
  return Math.abs(dx !== 0 ? nx - startX : nz - startZ);
}
