import type {
  Calibration,
  GameEvent,
  InputSample,
  Landmark,
  Point,
} from "./types.ts";
export const REQUIRED = [
  "left_shoulder",
  "right_shoulder",
  "left_elbow",
  "right_elbow",
  "left_wrist",
  "right_wrist",
  "left_hip",
  "right_hip",
];
export const CONFIDENCE = 0.35;
export function normalize(
  landmarks: Landmark[],
  c: Calibration,
  time: number,
): InputSample {
  const raw = Object.fromEntries(landmarks.map((p) => [p.name, p]));
  const confidence = Math.min(...REQUIRED.map((n) => raw[n]?.score ?? 0));
  const points = Object.fromEntries(
    landmarks.map((p) => [
      p.name,
      {
        x: (1 - p.x - c.centerX) / c.reach,
        y: (c.centerY - p.y) / c.reach,
        score: p.score,
      },
    ]),
  );
  const torsoX =
    ["left_shoulder", "right_shoulder", "left_hip", "right_hip"].reduce(
      (sum, n) => sum + (points[n]?.x ?? 0),
      0,
    ) / 4;
  return {
    time,
    points,
    valid:
      confidence >= CONFIDENCE &&
      REQUIRED.every(
        (n) =>
          raw[n] &&
          raw[n].x >= 0 &&
          raw[n].x <= 1 &&
          raw[n].y >= 0 &&
          raw[n].y <= 1,
      ),
    confidence,
    torsoX,
  };
}
export function estimateGeometry(
  frames: Landmark[][],
  previous: Calibration,
): Calibration {
  const usable = frames
    .map((f) => Object.fromEntries(f.map((p) => [p.name, p])))
    .filter((p) => REQUIRED.every((n) => (p[n]?.score ?? 0) >= CONFIDENCE));
  if (usable.length < 15)
    throw new Error(
      "Keep shoulders, elbows, wrists and hips visible for a few seconds.",
    );
  const median = (a: number[]) =>
    a.sort((x, y) => x - y)[Math.floor(a.length / 2)];
  const shoulderWidth = median(
    usable.map((p) =>
      Math.hypot(
        p.left_shoulder.x - p.right_shoulder.x,
        p.left_shoulder.y - p.right_shoulder.y,
      ),
    ),
  );
  if (shoulderWidth < 0.07)
    throw new Error(
      "Move a little closer so your shoulders are clearly visible.",
    );
  const centerX = median(
    usable.map(
      (p) =>
        1 -
        (p.left_shoulder.x +
          p.right_shoulder.x +
          p.left_hip.x +
          p.right_hip.x) /
          4,
    ),
  );
  const centerY = median(
    usable.map(
      (p) =>
        (p.left_shoulder.y +
          p.right_shoulder.y +
          p.left_hip.y +
          p.right_hip.y) /
        4,
    ),
  );
  return {
    ...previous,
    centerX,
    centerY,
    shoulderWidth,
    reach: shoulderWidth * 2,
    calibratedAt: "",
  };
}
export function poseMatches(
  s: InputSample,
  pose: GameEvent["pose"],
  side?: GameEvent["side"],
): boolean {
  if (!s.valid) return false;
  const p = s.points,
    l = p.left_wrist,
    r = p.right_wrist,
    ls = p.left_shoulder,
    rs = p.right_shoulder;
  if (!l || !r || !ls || !rs) return false;
  const open = l.x < ls.x - 0.2 && r.x > rs.x + 0.2;
  if (pose === "open")
    return open && Math.abs(l.y - ls.y) < 0.25 && Math.abs(r.y - rs.y) < 0.25;
  if (pose === "v") return open && l.y > ls.y + 0.25 && r.y > rs.y + 0.25;
  const high = side === "left" ? l : r,
    low = side === "left" ? r : l,
    shoulder = side === "left" ? ls : rs;
  return open && high.y > shoulder.y + 0.23 && low.y < shoulder.y - 0.05;
}
// Slab intersection returns where a real swept segment first enters a broad target box.
export function segmentCrossing(
  a: Point,
  b: Point,
  target: GameEvent["target"] & { radiusY?: number },
): number | null {
  let lo = 0,
    hi = 1;
  for (const key of ["x", "y"] as const) {
    const d = b[key] - a[key],
      radius = key === "y" ? (target.radiusY ?? target.radius) : target.radius,
      min = target[key] - radius,
      max = target[key] + radius;
    if (Math.abs(d) < 1e-8) {
      if (a[key] < min || a[key] > max) return null;
    } else {
      let x = (min - a[key]) / d,
        y = (max - a[key]) / d;
      if (x > y) [x, y] = [y, x];
      lo = Math.max(lo, x);
      hi = Math.min(hi, y);
      if (lo > hi) return null;
    }
  }
  return lo;
}
export function sweepCrossing(
  a: InputSample,
  b: InputSample,
  e: GameEvent,
  minimum = 0.035,
): number | null {
  if (
    !a.valid ||
    !b.valid ||
    !e.arm ||
    !e.direction ||
    b.time <= a.time ||
    b.time - a.time > 0.18
  )
    return null;
  const p = a.points[`${e.arm}_wrist`],
    q = b.points[`${e.arm}_wrist`];
  if (!p || !q) return null;
  const dx = q.x - p.x,
    dy = q.y - p.y,
    length = Math.hypot(dx, dy),
    dir = Math.hypot(...e.direction);
  if (
    length < minimum ||
    (dx * e.direction[0] + dy * e.direction[1]) / (length * dir) < 0.65
  )
    return null;
  const fraction = segmentCrossing(p, q, e.target);
  return fraction === null ? null : a.time + (b.time - a.time) * fraction;
}
export function leanMatches(
  s: InputSample,
  side: GameEvent["side"],
  threshold: number,
) {
  return (
    s.valid &&
    (side === "left" ? s.torsoX <= -threshold : s.torsoX >= threshold)
  );
}
