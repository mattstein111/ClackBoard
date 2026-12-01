// Port of src/transitions.ts. Transition styles: when each module starts flipping, and how
// fast its flaps drop.
import Foundation

let STYLES = ["classic", "wave", "curtain", "drift", "random"]
let SPEEDS = ["slow", "normal", "fast"]

struct Plan {
  let stepMs: Double // one flap drop
  let delay: (_ r: Int, _ c: Int) -> Double // start delay for the module at row r, column c
}

private let STEP_MS: [String: Double] = ["slow": 90, "normal": 60, "fast": 40]
private let SCALE: [String: Double] = ["slow": 1.5, "normal": 1, "fast": 0.65]

func isStyle(_ s: Any?) -> Bool { (s as? String).map(STYLES.contains) ?? false }
func isSpeed(_ s: Any?) -> Bool { (s as? String).map(SPEEDS.contains) ?? false }

func plan(_ style: String, _ speed: String) -> Plan {
  let k = SCALE[speed]!
  let jitter = { (ms: Double) in Double.random(in: 0..<1) * ms * k }
  var style = style
  if style == "random" { style = STYLES[Int.random(in: 0..<(STYLES.count - 1))] }
  let delay: (Int, Int) -> Double
  if style == "wave" {
    // Diagonal sweep from the top left; rows weigh double so the front leans visibly.
    let span = Double(COLS - 1 + 2 * (ROWS - 1))
    delay = { r, c in Double(c + 2 * r) / span * 1600 * k + jitter(80) }
  } else if style == "curtain" {
    let mid = Double(COLS - 1) / 2
    delay = { _, c in abs(Double(c) - mid) / mid * 1400 * k + jitter(80) }
  } else if style == "drift" {
    // Columns go left to right, each with its own random lag, rows nearly together.
    let lag = (0..<COLS).map { c in Double(c) / Double(COLS - 1) * 1800 * k + jitter(500) }
    delay = { _, c in lag[c] + jitter(60) }
  } else {
    delay = { _, _ in jitter(350) }
  }
  return Plan(stepMs: STEP_MS[speed]!, delay: delay)
}
