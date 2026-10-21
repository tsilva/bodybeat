import test from "node:test";
import assert from "node:assert/strict";
import { GameEngine, MAX_SAMPLE_AGE } from "./engine.ts";
import { DEFAULT_CALIBRATION } from "./types.ts";
import type { Beatmap, GameEvent, InputSample } from "./types.ts";
import {
  leanMatches,
  normalize,
  poseMatches,
  segmentCrossing,
  sweepCrossing,
} from "./input.ts";
import { TrackingGuard } from "./session.ts";
const event: GameEvent = {
  id: "s1",
  time: 1,
  mechanic: "sweep",
  arm: "left",
  direction: [1, 0],
  target: { x: 0, y: 0, radius: 0.1 },
};
const sample = (time: number, x: number, valid = true): InputSample => ({
  time,
  valid,
  confidence: valid ? 0.9 : 0.1,
  torsoX: 0,
  points: {
    left_wrist: { x, y: 0, score: 0.9 },
    right_wrist: { x: -x, y: 0, score: 0.9 },
  },
});
function engine(events: GameEvent[] = [event]) {
  const map: Beatmap = {
    schemaVersion: 1,
    trackId: "test",
    trackVersion: "1",
    audioSha256: "a".repeat(64),
    difficulty: "easy",
    events,
  };
  const e = new GameEngine(map, DEFAULT_CALIBRATION);
  e.resume();
  return e;
}
test("swept crossing catches traversal even when both samples miss the box", () => {
  assert.equal(
    segmentCrossing(
      { x: -1, y: 0, score: 1 },
      { x: 1, y: 0, score: 1 },
      event.target,
    ),
    0.45,
  );
  assert.equal(
    sweepCrossing(sample(0.95, -0.2), sample(1.05, 0.2), event),
    0.975,
  );
});
test("wrong direction, wrong arm, stationary wrists and tracking gaps cannot sweep", () => {
  assert.equal(
    sweepCrossing(sample(0.95, 0.2), sample(1.05, -0.2), event),
    null,
  );
  assert.equal(sweepCrossing(sample(0.95, 0), sample(1.05, 0), event), null);
  assert.equal(
    sweepCrossing(sample(0.95, -0.2, false), sample(1.05, 0.2), event),
    null,
  );
  assert.equal(
    sweepCrossing(sample(0.7, -0.2), sample(1.05, 0.2), event),
    null,
  );
  const right = { ...event, arm: "right" as const };
  assert.equal(
    sweepCrossing(sample(0.95, -0.2), sample(1.05, 0.2), right),
    null,
  );
});
test("a sweep is judged exactly once across repeated samples", () => {
  const e = engine();
  e.input(sample(0.95, -0.2), 1);
  e.input(sample(1.05, 0.2), 1.1);
  e.input(sample(1.1, 0.3), 1.15);
  assert.equal(e.score.judgments.Perfect, 1);
  assert.equal(e.score.points, 1000);
});
test("simultaneous independent arm targets both score", () => {
  const right = {
    ...event,
    id: "r1",
    arm: "right" as const,
    direction: [-1, 0] as [number, number],
  };
  const e = engine([event, right]);
  e.input(sample(0.95, -0.2), 1);
  e.input(sample(1.05, 0.2), 1.1);
  assert.equal(e.resolved.size, 2);
  assert.equal(e.score.combo, 2);
});
test("late valid input remains eligible after ordinary render miss time", () => {
  const e = engine();
  e.tick(1.3);
  assert.equal(e.resolved.size, 0);
  e.input(sample(1.15, -0.2), 1.4);
  e.input(sample(1.25, 0.2), 1.5);
  assert.equal(e.score.judgments.Good, 1);
});
test("miss is finalized only after timing window plus bounded delivery grace", () => {
  const e = engine();
  e.tick(1 + 0.28 + MAX_SAMPLE_AGE);
  assert.equal(e.resolved.size, 0);
  e.tick(1 + 0.28 + MAX_SAMPLE_AGE + 0.001);
  assert.equal(e.score.judgments.Miss, 1);
});
test("stale and out-of-order samples cannot create hits", () => {
  const e = engine();
  e.input(sample(0.95, -0.2), 1.5);
  e.input(sample(1.05, 0.2), 1.6);
  assert.equal(e.resolved.size, 0);
  e.input(sample(1.1, -0.2), 1.15);
  e.input(sample(1, 0.2), 1.2);
  assert.equal(e.resolved.size, 0);
});
test("timing grades include exact configured boundaries", () => {
  for (const [error, grade] of [
    [0.11, "Perfect"],
    [0.19, "Good"],
    [0.28, "Hit"],
  ] as const) {
    const e = engine();
    e.judge(event, error, 1);
    assert.equal(e.score.last, grade);
  }
});
test("combo multiplier caps at four and misses reset combo without ending song", () => {
  const events = Array.from({ length: 60 }, (_, i) => ({
    ...event,
    id: String(i),
    time: i,
  }));
  const e = engine(events);
  for (let i = 0; i < 50; i++) e.commit(events[i], "Perfect", i);
  assert.equal(e.score.points, 140000);
  e.commit(events[50], "Miss", 50);
  assert.equal(e.score.combo, 0);
  assert.equal(e.score.maxCombo, 50);
  assert.equal(e.score.completed, false);
  e.commit(events[51], "Good", 51);
  assert.equal(e.score.points, 140700);
});
test("pause and resume preserve scores but clear pending movement history", () => {
  const e = engine();
  e.input(sample(0.95, -0.2), 1);
  e.pause();
  e.input(sample(1.05, 0.2), 1.1);
  e.tick(2);
  assert.equal(e.resolved.size, 0);
  e.resume();
  e.input(sample(1.05, 0.2), 1.1);
  assert.equal(e.resolved.size, 0);
});
test("brief uncertainty suppresses miss finalization and preserves combo", () => {
  const e = engine();
  e.score.combo = 8;
  e.tick(3, false);
  assert.equal(e.resolved.size, 0);
  assert.equal(e.score.combo, 8);
});
const body = (kind: "open" | "v" | "diagonal", time = 1): InputSample => ({
  time,
  valid: true,
  confidence: 0.9,
  torsoX: 0,
  points: {
    left_shoulder: { x: -0.2, y: 0.3, score: 1 },
    right_shoulder: { x: 0.2, y: 0.3, score: 1 },
    left_wrist: { x: -0.7, y: kind === "open" ? 0.3 : 0.8, score: 1 },
    right_wrist: {
      x: 0.7,
      y: kind === "v" ? 0.8 : kind === "diagonal" ? 0 : 0.3,
      score: 1,
    },
  },
});
test("joint relationships distinguish open, V and specified diagonal poses", () => {
  assert.ok(poseMatches(body("open"), "open"));
  assert.ok(poseMatches(body("v"), "v"));
  assert.ok(poseMatches(body("diagonal"), "diagonal", "left"));
  assert.equal(poseMatches(body("diagonal"), "diagonal", "right"), false);
  assert.equal(poseMatches(body("v"), "open"), false);
  assert.equal(poseMatches({ ...body("open"), valid: false }, "open"), false);
});
test("pose gate requires continuous hold around event time", () => {
  const gate: GameEvent = {
    id: "p1",
    time: 1,
    mechanic: "pose",
    pose: "open",
    target: { x: 0, y: 0, radius: 0.4 },
  };
  const e = engine([gate]);
  e.input(body("open", 0.9), 0.91);
  assert.equal(e.resolved.size, 0);
  e.input(body("open", 0.98), 1);
  e.input(body("open", 1.04), 1.05);
  assert.equal(e.score.judgments.Perfect, 1);
});
test("lean direction and hold use torso center and calibrated range", () => {
  const s = { ...body("open"), torsoX: -0.2 };
  assert.ok(leanMatches(s, "left", 0.18));
  assert.equal(leanMatches(s, "right", 0.18), false);
  const lean: GameEvent = {
    id: "lean",
    time: 1,
    mechanic: "lean",
    side: "left",
    duration: 0.15,
    target: { x: -0.3, y: 0, radius: 0.3 },
  };
  const e = engine([lean]);
  e.input({ ...s, time: 0.85 }, 0.9);
  e.input({ ...s, time: 0.95 }, 1);
  assert.equal(e.resolved.size, 0);
  e.input({ ...s, time: 1.02 }, 1.03);
  assert.equal(e.resolved.size, 1);
});
test("mirrored normalization maps anatomical left to visible left", () => {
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
    x: name.startsWith("left") ? 0.7 : 0.3,
    y: 0.5,
    score: 0.9,
  }));
  const s = normalize(landmarks, DEFAULT_CALIBRATION, 1);
  assert.ok(s.points.left_wrist.x < 0);
  assert.ok(s.points.right_wrist.x > 0);
  assert.ok(s.valid);
});
test("tracking recovery requires stable reacquisition and loss is bounded", () => {
  const guard = new TrackingGuard();
  guard.reset(0);
  guard.update(true, 0.1);
  guard.update(false, 0.2);
  assert.equal(guard.lost(0.4), false);
  assert.equal(guard.lost(0.6), true);
  guard.update(true, 1);
  assert.equal(guard.ready(1.7), false);
  for (let t = 1.1; t < 1.81; t += 0.1) guard.update(true, t);
  guard.update(true, 1.81);
  assert.equal(guard.ready(1.81), true);
  guard.update(false, 1.82);
  assert.equal(guard.ready(2), false);
});
test("finish resolves remaining events and cannot double-score on retry calls", () => {
  const e = engine();
  e.finish(72);
  e.finish(73);
  assert.equal(e.score.judgments.Miss, 1);
  assert.equal(e.score.completed, true);
});

test("comfortable slower sweeps use recent displacement rather than a per-frame speed bonus", () => {
  const e = engine();
  for (let i = 0; i < 9; i++)
    e.input(sample(0.9 + i * 0.016, -0.16 + i * 0.015), 1.05 + i * 0.016);
  assert.equal(e.resolved.size, 1);
  assert.equal(e.score.judgments.Perfect, 1);
});
test("small wrist jitter never accumulates into a successful sweep", () => {
  const e = engine();
  for (let i = 0; i < 12; i++)
    e.input(sample(0.9 + i * 0.016, Math.sin(i) * 0.01), 1 + i * 0.016);
  assert.equal(e.resolved.size, 0);
});

test("stalled pose frames cannot trigger recovery or count as stable reacquisition", () => {
  const guard = new TrackingGuard();
  guard.reset(0);
  for (let t = 0; t <= 1; t += 0.1) guard.update(true, t);
  assert.ok(guard.ready(1));
  assert.equal(guard.ready(1.5), false);
  guard.update(true, 2);
  assert.equal(guard.ready(2), false);
  for (let t = 2.1; t < 3; t += 0.1) guard.update(true, t);
  assert.ok(guard.ready(3));
});
