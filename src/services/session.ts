import type {
  Difficulty,
  InputSample,
  Landmark,
  Score,
  Settings,
  Track,
} from "../core/types.ts";
import { DEFAULT_CALIBRATION, DEFAULT_SETTINGS } from "../core/types.ts";
import { assessFraming, EMPTY_FRAMING, type Framing } from "../core/framing.ts";
import { CalibrationGuide } from "../core/calibration.ts";
import { estimateGeometry, normalize } from "../core/input.ts";
import { GameEngine, MAX_SAMPLE_AGE } from "../core/engine.ts";
import { TrackingGuard, type SessionState } from "../core/session.ts";
import { loadPackage, validateTrack } from "../core/content.ts";
import { AudioTransport } from "./audio.ts";
import { CameraService, type PosePacket } from "./camera.ts";
import { readLocal, writeLocal } from "./store.ts";
import { StageRenderer } from "../render/stage.ts";
export type CameraPort = Pick<
  CameraService,
  | "active"
  | "backend"
  | "busy"
  | "fallback"
  | "timestampBasis"
  | "onPose"
  | "onError"
  | "onStatus"
  | "start"
  | "stop"
>;
export type StagePort = Pick<
  StageRenderer,
  | "settings"
  | "frameTimes"
  | "input"
  | "load"
  | "hit"
  | "reset"
  | "render"
  | "dispose"
>;
export type SessionDependencies = {
  camera?: (video: HTMLVideoElement) => CameraPort;
  stage?: (root: HTMLElement, settings: Settings) => StagePort;
  audio?: () => AudioTransport;
  content?: typeof loadPackage;
  read?: typeof readLocal;
  write?: typeof writeLocal;
};
export type View = {
  state: SessionState;
  status: string;
  error: string;
  step: number;
  confidence: number;
  visible: boolean;
  leftVerified: boolean;
  rightVerified: boolean;
  leanLeft: number;
  leanRight: number;
  frames: number;
  count: number;
  position: number;
  score: Score | null;
  accuracy: number;
  best: number;
  newBest: boolean;
  preview: boolean;
  difficulty: Difficulty;
  section: string;
  taps: number;
  timingSpread: number;
  calibrationProgress: number;
  calibrationCaptured: boolean;
  calibrationPaused: boolean;
  framing: Framing;
  notice: string;
  benchmark: string;
  metrics: {
    backend: string;
    p50: number;
    p95: number;
    hz: number;
    fps: number;
    frame95: number;
    age: number;
    tensors: number;
    timestampBasis: string;
    fallback: boolean;
  };
};
const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return (
    sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0
  );
};
export class SessionController {
  listeners = new Set<() => void>();
  view: View = {
    state: "welcome",
    status: "",
    error: "",
    step: 0,
    confidence: 0,
    visible: false,
    leftVerified: false,
    rightVerified: false,
    leanLeft: 0,
    leanRight: 0,
    frames: 0,
    count: 3,
    position: 0,
    score: null,
    accuracy: 0,
    best: 0,
    newBest: false,
    preview: false,
    difficulty: "easy",
    section: "Arrival",
    taps: 0,
    timingSpread: 0,
    calibrationProgress: 0,
    calibrationCaptured: false,
    calibrationPaused: false,
    framing: { ...EMPTY_FRAMING },
    notice: "",
    benchmark: "",
    metrics: {
      backend: "not initialized",
      p50: 0,
      p95: 0,
      hz: 0,
      fps: 0,
      frame95: 0,
      age: 0,
      tensors: 0,
      timestampBasis: "browser presentation",
      fallback: false,
    },
  };
  settings = { ...DEFAULT_SETTINGS };
  calibration = { ...DEFAULT_CALIBRATION };
  camera: CameraPort;
  audio: AudioTransport | null = null;
  stage: StagePort;
  engine: GameEngine | null = null;
  track: Track | null = null;
  guard = new TrackingGuard();
  frames: Landmark[][] = [];
  calibrationGuide = new CalibrationGuide();
  calibrationSaving = false;
  sample: InputSample | null = null;
  latencies: number[] = [];
  poseTimes: number[] = [];
  lastPacket = 0;
  raf = 0;
  lastUI = 0;
  countStart = 0;
  resumeOffset = 0;
  disposed = false;
  operation = 0;
  timingBeats: number[] = [];
  timingOffsets: number[] = [];
  timingTimer: ReturnType<typeof setTimeout> | null = null;
  lastTapBeat = -1;
  probe: Worker | null = null;
  probeTimer: ReturnType<typeof setTimeout> | null = null;
  onVisibility = () => {
    if (document.hidden && ["playing", "countdown"].includes(this.view.state))
      this.pause("Tab hidden — music and judgments paused.");
  };
  onKey = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      e.preventDefault();
      if (["playing", "countdown"].includes(this.view.state)) this.pause();
      else if (this.view.state === "paused") void this.resume();
    }
    if (
      e.code === "Space" &&
      !(e.target as HTMLElement)?.closest(
        "input,select,textarea,[contenteditable=true]",
      ) &&
      !["playing", "countdown"].includes(this.view.state) &&
      this.timingBeats.length > 0
    ) {
      e.preventDefault();
      this.tap();
    }
  };
  dependencies: SessionDependencies;
  video: HTMLVideoElement;
  constructor(
    root: HTMLElement,
    video: HTMLVideoElement,
    dependencies: SessionDependencies = {},
  ) {
    this.dependencies = dependencies;
    this.video = video;
    this.settings.reducedMotion = matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    this.stage =
      dependencies.stage?.(root, this.settings) ??
      new StageRenderer(root, this.settings);
    this.camera = dependencies.camera?.(video) ?? new CameraService(video);
    this.camera.onPose = (p) => this.pose(p);
    this.camera.onStatus = (status) => this.set({ status });
    this.camera.onError = (message) => this.fail(message);
    document.addEventListener("visibilitychange", this.onVisibility);
    document.addEventListener("keydown", this.onKey);
    this.raf = requestAnimationFrame((t) => this.frame(t));
    void this.restore();
  }
  async restore() {
    const [settings, calibration, track] = await Promise.all([
      (this.dependencies.read ?? readLocal)("settings", this.settings),
      (this.dependencies.read ?? readLocal)("calibration", this.calibration),
      fetch("/content/neon-pulse/manifest.json")
        .then((r) => r.json())
        .then(validateTrack)
        .catch(() => null),
    ]);
    if (this.disposed) return;
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.calibration = { ...DEFAULT_CALIBRATION, ...calibration };
    if (
      ![
        this.calibration.centerX,
        this.calibration.centerY,
        this.calibration.reach,
        this.calibration.shoulderWidth,
        this.calibration.lean,
        this.calibration.timingMs,
      ].every(Number.isFinite) ||
      this.calibration.reach <= 0 ||
      this.calibration.lean <= 0
    )
      this.calibration = { ...DEFAULT_CALIBRATION };
    this.stage.settings = this.settings;
    if (track) this.track = track;
    this.emit();
  }
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  emit() {
    this.view = { ...this.view };
    this.listeners.forEach((f) => f());
  }
  set(patch: Partial<View>) {
    Object.assign(this.view, patch);
    this.emit();
  }
  async saveSettings(settings: Settings) {
    this.settings = settings;
    this.stage.settings = settings;
    this.emit();
    if (this.audio) this.audio.gain.gain.value = settings.volume;
    try {
      await (this.dependencies.write ?? writeLocal)("settings", settings);
    } catch {
      this.view.notice =
        "Local storage is unavailable. Settings will last for this visit.";
    }
    this.emit();
  }
  getAudio() {
    if (!this.audio) {
      this.audio = this.dependencies.audio?.() ?? new AudioTransport();
      this.audio.gain.gain.value = this.settings.volume;
    }
    return this.audio;
  }
  async setup() {
    const op = ++this.operation;
    this.probe?.terminate();
    this.probe = null;
    if (this.probeTimer) clearTimeout(this.probeTimer);
    this.latencies = [];
    this.poseTimes = [];
    this.view.benchmark = "";
    this.camera.stop();
    this.engine?.pause();
    this.audio?.pause();
    if (this.timingTimer) clearTimeout(this.timingTimer);
    this.timingBeats = [];
    this.view.notice = "";
    this.view.preview = false;
    this.frames = [];
    this.sample = null;
    this.calibrationGuide = new CalibrationGuide();
    this.calibrationSaving = false;
    this.set({
      state: "checking",
      status: "Checking WebGPU, camera and local MoveNet model…",
      error: "",
    });
    try {
      await this.getAudio().unlock();
      if (op !== this.operation || this.disposed) return;
      await this.camera.start();
      if (op !== this.operation || this.disposed) return;
      this.guard.reset(performance.now() / 1000);
      this.set({
        state: "calibration",
        step: 0,
        frames: 0,
        visible: false,
        calibrationProgress: 0,
        calibrationCaptured: false,
        calibrationPaused: false,
        framing: { ...EMPTY_FRAMING },
        leftVerified: false,
        rightVerified: false,
        leanLeft: 0,
        leanRight: 0,
      });
    } catch (e) {
      if (op === this.operation) this.fail(e);
    }
  }
  fail(error: unknown) {
    if (this.disposed) return;
    this.operation++;
    this.camera.stop();
    this.engine?.pause();
    this.audio?.pause();
    this.set({
      state: "error",
      error: error instanceof Error ? error.message : String(error),
    });
  }
  pose(packet: PosePacket) {
    const now = performance.now();
    this.lastPacket = now;
    this.latencies.push(packet.latency);
    if (this.latencies.length > 240) this.latencies.shift();
    this.poseTimes.push(now);
    this.poseTimes = this.poseTimes.filter((t) => now - t < 2000);
    const songTime = this.audio?.atPerformanceTime(packet.timestamp) ?? 0;
    this.sample = normalize(
      packet.landmarks,
      this.calibration,
      songTime - this.calibration.timingMs / 1000,
    );
    const valid =
      this.sample.valid &&
      now - packet.timestamp <= MAX_SAMPLE_AGE * 1000 &&
      (this.view.state !== "playing" ||
        (this.audio?.position ?? 0) - this.sample.time <= MAX_SAMPLE_AGE);
    this.sample.valid = valid;
    this.guard.update(valid, now / 1000);
    this.view.confidence = this.sample.confidence;
    this.view.visible = valid;
    Object.assign(this.view.metrics, {
      backend: this.camera.backend,
      age: now - packet.timestamp,
      tensors: packet.tensors,
      timestampBasis: this.camera.timestampBasis,
      fallback: this.camera.fallback,
    });
    if (valid) {
      this.stage.input(this.sample);
    }
    if (this.view.state === "calibration") this.calibrate(packet, now);

    if (this.view.state === "playing" && !this.view.preview)
      this.engine?.input(this.sample, this.audio?.position ?? 0);
  }
  setCalibrationPaused(paused: boolean) {
    this.view.calibrationPaused = paused;
    if (paused) this.calibrationGuide.resetHold();
    else {
      if (this.timingTimer) clearTimeout(this.timingTimer);
      this.timingBeats = [];
    }
    this.emit();
  }
  calibrate(packet: PosePacket, now: number) {
    if (this.calibrationSaving || !this.sample) return;
    const guide = this.calibrationGuide;
    const aspect = this.video.videoWidth / this.video.videoHeight || 4 / 3;
    const capture = guide.update(
      this.sample,
      packet.landmarks,
      this.calibration,
      now,
      this.view.calibrationPaused || document.hidden,
      aspect,
    );
    // Keep the mirrored preview live, even when tracking is too weak to capture.
    this.frames = [packet.landmarks];
    const framing = assessFraming(packet.landmarks, guide.step, aspect);
    this.view.framing =
      framing.ready && !this.sample.valid
        ? { ...EMPTY_FRAMING, message: "Waiting for a fresh camera picture…" }
        : framing;
    if (capture) {
      if (capture.step === 0)
        this.calibration = estimateGeometry(capture.frames, this.calibration);
      if (capture.step === 1) {
        this.calibration.reach = Math.max(
          this.calibration.shoulderWidth,
          percentile(
            capture.frames.map((f) => {
              const p = Object.fromEntries(f.map((p) => [p.name, p]));
              return Math.abs(p.left_wrist.x - p.right_wrist.x) / 2;
            }),
            0.5,
          ),
        );
      }
      if (capture.step === 2) this.view.leanLeft = Math.abs(this.sample.torsoX);
      if (capture.step === 3) {
        this.view.leanRight = this.sample.torsoX;
        this.calibration.lean = Math.min(
          0.35,
          Math.max(
            0.06,
            Math.min(this.view.leanLeft, this.view.leanRight) * 0.65,
          ),
        );
      }
      if (capture.step === 4) this.view.leftVerified = true;
      if (capture.step === 5) this.view.rightVerified = true;
      this.audio?.effect("tick");
    }
    Object.assign(this.view, {
      step: Math.min(6, guide.step),
      calibrationProgress: guide.progress,
      calibrationCaptured: guide.captured,
      frames: guide.frames.length,
    });
    if (guide.complete) void this.completeCalibration();
  }
  async completeCalibration() {
    if (
      this.view.state !== "calibration" ||
      !this.calibrationGuide.complete ||
      this.calibrationSaving
    )
      return;
    this.calibrationSaving = true;
    const op = this.operation;
    this.calibration.calibratedAt = new Date().toISOString();
    await this.saveCalibration();
    if (op !== this.operation || this.disposed) return;
    // Audio was unlocked by Start moving; no second trip to the keyboard is needed.
    await this.play();
  }
  async saveCalibration() {
    try {
      await (this.dependencies.write ?? writeLocal)(
        "calibration",
        this.calibration,
      );
    } catch {
      this.set({
        notice: "Calibration could not be saved. It will last for this visit.",
      });
    }
  }
  timing() {
    const audio = this.getAudio();
    void audio.unlock();
    if (this.timingTimer) clearTimeout(this.timingTimer);
    this.timingOffsets = [];
    this.lastTapBeat = -1;
    this.timingBeats = Array.from(
      { length: 12 },
      (_, i) => performance.now() / 1000 + 1 + i * 0.5,
    );
    this.set({ taps: 0, timingSpread: 0 });
    const tick = () => {
      const now = performance.now() / 1000;
      const next = this.timingBeats.find((t) => t >= now - 0.025);
      if (!next) return;
      const when = audio.context.currentTime + (next - now);
      const osc = audio.context.createOscillator(),
        gain = audio.context.createGain();
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.09, when);
      gain.gain.exponentialRampToValueAtTime(0.001, when + 0.06);
      osc.connect(gain);
      gain.connect(audio.gain);
      osc.start(when);
      osc.stop(when + 0.07);
      osc.onended = () => {
        osc.disconnect();
        gain.disconnect();
      };
      this.timingTimer = setTimeout(
        tick,
        Math.max(40, (next - now + 0.1) * 1000),
      );
    };
    tick();
  }
  tap() {
    if (!this.timingBeats.length) return;
    const now = performance.now() / 1000;
    let index = 0;
    for (let i = 1; i < this.timingBeats.length; i++)
      if (
        Math.abs(now - this.timingBeats[i]) <
        Math.abs(now - this.timingBeats[index])
      )
        index = i;
    const offset = (now - this.timingBeats[index]) * 1000;
    if (index === this.lastTapBeat || Math.abs(offset) > 240) return;
    this.lastTapBeat = index;
    this.timingOffsets.push(offset);
    const median = percentile(this.timingOffsets, 0.5);
    this.calibration.timingMs = Math.round(
      Math.max(-200, Math.min(200, median)),
    );
    this.set({
      taps: this.timingOffsets.length,
      timingSpread: Math.round(
        percentile(
          this.timingOffsets.map((x) => Math.abs(x - median)),
          0.5,
        ),
      ),
    });
  }
  async selectDifficulty(difficulty: Difficulty) {
    const op = this.operation;
    this.set({ difficulty });
    const best = await (this.dependencies.read ?? readLocal)(
      `best:${this.track?.id ?? "neon-pulse"}:${this.track?.version ?? "1.0.0"}:${difficulty}`,
      0,
    );
    if (
      op !== this.operation ||
      this.view.difficulty !== difficulty ||
      this.disposed
    )
      return;
    this.set({ best });
  }
  async play(preview = false) {
    const op = ++this.operation;
    if (this.timingTimer) clearTimeout(this.timingTimer);
    this.timingBeats = [];
    this.view.notice = "";
    this.set({
      state: "checking",
      preview,
      status: preview
        ? "Preparing stage preview…"
        : "Loading your track and choreography…",
    });
    try {
      await this.getAudio().unlock();
      const pkg = await (this.dependencies.content ?? loadPackage)(
        this.view.difficulty,
      );
      if (op !== this.operation || this.disposed) return;
      await this.audio!.load(pkg.audio);
      if (Math.abs(this.audio!.buffer!.duration - pkg.track.duration) > 0.05)
        throw new Error("Decoded audio duration does not match the manifest.");
      if (op !== this.operation || this.disposed) return;
      if (!preview && !this.camera.active) {
        this.set({ status: "Restarting camera and warming MoveNet…" });
        await this.camera.start();
        if (op !== this.operation || this.disposed) return;
      }
      this.track = pkg.track;
      this.view.section = pkg.track.sections[0]?.name ?? "Arrival";
      this.engine = new GameEngine(pkg.map, this.calibration);
      this.stage.load(pkg.map);
      this.engine.onHit = (e, j) => {
        if (j !== "Miss") {
          this.stage.hit(e, this.audio!.position);
          this.audio!.effect(e.mechanic);
        }
      };
      this.view.best = await (this.dependencies.read ?? readLocal)(
        `best:${pkg.track.id}:${pkg.track.version}:${this.view.difficulty}`,
        0,
      );
      if (op !== this.operation || this.disposed) return;
      this.guard.reset(performance.now() / 1000);
      this.resumeOffset = 0;
      this.countdown();
    } catch (e) {
      if (op === this.operation) this.fail(e);
    }
  }
  countdown() {
    this.countStart = performance.now();
    this.audio!.start(this.resumeOffset, 3);
    this.engine?.pause();
    this.set({
      state: "countdown",
      count: 3,
      position: this.resumeOffset,
      score: this.engine?.score ?? null,
    });
  }
  pause(reason = "Take a breath. Your place is saved.") {
    if (!["playing", "countdown"].includes(this.view.state)) return;
    this.resumeOffset = this.audio?.pause() ?? 0;
    this.engine?.pause();
    this.set({ state: "paused", status: reason });
  }
  async resume() {
    const op = this.operation;
    await this.getAudio().unlock();
    if (op !== this.operation || this.disposed) return;
    if (!this.view.preview && !this.guard.ready(performance.now() / 1000)) {
      this.set({
        state: "recovering",
        status: "Step back into frame. Hold steady for a moment.",
      });
      return;
    }
    this.countdown();
  }
  async finish() {
    const op = this.operation;
    if (this.view.preview) {
      this.audio?.pause();
      this.engine?.pause();
      this.set({
        state: "select",
        preview: false,
        notice: "Stage preview complete. Set up your camera to play and score.",
      });
      return;
    }
    this.engine!.finish(this.audio!.position);
    this.audio!.pause();
    this.camera.stop();
    const score = {
      ...this.engine!.score,
      judgments: { ...this.engine!.score.judgments },
    };
    const newBest = score.points > this.view.best;
    try {
      if (newBest)
        await (this.dependencies.write ?? writeLocal)(
          `best:${this.track!.id}:${this.track!.version}:${this.view.difficulty}`,
          score.points,
        );
    } catch {
      this.view.notice =
        "Personal best could not be saved; browser storage is unavailable.";
    }
    if (op !== this.operation || this.disposed) return;
    this.set({
      state: "results",
      score,
      accuracy: this.engine!.accuracy(),
      newBest,
      best: Math.max(this.view.best, score.points),
    });
  }
  home() {
    this.stage.reset();
    this.operation++;
    this.probe?.terminate();
    this.probe = null;
    if (this.probeTimer) clearTimeout(this.probeTimer);
    this.audio?.pause();
    this.engine?.pause();
    this.camera.stop();
    if (this.timingTimer) clearTimeout(this.timingTimer);
    this.timingBeats = [];
    this.set({ state: "welcome", preview: false, error: "", position: 0 });
  }
  frame(perf: number) {
    if (this.disposed) return;
    const state = this.view.state,
      position = this.audio?.position ?? 0;
    if (
      state === "calibration" &&
      (document.hidden || perf - this.lastPacket > 250)
    ) {
      this.calibrationGuide.resetHold();
      this.view.calibrationProgress = 0;
      this.view.visible = false;
      this.view.confidence = 0;
      this.view.framing = {
        ...EMPTY_FRAMING,
        message: "Waiting for a fresh camera picture…",
      };
    }
    if (state === "countdown") {
      const remaining = 3 - (perf - this.countStart) / 1000;
      this.view.count = Math.ceil(Math.max(0, remaining));
      if (!this.view.preview && this.guard.lost(perf / 1000)) {
        this.audio?.pause();
        this.engine?.pause();
        this.set({
          state: "recovering",
          status: "Keep your shoulders, wrists and hips visible.",
        });
      } else if (remaining <= 0) {
        this.engine?.resume();
        this.set({ state: "playing" });
      }
    }
    if (state === "playing") {
      const fresh = perf - this.lastPacket < 250 && !!this.sample?.valid;
      if (!this.view.preview && this.guard.lost(perf / 1000)) {
        this.audio!.pause();
        this.resumeOffset = Math.max(0, position - 0.5);
        this.audio!.seek(this.resumeOffset);
        this.engine?.pause();
        this.set({
          state: "recovering",
          status: "Tracking paused. Step back into frame; your combo is safe.",
        });
      } else {
        if (!this.view.preview) this.engine?.tick(position, fresh);
        this.view.position = position;
        this.view.score = this.engine ? { ...this.engine.score } : null;
        this.view.section =
          this.track?.sections.filter((s) => position >= s.time).at(-1)?.name ??
          "Arrival";
        if (this.track && position >= this.track.duration + 0.7) {
          this.set({ state: "checking", status: "Saving your session…" });
          void this.finish();
        }
      }
    }
    if (
      state === "recovering" &&
      this.guard.ready(perf / 1000) &&
      !document.hidden
    )
      this.countdown();
    this.stage.render(
      ["playing", "countdown", "paused", "recovering"].includes(this.view.state)
        ? position
        : perf / 1000,
      this.view.preview ? null : this.engine,
      ["playing", "countdown"].includes(this.view.state),
    );
    if (perf - this.lastUI >= 125) {
      this.lastUI = perf;
      const times = this.stage.frameTimes;
      Object.assign(this.view.metrics, {
        backend: this.camera.active
          ? this.camera.backend
          : this.probe
            ? "webgpu · synthetic test"
            : "idle",
        tensors:
          this.camera.active || this.probe ? this.view.metrics.tensors : 0,
        p50: percentile(this.latencies, 0.5),
        p95: percentile(this.latencies, 0.95),
        hz:
          this.camera.active &&
          perf - this.lastPacket < 500 &&
          this.poseTimes.length > 1
            ? (this.poseTimes.length - 1) /
              ((this.poseTimes.at(-1)! - this.poseTimes[0]) / 1000)
            : 0,
        fps: times.length
          ? 1000 / (times.reduce((a, b) => a + b, 0) / times.length)
          : 0,
        frame95: percentile(times, 0.95),
      });
      this.emit();
    }
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }
  async benchmark() {
    if (this.probe) return;
    const preparation = ++this.operation;
    this.camera.stop();
    await this.saveSettings({ ...this.settings, diagnostics: true });
    if (preparation !== this.operation || this.disposed) return;
    const playback = this.play(true);
    const operation = this.operation;
    await playback;
    if (
      operation !== this.operation ||
      this.view.state === "error" ||
      this.disposed
    )
      return;
    this.latencies = [];
    const worker = new Worker(
      new URL("../workers/pose.worker.ts", import.meta.url),
      { type: "module" },
    );
    this.probe = worker;
    this.set({
      benchmark: "Loading real MoveNet for a synthetic-input GPU self-test…",
    });
    const latencies: number[] = [],
      tensors: number[] = [],
      start = performance.now();
    const canvas = new OffscreenCanvas(640, 480),
      context = canvas.getContext("2d")!;
    context.fillStyle = "#7b7986";
    context.fillRect(0, 0, 640, 480);
    const cleanup = () => {
      if (this.probeTimer) clearTimeout(this.probeTimer);
      worker.postMessage({ type: "dispose" });
      worker.terminate();
      if (this.probe === worker) this.probe = null;
    };
    const send = async () => {
      if (this.probe !== worker) return;
      try {
        const frame = await createImageBitmap(canvas);
        if (this.probe !== worker) {
          frame.close();
          return;
        }
        worker.postMessage(
          { type: "frame", frame, timestamp: performance.now() },
          [frame],
        );
      } catch (e) {
        cleanup();
        this.set({ benchmark: `Self-test failed: ${String(e)}` });
      }
    };
    this.probeTimer = setTimeout(() => {
      cleanup();
      this.set({
        benchmark:
          "Self-test timed out. Real-camera inference remains unverified.",
      });
    }, 60000);
    worker.onerror = () => {
      cleanup();
      this.set({
        benchmark:
          "Pose worker failed during self-test. Check browser WebGPU support.",
      });
    };
    worker.onmessage = ({ data }) => {
      if (data.type === "ready") {
        this.view.metrics.backend = "webgpu · synthetic test";
        void send();
      }
      if (data.type === "error") {
        cleanup();
        this.set({ benchmark: `Self-test failed: ${data.message}` });
      }
      if (data.type === "pose") {
        latencies.push(data.latency);
        tensors.push(data.tensors);
        this.latencies.push(data.latency);
        if (this.latencies.length > 240) this.latencies.shift();
        this.view.metrics.tensors = data.tensors;
        if (latencies.length < 90) {
          this.view.benchmark = `Real WebGPU inference · ${latencies.length}/90 synthetic frames`;
          setTimeout(() => void send(), Math.max(0, 33 - data.latency));
        } else {
          cleanup();
          this.set({
            benchmark: `Self-test passed · 90 synthetic frames · inference p50 ${percentile(latencies, 0.5).toFixed(1)} ms / p95 ${percentile(latencies, 0.95).toFixed(1)} ms · tensors ${Math.min(...tensors)}–${Math.max(...tensors)} · ${(performance.now() - start).toFixed(0)} ms including warmup. This is not a real-camera check.`,
          });
        }
      }
    };
    worker.postMessage({
      type: "init",
      modelUrl: new URL("/models/movenet/model.json", location.origin).href,
    });
  }
  async dispose() {
    this.disposed = true;
    this.operation++;
    cancelAnimationFrame(this.raf);
    if (this.timingTimer) clearTimeout(this.timingTimer);
    document.removeEventListener("visibilitychange", this.onVisibility);
    document.removeEventListener("keydown", this.onKey);
    this.camera.stop();
    this.probe?.terminate();
    if (this.probeTimer) clearTimeout(this.probeTimer);
    await this.audio?.dispose();
    this.stage.dispose();
    this.listeners.clear();
  }
}
