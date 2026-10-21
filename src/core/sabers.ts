import type {
  Arm,
  Calibration,
  GameEvent,
  InputSample,
  Landmark,
  Point,
} from "./types.ts";
import { segmentCrossing } from "./input.ts";

export const SABER_LENGTH = 0.36;
export const SABER_MAPPING: Calibration = {
  centerX: 0.5,
  centerY: 0.55,
  reach: 0.45,
  shoulderWidth: 0.18,
  lean: 0.18,
  timingMs: 0,
  calibratedAt: "",
};
export function wristTracked(s: InputSample, arm: Arm) {
  return s.validArms?.[arm] ?? s.valid;
}
export function recentHandSamples(samples: InputSample[], arm: Arm) {
  let start = samples.length;
  while (start > 0 && wristTracked(samples[start - 1], arm)) start--;
  return samples.slice(start);
}
/** Stable mirrored screen mapping. No body measurements or automatic sensitivity changes. */
export function saberInput(raw: Landmark[], time: number): InputSample {
  const points = Object.fromEntries(
    raw.map((p) => [
      p.name,
      {
        x: (0.5 - p.x) / SABER_MAPPING.reach,
        y: (SABER_MAPPING.centerY - p.y) / SABER_MAPPING.reach,
        score: p.score,
      },
    ]),
  );
  const tracked = (arm: Arm) => {
    const p = raw.find((p) => p.name === `${arm}_wrist`);
    return (
      !!p &&
      p.score >= 0.35 &&
      Number.isFinite(p.x) &&
      Number.isFinite(p.y) &&
      p.x >= 0 &&
      p.x <= 1 &&
      p.y >= 0 &&
      p.y <= 1
    );
  };
  const validArms = { left: tracked("left"), right: tracked("right") };
  return {
    time,
    points,
    validArms,
    valid: validArms.left || validArms.right,
    confidence: Math.min(
      points.left_wrist?.score ?? 0,
      points.right_wrist?.score ?? 0,
    ),
    torsoX: 0,
  };
}
export function saberTip(base: Point): Point {
  return { ...base, y: base.y + SABER_LENGTH };
}
/** Swept upright blade against a target box, using the exact geometry drawn on stage. */
export function saberCrossing(
  a: InputSample,
  b: InputSample,
  e: GameEvent,
): number | null {
  if (
    !e.arm ||
    !e.direction ||
    !wristTracked(a, e.arm) ||
    !wristTracked(b, e.arm) ||
    b.time <= a.time ||
    b.time - a.time > 0.18
  )
    return null;
  const p = a.points[`${e.arm}_wrist`],
    q = b.points[`${e.arm}_wrist`];
  if (!p || !q) return null;
  const dx = q.x - p.x,
    dy = q.y - p.y,
    length = Math.hypot(dx, dy);
  if (
    length < 0.006 ||
    (dx * e.direction[0] + dy * e.direction[1]) /
      (length * Math.hypot(...e.direction)) <
      0.4
  )
    return null;
  // A moving vertical segment intersects when its base enters this expanded box.
  const fraction = segmentCrossing(p, q, {
    ...e.target,
    y: e.target.y - SABER_LENGTH / 2,
    radiusY: e.target.radius + SABER_LENGTH / 2,
  });
  return fraction === null ? null : a.time + (b.time - a.time) * fraction;
}
export class SaberWarmup {
  counts: Record<Arm, number> = { left: 0, right: 0 };
  previous: InputSample | null = null;
  recent: InputSample[] = [];
  lastHit = -Infinity;
  get complete() {
    return this.counts.left >= 3 && this.counts.right >= 3;
  }
  get target(): GameEvent {
    const arm: Arm = this.counts.left <= this.counts.right ? "left" : "right";
    const inward = this.counts[arm] % 2 === 0;
    return {
      id: `practice-${this.counts.left + this.counts.right}`,
      time: 0,
      mechanic: "sweep",
      arm,
      direction: [(arm === "left" ? 1 : -1) * (inward ? 1 : -1), 0],
      target: { x: arm === "left" ? -0.38 : 0.38, y: 0.24, radius: 0.27 },
    };
  }
  resetMotion() {
    this.previous = null;
    this.recent = [];
  }
  input(s: InputSample): GameEvent | null {
    if (this.complete || !s.valid) {
      this.resetMotion();
      return null;
    }
    if (this.previous && s.time <= this.previous.time) return null;
    this.recent = this.recent.filter((p) => s.time - p.time <= 0.18);
    this.recent.push(s);
    const target = this.target,
      wrist = s.points[`${target.arm}_wrist`];
    const meaningful =
      wrist &&
      recentHandSamples(this.recent, target.arm!).some((p) => {
        const q = p.points[`${target.arm}_wrist`];
        return (
          wristTracked(p, target.arm!) &&
          q &&
          Math.hypot(wrist.x - q.x, wrist.y - q.y) >= 0.07
        );
      });
    const hit =
      this.previous && meaningful && s.time - this.lastHit >= 0.45
        ? saberCrossing(this.previous, s, target)
        : null;
    this.previous = s;
    if (hit === null) return null;
    this.counts[target.arm!]++;
    this.lastHit = s.time;
    this.resetMotion();
    return target;
  }
}
