/**
 * Captures the replay page as a GIF for the README — deterministic stepped
 * capture: seeks the replay to each frame time and screenshots via CDP, then
 * encodes with the pure-JS gifenc (no ffmpeg needed).
 *
 * Usage: node scripts/capture-demo.mjs [baseUrl]
 * Env:   GIF_FPS (default 10)
 */
import { chromium } from "playwright-core";
import { existsSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import pngjs from "pngjs";
import gifenc from "gifenc";
const readPng = (buf) => pngjs.PNG.sync.read(buf);
const { GIFEncoder, quantize, applyPalette } = gifenc;

const BASE = process.argv[2] ?? "http://127.0.0.1:8410";
const CHROME = process.env.CHROME ?? `${homedir()}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`;
const GIF_FPS = Number(process.env.GIF_FPS ?? 10);

if (!existsSync(CHROME)) throw new Error(`chromium not found: ${CHROME}`);

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"]
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
await page.goto(`${BASE}/replay.html`);
await page.waitForFunction(() => window.__replay?.ready === true, null, { timeout: 20000 });
const duration = await page.evaluate(() => window.__replay.duration);
const cdp = await page.context().newCDPSession(page);

/** @type {Buffer[]} */
const raw = [];
const N = Math.ceil(duration * GIF_FPS);
for (let i = 0; i <= N; i++) {
  await page.evaluate((s) => window.__replay.seek(s), i / GIF_FPS);
  await page.waitForTimeout(60); // let a rAF render the seeked state
  const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
  raw.push(Buffer.from(shot.data, "base64"));
  if (i % 25 === 0) console.log(`frame ${i}/${N}`);
}
await browser.close();
console.log(`captured ${raw.length} frames for ${duration.toFixed(1)}s @ ${GIF_FPS}fps`);
if (raw.length < 30) throw new Error("too few frames captured");

// --- decode PNGs, downscale 2× (integer box average), shared palette ---
const W = 800;
const H = 500;
const frames = raw.map((png) => {
  const img = readPng(png);
  if (img.width !== 1600 || img.height !== 1000) throw new Error(`unexpected frame size ${img.width}x${img.height}`);
  const out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const s = (y * 2 * 1600 + x * 2) * 4;
      const s2 = s + 1600 * 4;
      out[o] = (img.data[s] + img.data[s + 4] + img.data[s2] + img.data[s2 + 4]) >> 2;
      out[o + 1] = (img.data[s + 1] + img.data[s + 5] + img.data[s2 + 1] + img.data[s2 + 5]) >> 2;
      out[o + 2] = (img.data[s + 2] + img.data[s + 6] + img.data[s2 + 2] + img.data[s2 + 6]) >> 2;
      out[o + 3] = 255;
    }
  }
  return out;
});

const stride = Math.max(1, Math.floor(frames.length / 14));
const sample = [];
for (let i = 0; i < frames.length; i += stride) sample.push(frames[i].subarray(0, 640 * 480 * 4));
const merged = new Uint8Array(sample.reduce((n, s) => n + s.length, 0));
let off = 0;
for (const s of sample) {
  merged.set(s, off);
  off += s.length;
}
const palette = quantize(merged, 256, { format: "rgb565" });

const gif = GIFEncoder();
const delay = Math.round(1000 / GIF_FPS);
for (const rgba of frames) {
  gif.writeFrame(applyPalette(rgba, palette, "rgb565"), W, H, { palette, delay });
}
gif.finish();

const out = join(process.cwd(), "docs", "assets", "demo.gif");
writeFileSync(out, gif.bytes());
console.log(`gif: ${out} (${(gif.bytes().length / 1024 / 1024).toFixed(2)} MB)`);
