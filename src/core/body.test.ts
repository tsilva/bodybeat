import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { WireframeBody } from "../render/body.ts";
import { SaberHand } from "../render/grip.ts";
import { StageRenderer } from "../render/stage.ts";
import { saberInput } from "./sabers.ts";
import { syntheticHand } from "../../tests/hand-pose.ts";

const landmarks = () =>
  Object.entries({
    nose: [0.5, 0.4],
    left_shoulder: [0.61, 0.59],
    right_shoulder: [0.39, 0.59],
    left_elbow: [0.74, 0.58],
    right_elbow: [0.28, 0.75],
    left_wrist: [0.84, 0.48],
    right_wrist: [0.18, 0.65],
    left_hip: [0.58, 0.91],
    right_hip: [0.42, 0.91],
  }).map(([name, [x, y]]) => ({ name, x, y, score: 1 }));
const grips = {
  left: new THREE.Vector3(-1.7, 1.8, 1.3),
  right: new THREE.Vector3(1.7, 1.2, 1.3),
};
const positions = (body: WireframeBody, arm: "left" | "right") => {
  const part = body.arms[arm];
  return Array.from(
    (
      part.geometry.getAttribute(
        "instanceStart",
      ) as THREE.InterleavedBufferAttribute
    ).data.array,
  ).slice(0, part.geometry.instanceCount * 6);
};

test("body contours use current landmarks and forearms end at the supplied glove wrist", () => {
  const body = new WireframeBody();
  body.input(saberInput(landmarks(), 0), grips, 1000);
  body.update(1000);
  assert.ok(body.torso.visible && body.head.visible);
  assert.ok(body.arms.left.visible && body.arms.right.visible);
  // The wrist marker ring surrounds the measured anchor in all three planes.
  const p = positions(body, "left");
  const bounds = new THREE.Box3();
  for (let i = p.length - 64 * 3; i < p.length; i += 3)
    bounds.expandByPoint(new THREE.Vector3(p[i], p[i + 1], p[i + 2]));
  assert.ok(
    bounds.getCenter(new THREE.Vector3()).distanceTo(grips.left) < 1e-6,
  );
  const old = [...p];
  const geometry = body.arms.left.geometry;
  const buffer = geometry.getAttribute("position");
  body.input(
    saberInput(landmarks(), 0),
    { ...grips, left: grips.left.clone().addScalar(0.1) },
    1033,
  );
  assert.notDeepEqual(positions(body, "left"), old);
  assert.equal(body.arms.left.geometry, geometry);
  assert.equal(geometry.getAttribute("position"), buffer);
});

test("one lost hand fades independently without moving its old shape and snaps to current input on recovery", () => {
  const body = new WireframeBody();
  body.input(saberInput(landmarks(), 0), grips, 0);
  body.update(0);
  const full = body.arms.left.material.opacity;
  const shape = positions(body, "left");
  const raw = landmarks();
  raw.find((p) => p.name === "left_wrist")!.score = 0;
  body.input(saberInput(raw, 0), { right: grips.right }, 33);
  body.update(108);
  assert.ok(
    body.arms.left.material.opacity > 0 &&
      body.arms.left.material.opacity < full,
  );
  assert.deepEqual(positions(body, "left"), shape);
  assert.equal(body.arms.right.material.opacity, full);
  body.input(saberInput(raw, 0), { right: grips.right }, 180);
  body.update(184);
  assert.equal(body.arms.left.visible, false);
  assert.equal(body.arms.right.visible, true);
  body.input(
    saberInput(landmarks(), 0),
    { ...grips, left: new THREE.Vector3(-0.5, 2.2, 1.3) },
    200,
  );
  body.update(200);
  assert.equal(body.arms.left.material.opacity, full);
  assert.notDeepEqual(positions(body, "left"), shape);
});

test("stalled packets fade every body part completely by the 250ms tracking deadline", () => {
  const body = new WireframeBody();
  body.input(saberInput(landmarks(), 0), grips, 1000);
  body.update(1175);
  assert.ok(body.torso.visible && body.torso.material.opacity > 0);
  body.update(1250);
  assert.ok(body.children.every((p) => !p.visible));
  body.input(saberInput(landmarks(), 0), grips, 1300);
  body.update(1300);
  assert.ok(body.torso.visible);
  body.reset();
  body.update(1300);
  assert.ok(body.children.every((p) => !p.visible));
});

test("wrist-only input fabricates no body; missing hips and elbows affect only dependent contours", () => {
  const body = new WireframeBody();
  body.input(
    saberInput(
      landmarks().filter((p) => p.name.endsWith("wrist")),
      0,
    ),
    grips,
    0,
  );
  body.update(0);
  assert.ok(body.children.every((p) => !p.visible));
  const raw = landmarks().filter(
    (p) => p.name !== "left_elbow" && !p.name.endsWith("hip"),
  );
  body.input(saberInput(raw, 0), grips, 33);
  body.update(33);
  assert.equal(body.torso.visible, false);
  assert.equal(body.arms.left.visible, false);
  assert.ok(body.head.visible && body.arms.right.visible);
});

test("invalid, out-of-frame and low-confidence joints never create visible bogus contours", () => {
  for (const invalid of [
    { x: NaN },
    { y: Infinity },
    { x: -0.1 },
    { score: 0.49 },
    { score: NaN },
  ]) {
    const body = new WireframeBody();
    const raw = landmarks();
    Object.assign(raw.find((p) => p.name === "left_shoulder")!, invalid);
    body.input(saberInput(raw, 0), grips, 0);
    body.update(0);
    assert.equal(body.torso.visible, false);
    assert.equal(body.head.visible, false);
    assert.equal(body.arms.left.visible, false);
    assert.equal(body.arms.right.visible, true);
    assert.ok(positions(body, "right").every(Number.isFinite));
  }
});

test("reduced motion removes lost contours without a fade animation", () => {
  const body = new WireframeBody();
  body.input(saberInput(landmarks(), 0), grips, 0);
  body.update(0, true);
  assert.ok(body.torso.visible);
  body.update(101, true);
  assert.ok(body.children.every((p) => !p.visible));
});

test("the arm anchor follows the measured articulated wrist through rotated hilt transforms", () => {
  const saber = new THREE.Group();
  saber.position.set(1, 2, 1.3);
  saber.rotation.z = 0.8;
  const hand = new SaberHand("left");
  saber.add(hand);
  hand.updatePose(syntheticHand("left", 0), saber.quaternion);
  const matrix = new THREE.Matrix4();
  hand.joints.getMatrixAt(0, matrix);
  hand.updateWorldMatrix(true, false);
  const wrist = new THREE.Vector3()
    .setFromMatrixPosition(matrix)
    .applyMatrix4(hand.matrixWorld);
  assert.ok(hand.wristPosition(new THREE.Vector3()).distanceTo(wrist) < 1e-6);
});

test("portrait framing keeps both scoring-plane hands visible and resets on desktop", () => {
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 3.5, 7.2);
  camera.lookAt(0, 0.5, -9);
  const stage = {
    camera,
    root: null,
    renderer: { setSize() {} },
    composer: { setSize() {} },
    floorReflection: {
      getRenderTarget: () => ({ setSize() {} }),
      material: { uniforms: { texel: { value: new THREE.Vector2() } } },
    },
  } as unknown as StageRenderer;
  StageRenderer.prototype.size.call(stage, 390, 844);
  camera.updateMatrixWorld(true);
  for (const x of [-2, 2]) {
    const projected = new THREE.Vector3(x, 1.7, 1.3).project(camera);
    assert.ok(Math.abs(projected.x) < 1 && Math.abs(projected.y) < 1);
  }
  assert.ok(camera.fov > 45);
  StageRenderer.prototype.size.call(stage, 1672, 941);
  assert.ok(Math.abs(camera.fov - 45) < 1e-6);
});
