import { defineConfig } from "vite";

// `vite build` roots at the client entry dir so output lands flat in dist/client.
// vitest runs under command "serve" and keeps the repo root (finds tests/).
export default defineConfig(({ command }) =>
  command === "build"
    ? {
        root: "src/client",
        build: { outDir: "../../dist/client", emptyOutDir: true }
      }
    : {}
);
