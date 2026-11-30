// Fake Home Assistant for local development: serves dist/ and speaks enough of the
// WebSocket API (auth, get_states, subscribe_entities, subscribe_events) to drive the board.
//   node tools/mock-ha.mjs [port]      then type a message + Enter to push it.
//   Timer commands fire clackboard_timer events: /timer <seconds>, /pause, /resume, /cancel.
// Open http://localhost:8123/?ha=http://localhost:8123&token=dev
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { WebSocketServer } from "ws";

const port = +(process.argv[2] ?? 8123);
const ENTITY = "input_text.clackboard_message";
let state = process.env.MESSAGE ?? "HELLO FROM\nHOME ASSISTANT";
const subs = new Set();
const eventSubs = new Set();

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
    if (m.type === "subscribe_entities") {
      subs.add({ ws, id: m.id });
      send({ id: m.id, type: "result", success: true, result: null });
      return send({ id: m.id, type: "event", event: { a: { [ENTITY]: { s: state, a: {} } } } });
    }
    if (m.type === "subscribe_events" && m.event_type === "clackboard_timer") {
      eventSubs.add({ ws, id: m.id });
      return send({ id: m.id, type: "result", success: true, result: null });
    }
    if (m.type === "ping") send({ id: m.id, type: "pong" });
  });
  ws.on("close", () => [subs, eventSubs].forEach((set) => set.forEach((s) => s.ws === ws && set.delete(s))));
});

function push(text) {
  state = text;
  for (const { ws, id } of subs) {
    ws.send(JSON.stringify({ id, type: "event", event: { c: { [ENTITY]: { "+": { s: state } } } } }));
  }
}

function command(line) {
  const [cmd, arg] = line.split(/\s+/);
  const action = { "/timer": "start", "/pause": "pause", "/resume": "resume", "/cancel": "cancel" }[cmd];
  if (!action) return push(line.replace(/\\n/g, "\n"));
  const data = action === "start" ? { action, duration: arg ?? "60" } : { action };
  for (const { ws, id } of eventSubs) {
    ws.send(JSON.stringify({ id, type: "event", event: { event_type: "clackboard_timer", data } }));
  }
}

server.listen(port, () => console.log(`mock HA on http://localhost:${port} (token: dev)`));
createInterface({ input: process.stdin }).on("line", (l) => l.trim() && command(l.trim()));
