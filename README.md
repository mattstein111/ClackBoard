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
2. Create a long-lived access token (your profile, **Security** tab).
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

URL parameters override saved settings and `.env` for testing: `ha`, `token`, `entity`, `message`, `demo`, `mute`.

## Install on Google TV or Android TV

> Not yet tested on a device. Menu names vary by model.

Works on Android TV 6.0 and later, including NVIDIA Shield, Chromecast with Google TV, and Google TV Streamer. You need a computer with [adb](https://developer.android.com/tools/releases/platform-tools) on the same network.

1. **Build the APK.** Requires JDK 17 and the Android SDK (`ANDROID_HOME` set).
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

ClackBoard appears in the TV's apps row. To update it, rebuild and repeat step 4.

Notes:

- The APK is signed with your local debug key. Installing a build from a different computer requires uninstalling the old one first.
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

- Only admin users can listen for custom events, so the access token must belong to an admin user.
- Events are not stored. A timer started while the TV is off or reconnecting does not appear.

## Platforms

| Platform | Status |
|---|---|
| Any modern browser | Works |
| Samsung Tizen (2018 and later) | Packaging config in `tizen/`; not yet tested on a TV |
| Google TV / Android TV (NVIDIA Shield, Chromecast with Google TV, Google TV Streamer) | WebView app in `android/`; not yet tested on a device |
| Apple TV (tvOS 17 and later) | Native app in `tvos/`; tested in the Apple TV simulator, not yet on a device |

## Install on a Samsung TV (Tizen)

> Not yet tested on a real TV. Menu names vary by model year; these steps follow Samsung's standard developer flow.

You need a Samsung smart TV from 2018 or later, a computer on the same network, and a Samsung account.

1. **Enable Developer Mode on the TV.** Open the **Apps** panel and enter `1 2 3 4 5` on the remote (or on-screen number pad). Switch **Developer Mode** on, set **Host PC IP** to your computer's IP address, then turn the TV off and on again.
2. **Install [Tizen Studio](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/installing-tv-sdk.html)** on your computer. In its Package Manager, add the **Samsung TV Extensions** and **Samsung Certificate Extension**.
3. **Connect to the TV.**
   ```sh
   sdb connect <TV_IP>
   ```
4. **Create a Samsung certificate.** In Tizen Studio, open **Tools → Certificate Manager**, create a new **Samsung** certificate profile (TV), and sign in with your Samsung account when asked. With the TV connected, its device ID (DUID) is added automatically. Note the profile name.
5. **Build, package, and install.**
   ```sh
   npm install
   npm run build:tizen
   tizen package -t wgt -s <PROFILE_NAME> -- dist
   tizen install -n ClackBoard.wgt -s <TV_IP>:26101 -- dist
   tizen run -p ClckBrd001.ClackBoard -s <TV_IP>:26101
   ```

ClackBoard then appears in the TV's app list. To update it, rebuild and repeat step 5.

Notes:

- The app runs only while open in normal TV mode. On The Frame it does not run in Art Mode.
- The certificate is tied to that TV. A different TV needs its device ID added to the certificate.
- If you built with a `.env`, the `.wgt` contains your Home Assistant token. Do not share it.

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

In the simulator, launch arguments override `Config.plist`, like the web app's URL parameters: `-ha <url> -token <token> -entity <id> -message <text> -demo 1 -mute 1`. For example, against the mock Home Assistant:

```sh
node ../tools/mock-ha.mjs   # in a second terminal, from tvos/
xcrun simctl install booted build/Build/Products/Debug-appletvsimulator/ClackBoard.app
xcrun simctl launch booted com.example.clackboard -ha http://localhost:8123 -token dev
```

## License

MIT, see [LICENSE](LICENSE).

## Disclaimer

ClackBoard is an independent hobby project. It is not affiliated with, endorsed by, or sponsored by Vestaboard, Inc. Vestaboard is a trademark of its owner, mentioned here only to describe compatibility with its message format.
