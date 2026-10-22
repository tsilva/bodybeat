import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const root = new URL("../public/models/hands/", import.meta.url);
await mkdir(root, { recursive: true });
const source =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const response = await fetch(source);
if (!response.ok)
  throw new Error(`Hand model download failed: ${response.status}`);
await writeFile(
  new URL("hand_landmarker.task", root),
  new Uint8Array(await response.arrayBuffer()),
);
const runtime = new URL(
  "../node_modules/@mediapipe/tasks-vision/",
  import.meta.url,
);
const files = [
  "vision_wasm_internal.js",
  "vision_wasm_internal.wasm",
  "vision_wasm_nosimd_internal.js",
  "vision_wasm_nosimd_internal.wasm",
];
for (const file of files)
  await copyFile(new URL(`wasm/${file}`, runtime), new URL(file, root));
await copyFile(
  new URL("vision_bundle.cjs", runtime),
  new URL("vision_bundle.js", root),
);
await copyFile(
  new URL("../public/models/movenet/LICENSE", import.meta.url),
  new URL("LICENSE", root),
);
const sha256 = {};
for (const file of ["hand_landmarker.task", "vision_bundle.js", ...files])
  sha256[file] = createHash("sha256")
    .update(await readFile(new URL(file, root)))
    .digest("hex");
await writeFile(
  new URL("provenance.json", root),
  JSON.stringify(
    {
      model: "MediaPipe Hand Landmarker (full)",
      version: 1,
      runtime: "@mediapipe/tasks-vision@0.10.32",
      source,
      license: "Apache-2.0",
      sha256,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  "Prepared the official hand model and pinned local runtime with SHA-256 fingerprints.",
);
