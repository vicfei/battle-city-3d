import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import { mimeFor, resolveSafePath } from "./static";

const PORT = Number(process.env.PORT ?? 8410);
const CLIENT_ROOT = join(__dirname, "client"); // dist/client next to dist/server.js

const http = createServer((req: IncomingMessage, res: ServerResponse) => {
  const url = req.url ?? "/";
  let file = resolveSafePath(CLIENT_ROOT, url);
  if (file && existsSync(file) && statSync(file).isDirectory()) {
    file = join(file, "index.html");
  }
  if (!file || !existsSync(file)) {
    // SPA fallback for unknown routes
    file = join(CLIENT_ROOT, "index.html");
    if (!existsSync(file)) {
      res.writeHead(404).end("client build missing — run `npm run build`");
      return;
    }
  }
  res.writeHead(200, {
    "Content-Type": mimeFor(file),
    "Cache-Control": file.endsWith(".html") ? "no-store" : "public, max-age=300"
  });
  createReadStream(file).pipe(res);
});

const wss = new WebSocketServer({ server: http });

wss.on("connection", (ws: WebSocket) => {
  ws.on("message", (raw) => {
    let msg: unknown;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      ws.send(JSON.stringify({ type: "error", msg: "invalid JSON" }));
      return;
    }
    // Placeholder until the room layer lands (#10): echo recognized types back.
    ws.send(JSON.stringify({ type: "echo", of: msg }));
  });
});

http.listen(PORT, "0.0.0.0", () => {
  console.log(`battle-city-3d server listening on http://0.0.0.0:${PORT}`);
});
