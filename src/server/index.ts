import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { WebSocketServer, WebSocket } from "ws";
import { mimeFor, resolveSafePath } from "./static";
import { Room } from "./room";

const PORT = Number(process.env.PORT ?? 8410);
const CLIENT_ROOT = join(__dirname, "client"); // dist/client next to dist/server.js
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // confusables excluded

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
const rooms = new Map<string, Room>();

function newRoomCode(): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = "";
    for (let i = 0; i < 4; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
  throw new Error("room code space exhausted");
}

wss.on("connection", (ws: WebSocket) => {
  let room: Room | null = null;

  ws.on("message", (raw) => {
    let msg: any;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      ws.send(JSON.stringify({ type: "error", msg: "invalid JSON" }));
      return;
    }
    switch (msg.type) {
      case "hello":
        ws.send(JSON.stringify({ type: "welcome" }));
        break;
      case "create_room":
        if (room) return;
        room = new Room(ws, newRoomCode());
        rooms.set(room.code, room);
        ws.send(
          JSON.stringify({
            type: "room_state",
            code: room.code,
            players: [{ id: 1, name: msg.name ?? "P1" }]
          })
        );
        break;
      case "start_game":
        room?.start();
        break;
      case "input":
        room?.setInput(msg.dir ?? -1, !!msg.fire, Number(msg.seq ?? 0));
        break;
      case "restart":
        room?.start();
        break;
      default:
        break;
    }
  });

  ws.on("close", () => {
    if (room) {
      rooms.delete(room.code);
      room.dispose();
      room = null;
    }
  });
});

http.listen(PORT, "0.0.0.0", () => {
  console.log(`battle-city-3d server listening on http://0.0.0.0:${PORT}`);
});
