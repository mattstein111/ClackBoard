# ClackBoard

A split-flap message board for a TV, written in Python and pygame. Built to run on a Raspberry Pi 3 over HDMI, with a flap sound for every flip and Home Assistant integration over MQTT.

[![ClackBoard flipping to the Toronto weather](docs/demo.gif)](docs/demo.mp4)

*Click for the [video with sound](docs/demo.mp4).*

## Features

- 22 x 6 board with letters, digits, punctuation, and colour tiles
- Each module flips forward through its drum, staggered like a real board
- Synthesised flap clacks, panned left to right, with no sample files needed
- MQTT input with Home Assistant discovery (shows up as a text entity)
- Accepts plain text, colour tags, or the Vestaboard Read/Write API character grid

![Mid-flip](docs/flip.png)

## Run

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python -m clackboard --demo              # cycle sample messages
.venv/bin/python -m clackboard --message "HELLO"   # one message
.venv/bin/python -m clackboard --windowed --size 1280x720
```

Press `Esc` or `q` to quit. Use `--mute` to turn off sound.

Headless screenshots, handy for development:

```sh
.venv/bin/python -m clackboard --message "HELLO" --screenshot "out_{t}.png" --at 1500,7000
```

## Messages

| Input | Example |
|---|---|
| Plain text, word-wrapped and centred | `HAVE A GREAT DAY` |
| Line breaks | `LINE ONE\nLINE TWO` |
| Colour tiles | `{red}{orange}{yellow}{green}{blue}{violet}{white}{black}` |
| Character codes | `{63}` |
| JSON text | `{"text": "HELLO"}` |
| Character grid (6 rows x 22 codes) | `{"characters": [[0, 8, 5, ...], ...]}` |

## Home Assistant

Set the broker in the environment:

| Variable | Default |
|---|---|
| `CLACKBOARD_MQTT_HOST` | (none, MQTT off) |
| `CLACKBOARD_MQTT_PORT` | `1883` |
| `CLACKBOARD_MQTT_USER` | |
| `CLACKBOARD_MQTT_PASS` | |
| `CLACKBOARD_MQTT_PREFIX` | `clackboard` |

On connect, ClackBoard publishes a discovery config, so a **ClackBoard Message** text entity appears in Home Assistant. Setting its value sends a message to the board. Automations can also publish directly:

```yaml
action: mqtt.publish
data:
  topic: clackboard/message
  payload: "GOOD MORNING"
```

Topics: `clackboard/message` (in), `clackboard/state` (retained, current message), `clackboard/availability`.

## Raspberry Pi

ClackBoard targets Raspberry Pi OS Lite with no desktop. pygame draws straight to the display through SDL's KMS/DRM driver. A Pi 3 outputs 1080p, and a 4K TV upscales it.

## License

MIT, see [LICENSE](LICENSE).

## Disclaimer

ClackBoard is an independent hobby project. It is not affiliated with, endorsed by, or sponsored by Vestaboard, Inc. Vestaboard is a trademark of its owner, mentioned here only to describe compatibility with its message format.
