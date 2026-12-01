// Transition styles: when each module starts flipping, and how fast its flaps drop.
import { COLS, ROWS } from "./chars";

export const STYLES = ["classic", "wave", "curtain", "drift", "random"] as const;
export const SPEEDS = ["slow", "normal", "fast"] as const;
export type Style = (typeof STYLES)[number];
export type Speed = (typeof SPEEDS)[number];
// How the first message arrives when the app starts, e.g. when the TV switches back to the board:
// flipping in from blank, already in place, or flipping in from scrambled tiles.
export const ENTRANCES = ["flip", "instant", "scramble"] as const;
export type Entrance = (typeof ENTRANCES)[number];

export interface Plan {
  stepMs: number; // one flap drop
  delay: (r: number, c: number) => number; // start delay for the module at row r, column c
}

const STEP_MS: Record<Speed, number> = { slow: 90, normal: 60, fast: 40 };
const SCALE: Record<Speed, number> = { slow: 1.5, normal: 1, fast: 0.65 };

export const isStyle = (s: unknown): s is Style => STYLES.indexOf(s as Style) !== -1;
export const isSpeed = (s: unknown): s is Speed => SPEEDS.indexOf(s as Speed) !== -1;
export const isEntrance = (s: unknown): s is Entrance => ENTRANCES.indexOf(s as Entrance) !== -1;

export function plan(style: Style, speed: Speed): Plan {
  const k = SCALE[speed];
  const jitter = (ms: number) => Math.random() * ms * k;
  if (style === "random") style = STYLES[Math.floor(Math.random() * (STYLES.length - 1))];
  let delay: Plan["delay"];
  if (style === "wave") {
    // Diagonal sweep from the top left; rows weigh double so the front leans visibly.
    const span = Math.max(1, COLS - 1 + 2 * (ROWS - 1));
    delay = (r, c) => ((c + 2 * r) / span) * 1600 * k + jitter(80);
  } else if (style === "curtain") {
    const mid = Math.max(0.5, (COLS - 1) / 2);
    delay = (_r, c) => (Math.abs(c - (COLS - 1) / 2) / mid) * 1400 * k + jitter(80);
  } else if (style === "drift") {
    // Columns go left to right, each with its own random lag, rows nearly together.
    const lag = Array.from({ length: COLS }, (_, c) => (c / Math.max(1, COLS - 1)) * 1800 * k + jitter(500));
    delay = (_r, c) => lag[c] + jitter(60);
  } else {
    delay = () => jitter(350);
  }
  return { stepMs: STEP_MS[speed], delay };
}
