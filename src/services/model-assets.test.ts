import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { FilesetResolver } from "@mediapipe/tasks-vision";
import test from "node:test";
import assert from "node:assert/strict";
import { handWorkerUrl, poseModelUrl } from "./model-assets.ts";

test("the model graph is immutable and the worker stays on the app origin", () => {
  const digest = "f".repeat(64);
  const origin = "https://bodybeat.tsilva.eu";
  const content =
    "https://assets-bodybeat.tsilva.eu/site-assets/bundle/" + digest + "/";
  const globals = globalThis as Record<string, unknown>;
  globals.location = { origin };
  try {
    assert.equal(poseModelUrl(), origin + "/models/movenet/model.json");
    globals.document = { querySelector: () => ({ content }) };
    assert.equal(
      poseModelUrl(),
      content + "models/movenet/model.json?v=" + digest,
    );
    assert.equal(
      handWorkerUrl().href,
      origin + "/workers/hands.js?bundle=" + digest,
    );
  } finally {
    delete globals.document;
    delete globals.location;
  }
});

test("the hand worker versions the model and both WASM variants only on R2", async () => {
  const code = await readFile(
    new URL("../../public/workers/hands.js", import.meta.url),
    "utf8",
  );
  const digest = "b".repeat(64);
  for (const token of [digest, "invalid", ""]) {
    for (const simd of [true, false]) {
      const remote = token === digest;
      const origin = "https://bodybeat.tsilva.eu";
      const root = remote
        ? "https://assets-bodybeat.tsilva.eu/site-assets/bundle/" +
          digest +
          "/models/hands/"
        : origin + "/models/hands/";
      const version = remote ? "?v=" + digest : "";
      const vision = "vision_wasm" + (simd ? "" : "_nosimd") + "_internal";
      let received = false;
      const self = {
        location: { href: origin + "/workers/hands.js?bundle=" + token },
        postMessage(msg) {
          assert.equal(msg.type, "ready", msg.message);
        },
      };
      runInNewContext(code, {
        self,
        URL,
        OffscreenCanvas: class {},
        importScripts(src) {
          assert.equal(src, root + "vision_bundle.js");
          self.exports.FilesetResolver = {
            async forVisionTasks(base) {
              const files = await FilesetResolver.forVisionTasks(base);
              for (const key of ["wasmLoaderPath", "wasmBinaryPath"]) {
                files[key] = files[key].replace(
                  /vision_wasm(?:_nosimd)?_internal/,
                  vision,
                );
              }
              return files;
            },
          };
          self.exports.HandLandmarker = {
            createFromOptions(files, options) {
              assert.equal(
                files.wasmBinaryPath,
                root + vision + ".wasm" + version,
              );
              assert.equal(files.wasmLoaderPath, root + vision + ".js");
              assert.equal(
                options.baseOptions.modelAssetPath,
                root + "hand_landmarker.task" + version,
              );
              received = true;
            },
          };
        },
      });
      await self.onmessage({ data: { type: "init" } });
      assert.ok(received);
    }
  }
});
