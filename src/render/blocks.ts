import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { GameEvent } from "../core/types.ts";
import { blockAngle, PLAY_SCALE } from "../core/sabers.ts";
import { ARENA } from "./lighting.ts";

export const LEFT_COLOR = ARENA.left;
export const RIGHT_COLOR = ARENA.right;
export const saberColor = (arm: GameEvent["arm"]) =>
  arm === "left" ? LEFT_COLOR : RIGHT_COLOR;

/** Solid beveled note, with the compact white wedge used in the visual reference. */
export function createBlock(e: GameEvent): THREE.Group {
  const group = new THREE.Group();
  const size = e.target.radius * 2 * PLAY_SCALE;
  const color = saberColor(e.arm);
  const shell = new THREE.Mesh(
    new RoundedBoxGeometry(size, size, size, 2, size * 0.065),
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.48,
      roughness: 0.24,
      metalness: 0.12,
    }),
  );
  shell.geometry.computeBoundingBox();
  group.add(shell);
  const arrow = new THREE.Shape();
  arrow.moveTo(-0.25 * size, -0.055 * size);
  arrow.lineTo(0, 0.085 * size);
  arrow.lineTo(0.25 * size, -0.055 * size);
  arrow.lineTo(0.25 * size, -0.12 * size);
  arrow.lineTo(-0.25 * size, -0.12 * size);
  arrow.closePath();
  const mark = new THREE.Mesh(
    new THREE.ShapeGeometry(arrow),
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
  );
  mark.position.set(0, 0, size / 2 + 0.004);
  group.add(mark);
  // Luminous bevel strips keep the block silhouette clear against the dark arena.
  for (const side of [-1, 1]) {
    for (const horizontal of [false, true]) {
      const edge = new THREE.Mesh(
        new THREE.BoxGeometry(
          horizontal ? size * 0.82 : size * 0.012,
          horizontal ? size * 0.012 : size * 0.82,
          size * 0.006,
        ),
        new THREE.MeshBasicMaterial({
          color: e.arm === "left" ? 0xff7588 : 0x72c5ff,
          transparent: true,
          opacity: 0.5,
          toneMapped: false,
        }),
      );
      edge.position.set(
        horizontal ? 0 : side * size * 0.44,
        horizontal ? side * size * 0.44 : 0,
        size / 2 + 0.002,
      );
      group.add(edge);
    }
  }
  group.rotation.z = blockAngle(e);
  return group;
}

/** Clip the actual note meshes into two closed halves at the stroke plane. */
export function splitBlock(source: THREE.Group, angle: number): THREE.Group {
  const result = new THREE.Group();
  const normal = new THREE.Vector3(-Math.sin(angle), Math.cos(angle), 0);
  for (const side of [-1, 1]) {
    const half = new THREE.Group();
    const clone = source.clone(true);
    clone.position.set(0, 0, 0);
    const plane = new THREE.Plane(normal.clone().multiplyScalar(side), 0);
    // The renderer transforms clipping planes in world space. Keep each plane
    // attached to its moving fragment; update it from the group's matrix later.
    half.userData.cutPlane = plane;
    half.userData.localNormal = normal.clone().multiplyScalar(side);
    half.userData.side = side;
    clone.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry = object.geometry.clone();
      const material = (object.material as THREE.Material).clone();
      material.clippingPlanes = [plane];
      material.clipShadows = true;
      material.transparent = true;
      material.side = THREE.DoubleSide;
      object.material = material;
    });
    half.add(clone);
    // A luminous cut surface, aligned with the stroke, fills the exposed slice.
    const size = (source.children[0] as THREE.Mesh).geometry.boundingBox;
    const width = size ? size.max.x - size.min.x : 1;
    const cap = new THREE.Mesh(
      new THREE.PlaneGeometry(width * Math.SQRT2, width),
      new THREE.MeshBasicMaterial({
        color: 0xfff4e7,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    cap.rotation.x = Math.PI / 2;
    cap.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), angle);
    // Keep the cap within the original cube's silhouette as well.
    const localPlanes = [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), width / 2),
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), width / 2),
      new THREE.Plane(new THREE.Vector3(0, 1, 0), width / 2),
      new THREE.Plane(new THREE.Vector3(0, -1, 0), width / 2),
    ];
    cap.userData.clipNormals = localPlanes.map((p) =>
      p.normal
        .clone()
        .applyAxisAngle(new THREE.Vector3(0, 0, 1), source.rotation.z),
    );
    cap.userData.clipWidth = width / 2;
    cap.material.clippingPlanes = localPlanes;
    half.add(cap);
    result.add(half);
  }
  return result;
}
