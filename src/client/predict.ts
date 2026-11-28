import { DT, SPEED } from "../shared/constants";
import { parseTerrainRows } from "../shared/map";
import { moveTank, snapForTurn, type MoveTank, type MoveWorld } from "../shared/sim/movement";
import type { Dir } from "../shared/types";

interface PredState extends MoveTank {
  // id stays -1: the predicted local tank is not part of any roster
}

/**
 * Client-side prediction for the local player (design §4, M3 pulled forward).
 * The client runs the exact same movement rules as the server (shared
 * ./movement) so local input feels instant; every snapshot reconciles back to
 * the authoritative state and replays inputs the server has not acked yet.
 */
export class Predictor {
  /** Inputs sent but not yet acknowledged (seq > lastInputSeq). */
  pending: { seq: number; dir: number }[] = [];
  private world: MoveWorld | null = null;
  private pred: PredState | null = null;

  get pos(): PredState | null {
    return this.pred ? { ...this.pred } : null;
  }

  reset(): void {
    this.pred = null;
    this.world = null;
    this.pending = [];
  }

  /** Authoritative update from a snapshot: take the server state, replay unacked inputs. */
  onSnapshot(
    player: { active: boolean; x: number; z: number; dir: Dir },
    terrain: string[],
    blockers: MoveTank[],
    lastSeq: number
  ): void {
    this.pending = this.pending.filter((p) => p.seq > lastSeq);
    if (this.pending.length > 60) this.pending.splice(0, this.pending.length - 60);
    if (!player.active) {
      this.pred = null;
      this.world = null;
      return;
    }
    this.world = { grid: parseTerrainRows(terrain), tanks: blockers };
    this.pred = { id: -1, x: player.x, z: player.z, dir: player.dir };
    for (const p of this.pending) this.applyDir(p.dir, DT);
  }

  /** Per-frame local advance of the held direction. */
  frame(dir: number, dt: number): PredState | null {
    if (this.pred && dir >= 0) this.applyDir(dir, dt);
    return this.pred ? { ...this.pred } : null;
  }

  private applyDir(dir: number, dt: number): void {
    if (!this.world || !this.pred || dir < 0) return;
    const d = dir as Dir;
    if (d % 2 !== this.pred.dir % 2) snapForTurn(this.world, this.pred, d);
    this.pred.dir = d;
    moveTank(this.world, this.pred, d, SPEED.player * dt);
  }
}
