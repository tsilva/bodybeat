import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createBlock, splitBlock, LEFT_COLOR } from "../render/blocks.ts";
import { blockAngle, PLAY_SCALE } from "./sabers.ts";
import type { GameEvent } from "./types.ts";

const note: GameEvent = {
  id: "block",
  time: 1,
  mechanic: "sweep",
  arm: "left",
  direction: [1, 1],
  target: { x: 0, y: 0, radius: 0.2 },
};
test("solid cube extents, direction wedge and rotated hit face share the same scale", () => {
  const block = createBlock(note);
  const shell = block.children[0] as THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshStandardMaterial
  >;
  const dimensions = shell.geometry.boundingBox!.getSize(new THREE.Vector3());
  const size = note.target.radius * 2 * PLAY_SCALE;
  for (const dimension of dimensions)
    assert.ok(Math.abs(dimension - size) < 1e-6);
  assert.equal(
    shell.material.color.getHex(),
    new THREE.Color(LEFT_COLOR).multiplyScalar(0.24).getHex(),
  );
  assert.equal(block.rotation.z, blockAngle(note));
  assert.ok(block.children[1].position.z > size / 2);
});
test("cut fragments preserve the actual cube and glyph with independent resources and opposite cut planes", () => {
  const source = createBlock(note);
  source.position.set(2, 3, 1);
  const fragments = splitBlock(source, Math.PI / 4);
  assert.equal(fragments.children.length, 2);
  const normals = fragments.children.map(
    (half) => half.userData.localNormal as THREE.Vector3,
  );
  assert.ok(normals[0].dot(normals[1]) < -0.999);
  for (const half of fragments.children) {
    const cube = half.children[0];
    assert.equal(cube.children.length, source.children.length);
    assert.equal(cube.position.length(), 0);
    assert.ok(Math.abs(cube.rotation.z - source.rotation.z) < 1e-10);
    const fragment = cube.children[0] as THREE.Mesh;
    const original = source.children[0] as THREE.Mesh;
    assert.notEqual(fragment.geometry, original.geometry);
    assert.notEqual(fragment.material, original.material);
    const material = fragment.material as THREE.MeshPhysicalMaterial;
    const originalMaterial = original.material as THREE.MeshPhysicalMaterial;
    assert.notEqual(material.roughnessMap, originalMaterial.roughnessMap);
    assert.equal(material.roughnessMap?.colorSpace, THREE.NoColorSpace);
    assert.equal(
      (fragment.material as THREE.Material).clippingPlanes!.length,
      1,
    );
  }
});

test("cut planes and fragment travel follow horizontal, vertical and diagonal strokes", async () => {
  const { fragmentPosition } = await import("../render/blocks.ts");
  for (const angle of [0, Math.PI, Math.PI / 2, -Math.PI / 2, Math.PI / 4]) {
    const direction: [number, number] = [Math.cos(angle), Math.sin(angle)];
    const stroke = new THREE.Vector3(...direction, 0);
    const fragments = splitBlock(createBlock(note), angle);
    const age = 0.1;
    for (const half of fragments.children) {
      const normal = half.userData.localNormal as THREE.Vector3;
      assert.ok(Math.abs(normal.dot(stroke)) < 1e-10);
      const position = fragmentPosition(direction, half.userData.side, age);
      position.y += age * age * 5; // Remove gravity to inspect the cut impulse.
      assert.ok(position.dot(stroke) > 0.2);
      assert.ok(position.dot(normal) > 0.19);
    }
  }
});
