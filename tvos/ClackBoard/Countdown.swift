// Port of src/countdown.ts: a timer ClackBoard runs itself, driven by clackboard_timer events
// from Home Assistant: { action: "start", duration: 600 | "10:00" | { minutes: 10 } }, or
// pause, resume, cancel. The board counts locally, so nothing in HA needs to tick.
import Foundation

private let DONE_MS = 30000.0 // how long "TIME'S UP" stays before the message returns
let TIMES_UP = "TIME'S UP"

/// Wall-clock milliseconds, like Date.now().
func wallMs() -> Double { Date().timeIntervalSince1970 * 1000 }

/// Seconds from a number, "h:mm:ss" / "m:ss" string, or HA duration object; NaN if unusable.
func parseDuration(_ d: Any?) -> Double {
  switch d {
  case let n as NSNumber where CFGetTypeID(n) != CFBooleanGetTypeID():
    return n.doubleValue
  case let s as String:
    guard !s.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return .nan }
    return s.split(separator: ":", omittingEmptySubsequences: false)
      .reduce(0) { $0 * 60 + jsNumber(String($1)) }
  case let o as [String: Any]:
    func num(_ k: String) -> Double { let v = jsNumber(o[k] ?? NSNull()); return v.isNaN ? 0 : v }
    return (num("days") * 24 + num("hours")) * 3600 + num("minutes") * 60 + num("seconds")
  case is [Any]:
    return 0 // an array is an object with no fields in JS
  default:
    return .nan
  }
}

func format(_ sec: Int) -> String {
  let h = sec / 3600, m = (sec % 3600) / 60, s = sec % 60
  let pad = { (n: Int) in (n < 10 ? "0" : "") + String(n) }
  return h > 0 ? "\(h):\(pad(m)):\(pad(s))" : "\(m):\(pad(s))"
}

final class Countdown {
  private var endsAt = 0.0
  private var paused: Int? // seconds left while paused
  private var running = false
  private var doneUntil = 0.0

  func command(_ data: [String: Any], now: Double = wallMs()) {
    let action = data["action"].flatMap { $0 is NSNull ? nil : $0 } ?? "start"
    switch action as? String {
    case "start":
      let sec = parseDuration(data["duration"])
      guard sec > 0 else { return }
      endsAt = now + sec * 1000
      paused = nil
      running = true
      doneUntil = 0
    case "pause" where running && paused == nil:
      paused = max(0, Int(((endsAt - now) / 1000).rounded(.up)))
    case "resume" where paused != nil:
      endsAt = now + Double(paused!) * 1000
      paused = nil
    case "cancel":
      running = false
      paused = nil
      doneUntil = 0
    default:
      break
    }
  }

  /// Follow a timer kept by the ClackBoard integration instead of clackboard_timer events.
  func sync(_ t: HATimer?, now: Double = wallMs()) {
    guard let t else { return command(["action": "cancel"]) }
    doneUntil = 0
    if let p = t.paused {
      running = true
      paused = Int(p.rounded(.up)) // the integration sends whole seconds
      return
    }
    paused = nil
    endsAt = t.endsAt * 1000
    // A timer that finished before we heard of it (TV was off) is not worth a late TIME'S UP.
    running = endsAt > now
  }

  /// Ends TIME'S UP early. Returns false when it is not showing, so the key can do its usual job.
  func dismiss(now: Double = wallMs()) -> Bool {
    if running || paused != nil || now >= doneUntil { return false }
    doneUntil = 0
    return true
  }

  /// What the board should show for the timer right now, or nil to show the message.
  func text(now: Double = wallMs()) -> String? {
    if let p = paused { return "TIMER PAUSED\n\(format(p))" }
    if running && now >= endsAt {
      running = false
      doneUntil = endsAt + DONE_MS
    }
    if running { return "TIMER\n\(format(Int(((endsAt - now) / 1000).rounded(.up))))" }
    if now < doneUntil { return TIMES_UP }
    return nil
  }
}
