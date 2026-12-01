// Port of src/board.ts, drawn with SpriteKit: three sprites per module, textures pre-rendered once.
import SpriteKit
import UIKit

private let BG = UIColor(hex: 0x0c0c0c)
private let TILE = UIColor(hex: 0x181818)
private let GLYPH = UIColor(hex: 0xf0f0ec)
private let SEAM = UIColor(hex: 0x060606)

private let CLASSIC = plan("classic", "normal")

extension UIColor {
  convenience init(hex: UInt32) {
    self.init(red: CGFloat((hex >> 16) & 0xff) / 255, green: CGFloat((hex >> 8) & 0xff) / 255,
              blue: CGFloat(hex & 0xff) / 255, alpha: 1)
  }
}

private struct Halves { let top: SKTexture; let bottom: SKTexture; let topShaded: SKTexture }

private final class Tile {
  var pos = 0 // index into DRUM
  var target = 0
  var nextAt = 0.0
  var stepMs = CLASSIC.stepMs // flap drop time for the current transition
  var prog: Double? // nil when idle, else 0..1 through the current drop
  var jump: Int? // drum position the current flap lands on, when skipping the drum
  var drawn = "" // last drawn state key, to skip unchanged tiles
  let top: SKSpriteNode // anchored on the seam, growing up
  let bottom: SKSpriteNode // anchored on the seam, growing down
  let flap: SKSpriteNode
  init(top: SKSpriteNode, bottom: SKSpriteNode, flap: SKSpriteNode) {
    self.top = top; self.bottom = bottom; self.flap = flap
  }
}

final class Board {
  private var tiles: [[Tile]] = []
  private var halves: [Int: Halves] = [:]
  private let tw: CGFloat
  private let th: CGFloat
  private let hh: CGFloat

  /// w, h in points; scale is pixels per point, so glyphs are rendered sharp.
  init(scene: SKScene, w: CGFloat, h: CGFloat, scale: CGFloat) {
    let gx = max(4, (w / 240).rounded(.down))
    let gy = max(8, (h / 70).rounded(.down))
    var tw = (w * 0.94 - gx * CGFloat(COLS - 1)) / CGFloat(COLS)
    let th = min(tw * 1.75, (h * 0.86 - gy * CGFloat(ROWS - 1)) / CGFloat(ROWS))
    tw = min(tw, th / 1.75)
    self.tw = tw.rounded(.down)
    self.th = (th / 2).rounded(.down) * 2
    hh = self.th / 2
    let ox = ((w - (self.tw * CGFloat(COLS) + gx * CGFloat(COLS - 1))) / 2).rounded(.down)
    let oy = ((h - (self.th * CGFloat(ROWS) + gy * CGFloat(ROWS - 1))) / 2).rounded(.down)
    scene.backgroundColor = BG

    // One atlas so SpriteKit can batch all 396 sprites into a handful of draw calls.
    var images: [String: UIImage] = [:]
    for code in DRUM {
      let (t, b, s) = render(code, scale: scale)
      images["\(code)t"] = t; images["\(code)b"] = b; images["\(code)s"] = s
    }
    let atlas = SKTextureAtlas(dictionary: images)
    for code in DRUM {
      halves[code] = Halves(top: atlas.textureNamed("\(code)t"), bottom: atlas.textureNamed("\(code)b"),
                            topShaded: atlas.textureNamed("\(code)s"))
    }

    let size = CGSize(width: self.tw, height: hh)
    let blank = halves[0]!
    tiles = (0..<ROWS).map { r in
      (0..<COLS).map { c in
        // Web layout is top-down; SpriteKit's origin is bottom-left.
        let seam = CGPoint(x: ox + CGFloat(c) * (self.tw + gx) + self.tw / 2,
                           y: h - (oy + CGFloat(r) * (self.th + gy) + hh))
        func sprite(_ tex: SKTexture, anchorY: CGFloat, z: CGFloat) -> SKSpriteNode {
          let n = SKSpriteNode(texture: tex, size: size)
          n.anchorPoint = CGPoint(x: 0.5, y: anchorY)
          n.position = seam
          n.zPosition = z
          scene.addChild(n)
          return n
        }
        let flap = sprite(blank.topShaded, anchorY: 0, z: 1)
        flap.isHidden = true
        return Tile(top: sprite(blank.top, anchorY: 0, z: 0), bottom: sprite(blank.bottom, anchorY: 1, z: 0), flap: flap)
      }
    }
  }

  private func render(_ code: Int, scale: CGFloat) -> (UIImage, UIImage, UIImage) {
    let fmt = UIGraphicsImageRendererFormat()
    fmt.scale = scale
    fmt.opaque = true
    let full = UIGraphicsImageRenderer(size: CGSize(width: tw, height: th), format: fmt).image { ctx in
      let g = ctx.cgContext
      (COLOR_TILES[code].map(UIColor.init(hex:)) ?? TILE).setFill()
      g.fill(CGRect(x: 0, y: 0, width: tw, height: th))
      if let ch = CODE_TO_CHAR[code], ch != " " {
        let size = (th * 0.62).rounded()
        let font = UIFont(name: "HelveticaNeue-Bold", size: size) ?? .boldSystemFont(ofSize: size)
        let str = NSAttributedString(string: String(ch), attributes: [.font: font, .foregroundColor: GLYPH])
        // Canvas textBaseline "middle": the em box centre sits at y.
        let y = hh + th / 40
        g.saveGState()
        g.translateBy(x: tw / 2, y: y)
        g.scaleBy(x: 0.88, y: 1) // condensed, closer to split-flap lettering
        let wdt = str.size().width
        str.draw(at: CGPoint(x: -wdt / 2, y: (font.descender - font.ascender) / 2))
        g.restoreGState()
      }
      SEAM.setFill()
      g.fill(CGRect(x: 0, y: hh - 1, width: tw, height: max(2, (th / 60).rounded())))
    }
    let cg = full.cgImage!
    let px = { (v: CGFloat) in v * scale }
    let topCG = cg.cropping(to: CGRect(x: 0, y: 0, width: px(tw), height: px(hh)))!
    let botCG = cg.cropping(to: CGRect(x: 0, y: px(hh), width: px(tw), height: px(hh)))!
    let top = UIImage(cgImage: topCG, scale: scale, orientation: .up)
    let bottom = UIImage(cgImage: botCG, scale: scale, orientation: .up)
    let shaded = UIGraphicsImageRenderer(size: CGSize(width: tw, height: hh), format: fmt).image { ctx in
      top.draw(at: .zero)
      UIColor(white: 0, alpha: 0.35).setFill()
      ctx.cgContext.fill(CGRect(x: 0, y: 0, width: tw, height: hh))
    }
    return (top, bottom, shaded)
  }

  /// Flip to a new grid. With `direct`, each changed tile drops a single flap straight to its
  /// new character with no stagger, like a clock's digit drum. The countdown needs this: the
  /// full drum only turns forward, so 9 to 8 would take a whole revolution (several seconds).
  /// Otherwise the transition plan sets each module's start delay and flap speed.
  func set(_ grid: Grid, now: Double, direct: Bool = false, how: Plan = CLASSIC) {
    for r in 0..<ROWS {
      for c in 0..<COLS {
        let t = tiles[r][c]
        t.target = DRUM_POS[grid[r][c]] ?? 0
        if direct {
          let heading = t.jump ?? (t.prog == nil ? t.pos : -1)
          if t.target == heading { continue }
          if let j = t.jump { t.pos = j }
          if t.target == t.pos {
            t.jump = nil
            t.prog = nil
            continue
          }
          t.jump = t.target
          t.prog = 0
          t.nextAt = now
          t.stepMs = CLASSIC.stepMs
        } else if t.target != t.pos && t.prog == nil {
          t.prog = 0
          t.nextAt = now + how.delay(r, c)
          t.stepMs = how.stepMs
        }
      }
    }
  }

  func busy() -> Bool { tiles.contains { $0.contains { $0.prog != nil } } }

  /// Advance animation; returns column fractions (0 left, 1 right) of flaps that landed, for sound.
  func update(_ now: Double) -> [Double] {
    var landed: [Double] = []
    for row in tiles {
      for (c, t) in row.enumerated() {
        guard t.prog != nil, now >= t.nextAt else { continue }
        t.prog = (now - t.nextAt) / t.stepMs
        while let p = t.prog, p >= 1 {
          t.pos = t.jump ?? (t.pos + 1) % DRUM.count
          t.jump = nil
          landed.append(Double(c) / Double(COLS - 1))
          if t.pos == t.target {
            t.prog = nil
            break
          }
          t.nextAt += t.stepMs
          t.prog = (now - t.nextAt) / t.stepMs
        }
      }
    }
    return landed
  }

  /// Touch only modules whose visible state changed.
  func draw() {
    for row in tiles {
      for t in row {
        let p = (t.prog ?? 0) > 0 ? t.prog! : 0
        let key = "\(t.pos):\(t.jump ?? -1):\(Int((p * 100).rounded()))"
        if key == t.drawn { continue }
        t.drawn = key
        let cur = halves[DRUM[t.pos]]!
        if p == 0 {
          t.top.texture = cur.top
          t.bottom.texture = cur.bottom
          t.flap.isHidden = true
          continue
        }
        let nxt = halves[DRUM[t.jump ?? (t.pos + 1) % DRUM.count]]!
        t.top.texture = nxt.top
        t.bottom.texture = cur.bottom
        t.flap.isHidden = false
        if p < 0.5 {
          // Old top folds down towards the seam, shaded.
          t.flap.texture = cur.topShaded
          t.flap.anchorPoint = CGPoint(x: 0.5, y: 0)
          t.flap.size.height = max(1, (hh * (1 - 2 * p)).rounded())
        } else {
          // New bottom unfolds down over the old one.
          t.flap.texture = nxt.bottom
          t.flap.anchorPoint = CGPoint(x: 0.5, y: 1)
          t.flap.size.height = max(1, (hh * (2 * p - 1)).rounded())
        }
      }
    }
  }
}
