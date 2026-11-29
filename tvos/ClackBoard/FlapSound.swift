// Port of src/sound.ts: synthesised split-flap clacks, no sample files to ship or license.
import AVFoundation

private func clack(rate: Double, format: AVAudioFormat) -> AVAudioPCMBuffer {
  let n = Int(rate * (0.018 + Double.random(in: 0..<0.014)))
  let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(n))!
  buf.frameLength = AVAudioFrameCount(n)
  let d = buf.floatChannelData![0]
  let decay = 180 + Double.random(in: 0..<80)
  let freq = 140 + Double.random(in: 0..<80)
  var prev = 0.0
  var peak = 0.0
  var out = [Double](repeating: 0, count: n)
  for i in 0..<n {
    let t = Double(i) / rate
    let noise = Double.random(in: -1..<1)
    // Crude high-pass: plastic flap snap is mostly upper-mid frequencies.
    let snap = (noise - prev * 0.85) * exp(-t * decay)
    prev = noise
    let thump = sin(2 * .pi * freq * t) * exp(-t * 120) * 0.6
    out[i] = snap * 0.5 + thump
    peak = max(peak, abs(out[i]))
  }
  for i in 0..<n { d[i] = Float(out[i] / peak) }
  return buf
}

final class FlapSound {
  private let engine = AVAudioEngine()
  private var buffers: [AVAudioPCMBuffer] = []
  private var voices: [AVAudioPlayerNode] = []
  private var nextVoice = 0

  init?(volume: Float = 0.6) {
    try? AVAudioSession.sharedInstance().setCategory(.ambient)
    let rate = engine.outputNode.outputFormat(forBus: 0).sampleRate
    guard rate > 0, let mono = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1) else { return nil }
    for _ in 0..<10 { buffers.append(clack(rate: rate, format: mono)) }
    // A small pool of players: at most 3 start per frame and each lasts under 50 ms.
    for _ in 0..<16 {
      let p = AVAudioPlayerNode()
      engine.attach(p)
      engine.connect(p, to: engine.mainMixerNode, format: mono)
      voices.append(p)
    }
    engine.mainMixerNode.outputVolume = volume
    do { try engine.start() } catch { return nil }
    voices.forEach { $0.play() }
  }

  func play(_ landed: [Double]) {
    guard !landed.isEmpty, engine.isRunning else { return }
    // A real board is a wash of overlapping clicks; cap voices per frame, scale loudness with activity.
    let gain = Float(min(1, 0.35 + Double(landed.count) / 40))
    for col in landed.shuffled().prefix(3) {
      let v = voices[nextVoice]
      nextVoice = (nextVoice + 1) % voices.count
      v.volume = gain
      v.pan = Float(col * 1.4 - 0.7)
      let at = AVAudioTime(hostTime: mach_absolute_time() + AVAudioTime.hostTime(forSeconds: Double.random(in: 0..<0.016)))
      v.scheduleBuffer(buffers.randomElement()!, at: at, options: [], completionHandler: nil)
    }
  }
}
