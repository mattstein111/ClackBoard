// Headless Chrome screenshots of the running app over the DevTools protocol, in real time.
//   node tools/shot.mjs URL out_{t}.png 1500,9000
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";

const [url, pattern, times = "6000"] = process.argv.slice(2);
const port = 9333;
const chrome = spawn(process.env.CHROME ?? "google-chrome", [
  "--headless=new", "--no-sandbox", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required",
  `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "cb-"))}`,
  "--window-size=1920,1080", "about:blank",
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  await sleep(200);
  try {
    target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page");
  } catch {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.on("open", r));
let id = 0;
const pending = new Map();
ws.on("message", (raw) => {
  const m = JSON.parse(raw);
  if (m.id && pending.has(m.id)) pending.get(m.id)(m.result);
  if (m.method === "Runtime.consoleAPICalled") console.log("console:", m.params.args.map((a) => a.value).join(" "));
  if (m.method === "Runtime.exceptionThrown") console.log("exception:", m.params.exceptionDetails.exception?.description);
});
const cdp = (method, params = {}) => new Promise((r) => {
  pending.set(++id, r);
  ws.send(JSON.stringify({ id, method, params }));
});

await cdp("Runtime.enable");
await cdp("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
const t0 = Date.now();
await cdp("Page.navigate", { url });
for (const t of times.split(",").map(Number)) {
  await sleep(Math.max(0, t - (Date.now() - t0)));
  const { data } = await cdp("Page.captureScreenshot", { format: "png" });
  const out = pattern.replace("{t}", String(t).padStart(5, "0"));
  await writeFile(out, Buffer.from(data, "base64"));
  console.log(out);
}
ws.close();
chrome.kill();
