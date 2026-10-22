import test from "node:test";
import assert from "node:assert/strict";
import { HandFusion, type HandPacket } from "./hands.ts";
import { saberInput, saberCrossing } from "./sabers.ts";
import type { GameEvent, Landmark } from "./types.ts";
const body: Landmark[] = [
  { name: "left_wrist", x: 0.8, y: 0.7, score: 0.2 },
  { name: "right_wrist", x: 0.2, y: 0.7, score: 0.8 },
];
const hand = (x: number, y: number) =>
  Array.from({ length: 21 }, () => ({ x, y }));
const packet = (
  points: [number, number][],
  labels = ["Left", "Right"],
  scores = [0.99, 0.99],
): HandPacket => ({
  hands: points.map(([x, y]) => hand(x, y)),
  handedness: points.map((_, i) => [
    { categoryName: labels[i], score: scores[i] },
  ]),
});
test("visible palms remain controls when the body wrist is unreliable or outside the image", () => {
  const fusion = new HandFusion();
  const p = packet([
    [0.8, 0.4],
    [0.2, 0.4],
  ]);
  p.hands[0][0].x = 1.1;
  const out = fusion.fuse(body, p, 1);
  const left = out.find((p) => p.name === "left_wrist")!;
  assert.ok(left.x < 1);
  assert.equal(left.source, "hand");
  assert.equal(left.score, 1);
  assert.equal(saberInput(out, 1).validArms!.left, true);
});
test("two same-label predictions retain separate left and right ownership through motion continuity", () => {
  const fusion = new HandFusion();
  fusion.fuse(
    body,
    packet([
      [0.8, 0.4],
      [0.2, 0.4],
    ]),
    1,
  );
  const out = fusion.fuse(
    body,
    packet(
      [
        [0.79, 0.41],
        [0.21, 0.41],
      ],
      ["Right", "Right"],
      [0.6, 0.99],
    ),
    1.033,
  );
  assert.ok(out.find((p) => p.name === "left_wrist")!.x > 0.7);
  assert.ok(out.find((p) => p.name === "right_wrist")!.x < 0.3);
});
test("one returning hand cannot fill both controls; empty and invalid tracks use only actual body observations", () => {
  const fusion = new HandFusion();
  fusion.fuse(
    body,
    packet([
      [0.8, 0.4],
      [0.2, 0.4],
    ]),
    1,
  );
  const one = fusion.fuse(body, packet([[0.79, 0.41]], ["Left"]), 1.03);
  assert.equal(one.filter((p) => p.source === "hand").length, 1);
  assert.equal(one.find((p) => p.name === "right_wrist")!.source, "pose");
  const gone = fusion.fuse(body, packet([]), 1.4);
  assert.equal(saberInput(gone, 1.4).validArms!.left, false);
  assert.equal(saberInput(gone, 1.4).validArms!.right, true);
  const invalid = packet([[NaN, 0.4]]);
  assert.equal(
    fusion.fuse([], invalid, 1.5).every((p) => p.score === 0),
    true,
  );
});
test("switching between palm and pose anchors cannot create a slice across the coordinate jump", () => {
  const fusion = new HandFusion();
  const reliableBody = body.map((p) => ({ ...p, score: 0.9 }));
  const a = saberInput(fusion.fuse(reliableBody, packet([]), 1), 1);
  const b = saberInput(
    fusion.fuse(body, packet([[0.6, 0.4]], ["Left"]), 1.05),
    1.05,
    a,
  );
  const event: GameEvent = {
    id: "source-change",
    time: 1,
    mechanic: "sweep",
    arm: "left",
    direction: [1, 0],
    target: { x: -0.4, y: 0.3, radius: 0.3 },
  };
  assert.equal(a.validArms!.left, true);
  assert.equal(b.validArms!.left, true);
  assert.equal(saberCrossing(a, b, event), null);
  const unguarded = {
    ...b,
    points: {
      ...b.points,
      left_wrist: { ...b.points.left_wrist, source: "pose" as const },
    },
  };
  assert.notEqual(saberCrossing(a, unguarded, event), null);
  fusion.reset();
  assert.deepEqual(fusion.previous, {});
});

test("overlapping copies of the right palm cannot become a left-hand recovery", () => {
  const fusion = new HandFusion();
  fusion.fuse(
    body,
    packet([
      [0.8, 0.6],
      [0.2, 0.6],
    ]),
    1,
  );
  const duplicate = packet(
    [
      [0.21, 0.61],
      [0.22, 0.62],
    ],
    ["Left", "Right"],
    [0.99, 0.95],
  );
  // Realistic wrist-to-middle-MCP spans, rather than coincident test points.
  duplicate.hands.forEach((h) => {
    h[0].y += 0.1;
    h[9].y -= 0.1;
  });
  const out = fusion.fuse(body, duplicate, 1.033);
  assert.equal(out.filter((p) => p.source === "hand").length, 1);
  assert.equal(out.find((p) => p.name === "right_wrist")!.source, "hand");
  assert.equal(out.find((p) => p.name === "left_wrist")!.source, "pose");
  assert.equal(saberInput(out, 1.033).validArms!.left, false);
});

test("fast crossing hands keep ownership using recent motion with ambiguous handedness", () => {
  const fusion = new HandFusion();
  fusion.fuse(
    [],
    packet([
      [0.8, 0.4],
      [0.2, 0.4],
    ]),
    1,
  );
  fusion.fuse(
    [],
    packet([
      [0.6, 0.4],
      [0.4, 0.4],
    ]),
    1.04,
  );
  const out = fusion.fuse(
    [],
    packet(
      [
        [0.4, 0.4],
        [0.6, 0.4],
      ],
      ["Right", "Right"],
      [0.5, 0.5],
    ),
    1.08,
  );
  assert.equal(out.find((p) => p.name === "left_wrist")!.x, 0.4);
  assert.equal(out.find((p) => p.name === "right_wrist")!.x, 0.6);
  const missing = fusion.fuse([], packet([]), 1.11);
  assert.equal(
    missing.every((p) => p.score === 0),
    true,
  );
  // Reacquisition after a long gap has no velocity hint from the old swing.
  const returned = fusion.fuse(
    [],
    packet([
      [0.8, 0.4],
      [0.2, 0.4],
    ]),
    2,
  );
  assert.equal(returned.find((p) => p.name === "left_wrist")!.x, 0.8);
});
