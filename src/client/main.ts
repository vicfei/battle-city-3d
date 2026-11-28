import { Stage, type TankView, type BulletView, type WorldView } from "./stage";
import { Net } from "./net";
import { attachInput } from "./input";
import { Hud } from "./hud";
import { Sfx } from "./sfx";
import { Predictor } from "./predict";
import type { SimEvent, Snapshot } from "../shared/types";

const INTERP_DELAY_MS = 120;
const BUFFER_LIMIT = 12;

interface TimedSnap {
  at: number; // local receive time (ms)
  snap: Snapshot;
}

const stage = new Stage(document.getElementById("app")!);
const hud = new Hud();
const sfx = new Sfx();
const predictor = new Predictor();

let latest: Snapshot | null = null;
const buffer: TimedSnap[] = [];
let phase: "idle" | "waiting" | "playing" | "over" = "idle";
let curInput = { dir: -1, fire: false };
let prevFire = false;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function findPair(rt: number): [TimedSnap | null, TimedSnap] {
  if (buffer.length === 0) return [null, { at: rt, snap: latest! }];
  let s0: TimedSnap | null = null;
  let s1: TimedSnap = buffer[buffer.length - 1];
  for (let i = 0; i < buffer.length; i++) {
    if (buffer[i].at <= rt) s0 = buffer[i];
    else {
      s1 = buffer[i];
      break;
    }
  }
  if (!s0) s0 = buffer[0];
  return [s0, s1];
}

function tankView(entry: Snapshot["players"][0] | Snapshot["enemies"][0], isPlayer: boolean): TankView {
  if (isPlayer) {
    const p = entry as Snapshot["players"][0];
    return { id: p.id, kind: "player", carrier: false, active: p.active, x: p.x, z: p.z, dir: p.dir, shield: p.shield };
  }
  const e = entry as Snapshot["enemies"][0];
  return { id: e.id, kind: e.kind, carrier: e.carrier, active: true, x: e.x, z: e.z, dir: e.dir, shield: e.shield };
}

function interpolatedView(): WorldView | null {
  if (!latest) return null;
  const rt = performance.now() - INTERP_DELAY_MS;
  const [a, b] = findPair(rt);
  if (!a || a === b) {
    return {
      tanks: [...latest.players.map((p) => tankView(p, true)), ...latest.enemies.map((e) => tankView(e, false))],
      bullets: latest.bullets.map((x) => ({ id: x.id, x: x.x, z: x.z, dir: x.dir })),
      powerup: latest.powerup ? { cx: latest.powerup.cx, cz: latest.powerup.cz } : null
    };
  }
  const span = Math.max(1, b.at - a.at);
  const alpha = Math.min(1, Math.max(0, (rt - a.at) / span));
  const tanks: TankView[] = [];
  for (const p of b.snap.players) {
    const prev = a.snap.players.find((q) => q.id === p.id);
    tanks.push({
      ...tankView(p, true),
      x: prev ? lerp(prev.x, p.x, alpha) : p.x,
      z: prev ? lerp(prev.z, p.z, alpha) : p.z
    });
  }
  for (const e of b.snap.enemies) {
    const prev = a.snap.enemies.find((q) => q.id === e.id);
    tanks.push({
      ...tankView(e, false),
      x: prev ? lerp(prev.x, e.x, alpha) : e.x,
      z: prev ? lerp(prev.z, e.z, alpha) : e.z
    });
  }
  const bullets: BulletView[] = b.snap.bullets.map((x) => {
    const prev = a.snap.bullets.find((y) => y.id === x.id);
    return { id: x.id, x: prev ? lerp(prev.x, x.x, alpha) : x.x, z: prev ? lerp(prev.z, x.z, alpha) : x.z, dir: x.dir };
  });
  return { tanks, bullets, powerup: b.snap.powerup ? { cx: b.snap.powerup.cx, cz: b.snap.powerup.cz } : null };
}

function handleEvents(events: SimEvent[]): void {
  for (const ev of events) {
    switch (ev.t) {
      case "shoot":
        // our own shots sound instantly on keypress; only enemy fire sounds here
        if (ev.enemy) sfx.shoot(true);
        break;
      case "hit":
        if (ev.material === "brick") sfx.hitBrick();
        else if (ev.material === "steel") sfx.hitSteel();
        else if (ev.material === "shield") sfx.hitShield();
        break;
      case "cancel":
        sfx.cancel();
        break;
      case "boom":
        stage.burst(ev.x, ev.z, ev.big);
        sfx.boom(ev.big);
        break;
      case "pickup":
        sfx.pickup();
        break;
      case "spawn":
        sfx.spawn();
        break;
      case "baseDown":
        sfx.baseDown();
        break;
      case "gameover":
        if (ev.win) sfx.win();
        else sfx.lose();
        break;
    }
  }
}

const net = new Net({
  onOpen() {
    net.createRoom();
  },
  onRoomState(code) {
    hud.setRoom(code);
    net.startGame();
  },
  onCountdown(n) {
    phase = "playing";
    stopWatchdog();
    predictor.reset();
    if (n === 0) hud.go();
    else {
      hud.countdown(n);
      sfx.countdown();
    }
  },
  onSnapshot(snap) {
    latest = snap;
    buffer.push({ at: performance.now(), snap });
    while (buffer.length > BUFFER_LIMIT) buffer.shift();
    stage.syncTerrain(snap.terrain);
    hud.update(snap);
    handleEvents(snap.events);
    if (phase === "playing") hud.hideOverlay(); // belt & braces: the field is live
    const me = snap.players[0];
    if (me) {
      const blockers = [
        ...snap.players
          .filter((p) => p.id !== 1 && p.active)
          .map((p) => ({ id: p.id, x: p.x, z: p.z, dir: p.dir })),
        ...snap.enemies.map((e) => ({ id: e.id, x: e.x, z: e.z, dir: e.dir }))
      ];
      predictor.onSnapshot(me, snap.terrain, blockers, snap.lastInputSeq[1] ?? 0);
    }
  },
  onGameOver(win, score) {
    phase = "over";
    hud.gameover(win, score);
  },
  onClosed() {
    if (phase === "waiting") {
      // retry in flight — reconnect() redials; the watchdog keeps trying
      hud.waiting("RECONNECTING…", "the link is slow — retrying");
    } else {
      phase = "idle";
      hud.waiting("DISCONNECTED", "refresh the page to reconnect");
    }
  }
});

// Long-distance links (or a fresh SSH tunnel) can take seconds to come up;
// redial every 6 s until the countdown starts instead of hanging forever.
let watchdog: number | null = null;
function stopWatchdog(): void {
  if (watchdog !== null) {
    clearInterval(watchdog);
    watchdog = null;
  }
}
function begin(): void {
  sfx.unlock();
  if (phase !== "idle") return;
  phase = "waiting";
  hud.waiting("CONNECTING…", "creating a room on the server");
  net.connect();
  stopWatchdog();
  watchdog = window.setInterval(() => {
    if (phase === "waiting") net.reconnect();
    else stopWatchdog();
  }, 6000);
}

document.getElementById("overlay")!.addEventListener("click", () => {
  if (phase === "idle") begin();
  else if (phase === "over") {
    hud.waiting("RESTARTING…", "new stage incoming");
    net.restart();
  } else if (phase === "waiting") {
    hud.waiting("CONNECTING…", "retrying the connection");
    net.reconnect();
  }
});

window.addEventListener("keydown", (ev) => {
  sfx.unlock();
  if (ev.code === "KeyR" && phase === "over") {
    hud.waiting("RESTARTING…", "new stage incoming");
    net.restart();
  }
});

const muteBtn = document.getElementById("mute")!;
muteBtn.addEventListener("click", (ev) => {
  ev.stopPropagation();
  muteBtn.textContent = sfx.toggleMute() ? "🔇" : "🔊";
});
window.addEventListener("keydown", (ev) => {
  if (ev.code === "KeyM") muteBtn.textContent = sfx.toggleMute() ? "🔇" : "🔊";
});

attachInput(
  (dir, fire) => {
    curInput = { dir, fire };
    if (phase === "playing") {
      const seq = net.sendInput(dir, fire);
      predictor.pending.push({ seq, dir });
      if (fire && !prevFire) sfx.shoot(false); // instant feedback, no round trip
    }
    prevFire = fire;
  },
  () => sfx.unlock()
);

// Headless / CI verification: ?autostart=1 skips the click; ?debug=1 exposes a probe.
if (new URLSearchParams(location.search).has("autostart")) {
  setTimeout(begin, 300);
}
if (new URLSearchParams(location.search).has("debug")) {
  (window as any).__bc3d = {
    get phase() {
      return phase;
    },
    playerPos: () => predictor.pos,
    overlayHidden: () => document.getElementById("overlay")!.classList.contains("hidden")
  };
}

let lastFrame = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  const view = interpolatedView();
  if (view && latest) {
    // local player renders from the predictor, not the (delayed) snapshot
    const pp = phase === "playing" && latest.players[0]?.active ? predictor.frame(curInput.dir, dt) : null;
    if (pp) {
      for (const t of view.tanks) {
        if (t.kind === "player") {
          t.x = pp.x;
          t.z = pp.z;
          t.dir = pp.dir;
        }
      }
    }
    stage.syncWorld(view, latest.baseAlive);
  }
  stage.render(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
