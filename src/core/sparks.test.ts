import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { CutSparks, sparkVelocity } from "../render/sparks.ts";

test("spark fans follow every cut direction with bounded, finite velocities", () => {
  for (const angle of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    for (let seed = 0; seed < 56; seed++) {
      const v = sparkVelocity(angle, seed);
      assert.ok(v.toArray().every(Number.isFinite));
      assert.ok(v.x * Math.cos(angle) + v.y * Math.sin(angle) > 0);
      assert.ok(v.length() < 10);
    }
  }
});

test("spark storage stays bounded, expires, and clears across resets and reduced effects", () => {
  const sparks = new CutSparks();
  const geometry = sparks.object.geometry;
  const count = geometry.getAttribute("position").count;
  for (let i = 0; i < 40; i++)
    sparks.emit(new THREE.Vector3(i, 2, 1), 0, 0xff0000, i);
  assert.equal(sparks.object.geometry, geometry);
  assert.equal(geometry.getAttribute("position").count, count);
  sparks.update(39.1, true);
  assert.equal(sparks.object.visible, true);
  sparks.update(40, true);
  assert.equal(sparks.object.visible, false);
  sparks.emit(new THREE.Vector3(), 0, 0x0000ff, 41);
  sparks.update(41.1, false);
  sparks.update(41.2, true);
  assert.equal(sparks.object.visible, false);
  sparks.emit(new THREE.Vector3(), 0, 0x0000ff, 42);
  sparks.clear();
  sparks.update(0, true);
  assert.equal(sparks.object.visible, false);
  sparks.emit(new THREE.Vector3(), 0, 0x0000ff, 50);
  sparks.update(50.1, true);
  sparks.update(0, true);
  sparks.update(50.1, true);
  assert.equal(sparks.object.visible, false);
  geometry.dispose();
  sparks.object.material.dispose();
});
