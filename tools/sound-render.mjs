// Renders the flap sound to a WAV file offline, so a change to src/sound.ts can be heard
// without a TV or a Home Assistant: node tools/sound-render.mjs out.wav [scene]
// node tools/sound-render.mjs out.wav [scene] [fps]
// Scenes: board (all 132 modules change at once), word (one row), tick (a single module).
// It uses the same clackSamples() and schedule() the app plays, mixed the way Web Audio would.
import { writeFileSync } from "node:fs";
import { clackSamples, schedule } from "../src/sound.ts";
import { COLS, ROWS, DRUM } from "../src/chars.ts";

const [out = "clack.wav", scene = "board", fps = "60"] = process.argv.slice(2);
const RATE = 44100;
const FRAME = 1 / Number(fps); // TV browsers often draw at 20-30 fps
const VOLUME = 0.6; // FlapSound's master gain

const tiles = [];
// The "classic" transition at normal speed (src/transitions.ts): start within 350 ms, 60 ms a flap.
const how = { stepMs: 60, delay: () => Math.random() * 350 };
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    const active = scene === "board" || (scene === "word" && r === 2 && c >= 6 && c < 16) || (scene === "tick" && r === 2 && c === 11);
    if (!active) continue;
    const flaps = scene === "tick" ? 12 : 1 + Math.floor(Math.random() * (DRUM.length - 1));
    tiles.push({ col: c / (COLS - 1), next: how.delay(r, c) / 1000 + 0.3, left: flaps, step: how.stepMs / 1000 });
  }
}
const end = Math.max(...tiles.map((t) => t.next + t.left * t.step)) + 0.6;

const variants = Array.from({ length: 10 }, () => clackSamples(RATE));
const L = new Float32Array(Math.ceil(end * RATE));
const R = new Float32Array(L.length);
for (let now = 0; now < end; now += FRAME) {
  const landed = [];
  for (const t of tiles) {
    while (t.left > 0 && t.next + t.step <= now) {
      landed.push(t.col);
      t.next += t.step;
      t.left--;
    }
  }
  for (const v of schedule(landed, FRAME)) {
    const src = variants[v.variant];
    const at = Math.floor((now + v.offset) * RATE);
    // Web Audio's equal-power stereo panner for a mono source.
    const x = (v.pan + 1) / 2;
    const gl = Math.cos((x * Math.PI) / 2) * v.gain * VOLUME;
    const gr = Math.sin((x * Math.PI) / 2) * v.gain * VOLUME;
    for (let i = 0; ; i++) {
      const p = i * v.rate;
      const k = Math.floor(p);
      if (k + 1 >= src.length || at + i >= L.length) break;
      const s = src[k] + (src[k + 1] - src[k]) * (p - k);
      L[at + i] += s * gl;
      R[at + i] += s * gr;
    }
  }
}

const buf = Buffer.alloc(44 + L.length * 4);
buf.write("RIFF", 0);
buf.writeUInt32LE(36 + L.length * 4, 4);
buf.write("WAVEfmt ", 8);
buf.writeUInt32LE(16, 16);
buf.writeUInt16LE(1, 20);
buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(RATE, 24);
buf.writeUInt32LE(RATE * 4, 28);
buf.writeUInt16LE(4, 32);
buf.writeUInt16LE(16, 34);
buf.write("data", 36);
buf.writeUInt32LE(L.length * 4, 40);
let clipped = 0;
for (let i = 0; i < L.length; i++) {
  for (const [j, ch] of [[0, L], [1, R]]) {
    const s = Math.max(-1, Math.min(1, ch[i]));
    if (s !== ch[i]) clipped++;
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 4 + j * 2);
  }
}
writeFileSync(out, buf);
console.log(`${out}: ${end.toFixed(1)} s, ${scene}${clipped ? `, ${clipped} samples clipped` : ""}`);
