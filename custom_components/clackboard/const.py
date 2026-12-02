DOMAIN = "clackboard"
STYLES = ["classic", "wave", "curtain", "drift", "random"]
SPEEDS = ["slow", "normal", "fast"]
ENTRANCES = ["flip", "instant", "scramble"]
EMOJI_STYLES = ["mono", "colour"]
EMOJI_ALIASES = {"color": "colour"}
# Board size: Vestaboard's 6 x 22 by default; a post can change it, and it stays until changed again.
DEFAULT_ROWS, DEFAULT_COLS = 6, 22
MAX_ROWS, MAX_COLS = 24, 64
TIMES_UP_SECONDS = 30  # the board shows TIME'S UP this long; the timer attribute clears after it
CONF_PRESENCE = "presence"
CONF_HOLD = "hold"
DEFAULT_HOLD = 10  # minutes the board stays on after the last presence sensor clears
