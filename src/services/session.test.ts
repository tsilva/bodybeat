import test from "node:test";
import assert from "node:assert/strict";
import {
  SessionController,
  type CameraPort,
  type StagePort,
} from "./session.ts";
import type { AudioTransport } from "./audio.ts";
import { GameEngine } from "../core/engine.ts";
import { syntheticHand } from "../../tests/hand-pose.ts";
import { DEFAULT_CALIBRATION } from "../core/types.ts";
import { readFileSync } from "node:fs";
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};
function fixture() {
  const originalDocument = globalThis.document,
    originalRAF = globalThis.requestAnimationFrame,
    originalCancel = globalThis.cancelAnimationFrame,
    originalMatch = globalThis.matchMedia;
  Object.assign(globalThis, {
    document: new EventTarget(),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    matchMedia: () => ({ matches: false }),
  });
  const camera: CameraPort = {
    active: false,
    backend: "synthetic",
    busy: false,
    fallback: false,
    timestampBasis: "test",
    onPose: null,
    onError: null,
    onStatus: null,
    async start() {
      this.active = true;
    },
    stop() {
      this.active = false;
    },
  };
  const stage: StagePort = {
    settings: undefined!,
    frameTimes: [],
    input() {},
    load() {},
    hit() {},
    reset() {},
    render() {},
    dispose() {},
  };
  let position = 0;
  const audio = {
    context: { outputLatency: 0 },
    gain: { gain: { value: 1 } },
    buffer: { duration: 72 },
    async unlock() {},
    atPerformanceTime() {
      return position;
    },
    async load() {},
    pause() {
      return position;
    },
    start(offset: number) {
      position = offset;
    },
    seek(offset: number) {
      position = offset;
    },
    get position() {
      return position;
    },
    effect() {},
    async dispose() {},
  } as unknown as AudioTransport;
  const saved = new Map<string, unknown>();
  const root = new URL("../../public/content/neon-pulse/", import.meta.url),
    track = JSON.parse(readFileSync(new URL("manifest.json", root), "utf8")),
    map = JSON.parse(readFileSync(new URL("easy.json", root), "utf8"));
  const c = new SessionController({} as HTMLElement, {} as HTMLVideoElement, {
    camera: () => camera,
    stage: () => stage,
    audio: () => audio,
    content: async () => ({ track, map, audio: new ArrayBuffer(0) }),
    read: async <T>(key: string, fallback: T) =>
      (saved.get(key) ?? fallback) as T,
    write: async (key, value) => {
      saved.set(key, value);
    },
  });
  return {
    c,
    camera,
    audio,
    track,
    map,
    saved,
    setPosition: (t: number) => {
      position = t;
    },
    async cleanup() {
      await c.dispose();
      Object.assign(globalThis, {
        document: originalDocument,
        requestAnimationFrame: originalRAF,
        cancelAnimationFrame: originalCancel,
        matchMedia: originalMatch,
      });
    },
  };
}
test("Escape works with focused buttons, and Space taps timing instead of reactivating its button", async () => {
  const f = fixture();
  try {
    await f.c.restore();
    f.c.view.state = "playing";
    f.c.audio = f.audio;
    let prevented = 0;
    const key = (code: string) =>
      ({
        code,
        target: { closest: () => null },
        preventDefault() {
          prevented++;
        },
      }) as unknown as KeyboardEvent;
    f.c.onKey(key("Escape"));
    assert.equal(f.c.view.state, "paused");
    assert.equal(prevented, 1);
    f.c.view.state = "welcome";
    f.c.timingBeats = [performance.now() / 1000];
    f.c.onKey(key("Space"));
    assert.equal(f.c.view.taps, 1);
    assert.equal(prevented, 2);
  } finally {
    await f.cleanup();
  }
});
test("a cancelled loading operation cannot start countdown after its personal-best read resolves", async () => {
  const f = fixture();
  try {
    await f.c.restore();
    const read = deferred<number>();
    f.c.dependencies.read = async <T>(key: string, fallback: T) =>
      key.startsWith("best:") ? ((await read.promise) as T) : fallback;
    const playback = f.c.play(true);
    while (!f.c.engine) await new Promise((r) => setTimeout(r, 0));
    f.c.home();
    read.resolve(1000);
    await playback;
    assert.equal(f.c.view.state, "welcome");
  } finally {
    await f.cleanup();
  }
});
test("a cancelled resume cannot restart playback after Home", async () => {
  const f = fixture();
  try {
    await f.c.restore();
    f.c.view.state = "paused";
    f.c.view.preview = true;
    const unlock = deferred<void>();
    f.audio.unlock = () => unlock.promise;
    f.c.audio = f.audio;
    const resume = f.c.resume();
    f.c.home();
    unlock.resolve();
    await resume;
    assert.equal(f.c.view.state, "welcome");
  } finally {
    await f.cleanup();
  }
});
test("settings render immediately while IndexedDB writes are pending", async () => {
  const f = fixture();
  try {
    await f.c.restore();
    const write = deferred<void>();
    f.c.dependencies.write = () => write.promise;
    let renders = 0;
    f.c.subscribe(() => renders++);
    const saving = f.c.saveSettings({ ...f.c.settings, reducedEffects: true });
    assert.ok(renders > 0);
    assert.equal(f.c.settings.reducedEffects, true);
    write.resolve();
    await saving;
  } finally {
    await f.cleanup();
  }
});
test("complete scored session persists a versioned personal best and retry creates a clean engine", async () => {
  const f = fixture();
  try {
    await f.c.restore();
    await f.c.play();
    f.c.engine!.resume();
    f.c.view.state = "playing";
    for (const e of f.map.events) f.c.engine!.commit(e, "Perfect", e.time);
    f.setPosition(72.7);
    await f.c.finish();
    assert.equal(f.c.view.state, "results");
    assert.equal(f.c.view.score!.completed, true);
    assert.equal(f.c.view.accuracy, 100);
    assert.equal(f.c.view.newBest, true);
    const key = `best:${f.track.id}:${f.track.version}:easy`;
    assert.equal(f.saved.get(key), f.c.view.score!.points);
    const prior = f.c.engine;
    await f.c.play();
    assert.notEqual(f.c.engine, prior);
    assert.equal(f.c.engine!.score.combo, 0);
    assert.equal(f.c.engine!.resolved.size, 0);
    assert.equal(f.c.view.best, f.saved.get(key));
  } finally {
    await f.cleanup();
  }
});
test("stalled tracking stays in recovery without restarting countdown or draining combo", async () => {
  const f = fixture();
  try {
    await f.c.restore();
    f.c.audio = f.audio;
    f.c.engine = new GameEngine(f.map, DEFAULT_CALIBRATION);
    f.c.engine.resume();
    f.c.engine.score.combo = 12;
    f.c.view.state = "playing";
    const now = performance.now() / 1000;
    f.c.guard.reset(now - 2);
    f.c.guard.update(true, now - 1);
    f.c.frame(performance.now());
    assert.equal(f.c.view.state, "recovering");
    f.c.frame(performance.now());
    assert.equal(f.c.view.state, "recovering");
    assert.equal(f.c.engine.score.combo, 12);
  } finally {
    await f.cleanup();
  }
});

test("cancelling Play while audio unlock is pending never opens the camera later", async () => {
  const f = fixture();
  try {
    await f.c.restore();
    f.c.audio = f.audio;
    const unlock = deferred<void>();
    f.audio.unlock = () => unlock.promise;
    let starts = 0;
    f.camera.start = async () => {
      starts++;
    };
    const setup = f.c.play();
    f.c.home();
    unlock.resolve();
    await setup;
    assert.equal(starts, 0);
    assert.equal(f.c.view.state, "welcome");
  } finally {
    await f.cleanup();
  }
});
test("old inference packets cannot keep tracking alive while scoring rejects them", async () => {
  const f = fixture();
  try {
    await f.c.restore();
    const landmarks = [
      "left_shoulder",
      "right_shoulder",
      "left_wrist",
      "right_wrist",
      "left_elbow",
      "right_elbow",
      "left_hip",
      "right_hip",
    ].map((name) => ({
      name,
      x: name.startsWith("left") ? 0.6 : 0.4,
      y: name.endsWith("hip") ? 0.65 : 0.35,
      score: 1,
    }));
    f.c.guard.reset(performance.now() / 1000 - 1);
    const before = f.c.guard.lastGood;
    f.c.pose({
      landmarks,
      timestamp: performance.now() - 500,
      latency: 500,
      tensors: 180,
    });
    assert.equal(f.c.sample!.valid, false);
    assert.deepEqual(f.c.sample!.points, {});
    assert.equal(f.c.view.visible, false);
    assert.equal(f.c.guard.lastGood, before);
  } finally {
    await f.cleanup();
  }
});

test("a slow previous difficulty read cannot overwrite the current personal best", async () => {
  const f = fixture();
  try {
    await f.c.restore();
    const easy = deferred<number>(),
      normal = deferred<number>();
    f.c.dependencies.read = async <T>(key: string, fallback: T) =>
      key.endsWith(":easy")
        ? ((await easy.promise) as T)
        : key.endsWith(":normal")
          ? ((await normal.promise) as T)
          : fallback;
    const first = f.c.selectDifficulty("easy"),
      second = f.c.selectDifficulty("normal");
    normal.resolve(20000);
    await second;
    easy.resolve(10000);
    await first;
    assert.equal(f.c.view.difficulty, "normal");
    assert.equal(f.c.view.best, 20000);
  } finally {
    await f.cleanup();
  }
});

test("Play opens unscored warmup with fixed mapping, ignoring stored body calibration", async () => {
  const f = fixture();
  try {
    f.saved.set("calibration", { centerX: 0.1, reach: 0.02, timingMs: -200 });
    await f.c.restore();
    await f.c.play();
    assert.equal(f.c.view.state, "warmup");
    assert.equal(f.c.calibration.centerX, 0.5);
    assert.equal(f.c.calibration.reach, 0.45);
    assert.equal(f.c.calibration.timingMs, 0);
    assert.equal(f.c.view.score, null);
    assert.equal(f.c.engine!.score.points, 0);
    assert.equal(
      f.saved.has(`best:${f.track.id}:${f.track.version}:easy`),
      false,
    );
  } finally {
    await f.cleanup();
  }
});
test("menus and warmup pause clear motion history while retaining practice progress", async () => {
  const f = fixture();
  try {
    await f.c.restore();
    await f.c.play();
    f.c.warmup.counts.left = 2;
    f.c.warmup.previous = { time: 0 } as never;
    f.c.setMenuOpen(true);
    assert.equal(f.c.warmup.previous, null);
    f.c.timingBeats = [1, 2];
    f.c.setMenuOpen(false);
    assert.deepEqual(f.c.timingBeats, []);
    f.c.pause();
    assert.equal(f.c.view.state, "paused");
    await f.c.resume();
    assert.equal(f.c.view.state, "warmup");
    assert.equal(f.c.warmup.counts.left, 2);
  } finally {
    await f.cleanup();
  }
});
test("six real controller cuts using only wrists start the scored song automatically", async () => {
  const f = fixture(),
    realNow = performance.now;
  let clock = realNow.call(performance);
  performance.now = () => clock;
  try {
    await f.c.restore();
    f.saved.set(`best:${f.track.id}:${f.track.version}:easy`, 12000);
    await f.c.play();
    const renderedDirections: [number, number][] = [];
    f.c.stage.hit = (_, __, motion) =>
      renderedDirections.push(motion!.direction);
    const pose = (
      left: { x: number; y: number },
      right: { x: number; y: number },
    ) =>
      f.c.pose({
        landmarks: Object.entries({ left_wrist: left, right_wrist: right }).map(
          ([name, p]) => ({
            name,
            x: 0.5 - p.x * 0.45,
            y: 0.55 - p.y * 0.45,
            score: 1,
          }),
        ),
        timestamp: clock,
        latency: 10,
        tensors: 180,
      });
    for (let i = 0; i < 6; i++) {
      const e = f.c.warmup.target;
      for (const distance of [-0.4, 0.4]) {
        clock += 100;
        const p = {
          x: e.target.x + e.direction![0] * distance,
          y: 0.05 + e.direction![1] * distance,
        };
        pose(
          e.arm === "left" ? p : { x: -0.65, y: 0 },
          e.arm === "right" ? p : { x: 0.65, y: 0 },
        );
      }
      clock += 500;
    }
    assert.equal(f.c.warmup.complete, true);
    assert.deepEqual(renderedDirections, [
      [1, 0],
      [-1, 0],
      [0, -1],
      [0, -1],
      [0, 1],
      [0, 1],
    ]);
    assert.equal(f.c.engine!.score.points, 0);
    for (let i = 0; i < 12; i++) {
      clock += 100;
      pose({ x: -0.5, y: 0 }, { x: 0.5, y: 0 });
      f.c.frame(clock);
    }
    assert.equal(f.c.view.state, "countdown");
    assert.equal(f.c.view.best, 12000);
    assert.equal(f.c.view.score!.points, 0);
  } finally {
    performance.now = realNow;
    await f.cleanup();
  }
});
test("a stalled warmup cannot count cuts or start music", async () => {
  const f = fixture();
  try {
    await f.c.restore();
    await f.c.play();
    f.c.warmup.counts = { left: 3, right: 3 };
    f.c.guard.reset(performance.now() / 1000 - 2);
    f.c.lastPacket = performance.now() - 500;
    f.c.frame(performance.now());
    assert.equal(f.c.view.state, "warmup");
    assert.equal(f.c.view.leftTracked, false);
    assert.equal(f.c.view.rightTracked, false);
  } finally {
    await f.cleanup();
  }
});

test("hand tracking labels stay independent and expire when camera packets stall", async () => {
  const f = fixture();
  try {
    await f.c.restore();
    await f.c.play();
    f.c.view.state = "playing";
    const now = performance.now();
    f.c.lastPacket = now;
    f.c.guard.reset(now / 1000);
    f.c.sample = {
      time: 0,
      points: {
        left_wrist: { x: -0.5, y: 0, score: 1 },
        right_wrist: { x: 0.5, y: 0, score: 1 },
      },
      valid: true,
      validArms: { left: true, right: true },
      confidence: 1,
      torsoX: 0,
    };
    f.c.sample.hands = { left: syntheticHand("left", 0) };
    f.c.frame(now);
    assert.equal(f.c.view.leftArticulated, true);
    assert.equal(f.c.view.rightArticulated, false);
    assert.equal(f.c.view.leftTracked, true);
    assert.equal(f.c.view.rightTracked, true);
    f.c.sample.validArms!.left = false;
    f.c.frame(now + 10);
    assert.equal(f.c.view.leftTracked, false);
    assert.equal(f.c.view.leftArticulated, false);
    assert.equal(f.c.view.rightTracked, true);
    f.c.frame(now + 251);
    assert.equal(f.c.view.leftArticulated, false);
    assert.equal(f.c.view.rightArticulated, false);
    assert.equal(f.c.view.leftTracked, false);
    assert.equal(f.c.view.rightTracked, false);
  } finally {
    await f.cleanup();
  }
});
