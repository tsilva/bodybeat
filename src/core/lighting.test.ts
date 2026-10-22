import test from "node:test";
import assert from "node:assert/strict";
import { ARENA, arenaLighting } from "../render/lighting.ts";

test("reduced effects keep stage illumination constant through drops and hits", () => {
  for (const time of [0, 32, 40, 48, 56, 67.9, 72]) {
    assert.deepEqual(arenaLighting(time, time, true), {
      intensity: ARENA.beatIntensity,
      pulse: 0,
    });
  }
});

test("hit lighting decays to the reference baseline and stays bounded during drops", () => {
  const hit = arenaLighting(10, 10, false);
  const fading = arenaLighting(10.125, 10, false);
  const settled = arenaLighting(10.25, 10, false);
  assert.ok(hit.intensity > fading.intensity);
  assert.ok(fading.intensity > settled.intensity);
  assert.equal(settled.intensity, ARENA.beatIntensity);
  assert.ok(
    arenaLighting(40, 40, false).intensity <= ARENA.beatIntensity * 1.32,
  );
  assert.equal(arenaLighting(0, 40, false).pulse, 0);
});
