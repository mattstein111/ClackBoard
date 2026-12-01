import { CODE_TO_CHAR, CODE_TO_EMOJI, COLOR_TILES, COLS, DRUM, DRUM_POS, EMOJI_BASE, Grid, ROWS } from "./chars";
import { Plan, plan } from "./transitions";

const BG = "#0c0c0c";
const TILE = "#181818";
const GLYPH = "#f0f0ec";
const SEAM = "#060606";

const CLASSIC = plan("classic", "normal");

// Emoji fonts. Mono is bundled with the app (see index.html). Colour is the TV's own emoji font,
// which Tizen, Google TV and Apple TV all ship; an emoji it can't draw falls back to mono.
const EMOJI_FONT = {
  mono: '"ClackBoard Emoji", "Noto Emoji"',
  colour: '"Apple Color Emoji", "Noto Color Emoji", "Segoe UI Emoji", sans-serif',
};

// Whether the system's colour font draws this emoji, or only its missing-glyph box (or nothing).
// It compares the emoji's pixels with those of a code point no font has. Once per emoji.
const SYSTEM_DRAWS: Record<string, boolean> = {};
const NO_GLYPH = "\udbff\udffd"; // U+10FFFD, private use
function systemDraws(glyph: string): boolean {
  if (!(glyph in SYSTEM_DRAWS)) {
    const [, g] = canvas(32, 32);
    g.font = `28px ${EMOJI_FONT.colour}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#fff";
    const pixels = (s: string) => {
      g.clearRect(0, 0, 32, 32);
      g.fillText(s, 16, 16);
      return Array.prototype.join.call(g.getImageData(0, 0, 32, 32).data);
    };
    SYSTEM_DRAWS[glyph] = pixels(glyph) !== pixels(NO_GLYPH);
  }
  return SYSTEM_DRAWS[glyph];
}

// Positions: 0 .. DRUM.length - 1 are the drum's flaps, in order. Emoji sit past the end, off the
// drum: a module flips a few flaps forward, then drops straight onto the emoji.
const posOf = (code: number): number =>
  DRUM_POS[code] ?? (code in CODE_TO_EMOJI ? DRUM.length + code - EMOJI_BASE : 0);
const codeAt = (pos: number): number => (pos < DRUM.length ? DRUM[pos] : EMOJI_BASE + pos - DRUM.length);
const offDrum = (pos: number) => pos >= DRUM.length;
const nextFlap = (pos: number) => (offDrum(pos) ? 0 : (pos + 1) % DRUM.length);

interface Tile {
  pos: number; // index into DRUM
  target: number;
  nextAt: number;
  stepMs: number; // flap drop time for the current transition
  prog: number | null; // null when idle, else 0..1 through the current drop
  jump: number | null; // drum position the current flap lands on, when skipping the drum
  run: number; // flaps still to pass before dropping onto an emoji
  drawn: string; // last drawn state key, to skip unchanged tiles
}

type Halves = [top: HTMLCanvasElement, bottom: HTMLCanvasElement, topShaded: HTMLCanvasElement];

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

export class Board {
  private tiles: Tile[][];
  private halves = new Map<number, Halves>();
  private tw: number;
  private th: number;
  private gx: number;
  private gy: number;
  private ox: number;
  private oy: number;

  constructor(private ctx: CanvasRenderingContext2D, w: number, h: number) {
    // Gaps as at 6 x 22, shrinking in step with the tiles on a bigger board.
    this.gx = Math.max(2, Math.floor(Math.max(4, Math.floor(w / 240)) * Math.min(1, 22 / COLS)));
    this.gy = Math.max(3, Math.floor(Math.max(8, Math.floor(h / 70)) * Math.min(1, 6 / ROWS)));
    let tw = (w * 0.94 - this.gx * (COLS - 1)) / COLS;
    const th = Math.min(tw * 1.75, (h * 0.86 - this.gy * (ROWS - 1)) / ROWS);
    tw = Math.min(tw, th / 1.75);
    this.tw = Math.floor(tw);
    this.th = Math.floor(th / 2) * 2;
    this.ox = Math.floor((w - (this.tw * COLS + this.gx * (COLS - 1))) / 2);
    this.oy = Math.floor((h - (this.th * ROWS + this.gy * (ROWS - 1))) / 2);
    this.tiles = Array.from({ length: ROWS }, () =>
      Array.from({ length: COLS }, () => ({ pos: 0, target: 0, nextAt: 0, stepMs: CLASSIC.stepMs, prog: null, jump: null, run: 0, drawn: "" })));
    for (const code of DRUM) this.halves.set(code, this.render(code));
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, w, h);
  }

  private render(code: number): Halves {
    const { tw, th } = this;
    const hh = th / 2;
    const [full, g] = canvas(tw, th);
    g.fillStyle = COLOR_TILES[code] ?? TILE;
    g.fillRect(0, 0, tw, th);
    const ch = CODE_TO_CHAR[code];
    const emoji = CODE_TO_EMOJI[code];
    if (emoji) {
      const style = emoji.style === "colour" && !systemDraws(emoji.glyph) ? "mono" : emoji.style;
      const font = `${style === "mono" ? "bold " : ""}${Math.round(Math.min(tw * 0.9, th * 0.56))}px ${EMOJI_FONT[style]}`;
      g.font = font;
      g.fillStyle = GLYPH; // colours a single-colour font; a colour font ignores it
      g.textAlign = "center";
      g.textBaseline = "middle";
      // The emoji selector (U+FE0F) asks for colour, so the browser would skip the one-colour font for it.
      const glyph = style === "mono" ? emoji.glyph.replace(/\ufe0f/g, "") : emoji.glyph;
      g.fillText(glyph, tw / 2, hh + th / 40);
      this.whenLoaded(code, font, glyph);
    } else if (ch && ch !== " ") {
      g.fillStyle = GLYPH;
      g.font = `bold ${Math.round(th * 0.62)}px "Helvetica Neue", Arial, "DejaVu Sans", sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.save();
      g.translate(tw / 2, hh + th / 40);
      g.scale(0.88, 1); // condensed, closer to split-flap lettering
      g.fillText(ch, 0, 0);
      g.restore();
    }
    g.fillStyle = SEAM;
    g.fillRect(0, hh - 1, tw, Math.max(2, Math.round(th / 60)));
    const [top, tg] = canvas(tw, hh);
    tg.drawImage(full, 0, 0, tw, hh, 0, 0, tw, hh);
    const [bottom, bg] = canvas(tw, hh);
    bg.drawImage(full, 0, hh, tw, hh, 0, 0, tw, hh);
    const [shaded, sg] = canvas(tw, hh);
    sg.drawImage(top, 0, 0);
    sg.fillStyle = "rgba(0,0,0,0.35)";
    sg.fillRect(0, 0, tw, hh);
    return [top, bottom, shaded];
  }

  /** The flap images for a code, drawn the first time they're needed. */
  private face(code: number): Halves {
    let f = this.halves.get(code);
    if (!f) this.halves.set(code, (f = this.render(code)));
    return f;
  }

  /** An emoji drawn before its font arrived is drawn again once it has. */
  private whenLoaded(code: number, font: string, glyph: string): void {
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (!fonts || fonts.check(font, glyph)) return;
    fonts.load(font, glyph).then(() => {
      if (!fonts.check(font, glyph)) return;
      this.halves.delete(code);
      for (const row of this.tiles) for (const t of row) t.drawn = "";
    }, () => {});
  }

  /** Aim a moving module: once its run of flaps is used up, the next flap drops onto its emoji. */
  private aim(t: Tile): void {
    if (!offDrum(t.target) || t.jump !== null || t.pos === t.target) return;
    if (t.run > 0) t.run--;
    else t.jump = t.target;
  }

  /**
   * Flip to a new grid. With `direct`, each changed tile drops a single flap straight to its
   * new character with no stagger, like a clock's digit drum. The countdown needs this: the
   * full drum only turns forward, so 9 to 8 would take a whole revolution (several seconds).
   * Otherwise the transition plan sets each module's start delay and flap speed.
   */
  set(grid: Grid, now: number, direct = false, how: Plan = CLASSIC): void {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = this.tiles[r][c];
        const target = posOf(grid[r]?.[c]);
        // About as many flaps as a letter would pass, so emoji don't settle ahead of the words around them.
        if (target !== t.target && offDrum(target)) t.run = 4 + Math.floor(Math.random() * DRUM.length * 0.5);
        t.target = target;
        if (direct) {
          const heading = t.jump ?? (t.prog === null ? t.pos : -1);
          if (t.target === heading) continue;
          if (t.jump !== null) t.pos = t.jump;
          if (t.target === t.pos) {
            t.jump = t.prog = null;
            continue;
          }
          t.jump = t.target;
          t.prog = 0;
          t.nextAt = now;
          t.stepMs = CLASSIC.stepMs;
        } else if (t.target !== t.pos && t.prog === null) {
          t.prog = 0;
          t.nextAt = now + how.delay(r, c);
          t.stepMs = how.stepMs;
          this.aim(t);
        }
      }
    }
  }

  /** Show a grid at once, with no flapping, as if the board had been sitting on it. */
  place(grid: Grid): void {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = this.tiles[r][c];
        t.pos = t.target = posOf(grid[r]?.[c]);
        t.prog = t.jump = null;
      }
    }
  }

  /** Put every idle tile on a random flap, so the next set() flips in from a jumble. */
  scramble(): void {
    for (const row of this.tiles) {
      for (const t of row) {
        if (t.prog === null) t.pos = t.target = Math.floor(Math.random() * DRUM.length);
      }
    }
  }

  busy(): boolean {
    return this.tiles.some((row) => row.some((t) => t.prog !== null));
  }

  /** Advance animation; returns column fractions (0 left, 1 right) of flaps that landed, for sound. */
  update(now: number): number[] {
    const landed: number[] = [];
    for (const row of this.tiles) {
      row.forEach((t, c) => {
        if (t.prog === null || now < t.nextAt) return;
        t.prog = (now - t.nextAt) / t.stepMs;
        while (t.prog !== null && t.prog >= 1) {
          t.pos = t.jump ?? nextFlap(t.pos);
          t.jump = null;
          landed.push(COLS > 1 ? c / (COLS - 1) : 0.5);
          if (t.pos === t.target) {
            t.prog = null;
            break;
          }
          this.aim(t);
          t.nextAt += t.stepMs;
          t.prog = (now - t.nextAt) / t.stepMs;
        }
      });
    }
    return landed;
  }

  /** Redraw only tiles whose visible state changed; TV browsers are slow at full-screen fills. */
  draw(): void {
    const { ctx, tw, th } = this;
    const hh = th / 2;
    this.tiles.forEach((row, r) => {
      const y = this.oy + r * (th + this.gy);
      row.forEach((t, c) => {
        const p = t.prog !== null && t.prog > 0 ? t.prog : 0;
        const key = `${t.pos}:${t.jump}:${p.toFixed(2)}`;
        if (key === t.drawn) return;
        t.drawn = key;
        const x = this.ox + c * (tw + this.gx);
        const cur = this.face(codeAt(t.pos));
        if (p === 0) {
          ctx.drawImage(cur[0], x, y);
          ctx.drawImage(cur[1], x, y + hh);
          return;
        }
        const nxt = this.face(codeAt(t.jump ?? nextFlap(t.pos)));
        ctx.drawImage(nxt[0], x, y);
        ctx.drawImage(cur[1], x, y + hh);
        if (p < 0.5) {
          const fh = Math.max(1, Math.round(hh * (1 - 2 * p)));
          ctx.drawImage(cur[2], x, y + hh - fh, tw, fh);
        } else {
          const fh = Math.max(1, Math.round(hh * (2 * p - 1)));
          ctx.drawImage(nxt[1], x, y + hh, tw, fh);
        }
      });
    });
  }
}
