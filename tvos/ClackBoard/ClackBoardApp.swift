// Port of src/main.ts: a full-screen board fed by Home Assistant.
import SpriteKit
import SwiftUI

private let DEMO = [
  "HELLO",
  "{red}{orange}{yellow}{green}{blue}{violet}\nCLACKBOARD\n{violet}{blue}{green}{yellow}{orange}{red}",
  "THE BEST WAY TO PREDICT THE FUTURE IS TO INVENT IT",
]

/// Settings come from Config.plist (copied from Config.example.plist at build time). Launch
/// arguments override them for development, like the web app's URL parameters:
/// -ha <url> -token <token> -entity <id> -message <text> -demo 1 -mute 1 -transition <style> -speed <speed>
struct Settings {
  let haUrl: String
  let token: String
  let entity: String
  let message: String?
  let demo: Bool
  let mute: Bool
  let transitionArg: String? // launch argument, checked per message after the message's own choice
  let speedArg: String?
  let transition: String // default from Config.plist
  let speed: String

  static func load() -> Settings {
    var plist: [String: Any] = [:]
    if let url = Bundle.main.url(forResource: "Config", withExtension: "plist"),
       let data = try? Data(contentsOf: url),
       let dict = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: Any] {
      plist = dict
    }
    let args = UserDefaults.standard
    func value(_ arg: String, _ key: String) -> String {
      let v = args.string(forKey: arg) ?? (plist[key] as? String) ?? ""
      return v.trimmingCharacters(in: .whitespaces)
    }
    let entity = value("entity", "CLACKBOARD_ENTITY")
    let transition = (plist["Transition"] as? String)?.trimmingCharacters(in: .whitespaces)
    let speed = (plist["Speed"] as? String)?.trimmingCharacters(in: .whitespaces)
    return Settings(haUrl: value("ha", "CLACKBOARD_HA_URL"), token: value("token", "CLACKBOARD_HA_TOKEN"),
                    entity: entity.isEmpty ? "input_text.clackboard_message" : entity,
                    message: args.string(forKey: "message"), demo: args.string(forKey: "demo") != nil,
                    mute: args.string(forKey: "mute") != nil,
                    transitionArg: args.string(forKey: "transition"), speedArg: args.string(forKey: "speed"),
                    transition: isStyle(transition) ? transition! : "classic",
                    speed: isSpeed(speed) ? speed! : "normal")
  }
}

final class BoardScene: SKScene {
  private var board: Board!
  private var sound: FlapSound?
  private var ha: HomeAssistant?
  private let status = SKLabelNode(fontNamed: "Helvetica")
  private let settings = Settings.load()
  private var now = 0.0 // ms, like performance.now()
  private var demoIdx = 0
  private var settledAt = 0.0
  private var pending: (text: String, raw: Bool)?
  // The latest message stays underneath a running timer and comes back when it ends.
  private var message: (text: String, raw: Bool) = ("", false)
  private var timerText: String?
  private let countdown = Countdown()

  override func didMove(to view: SKView) {
    guard board == nil else { return }
    board = Board(scene: self, w: size.width, h: size.height, scale: view.window?.screen.scale ?? 2)
    sound = settings.mute ? nil : FlapSound()
    status.fontSize = 14
    status.fontColor = UIColor(hex: 0x555555)
    status.horizontalAlignmentMode = .right
    status.verticalAlignmentMode = .bottom
    status.position = CGPoint(x: size.width * 0.98, y: size.height * 0.015)
    status.zPosition = 2
    addChild(status)

    if !settings.haUrl.isEmpty && !settings.token.isEmpty {
      ha = HomeAssistant(url: settings.haUrl, token: settings.token, entityId: settings.entity,
                         onMessage: { [weak self] in self?.show($0) },
                         onCommand: { [weak self] in self?.countdown.command($0) },
                         onTimer: { [weak self] in self?.countdown.sync($0) },
                         onStatus: { [weak self] s in
                           // Stay quiet when healthy; only show problems, in a corner.
                           self?.status.text = s == .authFailed ? "HOME ASSISTANT: TOKEN REJECTED" : ""
                         })
    }
    if let first = settings.message { show(first) }
    else if settings.demo { show(DEMO[demoIdx]); demoIdx += 1 }
    else if ha == nil { show("CLACKBOARD\nNO HOME ASSISTANT\nCONFIGURED", raw: true) }
  }

  private func show(_ text: String, raw: Bool = false) {
    // Before the first frame there is no clock yet; hold the message until there is.
    guard now > 0 else { pending = (text, raw); return }
    message = (text, raw)
    if timerText == nil { flip(message, at: now + 300) }
  }

  /// A message's own transition or speed wins, then a launch argument, then Config.plist.
  private func flip(_ m: (text: String, raw: Bool), at: Double) {
    let msg = m.raw ? Message(grid: layout(m.text)) : parse(m.text)
    let tr = [msg.transition, settings.transitionArg].first(where: isStyle).map { $0 as! String } ?? settings.transition
    let sp = [msg.speed, settings.speedArg].first(where: isSpeed).map { $0 as! String } ?? settings.speed
    board.set(msg.grid, now: at, direct: false, how: plan(tr, sp))
  }

  /// Select on the remote while TIME'S UP is showing silences the bell and brings the message back.
  func dismissTimer() {
    if countdown.dismiss() { sound?.stopRing() }
  }

  override func update(_ currentTime: TimeInterval) {
    now = currentTime * 1000
    if let p = pending { pending = nil; show(p.text, raw: p.raw) }
    let landed = board.update(now)
    sound?.play(landed)
    let tt = countdown.text()
    if tt != timerText {
      if tt == TIMES_UP { sound?.ring() } else { sound?.stopRing() }
      if let tt { board.set(layout(tt), now: now, direct: timerText != nil) } else { flip(message, at: now) }
      timerText = tt
    }
    board.draw()
    if settings.demo && !board.busy() {
      settledAt = settledAt == 0 ? now : settledAt
      if now - settledAt > 8000 {
        show(DEMO[demoIdx % DEMO.count])
        demoIdx += 1
        settledAt = 0
      }
    }
  }
}

@main
struct ClackBoardApp: App {
  private let scene: BoardScene = {
    let s = BoardScene(size: CGSize(width: 1920, height: 1080))
    s.scaleMode = .resizeFill
    return s
  }()

  var body: some Scene {
    WindowGroup {
      SpriteView(scene: scene, preferredFramesPerSecond: 60, options: [.ignoresSiblingOrder])
        .ignoresSafeArea()
        // Focusable so the Siri Remote's Select press arrives as a tap.
        .focusable()
        .focusEffectDisabled()
        .onTapGesture { scene.dismissTimer() }
        .onAppear { UIApplication.shared.isIdleTimerDisabled = true } // a message board should never dim
    }
  }
}
