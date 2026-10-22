import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { validateMap, validateTrack } from "../src/core/content.ts";
const root = new URL("../public/content/neon-pulse/", import.meta.url),
  track = validateTrack(
    JSON.parse(readFileSync(new URL("manifest.json", root), "utf8")),
  );
const digest = createHash("sha256")
  .update(readFileSync(new URL(track.audio, root)))
  .digest("hex");
if (digest !== track.audioSha256)
  throw new Error("Delivery audio fingerprint mismatch.");
for (const d of ["easy", "normal"] as const) {
  const m = validateMap(
    JSON.parse(readFileSync(new URL(track.maps[d], root), "utf8")),
    track,
    d,
  );
  console.log(`${d}: ${m.events.length} valid events`);
}
for (const directory of ["movenet", "hands"]) {
  const models = new URL(`../public/models/${directory}/`, import.meta.url);
  const provenance = JSON.parse(
    readFileSync(new URL("provenance.json", models), "utf8"),
  );
  for (const [name, hash] of Object.entries(provenance.sha256))
    if (
      createHash("sha256")
        .update(readFileSync(new URL(name, models)))
        .digest("hex") !== hash
    )
      throw new Error(
        `Model/runtime fingerprint mismatch: ${directory}/${name}`,
      );
}
console.log(`Audio ${track.duration}s and local model fingerprints verified.`);
