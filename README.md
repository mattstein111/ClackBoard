# ClackBoard

A split-flap message board app for smart TVs. Messages come from Home Assistant, and every flip clacks.

[![ClackBoard flipping to the Toronto weather](docs/demo.gif)](docs/demo.mp4)

*Click for the [video with sound](docs/demo.mp4).*

## Features

- 22 x 6 board with letters, digits, punctuation, and colour tiles
- Each module flips forward through its drum, staggered like a real board
- Synthesised flap clacks, panned left to right, with no sample files needed
- Talks to Home Assistant directly over its WebSocket API, with no MQTT or extra services
- Accepts plain text, colour tags, or the Vestaboard Read/Write API character grid
- One web codebase, targeting Samsung Tizen TVs and Google TV

## How it works

The app connects out to Home Assistant and watches one entity, by default `input_text.clackboard_message`. When that entity's state changes, the board flips to the new message. Anything in Home Assistant that can set a text helper can drive the board: automations, scripts, dashboards, or voice.

```yaml
action: input_text.set_value
target:
  entity_id: input_text.clackboard_message
data:
  value: "GOOD MORNING"
```

## Setup

1. In Home Assistant, create a **Text** helper named `clackboard_message`, and set its maximum length to 255.
2. Create a long-lived access token (Profile, Security).
3. Copy `.env.example` to `.env` and fill it in.
4. Build:

```sh
npm install
npm run build          # dist/ for any browser
npm run build:tizen    # dist/ plus the Tizen config.xml
```

`.env` is baked into `dist/app.js` at build time. Never publish a build that contains your token.

## Development

```sh
npm run dev                      # rebuild on change
node tools/mock-ha.mjs           # fake Home Assistant on :8123; type a message + Enter to push it
# open http://localhost:8123/?ha=http://localhost:8123&token=dev
```

URL parameters override `.env` for testing: `ha`, `token`, `entity`, `message`, `demo`, `mute`.

## Messages

| Input | Example |
|---|---|
| Plain text, word-wrapped and centred | `HAVE A GREAT DAY` |
| Line breaks | `LINE ONE\nLINE TWO` |
| Colour tiles | `{red}{orange}{yellow}{green}{blue}{violet}{white}{black}` |
| Character codes | `{63}` |
| Character grid (6 rows x 22 codes) | `{"characters": [[0, 8, 5, ...], ...]}` |

Home Assistant text helpers hold at most 255 characters, so a full character grid will not fit in one.

## Platforms

| Platform | Status |
|---|---|
| Any modern browser | Works |
| Samsung Tizen (2018 and later) | Packaging config in `tizen/`; not yet tested on a TV |
| Google TV / Android TV | Planned: a thin WebView app |

## License

MIT, see [LICENSE](LICENSE).

## Disclaimer

ClackBoard is an independent hobby project. It is not affiliated with, endorsed by, or sponsored by Vestaboard, Inc. Vestaboard is a trademark of its owner, mentioned here only to describe compatibility with its message format.
