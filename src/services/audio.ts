export class AudioTransport {
  context: AudioContext;
  buffer: AudioBuffer | null = null;
  source: AudioBufferSourceNode | null = null;
  gain: GainNode;
  origin = 0;
  offset = 0;
  scheduledAt = 0;
  running = false;
  sliceNoise: AudioBuffer | null = null;
  constructor() {
    this.context = new AudioContext({ latencyHint: "interactive" });
    this.gain = this.context.createGain();
    this.gain.connect(this.context.destination);
  }
  async load(data: ArrayBuffer) {
    this.buffer = await this.context.decodeAudioData(data.slice(0));
  }
  async unlock() {
    await this.context.resume();
  }
  get position() {
    return this.running
      ? this.context.currentTime < this.scheduledAt
        ? this.offset
        : Math.max(0, this.context.currentTime - this.origin)
      : this.offset;
  }
  atPerformanceTime(ms: number) {
    return this.running ? ms / 1000 - this.performanceOrigin() : this.offset;
  }
  performanceOrigin() {
    return performance.now() / 1000 - this.context.currentTime + this.origin;
  }
  start(offset = 0, delay = 0) {
    this.stopSource();
    if (!this.buffer) throw new Error("Audio is not loaded.");
    const source = this.context.createBufferSource();
    source.buffer = this.buffer;
    source.connect(this.gain);
    this.source = source;
    this.offset = offset;
    this.scheduledAt = this.context.currentTime + delay;
    this.origin = this.scheduledAt - offset;
    this.running = true;
    source.start(this.scheduledAt, offset);
  }
  pause() {
    const position = this.position;
    this.stopSource();
    this.offset = position;
    return position;
  }
  seek(position: number) {
    this.offset = Math.max(0, position);
  }
  stopSource() {
    if (this.source) {
      try {
        this.source.stop();
      } catch {
        /* Already ended. */
      }
      this.source.disconnect();
      this.source = null;
    }
    this.running = false;
  }
  effect(kind: "sweep" | "pose" | "lean" | "tick", good = true) {
    if (kind === "sweep" && good) {
      this.slice();
      return;
    }
    const t = this.context.currentTime,
      osc = this.context.createOscillator(),
      g = this.context.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(
      kind === "pose"
        ? 660
        : kind === "tick"
          ? 880
          : kind === "lean"
            ? 180
            : good
              ? 440
              : 120,
      t,
    );
    osc.frequency.exponentialRampToValueAtTime(
      kind === "pose" ? 1320 : 80,
      t + 0.12,
    );
    g.gain.setValueAtTime(kind === "tick" ? 0.06 : 0.035, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(g);
    g.connect(this.gain);
    osc.start(t);
    osc.stop(t + 0.17);
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
  }
  slice() {
    const t = this.context.currentTime;
    if (!this.sliceNoise) {
      this.sliceNoise = this.context.createBuffer(
        1,
        Math.ceil(this.context.sampleRate * 0.08),
        this.context.sampleRate,
      );
      const data = this.sliceNoise.getChannelData(0);
      let seed = 271;
      for (let i = 0; i < data.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i] = seed / 2147483648 - 1;
      }
    }
    const noise = this.context.createBufferSource(),
      filter = this.context.createBiquadFilter(),
      hiss = this.context.createGain();
    noise.buffer = this.sliceNoise;
    filter.type = "bandpass";
    filter.Q.value = 0.7;
    filter.frequency.setValueAtTime(5200, t);
    filter.frequency.exponentialRampToValueAtTime(1200, t + 0.07);
    hiss.gain.setValueAtTime(0, t);
    hiss.gain.linearRampToValueAtTime(0.15, t + 0.003);
    hiss.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
    noise.connect(filter).connect(hiss).connect(this.gain);
    noise.start(t);
    noise.onended = () => {
      noise.disconnect();
      filter.disconnect();
      hiss.disconnect();
    };
    const impact = this.context.createOscillator(),
      punch = this.context.createGain();
    impact.frequency.setValueAtTime(150, t);
    impact.frequency.exponentialRampToValueAtTime(55, t + 0.06);
    punch.gain.setValueAtTime(0.065, t);
    punch.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
    impact.connect(punch).connect(this.gain);
    impact.start(t);
    impact.stop(t + 0.07);
    impact.onended = () => {
      impact.disconnect();
      punch.disconnect();
    };
  }
  async dispose() {
    this.stopSource();
    this.gain.disconnect();
    await this.context.close();
  }
}
