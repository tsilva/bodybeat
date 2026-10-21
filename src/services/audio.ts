export class AudioTransport {
  context: AudioContext;
  buffer: AudioBuffer | null = null;
  source: AudioBufferSourceNode | null = null;
  gain: GainNode;
  origin = 0;
  offset = 0;
  scheduledAt = 0;
  running = false;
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
  async dispose() {
    this.stopSource();
    this.gain.disconnect();
    await this.context.close();
  }
}
