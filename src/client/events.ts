import type { Sfx } from "./sfx";
import type { Stage } from "./stage";
import type { SimEvent } from "../shared/types";

/** Map simulation events to sound effects and world FX. Shared by the live
 * client and the replay player. */
export function handleEvents(
  events: SimEvent[],
  sfx: Sfx,
  stage: Stage,
  opts: { skipPlayerShoot: boolean }
): void {
  for (const ev of events) {
    switch (ev.t) {
      case "shoot":
        if (!(opts.skipPlayerShoot && !ev.enemy)) sfx.shoot(ev.enemy);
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
