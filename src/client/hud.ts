import type { Snapshot } from "../shared/types";

const TANK_ICON =
  '<svg width="13" height="13" viewBox="0 0 14 14"><rect x="2" y="3.5" width="10" height="8.5" rx="1" fill="#cfd8dc"/><rect x="6.2" y="0.5" width="1.6" height="4" fill="#cfd8dc"/></svg>';

export class Hud {
  private overlay = document.getElementById("overlay")!;
  private line1 = document.getElementById("overlay-line-1")!;
  private line2 = document.getElementById("overlay-line-2")!;
  private enemyCount = document.getElementById("enemy-count")!;
  private enemyIcons = document.getElementById("enemy-icons")!;
  private roomCode = document.getElementById("room-code")!;
  private p2Panel = document.getElementById("p2-panel")!;
  private panels = {
    lives: document.getElementById("p1-lives")!,
    score: document.getElementById("p1-score")!,
    fire: document.getElementById("p1-fire")!
  };
  private panels2 = {
    lives: document.getElementById("p2-lives")!,
    score: document.getElementById("p2-score")!,
    fire: document.getElementById("p2-fire")!
  };

  setRoom(code: string): void {
    this.roomCode.textContent = `ROOM ${code}`;
  }

  private setPlayer(
    els: { lives: HTMLElement; score: HTMLElement; fire: HTMLElement },
    p: Snapshot["players"][number] | undefined
  ): void {
    if (!p) return;
    els.lives.textContent = `×${p.lives}`;
    els.score.textContent = `${p.score.toLocaleString("en-US")} PTS`;
    els.fire.innerHTML = "&#9733;".repeat(p.fire) + `<span class="off">${"&#9733;".repeat(3 - p.fire)}</span>`;
  }

  update(snap: Snapshot): void {
    this.enemyCount.textContent = `${snap.enemiesLeft} / 20`;
    this.enemyIcons.innerHTML = TANK_ICON.repeat(Math.min(20, snap.enemiesLeft));
    this.setPlayer(this.panels, snap.players[0]);
    this.p2Panel.style.display = snap.players.length > 1 ? "flex" : "none";
    this.setPlayer(this.panels2, snap.players[1]);
  }

  countdown(n: number): void {
    this.overlay.classList.remove("hidden");
    this.line1.innerHTML = "";
    this.line2.innerHTML = `<span class="big">${n}</span>`;
  }

  go(): void {
    this.overlay.classList.remove("hidden");
    this.line1.innerHTML = "";
    this.line2.innerHTML = `<span class="big">GO!</span>`;
    setTimeout(() => this.hideOverlay(), 400);
  }

  hideOverlay(): void {
    this.overlay.classList.add("hidden");
  }

  gameover(win: boolean, score: number): void {
    this.overlay.classList.remove("hidden");
    this.line1.innerHTML = win
      ? `<h2 class="win">STAGE CLEAR</h2><p>${score.toLocaleString("en-US")} PTS — the eagle lives on.</p>`
      : `<h2 class="lose">GAME OVER</h2><p>${score.toLocaleString("en-US")} PTS — the eagle has fallen.</p>`;
    this.line2.innerHTML = `<span style="font-size:20px;color:#ffd23f;">CLICK OR PRESS R TO RETRY</span>`;
  }

  waiting(title: string, sub: string, action = ""): void {
    this.overlay.classList.remove("hidden");
    this.line1.innerHTML = `<p>${title}</p>`;
    this.line2.innerHTML = `<span style="font-size:20px;color:#ffd23f;">${action || sub}</span>`;
    if (action) {
      this.line1.insertAdjacentHTML("afterbegin", `<p style="color:#9aa7b0">${sub}</p>`);
    }
  }
}
