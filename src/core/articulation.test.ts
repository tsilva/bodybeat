import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { handShape } from "./articulation.ts";
import { HandFusion } from "./hands.ts";
import { saberInput, sameHandSource, SABER_LENGTH } from "./sabers.ts";
import { SaberHand } from "../render/grip.ts";
import { syntheticHand } from "../../tests/hand-pose.ts";
import type { HandPose, Landmark } from "./types.ts";
const close = (a: number, b: number) =>
  assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
const wrist = (hand: HandPose): Landmark => ({
  name: "left_wrist",
  x: 0.7,
  y: 0.6,
  score: 1,
  source: "hand",
  hand,
});

test("full joint poses follow corrected hand ownership and are removed on fallback", () => {
  const fusion = new HandFusion();
  const left = syntheticHand("left", 0),
    right = syntheticHand("right", 0);
  const packet = {
    hands: [left.image, right.image],
    worldHands: [left.world!, right.world!],
    aspect: 4 / 3,
    handedness: [
      [{ categoryName: "Left", score: 0.99 }],
      [{ categoryName: "Right", score: 0.99 }],
    ],
  };
  fusion.fuse([], packet, 1);
  const swapped = {
    ...packet,
    handedness: [
      [{ categoryName: "Right", score: 0.6 }],
      [{ categoryName: "Right", score: 0.99 }],
    ],
  };
  const out = fusion.fuse([], swapped, 1.033);
  assert.deepEqual(
    out.find((p) => p.name === "left_wrist")!.hand?.world,
    left.world,
  );
  assert.deepEqual(
    out.find((p) => p.name === "right_wrist")!.hand?.image,
    right.image,
  );
  const returned = fusion.fuse(out, { hands: [], handedness: [] }, 1.066);
  assert.ok(returned.every((p) => !p.hand));
});

test("malformed fingers cannot masquerade as articulated tracking while a palm remains usable", () => {
  const hand = syntheticHand("left", 0);
  hand.image[8].z = NaN;
  const out = new HandFusion().fuse(
    [],
    {
      hands: [hand.image],
      handedness: [[{ categoryName: "Left", score: 0.99 }]],
    },
    1,
  );
  const sample = saberInput(out, 1);
  assert.equal(sample.validArms!.left, true);
  assert.equal(sample.hands?.left, undefined);
  const collapsed = syntheticHand("left", 0);
  collapsed.world = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  assert.equal(handShape(collapsed), null);
});

test("finger pose availability changes break slash continuity without losing palm control", () => {
  const full = saberInput([wrist(syntheticHand("left", 0))], 1);
  const palmOnly = saberInput(
    [{ ...wrist(syntheticHand("left", 0)), hand: undefined }],
    1.03,
    full,
  );
  assert.equal(full.validArms!.left, true);
  assert.equal(palmOnly.validArms!.left, true);
  assert.equal(sameHandSource(full, palmOnly, "left"), false);
});

test("hand orientation drives the same blade endpoint used by rendering and collision", () => {
  const hand = syntheticHand("left", 1);
  const sample = saberInput(
    [wrist(hand), { name: "left_elbow", x: 0.7, y: 0.8, score: 1 }],
    1,
  );
  const axis = new THREE.Vector2(
    hand.image[17].x - hand.image[5].x,
    hand.image[17].y - hand.image[5].y,
  ).normalize();
  const base = sample.points.left_wrist,
    tip = sample.saberTips!.left!;
  close(tip.x - base.x, axis.x * SABER_LENGTH);
  close(tip.y - base.y, axis.y * SABER_LENGTH);
});

test("joint rendering preserves measured finger motion and depth independently of the saber transform", () => {
  const hand = syntheticHand("left", 0.4),
    avatar = new SaberHand("left");
  const parent = new THREE.Group();
  parent.add(avatar);
  parent.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.9);
  avatar.updatePose(hand, parent.quaternion);
  parent.updateMatrixWorld(true);
  const expected = handShape(hand)![8];
  const matrix = new THREE.Matrix4();
  avatar.joints.getMatrixAt(8, matrix);
  const actual = new THREE.Vector3()
    .setFromMatrixPosition(matrix)
    .applyMatrix4(avatar.matrixWorld)
    .sub(avatar.getWorldPosition(new THREE.Vector3()));
  close(actual.x, expected.x);
  close(actual.y, expected.y);
  close(actual.z, expected.z);
  const geometry = avatar.bones.geometry,
    buffer = avatar.palm.geometry.getAttribute("position");
  const before = matrix.clone();
  hand.world![8].z -= 0.025;
  avatar.updatePose(hand, parent.quaternion);
  avatar.joints.getMatrixAt(8, matrix);
  assert.ok(
    new THREE.Vector3()
      .setFromMatrixPosition(before)
      .distanceTo(new THREE.Vector3().setFromMatrixPosition(matrix)) > 0.02,
  );
  assert.equal(avatar.bones.geometry, geometry);
  assert.equal(avatar.palm.geometry.getAttribute("position"), buffer);
  avatar.updatePose(undefined, parent.quaternion);
  assert.equal(avatar.visible, false);
});

test("palm roll and tilt change the glove orientation rather than replaying a canned grip", () => {
  const hand = syntheticHand("right", 0),
    avatar = new SaberHand("right");
  avatar.updatePose(hand, new THREE.Quaternion());
  const before = avatar.cuff.quaternion.clone();
  const rotation = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(0.6, 0.7, 0.4),
  );
  hand.world = hand.world!.map((p) => {
    const v = new THREE.Vector3(p.x, p.y, p.z).applyQuaternion(rotation);
    return { x: v.x, y: v.y, z: v.z };
  });
  avatar.updatePose(hand, new THREE.Quaternion());
  assert.ok(Math.abs(before.dot(avatar.cuff.quaternion)) < 0.95);
  assert.ok(avatar.visible);
});
