# Track production and package format

The shipped package is deterministic development music, not Suno audio. Production music is an offline content-production step. No Suno API is called by the game.

## Finalize a Suno recording

1. Brief a 60–90-second instrumental with clear percussion, repeated phrases, a short intro, buildup, drop and clean ending. Keep the music comfortable for comfortable saber slices.
2. Generate candidates and select a recording for musical clarity and choreography. Confirm your rights for the intended use.
3. Trim, fade and set levels before mapping. Export a WAV master where available. Prepare a browser delivery file supported by your target browsers.
4. Mark beats and phrase boundaries in the **actual final delivery recording**. Requested BPM is not evidence that generated music follows a perfect grid.
5. Author Easy and Normal maps by hand. Repeat familiar motifs with recovery time and alternating cuts; use occasional simultaneous slices in Normal.
6. Review both maps with a real player using the fixed camera-to-screen mapping. Check preparation, follow-through, alternating arms and phrase-end recovery.
7. Freeze audio, compute its SHA-256, set a new track version, and bind both reviewed maps to that fingerprint. Run content checks, build and play both full tracks before publishing.

## Package

Replace the files in `public/content/neon-pulse/` (the currently configured package directory). Never use the demo generator to package production recordings: it deliberately regenerates demo audio/maps. The content loader currently loads this one package directory.

Manifest fields: `schemaVersion: 1`, `id`, `title`, `artist`, `version`, `duration` in seconds, informational `bpm`, relative `audio` and `artwork` paths, lowercase 64-character `audioSha256`, `demo`, `maps: {easy,normal}`, and ascending `sections: [{time,name}]`.

Maps contain `schemaVersion: 1`, `trackId`, `trackVersion`, `audioSha256`, `difficulty: easy|normal`, a `controlMode: "sabers-v1"` marker, and ordered `events`. These maps contain only `sweep` events; the validator rejects pose/lean events in saber mode. Set the manifest's `demo` to false only when integrating finalized production audio. Update the welcome/selection UI's displayed album metadata and demo wording to match the new package; the shipped presentation is deliberately labeled for Neon Pulse.

An event example:

```json
{
  "id": "normal-001",
  "time": 4.5,
  "mechanic": "sweep",
  "arm": "left",
  "target": { "x": -0.48, "y": 0.36, "radius": 0.21 },
  "direction": [1, 0]
}
```

Every event has a unique ID, exact delivery-audio timestamp, `mechanic: sweep`, arm, target and nonzero 2D direction. Coordinates use the fixed mirrored plane: `x = (0.5 - cameraX) / 0.45`, `y = (0.55 - cameraY) / 0.45`. A blade extends 0.36 units from the wrist at its estimated angle. Its endpoints and the oriented cube face determine cuts. Targets must stay within ±1, radius >0.03 and ≤0.6. `[1,0]` points right, `[-1,0]` left, `[0,-1]` down (top to bottom), and `[0,1]` up (bottom to top); `[1,0.4]` points gently up/right. Positive y is upward. Keep targets around comfortable central hand positions. No pose, lean, grip or depth action is required.

Version 2.0.0 introduced the slice-only choreography: Easy 56 events, Normal 112. Version 3.0.0 introduced rotating blades and oriented cube faces. The shipped version 4.0.0 keeps the audio fingerprint and timestamps/counts, adding downward and upward arrows for both hands in both maps. Its repeating motif alternates sideways and vertical strokes; Normal adds gentle diagonals to sideways strokes in alternating phrases. Its personal bests are separate from earlier choreography. Bump the track version whenever changing map/scoring compatibility, even if audio stays the same, to keep personal bests separate. The loader retains legacy generic event validation for historical packages; the active saber mode rejects non-slice events.

The loader rejects unsupported schemas, missing fields, duplicates, bad ordering, nonfinite/out-of-range values, malformed mechanic-specific fields, track-version mismatches and audio SHA-256 mismatches. Decoded audio duration must agree with the manifest within 50 ms. An audio change must therefore invalidate incompatible maps. A fingerprint match proves content identity, not choreographic correctness.

Compute a fingerprint with `shasum -a 256 path/to/delivery.wav`. Reauthor and review timestamps before assigning that fingerprint to maps. `pnpm check:content` checks the configured package and local model files; `pnpm test` exercises both maps and rejection paths.

## Demo reproducibility

`pnpm prepare:track` uses Python's standard library only and a fixed random seed. The generator renders samples, then hashes the resulting WAV and writes matching repeating phrase maps. The exact sample-grid times are authoritative for this demo. No package installation, generative service or live music computation is required.
