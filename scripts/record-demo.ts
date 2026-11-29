/**
 * Records a full 2-bot co-op game for the README demo.
 * Runs the shared Engine headlessly with both players driven by the bot
 * driver, tries a range of seeds, keeps the most entertaining winning game,
 * and writes a terrain-deduplicated snapshot log to src/client/public/demo.json.
 *
 * Usage: npm run build && node dist/record-demo.cjs  (or npx esbuild …)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DT, SNAPSHOT_EVERY, TICK_HZ } from "../src/shared/constants";
import { Engine, type StepInput } from "../src/shared/sim/engine";
import { drivePlayer } from "../src/shared/sim/bot";
import type { Snapshot } from "../src/shared/types";

const SEEDS = Number(process.env.SEEDS ?? 60);
const MAX_SECONDS = 180;

interface RunResult {
  seed: number;
  won: boolean;
  ticks: number;
  snapshots: Snapshot[];
  score: number;
  pickups: number;
  kills: number;
  bothAlive: boolean;
  baseAlive: boolean;
}

function runSeed(seed: number): RunResult {
  const engine = new Engine({ seed, playerCount: 2 });
  const snapshots: Snapshot[] = [];
  let pickups = 0;
  let kills = 0;
  const maxTicks = MAX_SECONDS * TICK_HZ;
  for (let tick = 0; tick < maxTicks && engine.status === "running"; tick++) {
    const inputs: Record<number, StepInput> = {
      1: drivePlayer(engine, engine.players[0]),
      2: drivePlayer(engine, engine.players[1])
    };
    engine.step(inputs);
    if (tick % SNAPSHOT_EVERY === 0) {
      const snap = engine.snapshot();
      snapshots.push(snap);
      pickups += snap.events.filter((e) => e.t === "pickup").length;
      kills += snap.events.filter((e) => e.t === "boom" && !e.big).length;
    }
  }
  const final = engine.snapshot();
  snapshots.push(final);
  const won = engine.status === "won";
  const bothAlive = engine.players.every((p) => p.lives >= 2);
  // "most entertaining": a win, fast, with action and both bots surviving
  const score =
    (won ? 100000 : 0) +
    (engine.baseAlive ? 20000 : 0) +
    (bothAlive ? 10000 : 0) +
    kills * 120 +
    pickups * 900 -
    snapshots.length * 8;
  return { seed, won, ticks: engine.tick, snapshots, score, pickups, kills, bothAlive, baseAlive: engine.baseAlive };
}

let best: RunResult | null = null;
let wins = 0;
for (let seed = 1; seed <= SEEDS; seed++) {
  const r = runSeed(seed);
  if (r.won) wins += 1;
  if (!best || r.score > best.score) best = r;
}
const b = best!;
console.log(
  `tried ${SEEDS} seeds → ${wins} wins; picked seed ${b.seed}: ` +
    `${b.won ? "WON" : "LOST"} in ${(b.ticks / TICK_HZ).toFixed(1)}s, ${b.kills} booms, ${b.pickups} pickups, ` +
    `baseAlive=${b.baseAlive}, bothAlive=${b.bothAlive}, ${b.snapshots.length} snapshots`
);

// terrain dedup: embed only when it changed since the previous frame
let prev = "";
const frames = b.snapshots.map((s) => {
  const key = s.terrain.join("");
  const terrain = key === prev ? null : s.terrain;
  prev = key;
  return { ...s, terrain };
});

const demo = {
  version: 1 as const,
  fps: TICK_HZ / SNAPSHOT_EVERY,
  seed: b.seed,
  result: b.won ? ("won" as const) : ("lost" as const),
  snapshots: frames
};

const outPath = join(process.cwd(), "src", "client", "public", "demo.json");
mkdirSync(join(process.cwd(), "src", "client", "public"), { recursive: true });
writeFileSync(outPath, JSON.stringify(demo));
console.log(`wrote ${outPath} (${(JSON.stringify(demo).length / 1024 / 1024).toFixed(2)} MB)`);
