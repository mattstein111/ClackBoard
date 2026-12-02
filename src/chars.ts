// Character codes match the Vestaboard Read/Write API format, so existing message tools carry over.

// The board's size. Vestaboard's 6 x 22 by default; a message or Home Assistant can change it,
// and it stays until changed again. Live bindings, so importers always see the current size.
export let ROWS = 6;
export let COLS = 22;
export const MAX_ROWS = 24;
export const MAX_COLS = 64;

const clamp = (n: number, max: number, keep: number) =>
  isFinite(n) && n >= 1 ? Math.min(max, Math.floor(n)) : keep;

/** Change the board size. Returns false, and changes nothing, when it's already that size. */
export function setSize(rows: unknown, cols: unknown): boolean {
  const r = clamp(Number(rows), MAX_ROWS, ROWS);
  const c = clamp(Number(cols), MAX_COLS, COLS);
  if (r === ROWS && c === COLS) return false;
  ROWS = r;
  COLS = c;
  return true;
}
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

// Emoji aren't on the drum. Each one gets a code the first time it is used, from EMOJI_BASE up, and a
// module flips a few flaps and then drops straight onto it. Codes are per run of the app, so a grid
// from outside names an emoji by the emoji itself, never by its code.
export const EMOJI_STYLES = ["mono", "colour"] as const;
export type EmojiStyle = (typeof EMOJI_STYLES)[number];
/** An emoji style from outside, or undefined. "color" is accepted for "colour". */
export function toEmojiStyle(s: unknown): EmojiStyle | undefined {
  const v = s === "color" ? "colour" : s;
  return EMOJI_STYLES.indexOf(v as EmojiStyle) !== -1 ? (v as EmojiStyle) : undefined;
}
export const EMOJI_BASE = 1000;
export const CODE_TO_EMOJI: Record<number, { glyph: string; style: EmojiStyle }> = {};
const EMOJI_TO_CODE: Record<string, number> = {};
let nextEmoji = EMOJI_BASE;

export function emojiCode(glyph: string, style: EmojiStyle): number {
  const key = `${style}:${glyph}`;
  if (!(key in EMOJI_TO_CODE)) {
    EMOJI_TO_CODE[key] = nextEmoji;
    CODE_TO_EMOJI[nextEmoji++] = { glyph, style };
  }
  return EMOJI_TO_CODE[key];
}

const cp = (s: string, i: number) => s.codePointAt(i) ?? 0;
const width = (c: number) => (c > 0xffff ? 2 : 1);
const between = (c: number, lo: number, hi: number) => c >= lo && c <= hi;
const isRegional = (c: number) => between(c, 0x1f1e6, 0x1f1ff);
const isSkinTone = (c: number) => between(c, 0x1f3fb, 0x1f3ff);
const isTag = (c: number) => between(c, 0xe0020, 0xe007f);
// Pictographs by block. Hand-rolled rather than \p{Extended_Pictographic}, which the oldest TV
// browsers we support (Chromium 56) can't parse.
const isPictograph = (c: number) =>
  between(c, 0x1f000, 0x1faff) || between(c, 0x2600, 0x27bf) || between(c, 0x2300, 0x23ff) ||
  between(c, 0x2b00, 0x2bff) || between(c, 0x2190, 0x21ff) || between(c, 0x25a0, 0x25ff) ||
  c === 0x203c || c === 0x2049 || c === 0x2122 || c === 0x2139 || c === 0x24c2 ||
  c === 0x3030 || c === 0x303d || c === 0x3297 || c === 0x3299 || c === 0xa9 || c === 0xae;

/** Length, in UTF-16 units, of the emoji starting at s[i] (with its skin tone, joins and so on), or 0. */
export function emojiAt(s: string, i: number): number {
  let c = cp(s, i);
  let j = i;
  if (isRegional(c)) {
    // A flag is two regional indicators; a lone one is still shown.
    j += 2;
    if (isRegional(cp(s, j))) j += 2;
    return j - i;
  }
  if (/[#*0-9]/.test(s[i])) {
    // Keycaps: 1️⃣ is a digit, an optional variation selector, then the enclosing keycap.
    let k = i + 1;
    if (s[k] === "\ufe0f") k++;
    return s[k] === "\u20e3" ? k + 1 - i : 0;
  }
  if (!isPictograph(c)) return 0;
  for (;;) {
    j += width(c);
    c = cp(s, j);
    while (c === 0xfe0f || isSkinTone(c) || isTag(c) || c === 0x20e3) {
      j += width(c);
      c = cp(s, j);
    }
    // A text-style selector after a plain symbol keeps it as text, e.g. © or ↔ in ordinary writing.
    if (c === 0xfe0e) return 0;
    if (c !== 0x200d) return j - i;
    const after = cp(s, j + 1);
    if (!isPictograph(after)) return j - i;
    j += 1;
    c = after;
  }
}

/** The code for one grid cell given as a string: a character the board has, or an emoji. */
export function cellCode(cell: string, style: EmojiStyle): number {
  if (cell && emojiAt(cell, 0) === cell.length) return emojiCode(cell, style);
  return CHAR_TO_CODE[cell.toUpperCase()] ?? 0;
}

export const blankGrid = (): Grid => Array.from({ length: ROWS }, () => new Array(COLS).fill(0));

type Token = number[] | "\n";

function tokens(text: string, style: EmojiStyle): Token[] {
  const words: Token[] = [];
  let cur: number[] = [];
  const s = text.toUpperCase();
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const n = emojiAt(s, i);
    if (n) {
      cur.push(emojiCode(s.slice(i, i + n), style));
      i += n - 1;
      continue;
    }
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

/** Word-wrap text to the board's size, centred horizontally and vertically. */
export function layout(text: string, style: EmojiStyle = "mono"): Grid {
  const lines: number[][] = [];
  let line: number[] = [];
  for (let w of tokens(text.replace(/\\n/g, "\n"), style)) {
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
  text?: string; // laid out by the caller, once the size is settled
  grid?: Grid;
  rows?: unknown; // a size change that comes with the message; it stays until changed
  cols?: unknown;
  transition?: unknown; // per-message overrides, checked by the caller
  speed?: unknown;
  entrance?: unknown;
  emoji?: unknown; // emoji style for this message
}

const isGrid = (d: unknown): d is unknown[][] =>
  Array.isArray(d) && d.length > 0 && Array.isArray(d[0]) && d[0].length > 0 &&
  d.every((r) => Array.isArray(r) && r.length === (d[0] as unknown[]).length);

/**
 * Accept plain text, {"text": ...}, {"characters": grid} or a bare grid. A grid of any size
 * carries that size with it; "rows" and "cols" set it explicitly.
 */
export function parse(input: string, style: EmojiStyle = "mono"): Message {
  let data: unknown;
  try {
    data = JSON.parse(input);
  } catch {
    return { text: input };
  }
  let opts: Message = {};
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;
    opts = { rows: obj.rows, cols: obj.cols, transition: obj.transition, speed: obj.speed, entrance: obj.entrance,
             emoji: toEmojiStyle(obj.emoji) };
    style = toEmojiStyle(obj.emoji) ?? style;
    if (obj.characters === undefined) return { text: String(obj.text ?? ""), ...opts };
    data = obj.characters;
  }
  if (isGrid(data)) {
    // A cell is a code, or a string: a character, or an emoji, which has no fixed code.
    const grid = data.map((r) => r.map((v) => (typeof v === "string" ? cellCode(v, style) : Number(v))));
    return { rows: grid.length, cols: grid[0].length, ...opts, grid };
  }
  return { text: String(data), ...opts };
}
