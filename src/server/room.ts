import type { WebSocket } from "ws";
import { DT, SNAPSHOT_EVERY } from "../shared/constants";
import { Engine, type StepInput } from "../shared/sim/engine";
import type { Dir } from "../shared/types";

/**
 * A room drives one authoritative Engine and streams snapshots to its single
 * player (v1). Co-op rooms and the bot slot arrive with M2 (#10–#12).
 */
export class Room {
  private engine: Engine | null = null;
  private loopTimer: ReturnType<typeof setInterval> | null = null;
  private countdownTimer: ReturnType<typeof setInterval> | null = null;
  private input: StepInput = { dir: -1, fire: false };
  private lastSeq = 0;
  private ticks = 0;
  private overSent = false;

  constructor(private ws: WebSocket, readonly code: string) {}

  start(): void {
    this.stopTimers();
    this.engine = new Engine({ seed: (Date.now() & 0xffffffff) >>> 0, playerCount: 1 });
    this.input = { dir: -1, fire: false };
    this.lastSeq = 0;
    this.ticks = 0;
    this.overSent = false;
    this.sendSnapshot(); // battlefield + idle players during the countdown
    let n = 3;
    this.send({ type: "countdown", n });
    this.countdownTimer = setInterval(() => {
      n -= 1;
      if (n > 0) {
        this.send({ type: "countdown", n });
      } else {
        if (this.countdownTimer) clearInterval(this.countdownTimer);
        this.countdownTimer = null;
        this.send({ type: "countdown", n: 0 }); // "GO" — lets the client drop the overlay
        this.beginLoop();
      }
    }, 1000);
  }

  private beginLoop(): void {
    this.loopTimer = setInterval(() => {
      const e = this.engine;
      if (!e) return;
      e.step({ 1: { dir: this.input.dir as Dir | -1, fire: this.input.fire, seq: this.lastSeq } });
      this.ticks += 1;
      if (this.ticks % SNAPSHOT_EVERY === 0) this.sendSnapshot();
      if (e.status !== "running" && !this.overSent) {
        this.overSent = true;
        this.sendSnapshot();
        this.send({ type: "game_over", win: e.status === "won", score: e.players[0].score });
        if (this.loopTimer) clearInterval(this.loopTimer);
        this.loopTimer = null;
      }
    }, DT * 1000);
  }

  setInput(dir: number, fire: boolean, seq: number): void {
    this.input = { dir: dir as Dir | -1, fire };
    this.lastSeq = seq;
  }

  private sendSnapshot(): void {
    if (!this.engine) return;
    const snap = this.engine.snapshot();
    snap.lastInputSeq[1] = this.lastSeq;
    this.send({ type: "snapshot", ...snap });
  }

  send(msg: unknown): void {
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  private stopTimers(): void {
    if (this.loopTimer) clearInterval(this.loopTimer);
    if (this.countdownTimer) clearInterval(this.countdownTimer);
    this.loopTimer = this.countdownTimer = null;
  }

  dispose(): void {
    this.stopTimers();
    this.engine = null;
  }
}
