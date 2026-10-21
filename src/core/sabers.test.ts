import test from "node:test";
import assert from "node:assert/strict";
import {
  saberInput,
  saberCrossing,
  saberTip,
  SaberWarmup,
  SABER_MAPPING,
} from "./sabers.ts";
import { GameEngine } from "./engine.ts";
import type { Beatmap, GameEvent, InputSample } from "./types.ts";
const target: GameEvent = {
  id: "slice",
  time: 1,
  mechanic: "sweep",
  arm: "left",
  direction: [1, 0],
  target: { x: 0, y: 0.3, radius: 0.1 },
};
function sample(
  time: number,
  x: number,
  y = 0,
  left = true,
  right = true,
): InputSample {
  return {
    time,
    valid: left || right,
    validArms: { left, right },
    confidence: 1,
    torsoX: 0,
    points: {
      left_wrist: { x, y, score: left ? 1 : 0 },
      right_wrist: { x: -x, y, score: right ? 1 : 0 },
    },
  };
}
function engine(events = [target]) {
  const map: Beatmap = {
    schemaVersion: 1,
    controlMode: "sabers-v1",
    trackId: "test",
    trackVersion: "2",
    audioSha256: "a".repeat(64),
    difficulty: "easy",
    events,
  };
  const e = new GameEngine(map, SABER_MAPPING);
  e.resume();
  return e;
}
test("only wrists determine validity and mapping stays fixed regardless of body landmarks", () => {
  const wrists = [
    { name: "left_wrist", x: 0.7, y: 0.55, score: 1 },
    { name: "right_wrist", x: 0.3, y: 0.55, score: 1 },
  ];
  const a = saberInput(wrists, 0),
    b = saberInput(
      [...wrists, { name: "left_hip", x: 0.99, y: 0.99, score: 0 }],
      0,
    );
  assert.equal(a.valid, true);
  assert.deepEqual(a.points.left_wrist, b.points.left_wrist);
  assert.ok(a.points.left_wrist.x < 0);
  assert.ok(a.points.right_wrist.x > 0);
  assert.equal(
    saberInput(
      wrists.map((p) => ({ ...p, score: 0 })),
      0,
    ).valid,
    false,
  );
});
test("visible blade can cut above the wrist; beyond its tip cannot score", () => {
  assert.ok(saberTip(sample(0, 0).points.left_wrist).y > 0.3);
  assert.notEqual(
    saberCrossing(sample(0.95, -0.2), sample(1.05, 0.2), target),
    null,
  );
  assert.equal(
    saberCrossing(sample(0.95, -0.2, -0.4), sample(1.05, 0.2, -0.4), target),
    null,
  );
});
test("wrong arm, wrong direction, stationary motion and tracking gaps cannot cut", () => {
  assert.equal(
    saberCrossing(sample(0.95, 0.2), sample(1.05, -0.2), target),
    null,
  );
  assert.equal(saberCrossing(sample(0.95, 0), sample(1.05, 0), target), null);
  assert.equal(
    saberCrossing(sample(0.8, -0.2), sample(1.1, 0.2), target),
    null,
  );
  assert.equal(
    saberCrossing(sample(0.95, -0.2, 0, false), sample(1.05, 0.2), target),
    null,
  );
});
test("one lost hand does not block the other, and only that hand's misses are suppressed", () => {
  const right = {
    ...target,
    id: "right",
    arm: "right" as const,
    direction: [-1, 0] as [number, number],
  };
  const e = engine([target, right]);
  e.input(sample(0.95, -0.2, 0, true, false), 0.95);
  e.input(sample(1.05, 0.2, 0, true, false), 1.05);
  assert.equal(e.resolved.get("slice"), "Perfect");
  assert.equal(e.resolved.has("right"), false);
  e.tick(2, { left: true, right: false });
  assert.equal(e.score.judgments.Miss, 0);
  e.tick(2, { left: true, right: true });
  assert.equal(e.resolved.get("right"), "Untracked");
  assert.equal(e.score.trackingSkipped, 1);
  assert.equal(e.score.judgments.Miss, 0);
  assert.equal(e.score.combo, 1);
});
test("stationary jitter cannot accumulate a score and reacquisition cannot bridge a missing wrist", () => {
  const e = engine();
  for (let i = 0; i < 40; i++)
    e.input(sample(0.7 + i * 0.01, i % 2 ? 0.005 : -0.005), 0.7 + i * 0.01);
  assert.equal(e.resolved.size, 0);
  e.input(sample(1.1, -0.3), 1.1);
  e.input(sample(1.12, 0, 0, false, true), 1.12);
  e.input(sample(1.14, 0.05), 1.14);
  assert.equal(e.resolved.size, 0);
});
test("warmup needs three genuine cuts with each hand and never advances for idle input", () => {
  const w = new SaberWarmup();
  for (let i = 0; i < 100; i++) w.input(sample(i * 0.03, -0.38));
  assert.deepEqual(w.counts, { left: 0, right: 0 });
  let t = 5;
  for (let i = 0; i < 6; i++) {
    const e = w.target;
    for (const d of [-0.4, 0.4]) {
      const s = sample(t, e.target.x + e.direction![0] * d, 0.05);
      if (e.arm === "right")
        s.points.right_wrist = {
          x: e.target.x + e.direction![0] * d,
          y: 0.05,
          score: 1,
        };
      w.input(s);
      t += 0.1;
    }
    t += 0.6;
  }
  assert.equal(w.complete, true);
  assert.deepEqual(w.counts, { left: 3, right: 3 });
});
test("forgiving timing stays bounded and targets score once", () => {
  const e = engine();
  e.input(sample(1.2, -0.2), 1.2);
  e.input(sample(1.3, 0.2), 1.3);
  assert.equal(e.resolved.size, 1);
  assert.equal(e.score.judgments.Good, 1);
  e.input(sample(1.31, -0.2), 1.31);
  e.input(sample(1.32, 0.2), 1.32);
  assert.equal(e.score.combo, 1);
  const late = engine();
  late.input(sample(1.5, -0.2), 1.5);
  late.input(sample(1.6, 0.2), 1.6);
  assert.equal(late.resolved.size, 0);
});
