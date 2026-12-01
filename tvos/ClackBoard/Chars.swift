// Port of src/chars.ts. Character codes match the Vestaboard Read/Write API format.
import Foundation

let ROWS = 6
let COLS = 22
typealias Grid = [[Int]]

let CODE_TO_CHAR: [Int: Character] = {
  var m: [Int: Character] = [0: " "]
  for i in 1...26 { m[i] = Character(UnicodeScalar(64 + i)!) }
  for i in 0..<9 { m[27 + i] = Character(String(i + 1)) }
  let rest: [Int: Character] = [
    36: "0", 37: "!", 38: "@", 39: "#", 40: "$", 41: "(", 42: ")",
    44: "-", 46: "+", 47: "&", 48: "=", 49: ";", 50: ":", 52: "'",
    53: "\"", 54: "%", 55: ",", 56: ".", 59: "/", 60: "?", 62: "°",
  ]
  m.merge(rest) { a, _ in a }
  return m
}()

private let CHAR_TO_CODE: [Character: Int] = {
  var m: [Character: Int] = [:]
  for (k, v) in CODE_TO_CHAR { m[v] = k }
  return m
}()

/// Colour tiles as 0xRRGGBB.
let COLOR_TILES: [Int: UInt32] = [
  63: 0xDA291C, // red
  64: 0xFF7500, // orange
  65: 0xFFB81C, // yellow
  66: 0x009A44, // green
  67: 0x0057B8, // blue
  68: 0x702F8A, // violet
  69: 0xFFFFFF, // white
  70: 0x000000, // black
]

private let COLOR_NAMES: [String: Int] = [
  "red": 63, "orange": 64, "yellow": 65, "green": 66, "blue": 67,
  "violet": 68, "purple": 68, "white": 69, "black": 70,
]

/// Order the flaps pass on the drum: each module only flips forward.
let DRUM: [Int] = CODE_TO_CHAR.keys.sorted() + COLOR_TILES.keys.sorted()
let DRUM_POS: [Int: Int] = Dictionary(uniqueKeysWithValues: DRUM.enumerated().map { ($1, $0) })

func blankGrid() -> Grid { Array(repeating: Array(repeating: 0, count: COLS), count: ROWS) }

private enum Token { case word([Int]), newline }

private func tokens(_ text: String) -> [Token] {
  var words: [Token] = []
  var cur: [Int] = []
  let s = Array(text.uppercased())
  var i = 0
  while i < s.count {
    let ch = s[i]
    if ch == "{", let end = s[i...].firstIndex(of: "}") {
      let tag = String(s[(i + 1)..<end]).trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
      let code = COLOR_NAMES[tag] ?? (tag.range(of: "^[0-9]+$", options: .regularExpression) != nil ? Int(tag) : nil)
      if let code, CODE_TO_CHAR[code] != nil || COLOR_TILES[code] != nil {
        cur.append(code)
        i = end + 1
        continue
      }
    }
    if ch == "\n" {
      if !cur.isEmpty { words.append(.word(cur)) }
      words.append(.newline)
      cur = []
    } else if ch.isWhitespace {
      if !cur.isEmpty { words.append(.word(cur)) }
      cur = []
    } else if let code = CHAR_TO_CODE[ch] {
      cur.append(code)
    }
    i += 1
  }
  if !cur.isEmpty { words.append(.word(cur)) }
  return words
}

/// Word-wrap text to 22 x 6, centred horizontally and vertically.
func layout(_ text: String) -> Grid {
  var lines: [[Int]] = []
  var line: [Int] = []
  for tok in tokens(text.replacingOccurrences(of: "\\n", with: "\n")) {
    guard case var .word(w) = tok else {
      lines.append(line)
      line = []
      continue
    }
    while w.count > COLS {
      if !line.isEmpty { lines.append(line) }
      line = []
      lines.append(Array(w[0..<COLS]))
      w = Array(w[COLS...])
    }
    if !line.isEmpty && line.count + 1 + w.count > COLS {
      lines.append(line)
      line = []
    }
    line = line.isEmpty ? w : line + [0] + w
  }
  if !line.isEmpty { lines.append(line) }
  let kept = Array(lines.prefix(ROWS))
  var grid = blankGrid()
  let top = (ROWS - kept.count) / 2
  for (r, ln) in kept.enumerated() {
    let left = (COLS - ln.count) / 2
    for (c, code) in ln.enumerated() { grid[top + r][left + c] = code }
  }
  return grid
}

struct Message {
  let grid: Grid
  var transition: Any? = nil // per-message overrides, checked by the caller
  var speed: Any? = nil
}

/// Accept plain text, {"text": ...}, {"characters": grid} or a bare 6 x 22 grid.
func parse(_ input: String) -> Message {
  guard let raw = input.data(using: .utf8),
        var data = try? JSONSerialization.jsonObject(with: raw, options: .fragmentsAllowed) else {
    return Message(grid: layout(input))
  }
  var transition: Any?
  var speed: Any?
  if let obj = data as? [String: Any] {
    transition = obj["transition"]
    speed = obj["speed"]
    guard let chars = obj["characters"] else {
      let text = obj["text"]
      return Message(grid: layout(text == nil || text is NSNull ? "" : jsString(text!)), transition: transition, speed: speed)
    }
    data = chars
  }
  if let rows = data as? [Any], rows.count == ROWS,
     rows.allSatisfy({ ($0 as? [Any])?.count == COLS }) {
    return Message(grid: rows.map { ($0 as! [Any]).map(jsNumberCode) }, transition: transition, speed: speed)
  }
  return Message(grid: layout(jsString(data)), transition: transition, speed: speed)
}

/// JavaScript's Number(x) for values that came out of JSON.
func jsNumber(_ v: Any) -> Double {
  switch v {
  case is NSNull: return 0
  case let n as NSNumber: return n.doubleValue
  case let s as String:
    let t = s.trimmingCharacters(in: .whitespacesAndNewlines)
    // Swift also accepts "inf" and "nan", which Number() does not.
    if t.isEmpty { return 0 }
    if t.lowercased().contains("inf") || t.lowercased().contains("nan") {
      return ["Infinity", "+Infinity"].contains(t) ? .infinity : t == "-Infinity" ? -.infinity : .nan
    }
    return Double(t) ?? .nan
  default: return .nan
  }
}

/// JavaScript's Number(x), reduced to a tile code; anything that is not a whole number is -1 (blank).
private func jsNumberCode(_ v: Any) -> Int {
  let d = jsNumber(v)
  return d.isFinite && d == d.rounded() && abs(d) < 1e6 ? Int(d) : -1
}

/// JavaScript's String(x) for values that came out of JSON.
private func jsString(_ v: Any) -> String {
  switch v {
  case is NSNull: return "null"
  case let s as String: return s
  case let n as NSNumber:
    if CFGetTypeID(n) == CFBooleanGetTypeID() { return n.boolValue ? "true" : "false" }
    let d = n.doubleValue
    return d == d.rounded() && abs(d) < 1e21 ? String(Int64(d)) : String(d)
  case let a as [Any]: return a.map { $0 is NSNull ? "" : jsString($0) }.joined(separator: ",")
  default: return "[object Object]"
  }
}
