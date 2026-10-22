import type {
  Arm,
  Calibration,
  CutMotion,
  GameEvent,
  InputSample,
  Landmark,
  Point,
} from "./types.ts";
import { segmentCrossing } from "./input.ts";
import { handShape } from "./articulation.ts";

export const SABER_LENGTH = 0.36;
export const PLAY_SCALE = 2.5;
export function blockAngle(e: GameEvent) {
  return Math.atan2(e.direction?.[1] ?? 1, e.direction?.[0] ?? 0) - Math.PI / 2;
}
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
export function sameHandSource(
  a: Pick<InputSample, "points" | "hands">,
  b: Pick<InputSample, "points" | "hands">,
  arm: Arm,
) {
  return (
    (a.points[`${arm}_wrist`]?.source ?? "pose") ===
      (b.points[`${arm}_wrist`]?.source ?? "pose") &&
    !!a.hands?.[arm] === !!b.hands?.[arm]
  );
}
export function recentHandSamples(samples: InputSample[], arm: Arm) {
  let start = samples.length;
  while (
    start > 0 &&
    wristTracked(samples[start - 1], arm) &&
    sameHandSource(samples[start - 1], samples.at(-1)!, arm)
  )
    start--;
  return samples.slice(start);
}
/** Stable mirrored screen mapping. No body measurements or automatic sensitivity changes. */
export function saberInput(
  raw: Landmark[],
  time: number,
  previous: InputSample | null = null,
): InputSample {
  const points = Object.fromEntries(
    raw.map((p) => [
      p.name,
      {
        x: (0.5 - p.x) / SABER_MAPPING.reach,
        y: (SABER_MAPPING.centerY - p.y) / SABER_MAPPING.reach,
        score: p.score,
        source: p.source ?? "pose",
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
  const hands: InputSample["hands"] = {};
  for (const arm of ["left", "right"] as const) {
    const wrist = raw.find((p) => p.name === `${arm}_wrist`);
    if (
      validArms[arm] &&
      wrist?.source === "hand" &&
      wrist.hand &&
      handShape(wrist.hand)
    )
      hands[arm] = wrist.hand;
  }
  const saberTips: Partial<Record<Arm, Point>> = {};
  for (const arm of ["left", "right"] as const) {
    const wrist = points[`${arm}_wrist`];
    if (!validArms[arm] || !wrist) continue;
    const elbow = points[`${arm}_elbow`];
    const dt = previous ? time - previous.time : 0;
    const continuous =
      previous &&
      wristTracked(previous, arm) &&
      sameHandSource(previous, { points, hands }, arm) &&
      dt > 0 &&
      dt <= 0.18;
    const prior = continuous ? previous.points[`${arm}_wrist`] : null;
    // A grip crosses the palm from little-finger MCP toward index MCP. Project
    // that axis into the scoring plane; forearm/motion remain optional fallbacks.
    let dx = arm === "left" ? -0.28 : 0.28;
    let dy = 1;
    const hand = hands[arm];
    const axis = hand && {
      x: hand.image[17].x - hand.image[5].x,
      y: hand.image[17].y - hand.image[5].y,
    };
    const handDirection = axis && Math.hypot(axis.x, axis.y) >= 0.015;
    if (handDirection) {
      dx = axis.x;
      dy = axis.y;
    } else if (
      elbow?.score >= 0.5 &&
      Number.isFinite(elbow.x) &&
      Number.isFinite(elbow.y) &&
      Math.hypot(wrist.x - elbow.x, wrist.y - elbow.y) > 0.08
    ) {
      dx = wrist.x - elbow.x;
      dy = wrist.y - elbow.y;
    } else if (prior) {
      dx -= Math.max(-1.2, Math.min(1.2, ((wrist.x - prior.x) / dt) * 0.15));
      dy -= Math.max(-0.4, Math.min(0.4, ((wrist.y - prior.y) / dt) * 0.1));
    }
    let angle = Math.atan2(dx, dy);
    const oldTip = continuous ? previous.saberTips?.[arm] : null;
    if (oldTip && prior && !handDirection) {
      const oldAngle = Math.atan2(oldTip.x - prior.x, oldTip.y - prior.y);
      const delta = Math.atan2(
        Math.sin(angle - oldAngle),
        Math.cos(angle - oldAngle),
      );
      const change = delta * (1 - Math.exp(-dt / 0.035));
      angle = oldAngle + Math.max(-12 * dt, Math.min(12 * dt, change));
    }
    saberTips[arm] = saberTip(wrist, {
      x: Math.sin(angle),
      y: Math.cos(angle),
    });
  }
  return {
    time,
    points,
    validArms,
    saberTips,
    hands,
    valid: validArms.left || validArms.right,
    confidence: Math.min(
      points.left_wrist?.score ?? 0,
      points.right_wrist?.score ?? 0,
    ),
    torsoX: 0,
  };
}
export function saberTip(base: Point, direction = { x: 0, y: 1 }): Point {
  const length = Math.hypot(direction.x, direction.y) || 1;
  return {
    ...base,
    x: base.x + (direction.x / length) * SABER_LENGTH,
    y: base.y + (direction.y / length) * SABER_LENGTH,
  };
}
export function bladeTip(sample: InputSample, arm: Arm): Point {
  return sample.saberTips?.[arm] ?? saberTip(sample.points[`${arm}_wrist`]);
}
/** Earliest contact of a linearly swept blade with an axis-aligned target box.
 * Contact starts at a blade endpoint or when the blade touches a box corner.
 * The latter is quadratic in time; checking just the tip would miss body cuts.
 */
function bladeContact(p: Point, q: Point, r: Point, s: Point, e: GameEvent) {
  if (segmentCrossing(p, r, e.target) !== null) return 0;
  const candidates: number[] = [];
  for (const [a, b] of [
    [p, q],
    [r, s],
  ]) {
    const t = segmentCrossing(a, b, e.target);
    if (t !== null) candidates.push(t);
  }
  const cross = (ax: number, ay: number, bx: number, by: number) =>
    ax * by - ay * bx;
  const vx = q.x - p.x,
    vy = q.y - p.y;
  const dx = r.x - p.x,
    dy = r.y - p.y;
  const ux = s.x - q.x - dx,
    uy = s.y - q.y - dy;
  for (const sx of [-1, 1])
    for (const sy of [-1, 1]) {
      const cx = e.target.x + sx * e.target.radius - p.x;
      const cy = e.target.y + sy * e.target.radius - p.y;
      const a = -cross(ux, uy, vx, vy);
      const b = cross(ux, uy, cx, cy) - cross(dx, dy, vx, vy);
      const c = cross(dx, dy, cx, cy);
      const roots: number[] = [];
      if (Math.abs(a) < 1e-10) {
        if (Math.abs(b) > 1e-10) roots.push(-c / b);
      } else {
        const disc = b * b - 4 * a * c;
        if (disc >= 0) {
          const root = Math.sqrt(disc);
          roots.push((-b - root) / (2 * a), (-b + root) / (2 * a));
        }
      }
      for (const t of roots) {
        if (t < 0 || t > 1) continue;
        const bx = dx + ux * t,
          by = dy + uy * t;
        const norm = bx * bx + by * by;
        const along = ((cx - vx * t) * bx + (cy - vy * t) * by) / norm;
        if (norm > 1e-12 && along >= -1e-8 && along <= 1 + 1e-8)
          candidates.push(t);
      }
    }
  return candidates.length ? Math.min(...candidates) : null;
}
/** Swept rotating blade against the same target box drawn on stage. */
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
    !sameHandSource(a, b, e.arm) ||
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
  const angle = -blockAngle(e),
    cos = Math.cos(angle),
    sin = Math.sin(angle);
  const local = (v: Point): Point => {
    const x = v.x - e.target.x,
      y = v.y - e.target.y;
    return { x: x * cos - y * sin, y: x * sin + y * cos, score: v.score };
  };
  const fraction = bladeContact(
    local(p),
    local(q),
    local(bladeTip(a, e.arm)),
    local(bladeTip(b, e.arm)),
    { ...e, target: { ...e.target, x: 0, y: 0 } },
  );
  return fraction === null ? null : a.time + (b.time - a.time) * fraction;
}
/** Capture the accepted wrist segment, independent of subsequent render/input frames. */
export function cutMotion(a: InputSample, b: InputSample, arm: Arm): CutMotion {
  const p = a.points[`${arm}_wrist`],
    q = b.points[`${arm}_wrist`];
  const dx = q.x - p.x,
    dy = q.y - p.y;
  const length = Math.hypot(dx, dy);
  return { direction: [dx / length, dy / length] };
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
    const directions: [number, number][] = [
      [arm === "left" ? 1 : -1, 0],
      [0, -1],
      [0, 1],
    ];
    return {
      id: `practice-${this.counts.left + this.counts.right}`,
      time: 0,
      mechanic: "sweep",
      arm,
      direction: directions[Math.min(this.counts[arm], 2)],
      target: { x: arm === "left" ? -0.38 : 0.38, y: 0.24, radius: 0.27 },
    };
  }
  resetMotion() {
    this.previous = null;
    this.recent = [];
  }
  input(s: InputSample): { event: GameEvent; motion: CutMotion } | null {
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
    const previous = this.previous;
    this.previous = s;
    if (hit === null) return null;
    const motion = cutMotion(previous!, s, target.arm!);
    this.counts[target.arm!]++;
    this.lastHit = s.time;
    this.resetMotion();
    return { event: target, motion };
  }
}
