import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { validateMap, validateTrack } from "./content.ts";
const root = new URL("../../public/content/neon-pulse/", import.meta.url);
const track = validateTrack(
  JSON.parse(readFileSync(new URL("manifest.json", root), "utf8")),
);
const map = () => JSON.parse(readFileSync(new URL("easy.json", root), "utf8"));
test("both complete maps bind to the delivered 72-second audio", () => {
  const actual = createHash("sha256")
    .update(readFileSync(new URL(track.audio, root)))
    .digest("hex");
  assert.equal(actual, track.audioSha256);
  assert.equal(track.duration, 72);
  for (const d of ["easy", "normal"] as const) {
    const m = validateMap(
      JSON.parse(readFileSync(new URL(track.maps[d], root), "utf8")),
      track,
      d,
    );
    assert.ok(m.events.length > 50);
    assert.equal(m.controlMode, "sabers-v1");
    assert.ok(m.events.every((e) => e.mechanic === "sweep"));
    assert.ok(m.events.at(-1)!.time < 72);
    for (const arm of ["left", "right"] as const)
      for (const vertical of [-1, 1])
        assert.ok(
          m.events.some(
            (e) =>
              e.arm === arm &&
              e.direction?.[0] === 0 &&
              e.direction?.[1] === vertical,
          ),
          `${d} needs ${arm} vertical ${vertical}`,
        );
  }
});
test("audio replacement and wrong track versions invalidate old maps", () => {
  const m = map();
  m.audioSha256 = "f".repeat(64);
  assert.throws(() => validateMap(m, track, "easy"), /fingerprint mismatch/);
  m.audioSha256 = track.audioSha256;
  m.trackVersion = "2";
  assert.throws(() => validateMap(m, track, "easy"), /version mismatch/);
});
test("malformed directions, duplicate IDs and out-of-order maps fail clearly", () => {
  const m = map();
  m.events[0].direction = [0, 0];
  assert.throws(() => validateMap(m, track, "easy"), /direction/);
  const n = map();
  n.events[1].id = n.events[0].id;
  assert.throws(() => validateMap(n, track, "easy"), /duplicate/);
  const o = map();
  o.events.reverse();
  assert.throws(() => validateMap(o, track, "easy"), /order/);
});
test("unbounded positions, unsupported schema and NaN times are rejected", () => {
  const m = map();
  m.events[0].target.x = 7;
  assert.throws(() => validateMap(m, track, "easy"), /region/);
  m.events[0].target.x = 0;
  m.events[0].time = NaN;
  assert.throws(() => validateMap(m, track, "easy"), /time/);
  assert.throws(() => validateTrack({ ...track, schemaVersion: 2 }), /schema/);
});

test("both complete authored maps can be scored by deterministic movement sequences", async () => {
  const { GameEngine } = await import("./engine.ts");
  const { DEFAULT_CALIBRATION } = await import("./types.ts");
  for (const difficulty of ["easy", "normal"] as const) {
    const map = validateMap(
      JSON.parse(readFileSync(new URL(track.maps[difficulty], root), "utf8")),
      track,
      difficulty,
    );
    const engine = new GameEngine(map, DEFAULT_CALIBRATION);
    engine.resume();
    const groups = Map.groupBy(map.events, (e) => e.time);
    for (const [time, events] of groups) {
      const mechanic = events[0].mechanic;
      const offsets =
        mechanic === "sweep" ? [-0.045, 0.045] : [-0.17, -0.08, 0.02];
      for (const offset of offsets) {
        const points = {
          left_shoulder: { x: -0.2, y: 0.3, score: 1 },
          right_shoulder: { x: 0.2, y: 0.3, score: 1 },
          left_wrist: { x: -0.7, y: 0.3, score: 1 },
          right_wrist: { x: 0.7, y: 0.3, score: 1 },
        };
        let torsoX = 0;
        for (const event of events) {
          if (event.mechanic === "sweep") {
            const direction = event.direction!,
              magnitude = Math.hypot(...direction);
            const distance =
              (event.target.radius + 0.1) * (offset < 0 ? -1 : 1);
            points[`${event.arm}_wrist` as "left_wrist" | "right_wrist"] = {
              x: event.target.x + (direction[0] / magnitude) * distance,
              y: event.target.y + (direction[1] / magnitude) * distance,
              score: 1,
            };
          } else if (event.mechanic === "pose") {
            if (event.pose === "v")
              points.left_wrist.y = points.right_wrist.y = 0.85;
            if (event.pose === "diagonal") {
              points.left_wrist.y = event.side === "left" ? 0.85 : 0;
              points.right_wrist.y = event.side === "right" ? 0.85 : 0;
            }
          } else
            torsoX =
              DEFAULT_CALIBRATION.lean * 1.2 * (event.side === "left" ? -1 : 1);
        }
        engine.input(
          { time: time + offset, points, valid: true, confidence: 1, torsoX },
          time + offset + 0.08,
        );
      }
      engine.tick(time + 0.11);
    }
    engine.finish(track.duration);
    assert.equal(engine.resolved.size, map.events.length);
    assert.equal(
      engine.score.judgments.Miss,
      0,
      `${difficulty} should recognize every authored event`,
    );
    assert.equal(engine.score.maxCombo, map.events.length);
  }
});
