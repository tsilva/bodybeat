import test from "node:test";
import assert from "node:assert/strict";
import { CalibrationGuide } from "./calibration.ts";
import { normalize } from "./input.ts";
import { DEFAULT_CALIBRATION, type Landmark } from "./types.ts";
function body(step = 0): Landmark[] {
  const p: Record<string, [number, number]> = {
    nose: [0.5, 0.18],
    left_shoulder: [0.6, 0.35],
    right_shoulder: [0.4, 0.35],
    left_elbow: [0.66, 0.48],
    right_elbow: [0.34, 0.48],
    left_wrist: [0.66, 0.63],
    right_wrist: [0.34, 0.63],
    left_hip: [0.56, 0.63],
    right_hip: [0.44, 0.63],
  };
  if (step === 1) {
    p.left_wrist = [0.87, 0.35];
    p.right_wrist = [0.13, 0.35];
  }
  if (step === 4) p.left_wrist[1] = 0.15;
  if (step === 5) p.right_wrist[1] = 0.15;
  return Object.entries(p).map(([name, [x, y]]) => ({
    name,
    x: x + (step === 2 ? 0.08 : step === 3 ? -0.08 : 0),
    y,
    score: 1,
  }));
}
function send(
  g: CalibrationGuide,
  raw: Landmark[],
  now: number,
  suspended = false,
) {
  return g.update(
    normalize(raw, DEFAULT_CALIBRATION, 0),
    raw,
    DEFAULT_CALIBRATION,
    now,
    suspended,
  );
}
test("all seven poses capture without clicks; the old pose cannot complete the next step", () => {
  const g = new CalibrationGuide();
  let now = 0;
  for (let step = 0; step < 7; step++) {
    assert.equal(g.step, step);
    if (step > 0) {
      for (let i = 0; i < 30; i++) {
        send(g, body(step - 1), now);
        now += 100;
      }
      assert.equal(g.progress, 0);
    }
    let capture;
    for (let i = 0; i <= 20; i++) {
      capture = send(g, body(step), now);
      now += 100;
    }
    assert.equal(capture?.step, step);
    assert.equal(g.captured, true);
    assert.equal(g.progress, 1);
    now += 900;
    send(g, body(step), now);
    now += 100;
  }
  assert.equal(g.complete, true);
});
test("a gap, low confidence or clipped hand resets the continuous hold", () => {
  for (const kind of ["gap", "confidence", "clipped"]) {
    const g = new CalibrationGuide(),
      raw = body();
    for (let t = 0; t <= 1800; t += 100) send(g, raw, t);
    assert.equal(g.captured, false);
    const broken = raw.map((p) => ({ ...p }));
    if (kind === "confidence") broken[0].score = 0.1;
    if (kind === "clipped")
      broken.find((p) => p.name === "left_wrist")!.x = 0.99;
    send(g, broken, kind === "gap" ? 2400 : 1900);
    assert.equal(g.progress, 0);
    send(g, raw, 2500);
    assert.equal(g.captured, false);
  }
});
test("moving through a pose and drifting cannot masquerade as a steady hold", () => {
  const g = new CalibrationGuide();
  for (let t = 0; t <= 4000; t += 100) {
    const raw = body().map((p) => ({
      ...p,
      x: p.x + Math.sin(t / 1000) * 0.12,
    }));
    send(g, raw, t);
  }
  assert.equal(g.captured, false);
});
test("menus/hidden tab reset the hold, and lost tracking cannot finish the final confirmation", () => {
  const g = new CalibrationGuide();
  for (let t = 0; t <= 1800; t += 100) send(g, body(), t);
  send(g, body(), 1900, true);
  assert.equal(g.progress, 0);
  g.step = 6;
  g.captured = true;
  g.capturedAt = 0;
  const invalid = body().map((p) => ({ ...p, score: 0 }));
  send(g, invalid, 3000);
  assert.equal(g.complete, false);
  assert.equal(g.captured, false);
});
test("raising the wrong hand or both hands never confirms a named arm", () => {
  const g = new CalibrationGuide();
  g.step = 4;
  const both = body(4);
  both.find((p) => p.name === "right_wrist")!.y = 0.15;
  for (let t = 0; t <= 2500; t += 100) send(g, body(5), t);
  assert.equal(g.progress, 0);
  for (let t = 2600; t <= 5000; t += 100) send(g, both, t);
  assert.equal(g.progress, 0);
});
