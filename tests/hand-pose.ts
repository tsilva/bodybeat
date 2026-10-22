import * as THREE from "three";
import type { Arm, HandJoint, HandPose } from "../src/core/types.ts";
/** Explicitly synthetic articulated input for render QA, never real inference. */
export function syntheticHand(arm: Arm, time: number): HandPose {
  const points: HandJoint[] = [{ x: 0, y: 0.04, z: 0 }];
  const sign = arm === "left" ? 1 : -1;
  const curl =
    (Math.sin(time * 1.7 + (arm === "left" ? 0 : Math.PI)) + 1) * 0.65;
  for (let finger = 0; finger < 5; finger++) {
    let x = finger === 0 ? -0.038 : (finger - 2.3) * 0.021;
    let y = finger === 0 ? 0.018 : 0;
    let z = 0;
    points.push({ x: x * sign, y, z });
    for (let j = 0; j < 3; j++) {
      const length = finger === 4 ? 0.019 : 0.026 - j * 0.004;
      const angle = curl * (j + 1) * (finger === 0 ? 0.5 : 1);
      x += finger === 0 ? -0.016 : 0;
      y -= Math.cos(angle) * length;
      z -= Math.sin(angle) * length;
      points.push({ x: x * sign, y, z });
    }
  }
  const rotation = new THREE.Euler(
    Math.sin(time * 0.8) * 0.7,
    Math.sin(time * 0.6) * 0.9,
    Math.sin(time) * 0.8,
  );
  const world = points
    .map((p) => new THREE.Vector3(p.x, p.y, p.z).applyEuler(rotation))
    .map((p) => ({ x: p.x, y: p.y, z: p.z }));
  return {
    aspect: 4 / 3,
    world,
    image: world.map((p) => ({
      x: (arm === "left" ? 0.66 : 0.34) + p.x,
      y: 0.63 + (p.y * 4) / 3,
      z: p.z,
    })),
  };
}
