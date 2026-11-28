// Fake Home Assistant for local development: serves dist/ and speaks enough of the
// WebSocket API (auth, get_states, subscribe_trigger) to drive the board.
//   node tools/mock-ha.mjs [port]      then type a message + Enter to push it.
// Open http://localhost:8123/?ha=http://localhost:8123&token=dev
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { WebSocketServer } from "ws";

const port = +(process.argv[2] ?? 8123);
const ENTITY = "input_text.clackboard_message";
let state = process.env.MESSAGE ?? "HELLO FROM\nHOME ASSISTANT";
const subs = new Set();

const server = createServer((req, res) => {
  const file = req.url.startsWith("/app.js") ? "app.js" : "index.html";
  res.setHeader("content-type", file.endsWith(".js") ? "text/javascript" : "text/html");
  res.end(readFileSync(`dist/${file}`));
});

new WebSocketServer({ server, path: "/api/websocket" }).on("connection", (ws) => {
  const send = (m) => ws.send(JSON.stringify(m));
  send({ type: "auth_required" });
  ws.on("message", (raw) => {
    const m = JSON.parse(raw);
    if (m.type === "auth") return send({ type: m.access_token === "dev" ? "auth_ok" : "auth_invalid" });
    if (m.type === "get_states") {
      return send({ id: m.id, type: "result", success: true, result: [{ entity_id: ENTITY, state }] });
    }
    if (m.type === "subscribe_trigger") {
      subs.add({ ws, id: m.id });
      return send({ id: m.id, type: "result", success: true, result: null });
    }
    if (m.type === "ping") send({ id: m.id, type: "pong" });
  });
  ws.on("close", () => subs.forEach((s) => s.ws === ws && subs.delete(s)));
});

function push(text) {
  state = text;
  for (const { ws, id } of subs) {
    ws.send(JSON.stringify({ id, type: "event", event: { variables: { trigger: { to_state: { entity_id: ENTITY, state } } } } }));
  }
}

server.listen(port, () => console.log(`mock HA on http://localhost:${port} (token: dev)`));
createInterface({ input: process.stdin }).on("line", (l) => l.trim() && push(l.replace(/\\n/g, "\n")));
