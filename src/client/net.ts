import type { Snapshot } from "../shared/types";

export interface NetHandlers {
  onOpen(): void;
  onRoomState(code: string): void;
  onCountdown(n: number): void;
  onSnapshot(snap: Snapshot): void;
  onGameOver(win: boolean, score: number): void;
  onClosed(): void;
}

/** Thin WebSocket wrapper speaking the protocol of docs/DESIGN.md §4. */
export class Net {
  private ws: WebSocket | null = null;
  private seq = 0;

  constructor(private handlers: NetHandlers) {}

  connect(): void {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}`);
    this.ws = ws;
    ws.onopen = () => {
      this.send({ type: "hello", name: "P1" });
      this.handlers.onOpen();
    };
    ws.onmessage = (ev) => {
      let msg: any;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      switch (msg.type) {
        case "room_state":
          this.handlers.onRoomState(msg.code);
          break;
        case "countdown":
          this.handlers.onCountdown(msg.n);
          break;
        case "snapshot":
          this.handlers.onSnapshot(msg as Snapshot);
          break;
        case "game_over":
          this.handlers.onGameOver(!!msg.win, Number(msg.score ?? 0));
          break;
        default:
          break;
      }
    };
    ws.onclose = () => this.handlers.onClosed();
  }

  createRoom(): void {
    this.send({ type: "create_room" });
  }

  startGame(): void {
    this.send({ type: "start_game" });
  }

  restart(): void {
    this.send({ type: "restart" });
  }

  /** Tear down and dial again — used when the link is slow to come up. */
  reconnect(): void {
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.onclose = null;
      try {
        old.close();
      } catch {
        /* already closing */
      }
    }
    this.connect();
  }

  sendInput(dir: number, fire: boolean): number {
    this.seq += 1;
    this.send({ type: "input", seq: this.seq, dir, fire });
    return this.seq;
  }

  private send(msg: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }
}
