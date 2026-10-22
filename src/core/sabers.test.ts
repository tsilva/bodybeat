import test from "node:test";
import assert from "node:assert/strict";
import {
  saberInput,
  saberCrossing,
  saberTip,
  SaberWarmup,
  SABER_MAPPING,
  SABER_LENGTH,
  bladeTip,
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
  const practiced: string[] = [];
  for (let i = 0; i < 6; i++) {
    const e = w.target;
    practiced.push(`${e.arm}:${e.direction}`);
    for (const d of [-0.4, 0.4]) {
      const s = sample(
        t,
        e.target.x + e.direction![0] * d,
        0.05 + e.direction![1] * d,
      );
      if (e.arm === "right")
        s.points.right_wrist = {
          x: e.target.x + e.direction![0] * d,
          y: 0.05 + e.direction![1] * d,
          score: 1,
        };
      w.input(s);
      t += 0.1;
    }
    t += 0.6;
  }
  assert.equal(w.complete, true);
  assert.deepEqual(w.counts, { left: 3, right: 3 });
  assert.deepEqual(practiced, [
    "left:1,0",
    "right:-1,0",
    "left:0,-1",
    "right:0,-1",
    "left:0,1",
    "right:0,1",
  ]);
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

test("forearm direction steers the blade without moving its wrist or requiring calibration", () => {
  const raw = [
    { name: "left_wrist", x: 0.65, y: 0.4, score: 1 },
    { name: "left_elbow", x: 0.5, y: 0.55, score: 1 },
  ];
  const s = saberInput(raw, 1),
    wrist = s.points.left_wrist;
  const tip = bladeTip(s, "left");
  assert.ok(tip.x < wrist.x && tip.y > wrist.y);
  assert.ok(
    Math.abs(Math.hypot(tip.x - wrist.x, tip.y - wrist.y) - SABER_LENGTH) <
      1e-8,
  );
  const fallback = saberInput(
    raw.filter((p) => p.name.endsWith("wrist")),
    1,
  );
  assert.equal(fallback.validArms?.left, true);
  assert.deepEqual(fallback.points.left_wrist, wrist);
  assert.ok(bladeTip(fallback, "left").x < wrist.x);
});

test("wrist-only blade follows movement, ignores invalid elbows, and resets across tracking gaps", () => {
  const raw = (x: number) => [{ name: "left_wrist", x, y: 0.5, score: 1 }];
  const a = saberInput(raw(0.7), 1);
  const b = saberInput(raw(0.66), 1.033, a);
  const rest = saberInput(raw(0.66), 1.033);
  assert.ok(
    bladeTip(b, "left").x - b.points.left_wrist.x <
      bladeTip(rest, "left").x - rest.points.left_wrist.x,
  );
  assert.deepEqual(
    saberInput(raw(0.66), 2, b).saberTips,
    saberInput(raw(0.66), 2).saberTips,
  );
  assert.deepEqual(
    saberInput(
      [...raw(0.66), { name: "left_elbow", x: NaN, y: 0.6, score: 1 }],
      1,
    ).saberTips,
    saberInput(raw(0.66), 1).saberTips,
  );
});

test("angled blade body can cut while its wrist and tip both miss; empty upright space cannot", () => {
  const tilted = (time: number, x: number) => {
    const s = sample(time, x, 0.1);
    s.saberTips = { left: saberTip(s.points.left_wrist, { x: 1, y: 0 }) };
    return s;
  };
  const e = { ...target, target: { x: 0, y: 0.1, radius: 0.02 } };
  assert.notEqual(
    saberCrossing(tilted(0.95, -0.25), tilted(1.05, -0.15), e),
    null,
  );
  assert.equal(
    saberCrossing(tilted(0.95, -0.1), tilted(1.05, 0.1), {
      ...e,
      target: { x: 0, y: 0.35, radius: 0.02 },
    }),
    null,
  );
});

test("blade rotation sweeps the interior and diagonal note corners use the rotated box", () => {
  const a = sample(0.95, -0.02, 0),
    b = sample(1.05, 0.02, 0);
  a.saberTips = { left: saberTip(a.points.left_wrist, { x: -1, y: 1 }) };
  b.saberTips = { left: saberTip(b.points.left_wrist, { x: 1, y: 1 }) };
  assert.notEqual(
    saberCrossing(a, b, { ...target, target: { x: 0, y: 0.2, radius: 0.01 } }),
    null,
  );
  const side = {
    ...target,
    direction: [1, 1] as [number, number],
    target: { x: 0, y: 0, radius: 0.1 },
  };
  const p = sample(0.95, -0.11, 0.11),
    q = sample(1.05, -0.09, 0.13);
  p.saberTips = { left: saberTip(p.points.left_wrist, { x: -1, y: 1 }) };
  q.saberTips = { left: saberTip(q.points.left_wrist, { x: -1, y: 1 }) };
  assert.equal(saberCrossing(p, q, side), null);
});

test("accepted cuts retain the measured stroke, including diagonal deviations from the arrow", () => {
  const e = engine();
  const cuts: [number, number][] = [];
  e.onHit = (_, judgment, motion) => {
    assert.notEqual(judgment, "Miss");
    cuts.push(motion!.direction);
  };
  e.input(sample(0.95, -0.15, 0), 1.02);
  e.input(sample(1.05, 0.05, 0.2), 1.12);
  assert.equal(cuts.length, 1);
  assert.ok(Math.abs(cuts[0][0] - Math.SQRT1_2) < 1e-10);
  assert.ok(Math.abs(cuts[0][1] - Math.SQRT1_2) < 1e-10);
  // A later reversal cannot change the already accepted cut or create a second hit.
  e.input(sample(1.1, -0.2, -0.1), 1.12);
  assert.equal(cuts.length, 1);
  assert.ok(cuts[0][0] > 0 && cuts[0][1] > 0);
});

test("upward and downward arrows accept the matching vertical stroke for either hand and reject its reverse", () => {
  for (const arm of ["left", "right"] as const) {
    for (const dy of [-1, 1]) {
      const event: GameEvent = { ...target, arm, direction: [0, dy] };
      const movement = [-0.4, 0.4].map((distance, i) => {
        const s = sample(0.95 + i * 0.1, 0, 0.3 + dy * distance);
        s.points[`${arm}_wrist`].x = 0;
        return s;
      });
      const e = engine([event]);
      let actual: [number, number] | undefined;
      e.onHit = (_, __, motion) => {
        actual = motion?.direction;
      };
      for (const s of movement) e.input(s, s.time);
      assert.equal(e.resolved.size, 1, `${arm} ${dy} should cut`);
      assert.deepEqual(actual, [0, dy]);
      const wrong = engine([{ ...event, direction: [0, -dy] }]);
      for (const s of movement) wrong.input(s, s.time);
      assert.equal(
        wrong.resolved.size,
        0,
        `${arm} ${dy} should reject reverse`,
      );
    }
  }
});
