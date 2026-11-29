import {
  BULLET_HALF,
  CARRIER_SPAWNS,
  CLOCK_TIME,
  DT,
  ENEMY_CAP,
  ENEMY_POINTS,
  ENEMY_SHIELD,
  ENEMY_SPAWN_GAP,
  FIRE_COOLDOWN,
  GRID,
  HELMET_TIME,
  PLAYER_LIVES,
  PLAYER_RESPAWN,
  POWERUP_PICKUP_PTS,
  SHIELD_SPAWN,
  SHOVEL_TIME,
  SPEED,
  TANK_HALF
} from "../constants";
import {
  BASE_CELLS,
  Cell,
  ENEMY_SPAWNS,
  PLAYER_SPAWNS,
  STAGE1,
  fortCellList,
  parseStage,
  terrainRows
} from "../map";
import { POWERUP_TYPES, DIR_VEC, type Dir, type PowerupType, type PlayerInput } from "../types";
import type { SimEvent, Snapshot } from "../types";
import { makeRng } from "./rng";
import { driveEnemy } from "./ai";
import { moveTank as moveTankPure, snapForTurn as snapForTurnPure } from "./movement";

const EPS = 1e-9;

interface TankBase {
  id: number;
  x: number;
  z: number;
  dir: Dir;
  shield: number;
}

export interface PlayerInternal extends TankBase {
  lives: number;
  fire: number;
  score: number;
  active: boolean;
  respawnIn: number;
  fireCooldown: number;
}

export interface EnemyInternal extends TankBase {
  kind: "basic" | "fast";
  carrier: boolean;
  aiTimer: number;
  fireTimer: number;
  blockedFor: number;
}

interface BulletInternal {
  id: number;
  owner: number;
  enemy: boolean;
  power: number;
  x: number;
  z: number;
  dir: Dir;
  speed: number;
  dead: boolean;
}

/** Stage roster: 18 basic + 2 fast (design §5). */
function stageQueue(): ("basic" | "fast")[] {
  const q: ("basic" | "fast")[] = [];
  for (let i = 1; i <= 20; i++) q.push(i === 5 || i === 12 ? "fast" : "basic");
  return q;
}

export interface StepInput extends PlayerInput {
  seq?: number;
}

export class Engine {
  grid: Uint8Array;
  baseAlive = true;
  players: PlayerInternal[] = [];
  enemies: EnemyInternal[] = [];
  bullets: BulletInternal[] = [];
  powerup: { type: PowerupType; cx: number; cz: number } | null = null;
  queue = stageQueue();
  spawnedCount = 0;
  spawnPoint = 0;
  spawnTimer = 0;
  freezeTimer = 0;
  shovelTimer = 0;
  shovelConverted = new Set<number>();
  tick = 0;
  status: "running" | "won" | "lost" = "running";
  events: SimEvent[] = [];
  rng: () => number;
  private nextId = 1;

  constructor(opts: { seed?: number; playerCount?: number } = {}) {
    this.grid = parseStage(STAGE1);
    for (const [cx, cz] of BASE_CELLS) this.grid[cz * GRID + cx] = Cell.Base;
    this.rng = makeRng(opts.seed ?? 20261129);
    const count = opts.playerCount ?? 1;
    for (let i = 0; i < count; i++) this.addPlayer(i);
  }

  private addPlayer(index: number): void {
    const [x, z] = PLAYER_SPAWNS[index];
    this.players.push({
      id: index + 1,
      x,
      z,
      dir: 0,
      shield: SHIELD_SPAWN,
      lives: PLAYER_LIVES,
      fire: 0,
      score: 0,
      active: true,
      respawnIn: 0,
      fireCooldown: 0
    });
    this.emit({ t: "spawn", x, z });
  }

  private emit(e: SimEvent): void {
    if (this.events.length < 256) this.events.push(e);
  }

  /* ---------------- terrain queries ---------------- */

  cellAt(cx: number, cz: number): number {
    if (cx < 0 || cx >= GRID || cz < 0 || cz >= GRID) return Cell.Steel; // border blocks
    return this.grid[cz * GRID + cx];
  }

  /** All living tanks (players + enemies). */
  private allTanks(): TankBase[] {
    const out: TankBase[] = [];
    for (const p of this.players) if (p.active) out.push(p);
    for (const e of this.enemies) out.push(e);
    return out;
  }

  private world() {
    return { grid: this.grid, tanks: this.allTanks() };
  }

  /**
   * Move `tank` along `dir` by `dist`, clamped against terrain and other
   * tanks. Returns the distance actually moved. Logic lives in ./movement so
   * the client-side predictor replays the exact same rules.
   */
  moveTank(tank: TankBase, dir: Dir, dist: number): number {
    return moveTankPure(this.world(), tank, dir, dist);
  }

  /** How far the tank could move along `dir`, measured without side effects (AI probe). */
  probeMove(tank: TankBase, dir: Dir, dist: number): number {
    const ox = tank.x;
    const oz = tank.z;
    const moved = this.moveTank(tank, dir, dist);
    tank.x = ox;
    tank.z = oz;
    return moved;
  }

  private snapForTurn(tank: TankBase, newDir: Dir): void {
    snapForTurnPure(this.world(), tank, newDir);
  }

  /* ---------------- firing ---------------- */

  private liveBulletsFor(owner: number): number {
    let n = 0;
    for (const b of this.bullets) if (!b.dead && b.owner === owner) n++;
    return n;
  }

  private tryFire(tank: TankBase, opts: { enemy: boolean; fireLevel: number; fastKind: boolean }): boolean {
    const maxBullets = opts.fireLevel >= 2 ? 2 : 1;
    if (this.liveBulletsFor(tank.id) >= maxBullets) return false;
    const [dx, dz] = DIR_VEC[tank.dir];
    const fast = opts.enemy ? opts.fastKind : opts.fireLevel >= 1;
    this.bullets.push({
      id: this.nextId++,
      owner: tank.id,
      enemy: opts.enemy,
      power: opts.enemy ? 0 : opts.fireLevel,
      x: tank.x + dx * (TANK_HALF + 0.1),
      z: tank.z + dz * (TANK_HALF + 0.1),
      dir: tank.dir,
      speed: fast ? SPEED.bulletFast : SPEED.bullet,
      dead: false
    });
    this.emit({ t: "shoot", x: tank.x, z: tank.z, enemy: opts.enemy });
    return true;
  }

  /* ---------------- bullets ---------------- */

  private stepBullets(): void {
    for (const b of this.bullets) {
      if (b.dead) continue;
      const [dx, dz] = DIR_VEC[b.dir];
      const total = b.speed * DT;
      const substeps = Math.max(1, Math.ceil(total / 0.4));
      for (let s = 0; s < substeps && !b.dead; s++) {
        b.x += (dx * total) / substeps;
        b.z += (dz * total) / substeps;
        this.bulletCells(b);
        if (!b.dead) this.bulletHitsTank(b);
      }
    }
    // bullet-vs-bullet cancel: player bullets cancel enemy bullets (and each other)
    for (let i = 0; i < this.bullets.length; i++) {
      const a = this.bullets[i];
      if (a.dead || a.enemy) continue;
      for (let j = i + 1; j < this.bullets.length; j++) {
        const c = this.bullets[j];
        if (c.dead) continue;
        if (Math.abs(a.x - c.x) < 0.35 && Math.abs(a.z - c.z) < 0.35) {
          a.dead = true;
          c.dead = true;
          this.emit({ t: "cancel", x: a.x, z: a.z });
          break;
        }
      }
    }
    this.bullets = this.bullets.filter((b) => !b.dead);
  }

  private bulletCells(b: BulletInternal): void {
    if (
      b.x - BULLET_HALF < EPS ||
      b.x + BULLET_HALF > GRID - EPS ||
      b.z - BULLET_HALF < EPS ||
      b.z + BULLET_HALF > GRID - EPS
    ) {
      b.dead = true;
      this.emit({ t: "hit", x: b.x, z: b.z, material: "border" });
      return;
    }
    // Destroy a 2-wide swath perpendicular to travel (classic behaviour),
    // evaluating each overlapped cell independently so mixed edges behave.
    const vertical = b.dir === 0 || b.dir === 2;
    const hitCx = Math.floor(b.x);
    const hitCz = Math.floor(b.z);
    const lateral = vertical ? b.x : b.z;
    const off = lateral - Math.floor(lateral) > 0.5 ? 1 : -1;
    const swath: [number, number][] = vertical
      ? [
          [hitCx, hitCz],
          [hitCx + off, hitCz]
        ]
      : [
          [hitCx, hitCz],
          [hitCx, hitCz + off]
        ];

    let consumed = false;
    for (const [cx, cz] of swath) {
      const c = this.cellAt(cx, cz);
      if (c === Cell.Base) {
        b.dead = true;
        this.destroyBase();
        return;
      }
      if (c === Cell.Brick) {
        this.grid[cz * GRID + cx] = Cell.Empty;
        consumed = true;
      } else if (c === Cell.Steel && b.power >= 3) {
        this.grid[cz * GRID + cx] = Cell.Empty;
        consumed = true;
      } else if (c === Cell.Steel) {
        consumed = true; // clang, no destruction
      }
    }
    if (consumed) {
      b.dead = true;
      const first = this.cellAt(swath[0][0], swath[0][1]);
      this.emit({
        t: "hit",
        x: b.x,
        z: b.z,
        material: first === Cell.Steel ? "steel" : "brick"
      });
    }
  }

  private destroyBase(): void {
    if (!this.baseAlive) return;
    this.baseAlive = false;
    for (const [cx, cz] of BASE_CELLS) this.grid[cz * GRID + cx] = Cell.Empty;
    this.emit({ t: "baseDown" });
    this.emit({ t: "boom", x: 13, z: 25, big: true });
    this.endGame(false);
  }

  private bulletHitsTank(b: BulletInternal): void {
    if (b.enemy) {
      for (const p of this.players) {
        if (!p.active) continue;
        if (
          Math.abs(b.x - p.x) < TANK_HALF + BULLET_HALF - EPS &&
          Math.abs(b.z - p.z) < TANK_HALF + BULLET_HALF - EPS
        ) {
          b.dead = true;
          if (p.shield > 0) {
            this.emit({ t: "hit", x: b.x, z: b.z, material: "shield" });
          } else {
            this.killPlayer(p);
          }
          return;
        }
      }
    } else {
      // Player bullets never interact with players (no friendly fire, v1).
      for (const e of this.enemies) {
        if (
          Math.abs(b.x - e.x) < TANK_HALF + BULLET_HALF - EPS &&
          Math.abs(b.z - e.z) < TANK_HALF + BULLET_HALF - EPS
        ) {
          b.dead = true;
          if (e.shield > 0) {
            this.emit({ t: "hit", x: b.x, z: b.z, material: "shield" });
      } else {
        this.killEnemy(e, true, b.owner);
      }
          return;
        }
      }
    }
  }

  /* ---------------- deaths ---------------- */

  private killPlayer(p: PlayerInternal): void {
    this.emit({ t: "boom", x: p.x, z: p.z, big: true });
    p.lives -= 1;
    p.fire = Math.max(0, p.fire - 1);
    p.active = false;
    p.respawnIn = PLAYER_RESPAWN;
    if (this.players.every((q) => !q.active && q.lives <= 0)) this.endGame(false);
  }

  private killEnemy(e: EnemyInternal, scored: boolean, owner = 1): void {
    this.emit({ t: "boom", x: e.x, z: e.z, big: false });
    if (scored) {
      const scorer = this.players.find((p) => p.id === owner) ?? this.players[0];
      scorer.score += e.carrier ? ENEMY_POINTS.carrier : ENEMY_POINTS[e.kind];
    }
    if (e.carrier) this.dropPowerup();
    this.enemies = this.enemies.filter((x) => x !== e);
    this.checkWin();
  }

  private endGame(win: boolean): void {
    if (this.status !== "running") return;
    this.status = win ? "won" : "lost";
    this.emit({ t: "gameover", win });
  }

  private checkWin(): void {
    if (this.status === "running" && this.queue.length === 0 && this.enemies.length === 0) {
      this.endGame(true);
    }
  }

  /* ---------------- spawning ---------------- */

  private spawnEnemies(): void {
    this.spawnTimer += DT;
    while (this.spawnTimer >= ENEMY_SPAWN_GAP) {
      this.spawnTimer -= ENEMY_SPAWN_GAP;
      if (this.enemies.length >= ENEMY_CAP || this.queue.length === 0) continue;
      for (let attempt = 0; attempt < 3; attempt++) {
        const [x, z] = ENEMY_SPAWNS[this.spawnPoint % ENEMY_SPAWNS.length];
        this.spawnPoint++;
        const occupied = (t: { x: number; z: number }) =>
          Math.abs(t.x - x) < 2 * TANK_HALF && Math.abs(t.z - z) < 2 * TANK_HALF;
        const clear =
          !this.enemies.some(occupied) && !this.players.some((p) => p.active && occupied(p));
        if (!clear) continue;
        this.spawnedCount += 1;
        const kind = this.queue.shift()!;
        this.enemies.push({
          id: 100 + this.spawnedCount,
          x,
          z,
          dir: 2,
          shield: ENEMY_SHIELD,
          kind,
          carrier: CARRIER_SPAWNS.includes(this.spawnedCount),
          aiTimer: this.rng() * 0.5,
          fireTimer: 0.6 + this.rng(),
          blockedFor: 0
        });
        this.emit({ t: "spawn", x, z });
        break;
      }
    }
  }

  /* ---------------- power-ups ---------------- */

  dropPowerup(): void {
    for (let attempt = 0; attempt < 24; attempt++) {
      const cx = 1 + Math.floor(this.rng() * (GRID - 2));
      const cz = 1 + Math.floor(this.rng() * (GRID - 3));
      if (this.cellAt(cx, cz) !== Cell.Empty) continue;
      const blockedByTank = this.allTanks().some(
        (t) => Math.abs(t.x - (cx + 0.5)) < TANK_HALF + 0.5 && Math.abs(t.z - (cz + 0.5)) < TANK_HALF + 0.5
      );
      if (blockedByTank) continue;
      this.powerup = {
        type: POWERUP_TYPES[Math.floor(this.rng() * POWERUP_TYPES.length)],
        cx,
        cz
      };
      return;
    }
  }

  private applyPowerup(p: PlayerInternal): void {
    const type = this.powerup!.type;
    this.powerup = null;
    switch (type) {
      case "star":
        p.fire = Math.min(3, p.fire + 1);
        break;
      case "grenade":
        for (const e of [...this.enemies]) this.killEnemy(e, false);
        break;
      case "helmet":
        p.shield = Math.max(p.shield, HELMET_TIME);
        break;
      case "shovel": {
        this.shovelTimer = SHOVEL_TIME;
        for (const [cx, cz] of fortCellList()) {
          if (this.grid[cz * GRID + cx] === Cell.Brick) {
            this.grid[cz * GRID + cx] = Cell.Steel;
            this.shovelConverted.add(cz * GRID + cx);
          }
        }
        break;
      }
      case "tank":
        p.lives += 1;
        break;
      case "clock":
        this.freezeTimer = CLOCK_TIME;
        break;
    }
    p.score += POWERUP_PICKUP_PTS;
    this.emit({ t: "pickup", type, player: p.id });
  }

  private checkPickups(): void {
    if (!this.powerup) return;
    const { cx, cz } = this.powerup;
    for (const p of this.players) {
      if (!p.active) continue;
      if (Math.abs(p.x - (cx + 0.5)) < TANK_HALF + 0.5 && Math.abs(p.z - (cz + 0.5)) < TANK_HALF + 0.5) {
        this.applyPowerup(p);
        return;
      }
    }
  }

  /* ---------------- main step ---------------- */

  step(inputs: Record<number, StepInput>): void {
    if (this.status !== "running") return;
    this.tick += 1;

    if (this.freezeTimer > 0) this.freezeTimer = Math.max(0, this.freezeTimer - DT);
    if (this.shovelTimer > 0) {
      this.shovelTimer = Math.max(0, this.shovelTimer - DT);
      if (this.shovelTimer === 0) {
        for (const idx of this.shovelConverted) {
          if (this.grid[idx] === Cell.Steel) this.grid[idx] = Cell.Brick;
        }
        this.shovelConverted.clear();
      }
    }

    for (const p of this.players) {
      if (p.shield > 0) p.shield = Math.max(0, p.shield - DT);
      p.fireCooldown = Math.max(0, p.fireCooldown - DT);
      if (!p.active) {
        if (p.lives > 0) {
          p.respawnIn -= DT;
          if (p.respawnIn <= 0) {
            const [sx, sz] = PLAYER_SPAWNS[p.id - 1];
            p.x = sx;
            p.z = sz;
            p.dir = 0;
            p.shield = SHIELD_SPAWN;
            p.active = true;
            this.emit({ t: "spawn", x: sx, z: sz });
          }
        }
        continue;
      }
      const input = inputs[p.id];
      if (input && input.dir >= 0) {
        const axisChanged = (input.dir % 2) !== (p.dir % 2);
        if (axisChanged) this.snapForTurn(p, input.dir as Dir);
        p.dir = input.dir as Dir;
        this.moveTank(p, p.dir, SPEED.player * DT);
      }
      if (input && input.fire && p.fireCooldown === 0) {
        if (this.tryFire(p, { enemy: false, fireLevel: p.fire, fastKind: false })) {
          p.fireCooldown = FIRE_COOLDOWN;
        }
      }
    }

    if (this.freezeTimer === 0) {
      for (const e of this.enemies) {
        if (e.shield > 0) e.shield = Math.max(0, e.shield - DT);
        e.aiTimer -= DT;
        const drive = driveEnemy(this, e);
        if (drive.dir >= 0 && drive.dir !== e.dir) {
          const axisChanged = (drive.dir % 2) !== (e.dir % 2);
          if (axisChanged) this.snapForTurn(e, drive.dir as Dir);
          e.dir = drive.dir as Dir;
        }
        const moved = this.moveTank(e, e.dir, (e.kind === "fast" ? SPEED.fast : SPEED.basic) * DT);
        e.blockedFor = moved < 0.01 ? e.blockedFor + DT : 0;
        e.fireTimer = Math.max(0, e.fireTimer - DT);
        if (drive.fire && e.fireTimer === 0) {
          if (this.tryFire(e, { enemy: true, fireLevel: 0, fastKind: e.kind === "fast" })) {
            e.fireTimer = 0.7 + this.rng() * 1.3;
          }
        }
      }
    }

    this.stepBullets();
    this.spawnEnemies();
    this.checkPickups();
  }

  enemiesLeft(): number {
    return this.queue.length + this.enemies.length;
  }

  snapshot(): Snapshot {
    return {
      tick: this.tick,
      status: this.status,
      terrain: terrainRows(this.grid),
      baseAlive: this.baseAlive,
      enemiesLeft: this.enemiesLeft(),
      players: this.players.map((p) => ({
        id: p.id,
        active: p.active,
        x: p.x,
        z: p.z,
        dir: p.dir,
        shield: p.shield,
        lives: p.lives,
        fire: p.fire,
        score: p.score
      })),
      enemies: this.enemies.map((e) => ({
        id: e.id,
        kind: e.kind,
        x: e.x,
        z: e.z,
        dir: e.dir,
        carrier: e.carrier,
        shield: e.shield
      })),
      bullets: this.bullets.map((b) => ({ id: b.id, owner: b.owner, enemy: b.enemy, x: b.x, z: b.z, dir: b.dir })),
      powerup: this.powerup ? { ...this.powerup } : null,
      events: this.events.splice(0, this.events.length),
      lastInputSeq: {}
    };
  }
}
