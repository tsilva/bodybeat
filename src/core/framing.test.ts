import test from "node:test";
import assert from "node:assert/strict";
import { assessFraming } from "./framing.ts";
import { CalibrationGuide } from "./calibration.ts";
import { normalize } from "./input.ts";
import { DEFAULT_CALIBRATION, type Landmark } from "./types.ts";
function body(): Landmark[] {
  return Object.entries({
    nose: [0.5, 0.18],
    left_shoulder: [0.6, 0.35],
    right_shoulder: [0.4, 0.35],
    left_elbow: [0.66, 0.48],
    right_elbow: [0.34, 0.48],
    left_wrist: [0.66, 0.63],
    right_wrist: [0.34, 0.63],
    left_hip: [0.56, 0.63],
    right_hip: [0.44, 0.63],
  }).map(([name, [x, y]]) => ({ name, x, y, score: 1 }));
}
test("head-to-hips framing needs both hands but never knees or feet", () => {
  const framing = assessFraming(body());
  assert.equal(framing.ready, true);
  assert.equal(framing.head && framing.hips && framing.hands, true);
});
test("head, hip and hand problems have specific guidance, including clipped and uncertain joints", () => {
  for (const [name, reason] of [
    ["nose", "head"],
    ["left_hip", "hips"],
    ["right_wrist", "hands"],
  ] as const) {
    for (const failure of ["low", "edge", "missing"]) {
      let raw = body();
      const joint = raw.find((p) => p.name === name)!;
      if (failure === "low") joint.score = 0.1;
      if (failure === "edge") joint.y = 0.99;
      if (failure === "missing") raw = raw.filter((p) => p.name !== name);
      assert.equal(assessFraming(raw).reason, reason, `${name}: ${failure}`);
      assert.equal(assessFraming(raw).ready, false);
    }
  }
});
test("distance guidance distinguishes too close, too far and off center", () => {
  const close = body(),
    far = body(),
    offset = body();
  close.find((p) => p.name === "left_shoulder")!.x = 0.64;
  close.find((p) => p.name === "right_shoulder")!.x = 0.36;
  close.find((p) => p.name === "nose")!.y = 0.2;
  for (const p of far) p.x = 0.5 + (p.x - 0.5) * 0.4;
  for (const p of offset) p.x += 0.16;
  assert.equal(assessFraming(close).reason, "close");
  assert.equal(assessFraming(far).reason, "far");
  assert.equal(assessFraming(offset).reason, "center");
  // The same center shift is expected during a prompted lean.
  assert.equal(assessFraming(offset, 2).ready, true);
});
test("headroom uses the actual camera aspect ratio", () => {
  const raw = body();
  raw.find((p) => p.name === "nose")!.y = 0.14;
  assert.equal(assessFraming(raw, 0, 4 / 3).head, true);
  assert.equal(assessFraming(raw, 0, 16 / 9).head, false);
});
test("visible torso alone cannot complete a hold or advance a pending confirmation", () => {
  const raw = body().filter((p) => p.name !== "nose"),
    g = new CalibrationGuide();
  const sample = normalize(raw, DEFAULT_CALIBRATION, 0);
  assert.equal(sample.valid, true); // Gameplay's landmark set alone is insufficient for setup.
  for (let t = 0; t <= 3000; t += 100)
    g.update(sample, raw, DEFAULT_CALIBRATION, t);
  assert.equal(g.progress, 0);
  g.captured = true;
  g.capturedAt = 0;
  g.update(sample, raw, DEFAULT_CALIBRATION, 4000);
  assert.equal(g.step, 0);
  assert.equal(g.captured, false);
});
