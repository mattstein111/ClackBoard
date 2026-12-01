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
- One web codebase for Samsung Tizen TVs and Google TV, plus a native Apple TV app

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
2. Create a long-lived access token (your profile, **Security** tab). A regular user is enough for messages, but timers need an admin user (see [Timers](#timers)). Consider a dedicated user for the board with **Can only log in from the local network** turned on, so you can revoke it on its own.
3. Build and install ClackBoard for your TV (see the install sections below):

```sh
npm install
npm run build          # dist/ for any browser
npm run build:tizen    # dist/ plus the Tizen config.xml
npm run build:android  # ClackBoard.apk
```

4. The first time ClackBoard opens, it shows a setup screen. Enter your Home Assistant address (for example `http://homeassistant.local:8123`), the token, and the entity, then select **Connect**. ClackBoard checks the connection before saving, and keeps the settings on the TV.

A token is long to type with a remote. Typing with your phone is easier: the Google TV app's keyboard works on Google TV and Android TV, and the SmartThings app's remote has a keyboard for Samsung TVs. Both let you paste.

Press **OK** on the remote (or tap the board on a phone or tablet) to change the settings later. On a touchscreen, tap outside the settings panel to close it.

To skip the setup screen on your own builds, copy `.env.example` to `.env` and fill it in before building. `.env` is baked into `dist/app.js`, so never share a build made with it.

## Development

```sh
npm run dev                      # rebuild on change
node tools/mock-ha.mjs           # fake Home Assistant on :8123; type a message + Enter to push it,
                                 # or /timer 90, /pause, /resume, /cancel
# open http://localhost:8123/?ha=http://localhost:8123&token=dev
```

To hear a change to `src/sound.ts` without a TV, render it to a WAV file: `node tools/sound-render.mjs out.wav board 25` renders all modules changing at 25 fps; the scenes are `board`, `word` (one row) and `tick` (one module).

URL parameters override saved settings and `.env` for testing: `ha`, `token`, `entity`, `message`, `demo`, `mute`, `transition`, `speed`, `entrance`, `rows`, `cols`.

### Releases

HACS installs from GitHub releases, so a merge to `main` reaches nobody until it is released. One version covers the integration and every app.

1. Bump it on a branch and merge: `node tools/version.mjs set 0.3.0` (CI fails if the files disagree).
2. Run **Actions > Release > Run workflow**. It drafts release `v0.3.0` with notes from the merged pull requests and the Android APK attached.
3. Edit the notes so they say what changed for users and anything they must do, then publish. Home Assistant shows them in the update dialog.

## Install on Google TV or Android TV

> Not yet tested on a device. Menu names vary by model.

Works on Android TV 6.0 and later, including NVIDIA Shield, Chromecast with Google TV, and Google TV Streamer. You need a computer with [adb](https://developer.android.com/tools/releases/platform-tools) on the same network.

1. **Get the APK.** Download `ClackBoard-<version>.apk` from the [latest release](https://github.com/paulmona/ClackBoard/releases/latest), or build it yourself. Building requires JDK 17 and the Android SDK (`ANDROID_HOME` set).
   ```sh
   npm install
   npm run build:android     # writes ClackBoard.apk
   ```
2. **Enable developer options on the TV.** Go to **Settings → System → About** (Shield: **Settings → Device Preferences → About**) and select **Build** (or **Android TV OS build**) seven times.
3. **Turn on debugging over the network.**
   - **Shield and older Android TV:** in **Developer options**, turn on **Network debugging** (or **USB debugging**), then run `adb connect <TV_IP>:5555`.
   - **Google TV (Android 11+):** in **Developer options**, turn on **Wireless debugging**, choose **Pair device with pairing code**, then run `adb pair <TV_IP>:<PAIR_PORT>` with the code shown, followed by `adb connect <TV_IP>:<PORT>`.
4. **Install.** Accept the prompt on the TV the first time.
   ```sh
   adb install -r ClackBoard.apk
   ```

ClackBoard appears in the TV's apps row. To update it, get the new APK and repeat step 4.

Notes:

- Release APKs share one signing key, so each installs over the last. A build of your own is signed with your local debug key; switching between the two requires uninstalling first.
- If you built with a `.env`, the APK contains your Home Assistant token. Do not share it.

## Messages

| Input | Example |
|---|---|
| Plain text, word-wrapped and centred | `HAVE A GREAT DAY` |
| Line breaks | `LINE ONE\nLINE TWO` |
| Colour tiles | `{red}{orange}{yellow}{green}{blue}{violet}{white}{black}` |
| Character codes | `{63}` |
| Character grid (6 rows x 22 codes) | `{"characters": [[0, 8, 5, ...], ...]}` |

Home Assistant text helpers hold at most 255 characters, so a full character grid will not fit in one.

## Board size

The board is 6 rows by 22 columns, like a Vestaboard, until something changes it. A bigger panel can show a lot more, and a small one can show a few big letters. Tiles keep their shape and fill the screen as far as they can.

- **With the integration:** add `rows` and `cols` to `clackboard.post`. The size belongs to that message and takes effect when the message shows, not when it is posted. A sized message queued behind an alert leaves the board alone until its turn, and ambient messages of different sizes each show at their own size as they rotate. The board then keeps the size until a message with a different one shows, and it survives a Home Assistant restart. Each board has its own size, shown in its sensor's `rows` and `cols` attributes, so the TV picks it up every time it switches to the board.
- A character grid carries its own size, so posting one sets the board to the grid's size.
- **With a text helper:** send JSON, `{"text": "...", "rows": 10, "cols": 40}`, or a character grid of any size, which carries its own size. The TV keeps the size until the app restarts.
- A message without a size keeps the current one. A size that is already showing changes nothing, so it is fine to send the size with every message.
- A real change rebuilds the board blank, and the message arrives with its entrance (see below).
- Limits are 1 to 24 rows and 1 to 64 columns. Plain text wraps to the current width.
- Content sources (weather, calendar and so on) still lay out for 22 x 6, centred on a bigger board.
- The Apple TV app stays 6 x 22 for now.

## Emoji

Put emoji straight into a message, `PACKAGE 📦 AT THE DOOR` or `HAPPY HALLOWEEN 🎃`, and each one takes a tile. A split-flap drum only has the flaps it was built with, so an emoji module flips through a run of letters like its neighbours and then drops onto the emoji, clack and all. Skin tones, flags, keycaps (1️⃣) and joined emoji (👨‍👩‍👧) each count as one.

- **Styles:** `mono` draws the emoji in one colour, like the letters painted on a flap (the default). `colour` (or `color`) draws the usual full-colour emoji.
- **Choosing:** set the default for a TV with `CLACKBOARD_EMOJI` in `.env` when you build (or `?emoji=` in a browser). A message can pick its own: `"emoji": "colour"` in JSON, or the `emoji` field of `clackboard.post`.
- **In a character grid**, a cell can be a string as well as a code: an emoji, or a character, e.g. `[["🎃", "A", 1]]`.
- `mono` uses Google's Noto Emoji, bundled (SIL Open Font License), so every TV draws it the same. `colour` uses the TV's own emoji font, which Tizen, Google TV and Apple TV all ship, so it looks like that TV's emoji. An emoji newer than the TV's font is drawn in mono instead of as an empty box. See `src/fonts/README.md`.
- Content sources (weather, calendar and so on) still drop emoji, as before.

## Transitions

How the board flips to a new message. Pick a default on the setup screen (select a button, or press left and right on it); it applies straight away.

| Transition | Looks like |
|---|---|
| Classic | Every module starts at a slightly random moment (the default) |
| Wave | A diagonal sweep from the top left |
| Curtain | Opens from the centre outward |
| Drift | Column by column, left to right, each column with its own lag |
| Random | A different one of the above for each message |

Speed is slow, normal or fast. A message can override both by being JSON:

```json
{"text": "GOOD MORNING", "transition": "curtain", "speed": "slow"}
```

Timer countdowns always flip digit by digit, whatever the transition.

### Entrance

How the first message arrives when the app starts, for example when an automation switches the TV from Art Mode back to the board. Later messages flip as usual.

| Entrance | Looks like |
|---|---|
| `flip` | Flips in from a blank board (the default) |
| `instant` | Already in place, as if the board had been showing it all along |
| `scramble` | Every tile starts on a random flap, then flips to the message |

Set it in the message, `{"text": "GOOD MORNING", "entrance": "instant"}`, or with the integration's `entrance` field. A blank message doesn't count as the first one, so blanking the board before switching to it still works.

The Apple TV app has no setup screen yet, so it reads its default from the `Transition` and `Speed` keys in `Config.plist`. In the simulator, the `-transition` and `-speed` launch arguments override them.

## Home Assistant integration

The `input_text` helper is the simple way to drive the board. The ClackBoard integration is the better one once several automations want the screen: it keeps a message queue with priorities, rotates ambient content, and has no 255-character limit, so a full board of colour tiles fits.

### Install

1. In HACS, open the menu, choose **Custom repositories**, and add `https://github.com/paulmona/ClackBoard` as an **Integration**. Install **ClackBoard** and restart Home Assistant.
2. Go to **Settings > Devices & services > Add integration** and add **ClackBoard**. Give the board a name, usually its room. Add ClackBoard again for each TV in another room: every board has its own queue, content sources, timer and presence settings.
3. In the TV app's setup screen, set the entity to that board's sensor, for example `sensor.bedroom_board`. Check **Settings > Devices & services > ClackBoard** for the exact name; putting the device in an area can add the area to it. On Apple TV, set `CLACKBOARD_ENTITY` in `Config.plist` instead. Messages and timers both work with a regular (non-admin) user.

To install without HACS, copy `custom_components/clackboard` into your Home Assistant `config/custom_components/` folder.

### Posting messages

| Priority | Behaviour | Default duration |
|---|---|---|
| `alert` | Shows at once, interrupting anything else; the newest alert wins | 1 minute |
| `normal` | Shows once, in turn, after any alerts | 2 minutes |
| `ambient` | Rotates on the cadence whenever nothing else is queued | Until cleared or replaced |

Posting again with the same `id` replaces that message in place, so a weather automation can update its own slot without checking what else is on the board:

```yaml
action: clackboard.post
data:
  id: weather
  priority: ambient
  message: "COLLINGWOOD\nSUNNY 20°"
```

```yaml
action: clackboard.post
data:
  priority: alert
  duration: 30
  message: "{red} SOMEONE AT THE DOOR {red}"
  transition: curtain
```

`message` takes the same formats as the text helper (text, colour tags, JSON, or a 6 x 22 character grid as a list). `transition` and `speed` override the board's style for that message. `clackboard.clear` removes a message by `id`, or everything without one.

Without a target, every action goes to every board. To reach one board, target its sensor, its device, or an area, floor or label it is in:

```yaml
action: clackboard.post
target:
  entity_id: sensor.kitchen_board
data:
  message: "DINNER IS READY"
```

### Content sources

Ready-made content, added without YAML: open **Settings > Devices & services > ClackBoard** and use the **Add** buttons on the board you want it on (weather, now playing, calendar, sports, quote of the day, countdown). Each one keeps its own message in the queue up to date.

| Source | Shows | Needs |
|---|---|---|
| Weather | Title, condition, now, today's high and low, wind | Any `weather` entity |
| Now playing | Song (tidied, up to two rows) and artist while playing; leaves 30 seconds after playback stops | One or more `media_player` entities |
| Calendar | The next event with its day and time, or today's agenda | Any `calendar` entity |
| Sports | Score and game clock, or the start time before the game | The [Team Tracker](https://github.com/vasqued2/ha-teamtracker) integration from HACS |
| Quote of the day | A different short quote each day, from a list built into the integration | Nothing |
| Countdown | Days until a date; leaves the board after it | Nothing |

Every source also has:

- **Priority:** usually ambient, so it rotates with the rest. Normal shows once each time the content changes; alert interrupts.
- **Rotation weight:** how long it stays compared with other ambient content (2 shows twice as long).
- **Active from / until:** an optional daily window, for example weather only in the mornings.

Text is fitted to 22 x 6: long words split, extra rows are dropped, and characters the board has no flap for (accents, emoji) are removed or simplified.

### Presence

A board can show content only while someone is in the room. Open the board under **Settings > Devices & services > ClackBoard**, choose **Configure**, and pick one or more motion, occupancy or presence sensors, plus a hold time (10 minutes by default).

- The room counts as occupied while any sensor is on, and for the hold time after the last one clears.
- While it is empty, the board is blank except for alerts, so a doorbell still shows. Normal messages wait until someone comes back; ambient content keeps updating in the background.
- Sensors that are unavailable are ignored, and if none of them report, the board stays on.

The board's **Occupied** sensor follows this, so an automation can switch a Frame TV between ClackBoard and Art Mode.

### Entities

Per board, named after it (shown here for a board called Kitchen):

| Entity | Does |
|---|---|
| `sensor.kitchen_board` | What the TV watches. Its state names what is showing (a source's title, the `id` a message was posted with, or `idle`); the `id`, message, timer and queue are attributes, kept out of history |
| `binary_sensor.kitchen_occupied` | On while the board shows content; see Presence. Always on without presence sensors |
| `switch.kitchen_rotation` | Turns ambient rotation on or off |
| `number.kitchen_rotation_cadence` | Seconds each ambient message shows before the next |

The queue survives Home Assistant restarts.

### Timers

`clackboard.timer_start` (with a `duration`), `clackboard.timer_pause`, `clackboard.timer_resume` and `clackboard.timer_cancel` drive a board's timer; like `post`, they take an optional target. The integration keeps the timer in the sensor, so unlike `clackboard_timer` events, it needs no admin token, and a TV that turns on mid-timer picks it up.

## Timers

ClackBoard runs its own timers. Home Assistant only has to tell it to start one, which it does by firing a `clackboard_timer` event. While a timer runs, the board shows a live countdown, flipping one flap per second like a clock. When it is paused, the board says so. When it runs out, an old-school kitchen-timer bell rings for a few seconds and the board shows TIME'S UP for 30 seconds, then the last message returns. Press **OK** (or tap the screen) to silence the bell and bring the message back straight away. Messages that arrive during a timer wait until it ends.

| Event data | Does |
|---|---|
| `action: start`, `duration: 600` (seconds), `"10:00"`, or `{minutes: 10}` | Starts or restarts the timer |
| `action: pause` / `resume` / `cancel` | Pauses, resumes, or cancels it |

This script starts a timer, so you can run it from a dashboard button or the Home Assistant phone app:

```yaml
script:
  clackboard_timer:
    alias: ClackBoard timer
    fields:
      duration:
        name: Duration
        required: true
        selector:
          duration: {}
    sequence:
      - event: clackboard_timer
        event_data:
          action: start
          duration: "{{ duration }}"
```

This automation adds voice commands through Assist, such as "start a board timer for 10 minutes" or "cancel the board timer". The phrase says "board timer" so that it does not collide with Assist's built-in timers.

```yaml
automation:
  - alias: ClackBoard timer by voice
    triggers:
      - trigger: conversation
        command: "(start|set) [a] board timer for {minutes} minute[s]"
        id: start
      - trigger: conversation
        command: "(cancel|stop) [the] board timer"
        id: cancel
    actions:
      - event: clackboard_timer
        event_data:
          action: "{{ trigger.id }}"
          duration: "{{ (trigger.slots.minutes | default(0) | int(0)) * 60 }}"
      - set_conversation_response: "Done."
```

Notes:

- Only admin users can listen for custom events, so timers need a token from an admin user. Messages work with a regular user; with one, timers simply never start.
- Events are not stored. A timer started while the TV is off or reconnecting does not appear.

## Platforms

| Platform | Status |
|---|---|
| Any modern browser | Works |
| Samsung Tizen (2018 and later) | Packaging config in `tizen/`; not yet tested on a TV |
| Google TV / Android TV (NVIDIA Shield, Chromecast with Google TV, Google TV Streamer) | WebView app in `android/`; not yet tested on a device |
| Apple TV (tvOS 17 and later) | Native app in `tvos/`; tested in the Apple TV simulator, not yet on a device |

## Install on a Samsung TV (Tizen)

> Tested by a user on a 2024 Frame (QN75LS03D, Tizen 8). Menu names vary by model year.

You need a Samsung smart TV from 2018 or later, a computer on the same network, and a Samsung account.

1. **Enable Developer Mode on the TV.** The TV must be online and signed in to a Samsung account first, or the Developer Mode popup does not appear. Open the **Apps** panel and enter `1 2 3 4 5` on the remote (or on-screen number pad). On 2024 models, open **Apps**, scroll to the end, select the gear (**App Settings**), then enter `1 2 3 4 5` on the on-screen **123** keypad. Switch **Developer Mode** on and set **Host PC IP** to your computer's IP address.
2. **Reboot the TV for real.** Developer Mode, and the connection on port 26101, only start after a full boot. On The Frame the power button only switches to standby, even when held. To force a reboot, hold `KEY_POWER` for about 6 seconds over the TV's network remote API, for example with the [samsungtvws](https://github.com/xchwarze/samsung-tv-ws-api) Python library:
   ```python
   from samsungtvws import SamsungTVWS
   SamsungTVWS("<TV_IP>").hold_key("KEY_POWER", 6)
   ```
   If `sdb connect` in step 4 is refused on port 26101, the TV has not really rebooted.
3. **Install [Tizen Studio](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html)** (or the Tizen CLI) on your computer. In its Package Manager, add the **Samsung TV Extensions** and **Samsung Certificate Extension** one at a time; installing them together can fail. On an Apple silicon Mac, the tools need Rosetta, and the Package Manager needs the Java 8 bundled with Tizen Studio (it fails on Java 17).
4. **Connect to the TV.**
   ```sh
   sdb connect <TV_IP>
   ```
5. **Create a Samsung certificate.** In Tizen Studio, open **Tools → Certificate Manager**, create a new **Samsung** certificate profile (TV), and sign in with your Samsung account when asked. Sign in while Certificate Manager is waiting: the sign-in redirects to `localhost:4794`, and the callback fails otherwise. With the TV connected, its device ID (DUID) is added automatically. Before packaging, check the profile has both an **author** and a **distributor** certificate; the distributor certificate can be missing after the first attempt. Note the profile name.
6. **Build, package, and install.**
   ```sh
   npm install
   npm run build:tizen
   tizen package -t wgt -s <PROFILE_NAME> -- dist
   tizen install -n ClackBoard.wgt -s <TV_IP>:26101 -- dist
   tizen run -p ClckBrd001.ClackBoard -s <TV_IP>:26101
   ```

ClackBoard then appears in the TV's app list. To update it, rebuild and repeat step 6.

To skip typing the token on the TV, build with your settings baked in: set `CLACKBOARD_HA_URL` and `CLACKBOARD_HA_TOKEN` in `.env` (see `.env.example`) before `npm run build:tizen`.

Notes:

- The app runs only while open in normal TV mode. On The Frame it does not run in Art Mode.
- The certificate is tied to that TV. A different TV needs its device ID added to the certificate.
- If you built with a `.env`, the `.wgt` contains your Home Assistant token. Do not share it.

### The Frame: show messages, then go back to Art Mode

> Contributed by a user with a 2024 Frame. Replace `<tv>` and `<TV_IP>` with your own.

This uses the [SamsungTV Smart](https://github.com/ollo69/ha-samsungtv-smart) custom integration (HACS), which can switch Art Mode directly. Sending `KEY_POWER` is not a reliable way to do it.

`media_player.play_media` with type `app` launches ClackBoard, straight from Art Mode:

```yaml
action: media_player.play_media
target:
  entity_id: media_player.<tv>
data:
  media_content_type: app
  media_content_id: ClckBrd001.ClackBoard
```

The integration reports TV/HDMI as the source for every app, so Home Assistant cannot tell whether ClackBoard is still on screen. The TV can: `http://<TV_IP>:8001/api/v2/applications/ClckBrd001.ClackBoard` returns `"visible": true` while ClackBoard is showing. Poll it with a REST sensor:

```yaml
binary_sensor:
  - platform: rest
    name: ClackBoard visible
    resource: http://<TV_IP>:8001/api/v2/applications/ClckBrd001.ClackBoard
    value_template: "{{ value_json.visible }}"
    scan_interval: 30
```

Then show the board when a message arrives, and go back to Art Mode after five quiet minutes, but only if ClackBoard is still showing (so you do not interrupt someone who switched to watching something):

```yaml
alias: ClackBoard show, then Art Mode
mode: restart
triggers:
  - trigger: state
    entity_id: input_text.clackboard_message
actions:
  - action: media_player.play_media
    target:
      entity_id: media_player.<tv>
    data:
      media_content_type: app
      media_content_id: ClckBrd001.ClackBoard
  - delay: "00:05:00"
  - condition: state
    entity_id: binary_sensor.clackboard_visible
    state: "on"
  - action: samsungtv_smart.set_art_mode
    target:
      entity_id: media_player.<tv>
```

## Install on Apple TV

tvOS has no web view, so the Apple TV version is a native Swift app in `tvos/` that behaves the same as the web app: same layout, drum order, timing, sound and Home Assistant connection.

The Apple TV app does not have the setup screen yet. It reads its settings from `Config.plist`, which is built into the app.

You need a Mac with Xcode, an Apple TV on the same network, and an Apple ID.

1. **Configure.** Copy `tvos/Config.example.plist` to `tvos/Config.plist` and fill in your Home Assistant URL, long-lived access token and entity. `Config.plist` is gitignored. Plain `http://` works for addresses on your local network.
2. **Open the project.** Open `tvos/ClackBoard.xcodeproj` in Xcode.
3. **Set up signing.** Select the **ClackBoard** target, open **Signing & Capabilities**, choose your team (sign in to your Apple ID under **Xcode > Settings > Accounts** if it is not listed), and change the bundle identifier to one of your own, such as `com.yourname.clackboard`. To keep these settings out of the project file, put them in `tvos/Local.xcconfig` (gitignored) instead:
   ```
   DEVELOPMENT_TEAM = ABCDE12345
   PRODUCT_BUNDLE_IDENTIFIER = com.yourname.clackboard
   ```
4. **Pair the Apple TV with Xcode.** On the Apple TV, open **Settings > Remotes and Devices > Remote App and Devices**. In Xcode, open **Window > Devices and Simulators**, select the Apple TV when it appears, click **Pair**, and enter the code shown on the TV.
5. **Run.** Choose the Apple TV as the run destination and press **Run** (Cmd-R). The first time, Xcode prepares the device, which can take a few minutes.

ClackBoard then stays on the Apple TV's home screen. The app keeps the screen awake while it is open.

Notes:

- **App expiry:** with a free Apple ID, apps you install this way stop launching after 7 days, and you need to run them from Xcode again. With a paid Apple Developer Program membership, they last a year.
- The app asks for local network access the first time it connects to Home Assistant. Allow it.
- [Timers](#timers) work the same as in the web app. To silence the bell, press the centre of the Siri Remote's clickpad (the remote's OK).
- The built app contains your token. Do not share it.

To build from the command line, or to try it in the Apple TV simulator:

```sh
cd tvos
xcodebuild -project ClackBoard.xcodeproj -scheme ClackBoard -sdk appletvsimulator \
  -derivedDataPath build CODE_SIGNING_ALLOWED=NO build
```

In the simulator, launch arguments override `Config.plist`, like the web app's URL parameters: `-ha <url> -token <token> -entity <id> -message <text> -demo 1 -mute 1 -transition <style> -speed <speed>`. For example, against the mock Home Assistant:

```sh
node ../tools/mock-ha.mjs   # in a second terminal, from tvos/
xcrun simctl install booted build/Build/Products/Debug-appletvsimulator/ClackBoard.app
xcrun simctl launch booted com.example.clackboard -ha http://localhost:8123 -token dev
```

## License

MIT, see [LICENSE](LICENSE).

## Disclaimer

ClackBoard is an independent hobby project. It is not affiliated with, endorsed by, or sponsored by Vestaboard, Inc. Vestaboard is a trademark of its owner, mentioned here only to describe compatibility with its message format.
