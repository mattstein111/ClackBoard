// Character codes match the Vestaboard Read/Write API format, so existing message tools carry over.

export const ROWS = 6;
export const COLS = 22;
export type Grid = number[][];

export const CODE_TO_CHAR: Record<number, string> = { 0: " " };
for (let i = 1; i <= 26; i++) CODE_TO_CHAR[i] = String.fromCharCode(64 + i);
for (let i = 0; i < 9; i++) CODE_TO_CHAR[27 + i] = String(i + 1);
Object.assign(CODE_TO_CHAR, {
  36: "0", 37: "!", 38: "@", 39: "#", 40: "$", 41: "(", 42: ")",
  44: "-", 46: "+", 47: "&", 48: "=", 49: ";", 50: ":", 52: "'",
  53: '"', 54: "%", 55: ",", 56: ".", 59: "/", 60: "?", 62: "°",
});
const CHAR_TO_CODE: Record<string, number> = {};
for (const k of Object.keys(CODE_TO_CHAR)) CHAR_TO_CODE[CODE_TO_CHAR[+k]] = +k;

export const COLOR_TILES: Record<number, string> = {
  63: "#DA291C", // red
  64: "#FF7500", // orange
  65: "#FFB81C", // yellow
  66: "#009A44", // green
  67: "#0057B8", // blue
  68: "#702F8A", // violet
  69: "#FFFFFF", // white
  70: "#000000", // black
};
const COLOR_NAMES: Record<string, number> = {
  red: 63, orange: 64, yellow: 65, green: 66, blue: 67,
  violet: 68, purple: 68, white: 69, black: 70,
};

const byNum = (a: string, b: string) => +a - +b;
// Order the flaps pass on the drum: each module only flips forward.
export const DRUM: number[] = [
  ...Object.keys(CODE_TO_CHAR).sort(byNum),
  ...Object.keys(COLOR_TILES).sort(byNum),
].map(Number);
export const DRUM_POS: Record<number, number> = {};
DRUM.forEach((code, i) => (DRUM_POS[code] = i));

export const blankGrid = (): Grid => Array.from({ length: ROWS }, () => new Array(COLS).fill(0));

type Token = number[] | "\n";

function tokens(text: string): Token[] {
  const words: Token[] = [];
  let cur: number[] = [];
  const s = text.toUpperCase();
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "{") {
      const end = s.indexOf("}", i);
      if (end !== -1) {
        const tag = s.slice(i + 1, end).trim().toLowerCase();
        const code = COLOR_NAMES[tag] ?? (/^\d+$/.test(tag) ? +tag : undefined);
        if (code !== undefined && (code in CODE_TO_CHAR || code in COLOR_TILES)) {
          cur.push(code);
          i = end;
          continue;
        }
      }
    }
    if (ch === "\n") {
      if (cur.length) words.push(cur);
      words.push("\n");
      cur = [];
    } else if (/\s/.test(ch)) {
      if (cur.length) words.push(cur);
      cur = [];
    } else if (ch in CHAR_TO_CODE) {
      cur.push(CHAR_TO_CODE[ch]);
    }
  }
  if (cur.length) words.push(cur);
  return words;
}

/** Word-wrap text to 22 x 6, centred horizontally and vertically. */
export function layout(text: string): Grid {
  const lines: number[][] = [];
  let line: number[] = [];
  for (let w of tokens(text.replace(/\\n/g, "\n"))) {
    if (w === "\n") {
      lines.push(line);
      line = [];
      continue;
    }
    while (w.length > COLS) {
      if (line.length) lines.push(line);
      line = [];
      lines.push(w.slice(0, COLS));
      w = w.slice(COLS);
    }
    if (line.length && line.length + 1 + w.length > COLS) {
      lines.push(line);
      line = [];
    }
    line = line.length ? [...line, 0, ...w] : [...w];
  }
  if (line.length) lines.push(line);
  const kept = lines.slice(0, ROWS);
  const grid = blankGrid();
  const top = Math.floor((ROWS - kept.length) / 2);
  kept.forEach((ln, r) => {
    const left = Math.floor((COLS - ln.length) / 2);
    ln.forEach((code, c) => (grid[top + r][left + c] = code));
  });
  return grid;
}

export interface Message {
  grid: Grid;
  transition?: unknown; // per-message overrides, checked by the caller
  speed?: unknown;
  entrance?: unknown;
}

/** Accept plain text, {"text": ...}, {"characters": grid} or a bare 6 x 22 grid. */
export function parse(input: string): Message {
  let data: unknown;
  try {
    data = JSON.parse(input);
  } catch {
    return { grid: layout(input) };
  }
  let opts = {};
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const obj = data as { characters?: unknown; text?: unknown; transition?: unknown; speed?: unknown; entrance?: unknown };
    opts = { transition: obj.transition, speed: obj.speed, entrance: obj.entrance };
    if (obj.characters === undefined) return { grid: layout(String(obj.text ?? "")), ...opts };
    data = obj.characters;
  }
  if (Array.isArray(data) && data.length === ROWS &&
      data.every((r) => Array.isArray(r) && r.length === COLS)) {
    return { grid: (data as unknown[][]).map((r) => r.map(Number)), ...opts };
  }
  return { grid: layout(String(data)), ...opts };
}
