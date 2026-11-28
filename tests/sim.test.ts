import { describe, expect, it } from "vitest";
import { Engine } from "../src/shared/sim/engine";
import { Cell } from "../src/shared/map";

const up = { dir: 0 as const, fire: false };
const idle: Record<number, { dir: -1; fire: boolean }> = { 1: { dir: -1, fire: false } };

/** Disable enemy spawning/roster for deterministic terrain-focused tests. */
function noEnemies(e: Engine): void {
  e.queue = [];
  e.enemies = [];
}

function cell(e: Engine, x: number, z: number): number {
  return e.cellAt(x, z);
}

describe("movement & collision (#2)", () => {
  it("drives up from spawn and stops against the steel blocks at rows 12–13", () => {
    const e = new Engine({ seed: 1 });
    noEnemies(e);
    const p = e.players[0];
    for (let i = 0; i < 90; i++) e.step({ 1: up }); // 3 s
    expect(p.x).toBeCloseTo(9, 4);
    expect(p.z).toBeCloseTo(15, 3); // 25 − 10 cells, clamped by steel at cols 8–9 rows 12–13
  });

  it("cannot drive through the side border", () => {
    const e = new Engine({ seed: 1 });
    noEnemies(e);
    const p = e.players[0];
    for (let i = 0; i < 120; i++) e.step({ 1: { dir: 3 as const, fire: false } }); // 4 s left
    expect(p.x).toBeGreaterThanOrEqual(1);
    expect(cell(e, Math.floor(p.x) - 1, 25)).not.toBe(Cell.Brick); // not inside terrain
  });
});

describe("bullets & terrain (#3, #4)", () => {
  it("carves a 2-wide brick swath per hit", () => {
    const e = new Engine({ seed: 1 });
    noEnemies(e);
    const p = e.players[0];
    p.x = 5; // park under the brick column at cols 4–5 (rows 2–9)
    p.z = 11;
    for (let i = 0; i < 60; i++) e.step({ 1: { dir: 0 as const, fire: true } }); // 2 s firing upward
    expect(cell(e, 4, 9)).toBe(Cell.Empty);
    expect(cell(e, 5, 9)).toBe(Cell.Empty);
    expect(cell(e, 4, 4)).toBe(Cell.Empty);
    expect(cell(e, 5, 4)).toBe(Cell.Empty);
    expect(cell(e, 8, 12)).toBe(Cell.Steel); // steel untouched by power-0 bullets
    expect(cell(e, 12, 4)).toBe(Cell.Brick); // centre column untouched
  });

  it("player bullets cancel enemy bullets", () => {
    const e = new Engine({ seed: 1 });
    noEnemies(e);
    e.bullets.push(
      { id: 900, owner: 1, enemy: false, power: 0, x: 6.5, z: 15, dir: 0, speed: 16, dead: false },
      { id: 901, owner: 99, enemy: true, power: 0, x: 6.5, z: 10, dir: 2, speed: 16, dead: false }
    );
    for (let i = 0; i < 8; i++) e.step(idle);
    expect(e.bullets.filter((b) => b.id === 900 || b.id === 901)).toHaveLength(0);
    expect(e.snapshot().events.some((ev) => ev.t === "cancel")).toBe(true);
  });

  it("enemy bullet reaching the base loses the game", () => {
    const e = new Engine({ seed: 1 });
    noEnemies(e);
    e.bullets.push({ id: 910, owner: 99, enemy: true, power: 0, x: 13, z: 24.2, dir: 2, speed: 16, dead: false });
    e.step(idle);
    expect(e.baseAlive).toBe(false);
    expect(e.status).toBe("lost");
  });
});

describe("enemy roster & spawning (#5, #6)", () => {
  it("caps the field at 4 enemies and trickles spawns", () => {
    const e = new Engine({ seed: 7 });
    for (let i = 0; i < 105; i++) e.step(idle); // 3.5 s
    expect(e.enemies.length).toBeLessThanOrEqual(4);
    expect(e.spawnedCount).toBeGreaterThanOrEqual(3);
    expect(e.enemiesLeft()).toBe(20);
    expect(e.enemies.every((en) => en.x >= 0 && en.x <= 26 && en.z >= 0 && en.z <= 26)).toBe(true);
  });
});

describe("power-ups (#7)", () => {
  it("star upgrades fire level and scores the pickup", () => {
    const e = new Engine({ seed: 1 });
    noEnemies(e);
    e.powerup = { type: "star", cx: 8, cz: 22 };
    for (let i = 0; i < 60; i++) e.step({ 1: up });
    const p = e.players[0];
    expect(p.fire).toBe(1);
    expect(p.score).toBe(500);
    expect(e.powerup).toBeNull();
  });

  it("shovel steels the fort, then reverts after 15 s", () => {
    const e = new Engine({ seed: 1 });
    noEnemies(e);
    e.powerup = { type: "shovel", cx: 8, cz: 22 };
    for (let i = 0; i < 60; i++) e.step({ 1: up });
    expect(e.cellAt(12, 23)).toBe(Cell.Steel); // fort top row converted
    expect(e.cellAt(11, 24)).toBe(Cell.Steel); // fort side converted
    for (let i = 0; i < 15 * 30; i++) e.step(idle);
    expect(e.cellAt(12, 23)).toBe(Cell.Brick);
    expect(e.cellAt(11, 24)).toBe(Cell.Brick);
  });

  it("tank power-up grants an extra life", () => {
    const e = new Engine({ seed: 1 });
    noEnemies(e);
    e.powerup = { type: "tank", cx: 8, cz: 22 };
    for (let i = 0; i < 60; i++) e.step({ 1: up });
    expect(e.players[0].lives).toBe(4);
  });

  it("killing the last enemy wins; carriers drop a power-up", () => {
    const e = new Engine({ seed: 1 });
    noEnemies(e);
    e.enemies.push({
      id: 101,
      x: 13,
      z: 12,
      dir: 2,
      shield: 0,
      kind: "basic",
      carrier: true,
      aiTimer: 99,
      fireTimer: 99,
      blockedFor: 0
    });
    e.bullets.push({ id: 920, owner: 1, enemy: false, power: 0, x: 13, z: 14.2, dir: 0, speed: 16, dead: false });
    for (let i = 0; i < 6; i++) e.step(idle);
    expect(e.status).toBe("won");
    expect(e.powerup).not.toBeNull();
    expect(e.players[0].score).toBe(500); // carrier kill
  });
});

describe("determinism", () => {
  it("same seed, same idle outcome", () => {
    const run = () => {
      const e = new Engine({ seed: 42 });
      for (let i = 0; i < 300; i++) e.step(idle);
      return JSON.stringify(e.snapshot().terrain) + e.players[0].lives + e.spawnedCount;
    };
    expect(run()).toBe(run());
  });
});

