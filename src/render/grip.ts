import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Arm } from "../core/types.ts";
import { saberColor } from "./blocks.ts";

/** A fixed glove gripping the hilt. This is a tracking avatar, not finger inference. */
export function createSaberGrip(arm: Arm) {
  const grip = new THREE.Group();
  grip.name = `${arm}-saber-hand`;
  // Thumb faces inward; the other hand is an actual mirror of the same grip.
  grip.scale.x = arm === "left" ? 1 : -1;
  const glove = new THREE.MeshStandardMaterial({
    color: 0xd9e2ee,
    roughness: 0.68,
    metalness: 0.08,
    envMapIntensity: 0.65,
  });
  const joint = new THREE.MeshStandardMaterial({
    color: 0x192332,
    roughness: 0.82,
    metalness: 0.12,
  });
  const armor = new THREE.MeshStandardMaterial({
    color: 0x68778b,
    roughness: 0.34,
    metalness: 0.55,
    envMapIntensity: 0.9,
  });
  const accent = new THREE.MeshStandardMaterial({
    color: saberColor(arm),
    emissive: saberColor(arm),
    emissiveIntensity: 0.45,
    roughness: 0.45,
    metalness: 0.25,
  });
  const box = (
    size: [number, number, number],
    position: [number, number, number],
    radius: number,
    material: THREE.MeshStandardMaterial,
  ) => {
    const part = new THREE.Mesh(
      new RoundedBoxGeometry(...size, 2, radius),
      material,
    );
    part.position.set(...position);
    grip.add(part);
    return part;
  };
  // The palm sits outside the handle, with four separated fingers curling over it.
  box([0.15, 0.2, 0.11], [-0.09, -0.135, -0.005], 0.035, joint);
  box([0.125, 0.17, 0.055], [-0.105, -0.13, 0.065], 0.025, glove);
  const segment = (from: THREE.Vector3, to: THREE.Vector3, radius: number) => {
    const delta = to.clone().sub(from);
    const mesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(radius, delta.length(), 3, 8),
      glove,
    );
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      delta.normalize(),
    );
    grip.add(mesh);
    return mesh;
  };
  for (let i = 0; i < 4; i++) {
    const y = -0.055 - i * 0.047;
    segment(
      new THREE.Vector3(-0.09, y, 0.075),
      new THREE.Vector3(0.025, y, 0.085),
      0.021,
    );
    segment(
      new THREE.Vector3(0.025, y, 0.085),
      new THREE.Vector3(0.064, y, 0.017),
      0.02,
    );
    box([0.035, 0.029, 0.012], [-0.09, y, 0.101], 0.007, armor);
  }
  // Opposing thumb crosses the index finger to close the grip visibly.
  segment(
    new THREE.Vector3(-0.14, -0.03, 0.075),
    new THREE.Vector3(-0.06, -0.067, 0.125),
    0.028,
  );
  segment(
    new THREE.Vector3(-0.06, -0.067, 0.125),
    new THREE.Vector3(0.012, -0.1, 0.112),
    0.025,
  );
  box([0.125, 0.09, 0.11], [-0.1, -0.27, 0.005], 0.02, joint);
  box([0.15, 0.055, 0.14], [-0.1, -0.29, 0.005], 0.014, armor);
  box([0.12, 0.014, 0.012], [-0.1, -0.29, 0.081], 0.004, accent);
  grip.traverse((part) => (part.renderOrder = 10));
  return grip;
}
