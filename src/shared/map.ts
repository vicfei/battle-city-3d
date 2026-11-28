import { GRID } from "./constants";

export const Cell = { Empty: 0, Brick: 1, Steel: 2, Base: 3 } as const;
export type Cell = (typeof Cell)[keyof typeof Cell];

/**
 * Stage 1 layout, transcribed in the spirit of the original: symmetric brick
 * columns, a tall centre column, a pair of steel blocks, flanking brick rows,
 * and the brick fortification around the base at bottom-centre. One character
 * per half-cell: '.' empty, 'B' brick, 'S' steel.
 */
export const STAGE1: string[] = [
  "............BB............",
  "............BB............",
  "....BB......BB......BB....",
  "....BB......BB......BB....",
  "....BB..BB..BB..BB..BB....",
  "....BB..BB..BB..BB..BB....",
  "....BB......BB......BB....",
  "....BB......BB......BB....",
  "....BB......BB......BB....",
  "....BB......BB......BB....",
  "..........................",
  "..........................",
  "........SS......SS........",
  "........SS......SS........",
  "..........................",
  "..........................",
  "..BBBBBB..........BBBBBB..",
  "..BBBBBB..........BBBBBB..",
  "..........................",
  "..........................",
  "..........................",
  "..........................",
  "..........................",
  "...........BBBB...........",
  "...........B..B...........",
  "...........B..B..........."
];

/** Parse terrain rows ('.' empty, 'B' brick, 'S' steel) into a grid buffer. */
export function parseTerrainRows(rows: string[]): Uint8Array {
  const grid = new Uint8Array(GRID * GRID);
  rows.forEach((row, z) => {
    for (let x = 0; x < GRID; x++) {
      const ch = row[x] ?? ".";
      grid[z * GRID + x] = ch === "B" ? Cell.Brick : ch === "S" ? Cell.Steel : Cell.Empty;
    }
  });
  return grid;
}

export function parseStage(rows: string[]): Uint8Array {
  return parseTerrainRows(rows);
}

export const BASE_CELLS: readonly (readonly [number, number])[] = [
  [12, 24],
  [13, 24],
  [12, 25],
  [13, 25]
];

/** The brick ring protecting the base (top row + two side columns). */
export function fortCellList(): [number, number][] {
  const cells: [number, number][] = [];
  for (let x = 11; x <= 14; x++) cells.push([x, 23]);
  for (const x of [11, 14]) {
    cells.push([x, 24], [x, 25]);
  }
  return cells;
}

export function terrainRows(grid: Uint8Array): string[] {
  const rows: string[] = [];
  for (let z = 0; z < GRID; z++) {
    let row = "";
    for (let x = 0; x < GRID; x++) {
      const c = grid[z * GRID + x];
      row += c === Cell.Brick ? "B" : c === Cell.Steel ? "S" : ".";
    }
    rows.push(row);
  }
  return rows;
}

// Tank spawn centres in half-cell coordinates (a tank spans 2×2).
export const PLAYER_SPAWNS: readonly (readonly [number, number])[] = [
  [9, 25], // P1, left of the base fort
  [17, 25] // P2, right of the base fort
];

export const ENEMY_SPAWNS: readonly (readonly [number, number])[] = [
  [1, 1], // top-left
  [13, 1], // top-centre
  [25, 1] // top-right
];
