# Preview renders

Static three.js mockups of the design in [`docs/DESIGN.md`](../docs/DESIGN.md), used to generate the README images before the real client exists (first slice of #19). Everything is procedural — `vendor/three.min.js` is the only dependency, already vendored (three.js r0.147.0, MIT).

Shots are selected with `?shot=hero|closeup`:

- `hero` — full battlefield with HUD (DOM overlay), both players, enemies, explosion, power-up
- `closeup` — low-angle dramatic framing of the destroyed-enemy explosion (no HUD)

## Regenerate

Any Chromium will do (headless uses SwiftShader software WebGL — the GPU-stall warning in stderr is expected):

```bash
CHROME=/path/to/chrome
$CHROME --headless=new --no-sandbox --enable-unsafe-swiftshader \
  --hide-scrollbars --window-size=1600,1000 --virtual-time-budget=4000 \
  --screenshot=../docs/assets/preview-hero.png \
  "file://$PWD/preview.html?shot=hero"
# same with ?shot=closeup → ../docs/assets/preview-closeup.png
```

The mockups are throwaway: once #8 (three.js rendering) lands, real gameplay captures replace these images and this folder can be retired.
