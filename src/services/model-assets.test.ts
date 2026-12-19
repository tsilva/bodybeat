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
    assert.equal(poseModelUrl(), content + "models/movenet/model.json");
    assert.equal(
      handWorkerUrl().href,
      origin + "/workers/hands.js?bundle=" + digest,
    );
  } finally {
    delete globals.document;
    delete globals.location;
  }
});
