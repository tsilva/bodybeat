import type { HandJoint, HandPose } from "./types.ts";

export const HAND_BONES = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [0, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [0, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [0, 17],
  [17, 18],
  [18, 19],
  [19, 20],
] as const;
export const PALM_JOINTS = [0, 5, 9, 13, 17] as const;
export const finiteHand = (points: HandJoint[] | undefined) =>
  !!points &&
  points.length === 21 &&
  points.every((p) => p && [p.x, p.y, p.z].every(Number.isFinite));

/** Model-relative depth, mirrored into stage coordinates. No predicted joints. */
export function handShape(pose: HandPose): HandJoint[] | null {
  if (
    !finiteHand(pose.image) ||
    !Number.isFinite(pose.aspect) ||
    pose.aspect <= 0
  )
    return null;
  const world = finiteHand(pose.world);
  const source = world ? pose.world! : pose.image;
  const points = source.map((p) => ({
    x: -p.x * (world ? 1 : pose.aspect),
    y: -p.y,
    z: -p.z * (world ? 1 : pose.aspect),
  }));
  const distance = (a: HandJoint, b: HandJoint) =>
    Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  const length = distance(points[0], points[9]);
  const width = distance(points[5], points[17]);
  if (length < 1e-5 || width < 1e-5) return null;
  const forward = {
    x: points[9].x - points[0].x,
    y: points[9].y - points[0].y,
    z: points[9].z - points[0].z,
  };
  const across = {
    x: points[5].x - points[17].x,
    y: points[5].y - points[17].y,
    z: points[5].z - points[17].z,
  };
  const area = Math.hypot(
    forward.y * across.z - forward.z * across.y,
    forward.z * across.x - forward.x * across.z,
    forward.x * across.y - forward.y * across.x,
  );
  if (area < length * width * 0.01) return null;
  const center = { x: 0, y: 0, z: 0 };
  for (const i of PALM_JOINTS) {
    center.x += points[i].x / 5;
    center.y += points[i].y / 5;
    center.z += points[i].z / 5;
  }
  if (points.some((p) => distance(p, center) > length * 8)) return null;
  // Keep a readable, consistent avatar size instead of zooming with camera reach.
  return points.map((p) => ({
    x: ((p.x - center.x) * 0.18) / length,
    y: ((p.y - center.y) * 0.18) / length,
    z: ((p.z - center.z) * 0.18) / length,
  }));
}
