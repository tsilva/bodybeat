import { finiteHand, PALM_JOINTS } from "./articulation.ts";
import type { HandJoint } from "./types.ts";

const GROUPS = [
  PALM_JOINTS,
  [1, 2, 3, 4],
  [6, 7, 8],
  [10, 11, 12],
  [14, 15, 16],
  [18, 19, 20],
];
const AXES = ["x", "y", "z"] as const;
const alpha = (cutoff: number, dt: number) =>
  1 - Math.exp(-2 * Math.PI * cutoff * dt);
const distance = (a: HandJoint, b: HandJoint) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Causal smoothing of palm-relative avatar shape only. No wrist delay or prediction. */
export class HandSmoother {
  private time: number | null = null;
  private space = "";
  private raw: HandJoint[] = [];
  private velocity: HandJoint[] = [];
  private output: HandJoint[] = [];
  reset() {
    this.time = null;
  }
  update(
    shape: HandJoint[] | null,
    time: number,
    space = "world",
  ): HandJoint[] | null {
    if (!shape || !finiteHand(shape) || !Number.isFinite(time)) {
      this.reset();
      return null;
    }
    const dt = this.time === null ? 0 : time - this.time;
    if (
      this.time === null ||
      dt < 0.0001 ||
      dt > 0.18 ||
      space !== this.space
    ) {
      this.raw = shape.map((p) => ({ ...p }));
      this.output = shape.map((p) => ({ ...p }));
      this.velocity = shape.map(() => ({ x: 0, y: 0, z: 0 }));
      this.time = time;
      this.space = space;
      return this.output;
    }
    const derivativeAlpha = alpha(1.5, dt);
    for (let i = 0; i < 21; i++) {
      for (const key of AXES) {
        const speed = (shape[i][key] - this.raw[i][key]) / dt;
        this.velocity[i][key] +=
          derivativeAlpha * (speed - this.velocity[i][key]);
        this.raw[i][key] = shape[i][key];
      }
    }
    let palmAlpha = 0;
    GROUPS.forEach((group, index) => {
      let speed = 0,
        change = 0;
      for (const i of group) {
        speed = Math.max(
          speed,
          Math.hypot(
            this.velocity[i].x,
            this.velocity[i].y,
            this.velocity[i].z,
          ),
        );
        change = Math.max(change, distance(shape[i], this.output[i]));
      }
      const slowAlpha = alpha(Math.min(45, 4 + 40 * speed), dt);
      // Large gestures pass through immediately, including reversals before the
      // smoothed velocity catches up. The transition is continuous, not a snap.
      const motion = Math.min(1, Math.max(0, (change - 0.01) / 0.015));
      const blend = motion * motion * (3 - 2 * motion);
      const amount = Math.max(palmAlpha, slowAlpha + (1 - slowAlpha) * blend);
      if (index === 0) palmAlpha = amount;
      // Shared coefficients keep the palm and each finger coherent; fast palm
      // rotation also releases filtering on every finger.
      for (const i of group)
        for (const key of AXES)
          this.output[i][key] += amount * (shape[i][key] - this.output[i][key]);
    });
    this.time = time;
    return this.output;
  }
}
