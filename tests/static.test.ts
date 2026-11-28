import { describe, expect, it } from "vitest";
import { join, sep } from "node:path";
import { mimeFor, resolveSafePath } from "../src/server/static";

describe("mimeFor", () => {
  it("maps known extensions", () => {
    expect(mimeFor("/a/b/index.html")).toBe("text/html; charset=utf-8");
    expect(mimeFor("/assets/index-AbC.js")).toBe("text/javascript; charset=utf-8");
    expect(mimeFor("/assets/logo.PNG")).toBe("image/png");
  });

  it("falls back to octet-stream", () => {
    expect(mimeFor("/data.bin")).toBe("application/octet-stream");
  });
});

describe("resolveSafePath", () => {
  const root = join("/", "srv", "client");

  it("resolves inside the root", () => {
    expect(resolveSafePath(root, "/index.html")).toBe(join(root, "index.html"));
    expect(resolveSafePath(root, "/")).toBe(join(root, sep));
  });

  it("rejects traversal", () => {
    expect(resolveSafePath(root, "/../server.js")).toBeNull();
    expect(resolveSafePath(root, "/%2e%2e/secret")).toBeNull();
  });

  it("rejects null bytes", () => {
    expect(resolveSafePath(root, "/%00")).toBeNull();
  });
});
