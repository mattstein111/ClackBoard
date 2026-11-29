// Fake Home Assistant for local development: serves dist/ and speaks enough of the
// WebSocket API (auth, get_states, subscribe_trigger) to drive the board.
//   node tools/mock-ha.mjs [port]      then type a message + Enter to push it.
//   Timer commands: /timer <seconds>, /pause, /resume, /cancel (drives timer.clackboard).
// Open http://localhost:8123/?ha=http://localhost:8123&token=dev
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { WebSocketServer } from "ws";

const port = +(process.argv[2] ?? 8123);
const ENTITY = "input_text.clackboard_message";
const TIMER = "timer.clackboard";
let state = process.env.MESSAGE ?? "HELLO FROM\nHOME ASSISTANT";
const subs = new Set();

// Mirrors HA's timer helper: finishes_at only while active, remaining updated on pause.
const timer = { state: "idle", duration: 0, remaining: 0, finishesAt: 0, handle: null };
const hms = (sec) => `${Math.floor(sec / 3600)}:${String(Math.floor(sec / 60) % 60).padStart(2, "0")}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
const timerState = () => ({
  entity_id: TIMER,
  state: timer.state,
  attributes: {
    duration: hms(timer.duration),
    remaining: hms(timer.remaining),
    ...(timer.state === "active" ? { finishes_at: new Date(timer.finishesAt).toISOString() } : {}),
  },
});
const messageState = () => ({ entity_id: ENTITY, state, attributes: {} });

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
      return send({ id: m.id, type: "result", success: true, result: [messageState(), timerState()] });
    }
    if (m.type === "subscribe_trigger") {
      subs.add({ ws, id: m.id });
      return send({ id: m.id, type: "result", success: true, result: null });
    }
    if (m.type === "ping") send({ id: m.id, type: "pong" });
  });
  ws.on("close", () => subs.forEach((s) => s.ws === ws && subs.delete(s)));
});

function emit(toState) {
  for (const { ws, id } of subs) {
    ws.send(JSON.stringify({ id, type: "event", event: { variables: { trigger: { to_state: toState } } } }));
  }
}

function startTimer(sec) {
  clearTimeout(timer.handle);
  timer.state = "active";
  timer.remaining = sec;
  timer.finishesAt = Date.now() + sec * 1000;
  timer.handle = setTimeout(() => stopTimer(), sec * 1000);
  emit(timerState());
}

function stopTimer() {
  clearTimeout(timer.handle);
  timer.state = "idle";
  timer.remaining = timer.duration;
  emit(timerState());
}

function command(line) {
  const [cmd, arg] = line.split(/\s+/);
  if (cmd === "/timer") startTimer((timer.duration = +arg || 60));
  else if (cmd === "/pause" && timer.state === "active") {
    clearTimeout(timer.handle);
    timer.state = "paused";
    timer.remaining = Math.ceil((timer.finishesAt - Date.now()) / 1000);
    emit(timerState());
  } else if (cmd === "/resume" && timer.state === "paused") startTimer(timer.remaining);
  else if (cmd === "/cancel") stopTimer();
  else {
    state = line.replace(/\\n/g, "\n");
    emit(messageState());
  }
}

server.listen(port, () => console.log(`mock HA on http://localhost:${port} (token: dev)`));
createInterface({ input: process.stdin }).on("line", (l) => l.trim() && command(l.trim()));
