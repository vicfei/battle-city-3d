export type Dir = 0 | 1 | 2 | 3; // up, right, down, left
export const DIR_VEC: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0]
];

export type EnemyKind = "basic" | "fast";
export type PowerupType = "star" | "grenade" | "helmet" | "shovel" | "tank" | "clock";
export const POWERUP_TYPES: PowerupType[] = ["star", "grenade", "helmet", "shovel", "tank", "clock"];

/** Direction -1 means "no key held" (tank keeps facing its last direction). */
export interface PlayerInput {
  dir: Dir | -1;
  fire: boolean;
}

export interface PlayerState {
  id: number;
  active: boolean;
  x: number;
  z: number;
  dir: Dir;
  shield: number;
  lives: number;
  fire: number; // fire level 0–3
  score: number;
}

export interface EnemyState {
  id: number;
  kind: EnemyKind;
  x: number;
  z: number;
  dir: Dir;
  carrier: boolean;
  shield: number;
}

export interface BulletState {
  id: number;
  owner: number;
  enemy: boolean;
  x: number;
  z: number;
  dir: Dir;
}

export interface PowerupState {
  type: PowerupType;
  cx: number;
  cz: number;
}

export type SimEvent =
  | { t: "shoot"; x: number; z: number; enemy: boolean }
  | { t: "hit"; x: number; z: number; material: "brick" | "steel" | "border" | "shield" }
  | { t: "cancel"; x: number; z: number }
  | { t: "boom"; x: number; z: number; big: boolean }
  | { t: "pickup"; type: PowerupType; player: number }
  | { t: "spawn"; x: number; z: number }
  | { t: "baseDown" }
  | { t: "gameover"; win: boolean };

export interface Snapshot {
  tick: number;
  status: "countdown" | "running" | "won" | "lost";
  terrain: string[]; // current grid rows, '.' empty / 'B' brick / 'S' steel
  baseAlive: boolean;
  enemiesLeft: number; // spawn queue + field
  players: PlayerState[];
  enemies: EnemyState[];
  bullets: BulletState[];
  powerup: PowerupState | null;
  events: SimEvent[]; // since the previous snapshot
  lastInputSeq: Record<number, number>;
}
