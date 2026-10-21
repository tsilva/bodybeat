import { CONFIDENCE, REQUIRED } from "./input.ts";
import type { Landmark } from "./types.ts";

export type Framing = {
  ready: boolean;
  reason:
    | "finding"
    | "head"
    | "hips"
    | "hands"
    | "tracking"
    | "center"
    | "close"
    | "far"
    | "ready";
  message: string;
  head: boolean;
  hips: boolean;
  hands: boolean;
};
export const EMPTY_FRAMING: Framing = {
  ready: false,
  reason: "finding",
  message: "Step into the picture, facing the camera.",
  head: false,
  hips: false,
  hands: false,
};
// Framing is a screen-space guide, not a physical distance measurement.
export function assessFraming(
  landmarks: Landmark[],
  step = 0,
  aspect = 4 / 3,
): Framing {
  const p = Object.fromEntries(landmarks.map((p) => [p.name, p]));
  const tracked = (n: string) =>
    !!p[n] &&
    p[n].score >= CONFIDENCE &&
    Number.isFinite(p[n].x) &&
    Number.isFinite(p[n].y);
  const inside = (n: string) =>
    tracked(n) &&
    p[n].x > 0.04 &&
    p[n].x < 0.96 &&
    p[n].y > 0.04 &&
    p[n].y < 0.92;
  const shoulders = tracked("left_shoulder") && tracked("right_shoulder");
  const width = shoulders
    ? Math.abs(p.left_shoulder.x - p.right_shoulder.x)
    : 0;
  // MoveNet supplies a nose, not a head box. Reserve estimated headroom above it.
  const head =
    inside("nose") && shoulders && p.nose.y - width * aspect * 0.35 > 0.04;
  const hips = inside("left_hip") && inside("right_hip");
  const hands = inside("left_wrist") && inside("right_wrist");
  const checks = { head, hips, hands };
  const result = (reason: Framing["reason"], message: string): Framing => ({
    ...checks,
    ready: reason === "ready",
    reason,
    message,
  });
  if (!shoulders) return { ...EMPTY_FRAMING, ...checks };
  if (!head)
    return result(
      "head",
      "Show your whole head. Leave a little space above it.",
    );
  if (!hips)
    return result(
      "hips",
      "Include your hips. Step back, or tilt the camera down a little.",
    );
  if (!hands)
    return result(
      "hands",
      "Bring both hands inside the picture, away from its edges.",
    );
  if (!REQUIRED.every(inside))
    return result(
      "tracking",
      "Keep both arms in view. Face the camera in good light.",
    );
  // Choose distance and center while finding the space, not during the prompted leans.
  if (step <= 1) {
    const shoulderY = (p.left_shoulder.y + p.right_shoulder.y) / 2;
    const hipY = (p.left_hip.y + p.right_hip.y) / 2;
    if (width > 0.24 || hipY - shoulderY > 0.52)
      return result(
        "close",
        "Take a small step back. Leave room to open both arms.",
      );
    if (width < 0.09 || hipY - shoulderY < 0.17)
      return result(
        "far",
        "Take a small step closer so we can see your movements clearly.",
      );
    const center =
      (p.left_shoulder.x + p.right_shoulder.x + p.left_hip.x + p.right_hip.x) /
      4;
    if (Math.abs(center - 0.5) > 0.12)
      return result("center", "Move toward the middle of the picture.");
  }
  return result(
    "ready",
    "Good framing. Keep your head, hips and hands inside the guide.",
  );
}
