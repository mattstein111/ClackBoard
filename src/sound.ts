// Synthesised split-flap clacks: no sample files to ship or license.

type AudioCtor = typeof AudioContext;

function clack(ctx: AudioContext): AudioBuffer {
  const rate = ctx.sampleRate;
  const n = Math.floor(rate * (0.018 + Math.random() * 0.014));
  const buf = ctx.createBuffer(1, n, rate);
  const d = buf.getChannelData(0);
  const decay = 180 + Math.random() * 80;
  const freq = 140 + Math.random() * 80;
  let prev = 0;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const noise = Math.random() * 2 - 1;
    // Crude high-pass: plastic flap snap is mostly upper-mid frequencies.
    const snap = (noise - prev * 0.85) * Math.exp(-t * decay);
    prev = noise;
    const thump = Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 120) * 0.6;
    d[i] = snap * 0.5 + thump;
    peak = Math.max(peak, Math.abs(d[i]));
  }
  for (let i = 0; i < n; i++) d[i] /= peak;
  return buf;
}

export class FlapSound {
  private ctx: AudioContext | null = null;
  private buffers: AudioBuffer[] = [];
  private master: GainNode | null = null;

  constructor(volume = 0.6) {
    const Ctor: AudioCtor | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: AudioCtor }).webkitAudioContext;
    if (!Ctor) return;
    this.ctx = new Ctor();
    this.master = this.ctx.createGain();
    this.master.gain.value = volume;
    this.master.connect(this.ctx.destination);
    for (let i = 0; i < 10; i++) this.buffers.push(clack(this.ctx));
  }

  /** Browsers may start audio suspended until a key press; TV app shells normally allow it. */
  resume(): void {
    if (this.ctx && this.ctx.state === "suspended") void this.ctx.resume();
  }

  play(landed: number[]): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || !landed.length || ctx.state !== "running") return;
    // A real board is a wash of overlapping clicks; cap voices per frame, scale loudness with activity.
    const gain = Math.min(1, 0.35 + landed.length / 40);
    const picks = landed.slice().sort(() => Math.random() - 0.5).slice(0, 3);
    for (const col of picks) {
      const src = ctx.createBufferSource();
      src.buffer = this.buffers[Math.floor(Math.random() * this.buffers.length)];
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(g);
      let out: AudioNode = g;
      if (ctx.createStereoPanner) {
        const pan = ctx.createStereoPanner();
        pan.pan.value = col * 1.4 - 0.7;
        g.connect(pan);
        out = pan;
      }
      out.connect(this.master);
      src.start(ctx.currentTime + Math.random() * 0.016);
    }
  }
}
