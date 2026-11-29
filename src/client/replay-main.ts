import { Stage, type TankView, type BulletView, type WorldView } from "./stage";
import { Hud } from "./hud";
import { Sfx } from "./sfx";
import { handleEvents } from "./events";
import type { Snapshot } from "../shared/types";

/** A demo snapshot log — identical to a live Snapshot, except terrain is only
 * embedded when it changed since the previous frame. */
type DemoSnap = Omit<Snapshot, "terrain"> & { terrain: string[] | null };

interface DemoFile {
  version: 1;
  fps: number;
  seed: number;
  result: "won" | "lost";
  snapshots: DemoSnap[];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

const stage = new Stage(document.getElementById("app")!);
const hud = new Hud();
const sfx = new Sfx();
const speedChip = document.getElementById("speed-chip")!;
const modeLine = document.getElementById("mode-line")!;

let demo: DemoFile | null = null;
let terrain: string[] = [];
let t = 0; // replay time in seconds
let playing = true;
let speed = 1;
let firedIdx = -1; // highest snapshot index whose events have fired
let finished = false;

function duration(): number {
  return demo ? demo.snapshots.length / demo.fps : 0;
}

function progress(): number {
  return duration() > 0 ? t / duration() : 0;
}

function tankView(entry: DemoSnap["players"][number] | DemoSnap["enemies"][number], isPlayer: boolean): TankView {
  if (isPlayer) {
    const p = entry as DemoSnap["players"][number];
    return { id: p.id, kind: "player", carrier: false, active: p.active, x: p.x, z: p.z, dir: p.dir, shield: p.shield };
  }
  const e = entry as DemoSnap["enemies"][number];
  return { id: e.id, kind: e.kind, carrier: e.carrier, active: true, x: e.x, z: e.z, dir: e.dir, shield: e.shield };
}

function sampleView(): { view: WorldView; snap: DemoSnap } | null {
  if (!demo) return null;
  const fps = demo.fps;
  const maxIdx = demo.snapshots.length - 1;
  const i0 = Math.min(maxIdx, Math.max(0, Math.floor(t * fps)));
  const i1 = Math.min(maxIdx, i0 + 1);
  const s0 = demo.snapshots[i0];
  const s1 = demo.snapshots[i1];
  const alpha = Math.min(1, Math.max(0, t * fps - i0));

  const tanks: TankView[] = [];
  for (const p of s1.players) {
    const prev = s0.players.find((q) => q.id === p.id);
    tanks.push({
      ...tankView(p, true),
      x: prev ? lerp(prev.x, p.x, alpha) : p.x,
      z: prev ? lerp(prev.z, p.z, alpha) : p.z
    });
  }
  for (const e of s1.enemies) {
    const prev = s0.enemies.find((q) => q.id === e.id);
    tanks.push({
      ...tankView(e, false),
      x: prev ? lerp(prev.x, e.x, alpha) : e.x,
      z: prev ? lerp(prev.z, e.z, alpha) : e.z
    });
  }
  const bullets: BulletView[] = s1.bullets.map((b) => {
    const prev = s0.bullets.find((y) => y.id === b.id);
    return { id: b.id, x: prev ? lerp(prev.x, b.x, alpha) : b.x, z: prev ? lerp(prev.z, b.z, alpha) : b.z, dir: b.dir };
  });
  return { view: { tanks, bullets, powerup: s1.powerup }, snap: s0 };
}

async function boot(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const url = params.get("demo") ?? "demo.json";
  const res = await fetch(url);
  if (!res.ok) throw new Error(`demo not found: ${url}`);
  demo = (await res.json()) as DemoFile;
  modeLine.textContent = `2P BOT CO-OP · SEED ${demo.seed} · ${demo.result.toUpperCase()}`;
  if (params.has("speed")) speed = Math.max(0.5, Math.min(4, Number(params.get("speed")) || 1));
  speedChip.textContent = `${speed}×`;
  sfx.unlock();
  (window as any).__replay = {
    get ready() {
      return true;
    },
    get done() {
      return finished;
    },
    get progress() {
      return progress();
    },
    get duration() {
      return duration();
    },
    /** Deterministic stepped capture: seek to a time, pause playback. Events
     * from the previous ~0.4 s fire (fresh booms show bursts); each index
     * fires at most once per forward pass. */
    seek(seconds: number): void {
      if (!demo) return;
      playing = false;
      finished = false;
      t = Math.min(duration(), Math.max(0, seconds));
      const idx = Math.min(demo.snapshots.length - 1, Math.floor(t * demo.fps));
      let from = Math.max(0, idx - 6);
      if (idx >= firedIdx) from = Math.max(from, firedIdx + 1);
      for (let i = from; i <= idx; i++) {
        const s = demo.snapshots[i];
        terrain = s.terrain ?? terrain;
        hud.update(s as Snapshot);
        handleEvents(s.events, sfx, stage, { skipPlayerShoot: false });
      }
      firedIdx = Math.max(firedIdx, idx);
    }
  };
}

function togglePause(): void {
  if (finished) return;
  playing = !playing;
  if (playing) hud.hideOverlay();
  else {
    hud.waiting("REPLAY", "paused");
    (document.getElementById("overlay-line-2") as HTMLElement).textContent = "PAUSED — CLICK TO RESUME";
  }
}

document.getElementById("overlay")!.addEventListener("click", () => {
  if (finished) {
    t = 0;
    firedIdx = -1;
    finished = false;
    playing = true;
    hud.hideOverlay();
  } else {
    togglePause();
  }
});
window.addEventListener("keydown", (ev) => {
  sfx.unlock();
  if (ev.code === "Space") {
    ev.preventDefault();
    togglePause();
  } else if (ev.code === "Digit1" || ev.code === "Digit2") {
    speed = ev.code === "Digit1" ? 1 : 2;
    speedChip.textContent = `${speed}×`;
  } else if (ev.code === "KeyR") {
    t = 0;
    firedIdx = -1;
    finished = false;
    playing = true;
    hud.hideOverlay();
  } else if (ev.code === "KeyM") {
    document.getElementById("mute")!.textContent = sfx.toggleMute() ? "🔇" : "🔊";
  }
});
document.getElementById("mute")!.addEventListener("click", (ev) => {
  ev.stopPropagation();
  document.getElementById("mute")!.textContent = sfx.toggleMute() ? "🔇" : "🔊";
});

let lastFrame = performance.now();
function frame(now: number): void {
  // Software renderers (headless capture) can drop far below 60 fps; the
  // replay timeline follows wall clock so playback stays in sync regardless.
  const wall = Math.min(0.5, (now - lastFrame) / 1000);
  const dt = Math.min(0.1, wall);
  lastFrame = now;
  if (demo) {
    if (playing && !finished) t = Math.min(duration(), t + wall * speed);
    const i0 = Math.min(demo.snapshots.length - 1, Math.floor(t * demo.fps));
    if (i0 > firedIdx) {
      const s = demo.snapshots[i0];
      terrain = s.terrain ?? terrain;
      hud.update(s as Snapshot);
      handleEvents(s.events, sfx, stage, { skipPlayerShoot: false });
      firedIdx = i0;
    }
    const sampled = sampleView();
    if (sampled) stage.syncWorld(sampled.view, sampled.snap.baseAlive);
    stage.syncTerrain(terrain);
    if (!finished && t >= duration() - 1e-6) {
      finished = true;
      const p = demo.snapshots[demo.snapshots.length - 1];
      hud.gameover(demo.result === "won", p.players.reduce((m, q) => Math.max(m, q.score), 0));
      (document.getElementById("overlay-line-2") as HTMLElement).textContent =
        "CLICK TO REPLAY";
    }
  }
  stage.render(dt);
  requestAnimationFrame(frame);
}

void boot().catch((err) => {
  hud.waiting("REPLAY UNAVAILABLE", String(err.message ?? err));
});
requestAnimationFrame(frame);
