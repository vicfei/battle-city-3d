import { defineConfig } from "vite";
import { resolve } from "node:path";

// `vite build` roots at the client entry dir so output lands flat in dist/client.
// vitest runs under command "serve" and keeps the repo root (finds tests/).
export default defineConfig(({ command }) =>
  command === "build"
    ? {
        root: "src/client",
        build: {
          outDir: "../../dist/client",
          emptyOutDir: true,
          rollupOptions: {
            input: [
              resolve(process.cwd(), "src/client/index.html"),
              resolve(process.cwd(), "src/client/replay.html")
            ]
          }
        }
      }
    : {}
);
