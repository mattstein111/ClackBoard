import { Board } from "./board";
import { layout, parse } from "./chars";
import { HomeAssistant } from "./ha";
import { FlapSound } from "./sound";

// Injected at build time from .env; URL parameters override them for development.
declare const __CONFIG__: { haUrl: string; haToken: string; entity: string };

const DEMO = [
  "HELLO",
  "{red}{orange}{yellow}{green}{blue}{violet}\nCLACKBOARD\n{violet}{blue}{green}{yellow}{orange}{red}",
  "THE BEST WAY TO PREDICT THE FUTURE IS TO INVENT IT",
];

function param(name: string): string | null {
  const m = new RegExp(`[?&]${name}=([^&]*)`).exec(location.search);
  return m ? decodeURIComponent(m[1].replace(/\+/g, " ")) : null;
}

function start(): void {
  const cv = document.getElementById("board") as HTMLCanvasElement;
  const w = window.innerWidth || 1920;
  const h = window.innerHeight || 1080;
  cv.width = w;
  cv.height = h;
  const board = new Board(cv.getContext("2d", { alpha: false })!, w, h);
  const sound = param("mute") ? null : new FlapSound();
  const status = document.getElementById("status")!;

  let now = performance.now();
  const show = (text: string) => board.set(parse(text), now + 300);

  const haUrl = param("ha") ?? __CONFIG__.haUrl;
  const token = param("token") ?? __CONFIG__.haToken;
  const entity = param("entity") ?? __CONFIG__.entity ?? "input_text.clackboard_message";
  if (haUrl && token) {
    new HomeAssistant(haUrl, token, entity, show, (s) => {
      // Stay quiet when healthy; only show problems, in a corner.
      status.textContent = s === "connected" ? "" : s === "auth_failed" ? "HOME ASSISTANT: TOKEN REJECTED" : "";
    });
  }

  const first = param("message");
  const demo = param("demo") !== null;
  let demoIdx = 0;
  let settledAt = 0;
  if (first) show(first);
  else if (demo) show(DEMO[demoIdx++]);
  else if (!haUrl || !token) board.set(layout("CLACKBOARD\nNO HOME ASSISTANT\nCONFIGURED"), now + 300);

  // Remote keys (and any key press in a browser) unlock audio where autoplay is blocked.
  document.addEventListener("keydown", () => sound?.resume());
  sound?.resume();

  const frame = (t: number) => {
    now = t;
    const landed = board.update(t);
    sound?.play(landed);
    board.draw();
    if (demo && !board.busy()) {
      settledAt = settledAt || t;
      if (t - settledAt > 8000) {
        show(DEMO[demoIdx++ % DEMO.length]);
        settledAt = 0;
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
else start();
