/**
 * Browser-level smoke test: boots against a running server, auto-starts a
 * game, and asserts (1) the countdown overlay hides once play begins and
 * (2) local prediction moves the tank within 150 ms of a keypress — the
 * responsiveness contract of the client.
 *
 * Usage: node scripts/e2e-smoke.mjs [baseUrl]
 * Needs the playwright Chromium cache (CHROME env or the default path below).
 */
import { chromium } from "playwright-core";
import { existsSync } from "node:fs";
import { homedir } from "node:os";

const BASE = process.argv[2] ?? process.env.E2E_BASE ?? "http://127.0.0.1:8410";
const CHROME =
  process.env.CHROME ??
  `${homedir()}/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome`;

if (!existsSync(CHROME)) {
  console.error(`chromium not found at ${CHROME} — set CHROME=<path>`);
  process.exit(2);
}

const browser = await chromium.launch({
  executablePath: CHROME,
  args: ["--no-sandbox", "--enable-unsafe-swiftshader"]
});
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(`${BASE}/?autostart=1&debug=1`);
  await page.waitForFunction(() => window.__bc3d?.phase === "playing", null, { timeout: 15000 });
  await page.waitForFunction(() => window.__bc3d?.overlayHidden() === true, null, { timeout: 8000 });
  await page.waitForTimeout(500);

  const before = await page.evaluate(() => window.__bc3d?.playerPos());
  await page.keyboard.down("ArrowUp");
  await page.waitForTimeout(150);
  const after = await page.evaluate(() => window.__bc3d?.playerPos());
  await page.keyboard.up("ArrowUp");

  const moved = !!(before && after && (before.x !== after.x || before.z !== after.z));
  const result = { overlayHidden: true, before, after, movedWithin150ms: moved };
  console.log(JSON.stringify(result));
  if (!moved) process.exit(1);
} finally {
  await browser.close();
}
