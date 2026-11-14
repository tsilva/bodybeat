import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { HandSmoother } from "./hand-smoothing.ts";
import { handShape } from "./articulation.ts";
import { syntheticHand } from "../../tests/hand-pose.ts";
import { SaberHand } from "../render/grip.ts";
import { WireframeBody } from "../render/body.ts";
import { StageRenderer } from "../render/stage.ts";
import type { HandJoint, InputSample } from "./types.ts";
const base = () => handShape(syntheticHand("left", 0))!;
const copy = (p: HandJoint[]) => p.map((j) => ({ ...j }));

test("quiet finger jitter is reduced at both camera frame rates without moving the palm", () => {
  for (const hz of [30, 60]) {
    const filter = new HandSmoother(),
      shape = base();
    let rawEnergy = 0,
      filteredEnergy = 0;
    for (let i = 0; i < hz * 3; i++) {
      const noisy = copy(shape),
        jitter = (i % 2 ? 1 : -1) * 0.002;
      for (const j of [6, 7, 8]) noisy[j].z += jitter;
      const result = filter.update(noisy, i / hz)!;
      if (i > hz) {
        rawEnergy += jitter ** 2;
        filteredEnergy += (result[8].z - shape[8].z) ** 2;
      }
      for (const j of [0, 5, 9, 13, 17])
        assert.equal(
          Math.hypot(
            result[j].x - shape[j].x,
            result[j].y - shape[j].y,
            result[j].z - shape[j].z,
          ),
          0,
        );
      assert.deepEqual(noisy[8].z, shape[8].z + jitter);
    }
    assert.ok(
      Math.sqrt(filteredEnergy / rawEnergy) < 0.6,
      `jitter at ${hz}Hz: ${Math.sqrt(filteredEnergy / rawEnergy)}`,
    );
  }
});

test("fast finger bends and immediate reversals pass through on the current sample", () => {
  const filter = new HandSmoother(),
    shape = base();
  filter.update(shape, 0);
  for (let i = 1; i <= 8; i++) {
    const pose = copy(shape);
    for (const j of [6, 7, 8]) pose[j].z += (i % 2 ? 1 : -1) * 0.06;
    const result = filter.update(pose, i / 30)!;
    assert.ok(Math.abs(result[8].z - pose[8].z) < 1e-12);
  }
});

test("fast palm rotation releases smoothing for the entire hand", () => {
  const filter = new HandSmoother(),
    shape = base();
  filter.update(shape, 0);
  const rotation = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    1,
  );
  const turned = shape.map((p) => {
    const v = new THREE.Vector3(p.x, p.y, p.z).applyQuaternion(rotation);
    return { x: v.x, y: v.y, z: v.z };
  });
  const result = filter.update(turned, 1 / 30)!;
  for (let i = 0; i < 21; i++)
    assert.ok(
      Math.hypot(
        result[i].x - turned[i].x,
        result[i].y - turned[i].y,
        result[i].z - turned[i].z,
      ) < 1e-10,
    );
});

test("gaps, invalid poses, time rewind and depth-source changes seed a fresh pose", () => {
  for (const mode of ["loss", "gap", "rewind", "space", "duplicate"]) {
    const filter = new HandSmoother(),
      shape = base();
    filter.update(shape, 1);
    const shifted = copy(shape);
    shifted[8].z += 0.003;
    filter.update(shifted, 1.033);
    if (mode === "loss") filter.update(null, 1.04);
    const next = copy(shape);
    next[8].z -= 0.003;
    const time =
      mode === "gap"
        ? 1.3
        : mode === "rewind"
          ? 0.9
          : mode === "duplicate"
            ? 1.033
            : 1.066;
    assert.deepEqual(
      filter.update(next, time, mode === "space" ? "image" : "world"),
      next,
    );
  }
});

test("visual hand filtering never delays wrist or scoring blade transforms during a swing", () => {
  const stage = {
    body: new WireframeBody(),
    sabers: [new THREE.Group(), new THREE.Group()],
    hands: [new SaberHand("left"), new SaberHand("right")],
    trails: [new THREE.Mesh(), new THREE.Mesh()],
    history: [[], []],
    lastInput: [0, 0],
    lastSample: null,
    point: StageRenderer.prototype.point,
  } as unknown as StageRenderer;
  const pose = syntheticHand("left", 0);
  const sample = (x: number, time: number): InputSample => ({
    time,
    points: { left_wrist: { x, y: 0, score: 1, source: "hand" } },
    hands: { left: pose },
    saberTips: { left: { x, y: 0.36, score: 1 } },
    validArms: { left: true, right: false },
    valid: true,
    confidence: 1,
    torsoX: 0,
  });
  stage.input = StageRenderer.prototype.input;
  stage.input(sample(-0.8, 1), 1);
  stage.input(sample(0.8, 1.033), 1.033);
  assert.deepEqual(
    stage.sabers[0].position.toArray(),
    stage.point(0.8, 0).toArray(),
  );
  assert.ok(stage.sabers[0].quaternion.equals(new THREE.Quaternion()));
  // Countdown/paused song time may be frozen while capture timestamps advance.
  const matrix = new THREE.Matrix4();
  stage.hands[0].joints.getMatrixAt(8, matrix);
  const beforeZ = new THREE.Vector3().setFromMatrixPosition(matrix).z;
  pose.world![8].z -= 0.001;
  const targetZ = handShape(pose)![8].z;
  stage.input(sample(0.8, 1.033), 1.066);
  stage.hands[0].joints.getMatrixAt(8, matrix);
  const filteredZ = new THREE.Vector3().setFromMatrixPosition(matrix).z;
  assert.ok(filteredZ > beforeZ && filteredZ < targetZ);
  const missing = sample(0.8, 1.066);
  missing.validArms!.left = false;
  stage.input(missing, 1.099);
  assert.equal(stage.hands[0].visible, false);
  assert.equal(stage.sabers[0].visible, false);
});

test("continuous fast flexion stays within a 5 ms equivalent response budget", () => {
  for (const hz of [30, 60]) {
    const filter = new HandSmoother(),
      shape = base();
    let prior = 0,
      maxEquivalent = 0;
    for (let i = 0; i < hz * 3; i++) {
      const pose = copy(shape),
        move = 0.06 * Math.sin((i / hz) * 2 * Math.PI * 4);
      for (const j of [6, 7, 8]) pose[j].z += move;
      const result = filter.update(pose, i / hz)!;
      const speed = Math.abs(move - prior) * hz;
      if (i > hz && speed > 0.3)
        maxEquivalent = Math.max(
          maxEquivalent,
          Math.abs(result[8].z - pose[8].z) / speed,
        );
      prior = move;
    }
    assert.ok(
      maxEquivalent < 0.005,
      `${hz}Hz response: ${maxEquivalent * 1000} ms`,
    );
  }
});
