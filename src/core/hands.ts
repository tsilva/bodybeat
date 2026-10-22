import type { Arm, HandPose, Landmark, Point } from "./types.ts";
import { finiteHand, handShape } from "./articulation.ts";
export type HandPacket = {
  hands: { x: number; y: number; z?: number }[][];
  worldHands?: { x: number; y: number; z: number }[][];
  aspect?: number;
  handedness: { categoryName: string; score: number }[][];
};
type Track = {
  point: Point;
  time: number;
  velocity?: { x: number; y: number };
};
const finite = (p: { x: number; y: number }) =>
  Number.isFinite(p.x) && Number.isFinite(p.y);
const inside = (p: { x: number; y: number }) =>
  finite(p) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
/** Hand presence is thresholded by the hand model. Its handedness score is
 * identity evidence, not a substitute localization-confidence measurement. */
export class HandFusion {
  previous: Partial<Record<Arm, Track>> = {};
  reset() {
    this.previous = {};
  }
  fuse(body: Landmark[], result: HandPacket, time: number): Landmark[] {
    let candidates = result.hands
      .flatMap((hand, i) => {
        const palm = [0, 5, 9, 13, 17].map((j) => hand[j]);
        const category = result.handedness[i]?.[0];
        if (
          !category ||
          !["Left", "Right"].includes(category.categoryName) ||
          !Number.isFinite(category.score) ||
          category.score < 0 ||
          category.score > 1 ||
          palm.some((p) => !p || !finite(p))
        )
          return [];
        const point = {
          x: palm.reduce((n, p) => n + p.x, 0) / 5,
          y: palm.reduce((n, p) => n + p.y, 0) / 5,
          score: 1,
          source: "hand" as const,
          hand: undefined as HandPose | undefined,
        };
        if (finiteHand(hand as HandPose["image"])) {
          const pose: HandPose = {
            image: hand as HandPose["image"],
            world: finiteHand(result.worldHands?.[i])
              ? result.worldHands![i]
              : undefined,
            aspect: result.aspect ?? 4 / 3,
          };
          if (handShape(pose)) point.hand = pose;
        }
        const span = Math.hypot(hand[0].x - hand[9].x, hand[0].y - hand[9].y);
        return inside(point) ? [{ point, category, span }] : [];
      })
      .slice(0, 2);
    const cost = (i: number, arm: Arm) => {
      const candidate = candidates[i],
        category = candidate.category;
      const probability =
        category.categoryName.toLowerCase() === arm
          ? category.score
          : 1 - category.score;
      let value = -Math.log(Math.max(0.02, probability));
      const prior = this.previous[arm];
      if (prior && time > prior.time && time - prior.time <= 0.2) {
        // Predict only ownership, never the reported/scoring position. Cap the
        // hint so a stalled stream or abrupt reversal cannot extrapolate far.
        const dt = time - prior.time;
        const vx = (prior.velocity?.x ?? 0) * Math.min(dt, 0.08);
        const vy = (prior.velocity?.y ?? 0) * Math.min(dt, 0.08);
        const scale = Math.min(1, 0.18 / (Math.hypot(vx, vy) || 1));
        const distance = Math.hypot(
          candidate.point.x - prior.point.x - vx * scale * 0.65,
          candidate.point.y - prior.point.y - vy * scale * 0.65,
        );
        value += Math.min(
          8,
          (distance / (0.08 + (time - prior.time) * 2)) ** 2,
        );
      } else {
        const wrist = body.find((p) => p.name === `${arm}_wrist`);
        if (wrist && wrist.score >= 0.5 && inside(wrist))
          value += Math.min(
            2,
            Math.hypot(
              candidate.point.x - wrist.x,
              candidate.point.y - wrist.y,
            ) * 2,
          );
      }
      return value;
    };
    // Overlapping palm centres can be two model copies of the same hand.
    // Keep one observation instead of forcing it onto both sabers.
    if (
      candidates.length === 2 &&
      Math.hypot(
        candidates[0].point.x - candidates[1].point.x,
        candidates[0].point.y - candidates[1].point.y,
      ) <
        Math.max(0.02, 0.35 * Math.min(candidates[0].span, candidates[1].span))
    ) {
      const best =
        Math.min(cost(0, "left"), cost(0, "right")) <=
        Math.min(cost(1, "left"), cost(1, "right"))
          ? 0
          : 1;
      candidates = [candidates[best]];
    }
    const assigned: Partial<Record<Arm, Point & { hand?: HandPose }>> = {};
    if (candidates.length === 2) {
      const straight =
        cost(0, "left") + cost(1, "right") <=
        cost(0, "right") + cost(1, "left");
      assigned.left = candidates[straight ? 0 : 1].point;
      assigned.right = candidates[straight ? 1 : 0].point;
    } else if (candidates.length === 1) {
      const arm = cost(0, "left") <= cost(0, "right") ? "left" : "right";
      assigned[arm] = candidates[0].point;
    }
    for (const arm of ["left", "right"] as const) {
      const point = assigned[arm];
      if (point) {
        const prior = this.previous[arm];
        const dt = prior ? time - prior.time : 0;
        const velocity =
          prior && dt > 0 && dt <= 0.2
            ? {
                x: (point.x - prior.point.x) / dt,
                y: (point.y - prior.point.y) / dt,
              }
            : undefined;
        this.previous[arm] = { point, time, velocity };
      } else if (this.previous[arm] && time - this.previous[arm]!.time > 0.2)
        delete this.previous[arm];
    }
    const output = body.filter(
      (p) => !["left_wrist", "right_wrist"].includes(p.name),
    );
    for (const arm of ["left", "right"] as const) {
      const point = assigned[arm] ??
        body.find((p) => p.name === `${arm}_wrist`) ?? { x: 0, y: 0, score: 0 };
      output.push({
        ...point,
        hand: assigned[arm]?.hand,
        name: `${arm}_wrist`,
        source: assigned[arm] ? "hand" : "pose",
      });
    }
    return output;
  }
}
