// Tuning numbers of record (docs/DESIGN.md §5). Speeds are in half-cells per
// second: the grid is 26×26 half-cells, a full cell = 2 half-cells.
export const GRID = 26;
export const TICK_HZ = 30;
export const DT = 1 / TICK_HZ;
export const SNAPSHOT_EVERY = 2; // ticks between snapshots → 15 Hz

export const SPEED = {
  player: 6,
  basic: 4.4,
  fast: 8,
  bullet: 16,
  bulletFast: 22
};

export const TANK_HALF = 1; // tanks occupy 2×2 half-cells
export const BULLET_HALF = 0.15;
export const FIRE_COOLDOWN = 0.2; // seconds between spawned bullets per tank

export const PLAYER_LIVES = 3;
export const SHIELD_SPAWN = 3; // seconds of invulnerability on spawn/respawn
export const PLAYER_RESPAWN = 1.0;

export const ENEMY_CAP = 4; // max enemies on the field
export const ENEMY_SPAWN_GAP = 0.8; // seconds between spawn attempts
export const ENEMY_SHIELD = 3;
export const CARRIER_SPAWNS = [4, 11, 18]; // 1-based spawn numbers that flash and drop power-ups
export const ENEMY_POINTS = { basic: 100, fast: 200, carrier: 500 } as const;

export const POWERUP_PICKUP_PTS = 500;
export const HELMET_TIME = 10;
export const SHOVEL_TIME = 15;
export const CLOCK_TIME = 10;
