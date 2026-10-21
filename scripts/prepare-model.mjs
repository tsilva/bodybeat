import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const base =
  "https://tfhub.dev/google/tfjs-model/movenet/singlepose/lightning/4/";
const dir = new URL("../public/models/movenet/", import.meta.url);
await mkdir(dir, { recursive: true });
async function download(path) {
  const r = await fetch(base + path + "?tfjs-format=file");
  if (!r.ok) throw new Error(`Model download failed: ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}
const json = await download("model.json");
const model = JSON.parse(json.toString());
const hashes = {};
for (const path of [
  ...new Set(model.weightsManifest.flatMap((g) => g.paths)),
]) {
  if (!/^[a-zA-Z0-9_.-]+$/.test(path))
    throw new Error("Unexpected model shard path");
  const bytes = await download(path);
  await writeFile(new URL(path, dir), bytes);
  hashes[path] = createHash("sha256").update(bytes).digest("hex");
}
await writeFile(new URL("model.json", dir), json);
hashes["model.json"] = createHash("sha256").update(json).digest("hex");
await writeFile(
  new URL("provenance.json", dir),
  JSON.stringify(
    {
      model: "MoveNet SinglePose Lightning",
      version: 4,
      source: base,
      license: "Apache-2.0",
      sha256: hashes,
    },
    null,
    2,
  ) + "\n",
);
console.log("Local MoveNet model prepared and fingerprinted.");
