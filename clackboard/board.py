"""Split-flap board model and renderer."""

import random

import pygame

from .chars import CODE_TO_CHAR, COLOR_TILES, COLS, DRUM, DRUM_POS, ROWS, blank_board

BG = (12, 12, 12)
TILE = (24, 24, 24)
GLYPH = (240, 240, 236)
SEAM = (6, 6, 6)

STEP_MS = 60          # one flap drop
STAGGER_MS = 350      # max random start delay per module


class Tile:
    __slots__ = ("pos", "target", "next_at", "prog")

    def __init__(self):
        self.pos = 0          # index into DRUM
        self.target = 0
        self.next_at = 0
        self.prog = None      # None when idle, else 0..1 through the current drop


class Board:
    def __init__(self, size):
        w, h = size
        gap_x = max(4, w // 240)
        gap_y = max(8, h // 70)
        tw = (w * 0.94 - gap_x * (COLS - 1)) / COLS
        th = min(tw * 1.75, (h * 0.86 - gap_y * (ROWS - 1)) / ROWS)
        tw = min(tw, th / 1.75)
        self.tw, self.th = int(tw), int(th) // 2 * 2
        self.gx, self.gy = gap_x, gap_y
        bw = self.tw * COLS + gap_x * (COLS - 1)
        bh = self.th * ROWS + gap_y * (ROWS - 1)
        self.ox, self.oy = (w - bw) // 2, (h - bh) // 2
        self.tiles = [[Tile() for _ in range(COLS)] for _ in range(ROWS)]
        self._halves = {code: self._render(code) for code in DRUM}
        self.dirty = True

    def _render(self, code):
        tw, th = self.tw, self.th
        surf = pygame.Surface((tw, th))
        if code in COLOR_TILES:
            surf.fill(COLOR_TILES[code])
        else:
            surf.fill(TILE)
            ch = CODE_TO_CHAR[code]
            if ch != " ":
                font = pygame.font.Font(pygame.font.match_font("dejavusans", bold=True), int(th * 0.62))
                g = font.render(ch, True, GLYPH)
                g = pygame.transform.smoothscale(g, (int(g.get_width() * 0.88), g.get_height()))
                surf.blit(g, g.get_rect(center=(tw // 2, th // 2 + th // 40)))
        pygame.draw.line(surf, SEAM, (0, th // 2), (tw, th // 2), max(1, th // 60))
        top = surf.subsurface((0, 0, tw, th // 2)).copy()
        bot = surf.subsurface((0, th // 2, tw, th // 2)).copy()
        shade = pygame.Surface(top.get_size(), pygame.SRCALPHA)
        shade.fill((0, 0, 0, 90))
        top_dim = top.copy()
        top_dim.blit(shade, (0, 0))
        return top, bot, top_dim

    def set(self, codes, now):
        for r in range(ROWS):
            for c in range(COLS):
                t = self.tiles[r][c]
                t.target = DRUM_POS.get(codes[r][c], 0)
                if t.target != t.pos and t.prog is None:
                    t.prog = 0.0
                    t.next_at = now + random.randint(0, STAGGER_MS)

    def clear(self, now):
        self.set(blank_board(), now)

    def busy(self):
        return any(t.prog is not None for row in self.tiles for t in row)

    def codes(self):
        return [[DRUM[t.target] for t in row] for row in self.tiles]

    def update(self, now):
        """Advance animation. Returns column fractions of flaps that landed this frame (for sound)."""
        landed = []
        for row in self.tiles:
            for c, t in enumerate(row):
                if t.prog is None or now < t.next_at:
                    continue
                t.prog = (now - t.next_at) / STEP_MS
                while t.prog >= 1.0:
                    t.pos = (t.pos + 1) % len(DRUM)
                    landed.append(c / (COLS - 1))
                    if t.pos == t.target:
                        t.prog = None
                        break
                    t.next_at += STEP_MS
                    t.prog = (now - t.next_at) / STEP_MS
                self.dirty = True
        return landed

    def draw(self, screen):
        if not self.dirty:
            return False
        screen.fill(BG)
        tw, hh = self.tw, self.th // 2
        for r, row in enumerate(self.tiles):
            y = self.oy + r * (self.th + self.gy)
            for c, t in enumerate(row):
                x = self.ox + c * (tw + self.gx)
                cur = self._halves[DRUM[t.pos]]
                if t.prog is None or t.prog <= 0:
                    screen.blit(cur[0], (x, y))
                    screen.blit(cur[1], (x, y + hh))
                    continue
                nxt = self._halves[DRUM[(t.pos + 1) % len(DRUM)]]
                p = t.prog
                screen.blit(nxt[0], (x, y))
                screen.blit(cur[1], (x, y + hh))
                if p < 0.5:
                    fh = max(1, int(hh * (1 - 2 * p)))
                    screen.blit(pygame.transform.scale(cur[2], (tw, fh)), (x, y + hh - fh))
                else:
                    fh = max(1, int(hh * (2 * p - 1)))
                    screen.blit(pygame.transform.scale(nxt[1], (tw, fh)), (x, y + hh))
        self.dirty = self.busy()
        return True
