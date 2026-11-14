import type {
  Difficulty,
  InputSample,
  Landmark,
  Score,
  Settings,
  Track,
} from "../core/types.ts";
import { DEFAULT_SETTINGS } from "../core/types.ts";
import {
  SABER_MAPPING,
  SaberWarmup,
  saberInput,
  wristTracked,
} from "../core/sabers.ts";
import { GameEngine, MAX_SAMPLE_AGE } from "../core/engine.ts";
import { TrackingGuard, type SessionState } from "../core/session.ts";
import { loadPackage, validateTrack } from "../core/content.ts";
import { AudioTransport } from "./audio.ts";
import { CameraService, type PosePacket } from "./camera.ts";
import { readLocal, writeLocal } from "./store.ts";
import { StageHost } from "../render/stage-host.ts";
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
  StageHost,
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
  warmupLeft: number;
  warmupRight: number;
  leftTracked: boolean;
  rightTracked: boolean;
  leftArticulated: boolean;
  rightArticulated: boolean;
  confidence: number;
  visible: boolean;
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
    confidence: 0,
    warmupLeft: 0,
    warmupRight: 0,
    leftTracked: false,
    rightTracked: false,
    leftArticulated: false,
    rightArticulated: false,
    visible: false,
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
  calibration = { ...SABER_MAPPING };
  camera: CameraPort;
  audio: AudioTransport | null = null;
  stage: StagePort;
  engine: GameEngine | null = null;
  track: Track | null = null;
  guard = new TrackingGuard(0.9);
  frames: Landmark[][] = [];
  warmup = new SaberWarmup();
  practiceOrigin = 0;
  pausedWarmup = false;
  menuOpen = false;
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
  probeHands: Worker | null = null;
  probeTimer: ReturnType<typeof setTimeout> | null = null;
  onVisibility = () => {
    if (
      document.hidden &&
      ["warmup", "playing", "countdown"].includes(this.view.state)
    )
      this.pause("Tab hidden — music and judgments paused.");
  };
  onKey = (e: KeyboardEvent) => {
    if (e.code === "Escape") {
      e.preventDefault();
      if (["warmup", "playing", "countdown"].includes(this.view.state))
        this.pause();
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
      new StageHost(root, this.settings, (error) => this.fail(error));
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
    const [settings, timing, track] = await Promise.all([
      (this.dependencies.read ?? readLocal)("settings", this.settings),
      (this.dependencies.read ?? readLocal)("timing:sabers-v1", 0),
      fetch("/content/neon-pulse/manifest.json")
        .then((r) => r.json())
        .then(validateTrack)
        .catch(() => null),
    ]);
    if (this.disposed) return;
    this.settings = { ...DEFAULT_SETTINGS, ...settings };
    this.calibration = {
      ...SABER_MAPPING,
      timingMs: Number.isFinite(timing) && Math.abs(timing) <= 200 ? timing : 0,
    };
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
    const songTime =
      this.view.state === "warmup"
        ? packet.timestamp / 1000 - this.practiceOrigin
        : (this.audio?.atPerformanceTime(packet.timestamp) ?? 0);
    this.sample = saberInput(
      packet.landmarks,
      songTime -
        (this.view.state === "warmup" ? 0 : this.calibration.timingMs / 1000),
      this.sample,
    );
    const fresh =
      now - packet.timestamp <= MAX_SAMPLE_AGE * 1000 &&
      packet.timestamp <= now + 100 &&
      (this.view.state !== "playing" ||
        (this.audio?.position ?? 0) - this.sample.time <= MAX_SAMPLE_AGE);
    if (!fresh) {
      this.sample.valid = false;
      this.sample.validArms = { left: false, right: false };
      // Late model packets must not revive the decorative body either.
      this.sample.points = {};
    }
    this.guard.update(
      fresh &&
        wristTracked(this.sample, "left") &&
        wristTracked(this.sample, "right"),
      now / 1000,
    );
    this.view.confidence = this.sample.confidence;
    this.view.visible = this.sample.valid;
    this.view.leftTracked = wristTracked(this.sample, "left");
    this.view.rightTracked = wristTracked(this.sample, "right");
    this.view.leftArticulated =
      this.view.leftTracked && !!this.sample.hands?.left;
    this.view.rightArticulated =
      this.view.rightTracked && !!this.sample.hands?.right;
    Object.assign(this.view.metrics, {
      backend: this.camera.backend,
      age: now - packet.timestamp,
      tensors: packet.tensors,
      timestampBasis: this.camera.timestampBasis,
      fallback: this.camera.fallback,
    });
    this.frames = [packet.landmarks];
    this.stage.input(this.sample, packet.timestamp / 1000);
    if (this.view.state === "warmup" && !this.menuOpen && !document.hidden) {
      const cut = this.warmup.input(this.sample);
      if (cut) {
        this.stage.hit(cut.event, now / 1000 - this.practiceOrigin, cut.motion);
        this.audio?.effect("sweep");
        this.view.warmupLeft = this.warmup.counts.left;
        this.view.warmupRight = this.warmup.counts.right;
        this.practiceTarget();
      }
    }
    if (this.view.state === "playing" && !this.view.preview)
      this.engine?.input(this.sample, this.audio?.position ?? 0);
  }
  setMenuOpen(open: boolean) {
    this.menuOpen = open;
    this.warmup.resetMotion();
    if (!open) {
      if (this.timingTimer) clearTimeout(this.timingTimer);
      this.timingBeats = [];
    }
  }
  practiceTarget() {
    if (this.engine)
      this.stage.load({
        ...this.engine.map,
        events: this.warmup.complete ? [] : [this.warmup.target],
      });
  }
  beginWarmup() {
    this.warmup = new SaberWarmup();
    this.practiceOrigin = performance.now() / 1000;
    this.pausedWarmup = false;
    this.practiceTarget();
    this.set({
      state: "warmup",
      score: null,
      position: 0,
      warmupLeft: 0,
      warmupRight: 0,
      status: "Slice three targets with each saber. No score, no rush.",
    });
  }
  async saveTimingOffset() {
    try {
      await (this.dependencies.write ?? writeLocal)(
        "timing:sabers-v1",
        this.calibration.timingMs,
      );
    } catch {
      this.set({
        notice: "Timing could not be saved. It will last for this visit.",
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
    this.audio?.pause();
    this.engine?.pause();
    if (preview) this.camera.stop();
    this.view.benchmark = "";
    this.sample = null;
    this.warmup.resetMotion();
    if (this.timingTimer) clearTimeout(this.timingTimer);
    this.timingBeats = [];
    this.view.notice = "";
    this.set({
      state: "checking",
      error: "",
      preview,
      status: preview
        ? "Preparing stage preview…"
        : "Preparing your sabers, camera and music…",
    });
    try {
      await this.getAudio().unlock();
      if (op !== this.operation || this.disposed) return;
      const pkg = await (this.dependencies.content ?? loadPackage)(
        this.view.difficulty,
      );
      if (op !== this.operation || this.disposed) return;
      await this.audio!.load(pkg.audio);
      if (Math.abs(this.audio!.buffer!.duration - pkg.track.duration) > 0.05)
        throw new Error("Decoded audio duration does not match the manifest.");
      if (op !== this.operation || this.disposed) return;
      if (!preview && !this.camera.active) {
        this.set({
          status: "Allow the camera, then move both hands into view…",
        });
        await this.camera.start();
        if (op !== this.operation || this.disposed) return;
      }
      this.track = pkg.track;
      this.view.section = pkg.track.sections[0]?.name ?? "Arrival";
      this.engine = new GameEngine(pkg.map, this.calibration);
      this.stage.load(pkg.map);
      this.engine.onHit = (e, j, motion) => {
        if (j !== "Miss") {
          this.stage.hit(e, this.audio!.position, motion);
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
      if (preview) this.countdown();
      else this.beginWarmup();
    } catch (e) {
      if (op === this.operation) this.fail(e);
    }
  }
  countdown() {
    this.pausedWarmup = false;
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
    if (!["warmup", "playing", "countdown"].includes(this.view.state)) return;
    this.pausedWarmup = this.view.state === "warmup";
    this.warmup.resetMotion();
    this.resumeOffset = this.audio?.pause() ?? 0;
    this.engine?.pause();
    this.set({ state: "paused", status: reason });
  }
  async resume() {
    const op = this.operation;
    await this.getAudio().unlock();
    if (op !== this.operation || this.disposed) return;
    if (this.pausedWarmup) {
      this.pausedWarmup = false;
      this.warmup.resetMotion();
      this.set({ state: "warmup" });
      return;
    }
    if (!this.view.preview && !this.guard.ready(performance.now() / 1000)) {
      this.set({
        state: "recovering",
        status:
          "Bring both hands into the camera picture. Your place is saved.",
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
        notice: "Preview complete. Press Play to try your sabers.",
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
    this.warmup.resetMotion();
    this.pausedWarmup = false;
    this.operation++;
    this.probe?.terminate();
    this.probeHands?.terminate();
    this.probeHands = null;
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
    // HUD tracking must expire with the visible hands even if packets stop.
    const freshHands =
      !document.hidden && perf - this.lastPacket <= 250 && !!this.sample;
    this.view.leftTracked = !!(
      freshHands && wristTracked(this.sample!, "left")
    );
    this.view.rightTracked = !!(
      freshHands && wristTracked(this.sample!, "right")
    );
    this.view.leftArticulated =
      this.view.leftTracked && !!this.sample?.hands?.left;
    this.view.rightArticulated =
      this.view.rightTracked && !!this.sample?.hands?.right;
    if (state === "warmup") {
      if (document.hidden || perf - this.lastPacket > 250) {
        this.warmup.resetMotion();
        this.view.leftTracked = false;
        this.view.rightTracked = false;
      }
      if (
        this.warmup.complete &&
        this.guard.ready(perf / 1000) &&
        !this.menuOpen &&
        !document.hidden
      ) {
        this.stage.load(this.engine!.map);
        this.countdown();
      }
    }
    if (state === "countdown") {
      const remaining = 3 - (perf - this.countStart) / 1000;
      this.view.count = Math.ceil(Math.max(0, remaining));
      if (!this.view.preview && this.guard.lost(perf / 1000)) {
        this.audio?.pause();
        this.engine?.pause();
        this.set({
          state: "recovering",
          status: "Bring both hands back into the camera picture.",
        });
      } else if (remaining <= 0) {
        this.engine?.resume();
        this.set({ state: "playing" });
      }
    }
    if (state === "playing") {
      const fresh = perf - this.lastPacket < 250 && !!this.sample?.valid;
      const tracked = {
        left: fresh && !!this.sample && wristTracked(this.sample, "left"),
        right: fresh && !!this.sample && wristTracked(this.sample, "right"),
      };
      if (!this.view.preview && this.guard.lost(perf / 1000)) {
        this.audio!.pause();
        this.resumeOffset = Math.max(0, position - 0.5);
        this.audio!.seek(this.resumeOffset);
        this.engine?.pause();
        this.set({
          state: "recovering",
          status: "Hands out of view. Bring them back; your combo is safe.",
        });
      } else {
        if (!this.view.preview) this.engine?.tick(position, tracked);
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
    const practice =
      this.view.state === "warmup" ||
      (this.view.state === "paused" && this.pausedWarmup);
    this.stage.render(
      practice
        ? perf / 1000 - this.practiceOrigin
        : ["playing", "countdown", "paused", "recovering"].includes(
              this.view.state,
            )
          ? position
          : perf / 1000,
      practice || this.view.preview ? null : this.engine,
      ["warmup", "playing", "countdown"].includes(this.view.state),
      practice,
    );
    if (
      (state !== "welcome" || this.settings.diagnostics) &&
      perf - this.lastUI >= 125
    ) {
      this.lastUI = perf;
      const times = this.stage.frameTimes;
      Object.assign(this.view.metrics, {
        backend: this.camera.active
          ? this.camera.backend
          : this.probe
            ? "webgpu pose + webgl2 hands · synthetic test"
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
    const playback = this.play(true),
      operation = this.operation;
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
    const hands = new Worker(new URL("/workers/hands.js", location.origin));
    this.probe = worker;
    this.probeHands = hands;
    this.set({
      benchmark:
        "Loading the real hand and pose models for a synthetic GPU self-test…",
    });
    const latencies: number[] = [],
      tensors: number[] = [],
      start = performance.now();
    const canvas = new OffscreenCanvas(640, 480),
      context = canvas.getContext("2d")!;
    context.fillStyle = "#7b7986";
    context.fillRect(0, 0, 640, 480);
    let poseReady = false,
      handsReady = false,
      pendingPose: { tensors: number } | null = null,
      pendingHands = false,
      sampleStarted = 0;
    const cleanup = () => {
      if (this.probeTimer) clearTimeout(this.probeTimer);
      worker.postMessage({ type: "dispose" });
      hands.postMessage({ type: "dispose" });
      worker.terminate();
      hands.terminate();
      if (this.probe === worker) {
        this.probe = null;
        this.probeHands = null;
      }
    };
    const fail = (message: string) => {
      cleanup();
      this.set({ benchmark: `Self-test failed: ${message}` });
    };
    const send = async () => {
      if (this.probe !== worker || !poseReady || !handsReady) return;
      try {
        const frame = await createImageBitmap(canvas),
          handFrame = await createImageBitmap(frame);
        if (this.probe !== worker) {
          frame.close();
          handFrame.close();
          return;
        }
        pendingPose = null;
        pendingHands = false;
        sampleStarted = performance.now();
        const timestamp = sampleStarted;
        worker.postMessage({ type: "frame", frame, timestamp }, [frame]);
        hands.postMessage({ type: "frame", frame: handFrame, timestamp }, [
          handFrame,
        ]);
      } catch (error) {
        fail(String(error));
      }
    };
    const complete = () => {
      if (this.probe !== worker || !pendingPose || !pendingHands) return;
      const latency = performance.now() - sampleStarted;
      latencies.push(latency);
      tensors.push(pendingPose.tensors);
      this.latencies.push(latency);
      this.view.metrics.tensors = pendingPose.tensors;
      pendingPose = null;
      pendingHands = false;
      if (latencies.length < 90) {
        this.view.benchmark = `Real GPU hand + pose processing · ${latencies.length}/90 synthetic frames`;
        setTimeout(() => void send(), Math.max(0, 33 - latency));
      } else {
        cleanup();
        this.set({
          benchmark: `Self-test passed · 90 synthetic frames · combined processing p50 ${percentile(latencies, 0.5).toFixed(1)} ms / p95 ${percentile(latencies, 0.95).toFixed(1)} ms · pose tensors ${Math.min(...tensors)}–${Math.max(...tensors)} · ${(performance.now() - start).toFixed(0)} ms including warmup. This is not a real-camera check.`,
        });
      }
    };
    this.probeTimer = setTimeout(() => fail("GPU self-test timed out."), 60000);
    worker.onerror = () => fail("Pose worker could not run on WebGPU.");
    hands.onerror = () => fail("Hand worker could not run on WebGL2.");
    worker.onmessage = ({ data }) => {
      if (this.probe !== worker) return;
      if (data.type === "ready") {
        poseReady = true;
        this.view.metrics.backend =
          "webgpu pose + webgl2 hands · synthetic test";
        if (handsReady) void send();
      }
      if (data.type === "error") fail(data.message);
      if (data.type === "pose") {
        pendingPose = data;
        complete();
      }
    };
    hands.onmessage = ({ data }) => {
      if (this.probe !== worker) return;
      if (data.type === "ready") {
        handsReady = true;
        if (poseReady) void send();
      }
      if (data.type === "error") fail(data.message);
      if (data.type === "hands") {
        pendingHands = true;
        complete();
      }
    };
    worker.postMessage({
      type: "init",
      modelUrl: new URL("/models/movenet/model.json", location.origin).href,
    });
    hands.postMessage({ type: "init" });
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
    this.probeHands?.terminate();
    this.probeHands = null;
    if (this.probeTimer) clearTimeout(this.probeTimer);
    await this.audio?.dispose();
    this.stage.dispose();
    this.listeners.clear();
  }
}
