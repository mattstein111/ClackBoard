"""Split-flap character codes, colours, and text layout."""

ROWS, COLS = 6, 22

# Character codes, matching the Vestaboard Read/Write API format.
CODE_TO_CHAR = {0: " "}
CODE_TO_CHAR.update({i: chr(ord("A") + i - 1) for i in range(1, 27)})
CODE_TO_CHAR.update({27 + i: str(i + 1) for i in range(9)})
CODE_TO_CHAR.update({
    36: "0", 37: "!", 38: "@", 39: "#", 40: "$", 41: "(", 42: ")",
    44: "-", 46: "+", 47: "&", 48: "=", 49: ";", 50: ":", 52: "'",
    53: '"', 54: "%", 55: ",", 56: ".", 59: "/", 60: "?", 62: "°",
})
CHAR_TO_CODE = {c: k for k, c in CODE_TO_CHAR.items()}

COLOR_TILES = {
    63: (218, 41, 28),    # red
    64: (255, 117, 0),    # orange
    65: (255, 184, 28),   # yellow
    66: (0, 154, 68),     # green
    67: (0, 87, 184),     # blue
    68: (112, 47, 138),   # violet
    69: (255, 255, 255),  # white
    70: (0, 0, 0),        # black
}
COLOR_NAMES = {"red": 63, "orange": 64, "yellow": 65, "green": 66,
               "blue": 67, "violet": 68, "purple": 68, "white": 69, "black": 70}

# Order the flaps pass on the drum: each module only flips forward.
DRUM = sorted(CODE_TO_CHAR) + sorted(COLOR_TILES)
DRUM_POS = {code: i for i, code in enumerate(DRUM)}


def blank_board():
    return [[0] * COLS for _ in range(ROWS)]


def _tokens(text):
    """Split text into words; each word is a list of codes. {63} or {red} insert a colour tile."""
    words, cur, i = [], [], 0
    text = text.upper()
    while i < len(text):
        ch = text[i]
        if ch == "{":
            end = text.find("}", i)
            if end != -1:
                tag = text[i + 1:end].strip().lower()
                code = COLOR_NAMES.get(tag) or (int(tag) if tag.isdigit() else None)
                if code is not None and (code in CODE_TO_CHAR or code in COLOR_TILES):
                    cur.append(code)
                    i = end + 1
                    continue
        if ch == "\n":
            if cur:
                words.append(cur)
            words.append("\n")
            cur = []
        elif ch.isspace():
            if cur:
                words.append(cur)
            cur = []
        elif ch in CHAR_TO_CODE:
            cur.append(CHAR_TO_CODE[ch])
        i += 1
    if cur:
        words.append(cur)
    return words


def layout(text):
    """Word-wrap text to 22 x 6, centred horizontally and vertically like a split-flap board app."""
    lines, line = [], []
    for w in _tokens(text):
        if w == "\n":
            lines.append(line)
            line = []
            continue
        while len(w) > COLS:
            if line:
                lines.append(line)
                line = []
            lines.append(w[:COLS])
            w = w[COLS:]
        if line and len(line) + 1 + len(w) > COLS:
            lines.append(line)
            line = []
        line = line + [0] + w if line else list(w)
    if line:
        lines.append(line)
    lines = lines[:ROWS]
    board = blank_board()
    top = (ROWS - len(lines)) // 2
    for r, ln in enumerate(lines):
        left = (COLS - len(ln)) // 2
        for c, code in enumerate(ln):
            board[top + r][left + c] = code
    return board
