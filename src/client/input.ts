const KEY_DIRS: Record<string, number> = {
  ArrowUp: 0, KeyW: 0,
  ArrowRight: 1, KeyD: 1,
  ArrowDown: 2, KeyS: 2,
  ArrowLeft: 3, KeyA: 3
};
const FIRE_KEYS = new Set(["Space", "KeyJ"]);

/**
 * Keyboard capture: most-recent direction wins; fire is hold-to-fire.
 * `onChange` fires on every state change and on a keepalive interval while
 * keys are held (inputs are idempotent server-side — latest wins).
 */
export function attachInput(
  onChange: (dir: number, fire: boolean) => void,
  onAnyKey: () => void
): void {
  const stack: number[] = [];
  let fire = false;
  let last = { dir: -1, fire: false };

  const emit = () => {
    const dir = stack.length ? stack[stack.length - 1] : -1;
    last = { dir, fire };
    onChange(dir, fire);
  };

  window.addEventListener("keydown", (ev) => {
    onAnyKey();
    if (ev.code === "KeyM") return; // mute toggle handled elsewhere
    const dir = KEY_DIRS[ev.code];
    if (dir !== undefined) {
      ev.preventDefault();
      const i = stack.indexOf(dir);
      if (i >= 0) stack.splice(i, 1);
      stack.push(dir);
      if (dir !== last.dir) emit();
    } else if (FIRE_KEYS.has(ev.code)) {
      ev.preventDefault();
      if (!fire) {
        fire = true;
        emit();
      }
    }
  });

  window.addEventListener("keyup", (ev) => {
    const dir = KEY_DIRS[ev.code];
    if (dir !== undefined) {
      const i = stack.indexOf(dir);
      if (i >= 0) stack.splice(i, 1);
      emit();
    } else if (FIRE_KEYS.has(ev.code)) {
      fire = false;
      emit();
    }
  });

  window.addEventListener("blur", () => {
    stack.length = 0;
    fire = false;
    emit();
  });

  // keepalive while held
  setInterval(() => {
    const dir = stack.length ? stack[stack.length - 1] : -1;
    if (dir !== last.dir || fire !== last.fire) emit();
  }, 100);
}
