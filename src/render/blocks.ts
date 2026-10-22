import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { GameEvent } from "../core/types.ts";
import { blockAngle, PLAY_SCALE } from "../core/sabers.ts";
import { ARENA } from "./lighting.ts";

export const LEFT_COLOR = ARENA.left;
export const RIGHT_COLOR = ARENA.right;
export const saberColor = (arm: GameEvent["arm"]) =>
  arm === "left" ? LEFT_COLOR : RIGHT_COLOR;

/** Fine molded-surface grain, sampled as linear roughness rather than color. */
function surfaceRoughness() {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = 208 + ((x * 73 + y * 151 + x * y * 19) % 31);
      const index = (y * size + x) * 4;
      pixels.set([value, value, value, 255], index);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Solid beveled note, with the compact white wedge used in the visual reference. */
export function createBlock(e: GameEvent): THREE.Group {
  const group = new THREE.Group();
  const size = e.target.radius * 2 * PLAY_SCALE;
  const color = saberColor(e.arm);
  const shell = new THREE.Mesh(
    new RoundedBoxGeometry(size, size, size, 4, size * 0.08),
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(color).multiplyScalar(0.24),
      emissive: color,
      emissiveIntensity: 0.018,
      roughness: 0.32,
      roughnessMap: surfaceRoughness(),
      metalness: 0.22,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
      envMapIntensity: 0.75,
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
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.8, 1.8, 1.8),
      toneMapped: false,
    }),
  );
  mark.position.set(0, 0, size / 2 + 0.004);
  group.add(mark);
  // Luminous bevel strips keep the block silhouette clear against the dark arena.
  for (const side of [-1, 1]) {
    for (const horizontal of [false, true]) {
      const edge = new THREE.Mesh(
        new THREE.BoxGeometry(
          horizontal ? size * 0.8 : size * 0.009,
          horizontal ? size * 0.009 : size * 0.8,
          size * 0.006,
        ),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(color)
            .lerp(new THREE.Color(0xffffff), 0.12)
            .multiplyScalar(5),
          toneMapped: false,
        }),
      );
      edge.position.set(
        horizontal ? 0 : side * size * 0.425,
        horizontal ? side * size * 0.425 : 0,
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
      if (
        material instanceof THREE.MeshStandardMaterial &&
        material.roughnessMap
      )
        material.roughnessMap = material.roughnessMap.clone();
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
        color: new THREE.Color(3.5, 3.2, 2.8),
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

/** Stroke impulse plus separation across the cut plane, with a shared gravity drop. */
export function fragmentPosition(
  direction: [number, number],
  side: number,
  age: number,
) {
  const [dx, dy] = direction;
  return new THREE.Vector3(
    (dx * 2.2 - dy * side * 2) * age,
    (dy * 2.2 + dx * side * 2) * age - age * age * 5,
    age * 1.4,
  );
}
