# Development and deployment

Run commands from the repository root. For a short first-play path, see [the README](../README.md). For controls, tracking recovery and scoring, see [Playing Bodybeat](PLAYING.md).

## Local setup

Use Node.js 22.18+ (or Node.js 24+) and pnpm 10.33.0. The repository includes local hand and MoveNet models, demo audio and maps; no runtime CDN is needed.

```sh
pnpm install --frozen-lockfile
pnpm dev --port auto
```

Open the URL printed by the server. The development wrapper accepts `--port auto`, selects an available port, and never stops another server. Keep the same origin/port when you want to retain browser-local settings and personal bests. A production build uses a stable origin.

```sh
pnpm test
pnpm check:content
pnpm build
```

The install policy blocks packages published within seven days and exotic subdependencies. Dependencies are pinned, the lockfile is tracked, and dependency lifecycle scripts are disabled. Vite's development server API builds the app without a framework plugin.

Desktop/laptop requirements: a functioning WebGPU adapter **including inside module workers, plus WebGL2 GPU hand inference in a classic worker**, WebGL2, OffscreenCanvas, transferable ImageBitmap, a webcam, and Web Audio. Use HTTPS or localhost. Enable hardware acceleration if the GPU check fails. Current desktop Chrome or Edge is a useful starting point; actual support is tested at setup. No CPU or WebGL inference fallback is used. Headphones and a clear, well-lit space help.

**Try before allowing a camera:** “Take a look at the stage” plays the complete 72-second demo with targets. Stage preview never judges actions or saves a personal best. Settings → “Run stage + GPU tracking self-test” runs both actual GPU models on 90 synthetic frames alongside music/rendering. This checks the GPU/model path, not human tracking.

## Architecture

| Module                       | Responsibility                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------- |
| `src/services/session.ts`    | State transitions, count-ins, recovery, lifecycle, UI snapshots                                |
| `src/services/camera.ts`     | Permission, stream, frame timestamps, one-in-flight delivery                                   |
| `src/workers/pose.worker.ts` | WebGPU initialization, MoveNet warmup/inference, resource disposal                             |
| `src/core/sabers.ts`         | Fixed wrist mapping, estimated blade angles, continuous blade collisions, practice progression |
| `src/core/input.ts`          | Shared intersection primitives and legacy recognition helpers                                  |
| `src/services/audio.ts`      | Decoded music, authoritative clock, pause/resume, quiet effects                                |
| `src/core/engine.ts`         | Scheduling, bounded judgments, combo/score, completion                                         |
| `src/render/stage.ts`        | Three.js WebGL2 stage, slice targets, sabers, trails and hit feedback                          |
| `src/core/content.ts`        | Manifest/map schema checks and audio fingerprint validation                                    |
| `src/services/store.ts`      | IndexedDB settings, optional saber timing and versioned personal bests                         |
| `src/App.tsx`                | React menus, warmup coaching, results and diagnostics                                          |

Per-frame recognition and rendering live outside React. UI snapshots update at approximately 8 Hz. The controls do not learn or persist body geometry. `CameraService` joins matching timestamps from the existing MoveNet WebGPU worker and a local MediaPipe Hand Landmarker GPU worker. `src/core/hands.ts` assigns up to two detected hands using handedness evidence and bounded recent velocity continuity, then uses the centre of wrist/MCP palm landmarks. Near-coincident palm detections are deduplicated before assignment. Velocity predicts ownership only; output positions always come from current observations. Actual pose wrists remain the fallback when a palm is missing. A hand track’s point score 1 indicates that the detector’s 0.35 palm/presence thresholds passed (tracking overlap is 0.5); handedness confidence is not reused as localization confidence. Source changes break motion continuity for scoring and trails. The classic hand worker uses a pinned local CJS runtime because its WASM loader calls `importScripts`; neither model uses CPU inference fallback. Both workers and in-flight results are released on stop/cancellation. While inference is busy, the camera remembers only the newest video-frame metadata. Completing a result immediately consumes an unseen newer frame without waiting for the next camera callback; media timestamps prevent duplicate processing and preserve sample freshness. Capture prefers 60 FPS with a maximum of 60 and no minimum/exact requirement, leaving 30 FPS devices eligible; inference still keeps only one frame pair in flight. Optional elbow landmarks estimate the blade angle; wrist-only input uses a movement-based fallback. The interpreter stores blade tips on each input sample so rendering and continuous collision use the same endpoints. Cube faces and scoring use the same uniform interaction-plane scale; diagonal cubes have oriented hit boxes. `src/render/blocks.ts` builds beveled cubes and clipped cut fragments. `src/render/grip.ts` builds mirrored PBR glove avatars with four curled fingers, opposing thumbs and colored cuffs. Each is a child of its actual saber, sharing its transform, invalid-input hiding, 250 ms freshness cutoff and lifecycle. They are attached after reflection-only cloning so floor blade copies do not stretch glove geometry. Grips are static visual poses, not finger inference, and add no model or per-frame geometry allocation. The HUD independently reports current left/right input availability, expiring both labels when packets stall. The engine captures the normalized wrist displacement from the exact accepted sample pair and passes it through the hit callback to the renderer; practice uses the same capture. The split plane, fragment impulse, and spark fan share this direction, including deviations from the requested arrow. Fragments separate across the plane while traveling along the stroke and falling under gravity. Practice teaches sideways, downward, then upward cuts for each hand. Targets retain their volume through the hit plane and leave the rendered scene 220 ms later so unscored preview notes cannot grow across the camera. This visual cutoff does not change judgment timing. The angular arena uses paired red/blue rails and fog-aware local glow shaders. Notes use clear-coated PBR materials, a locally generated linear roughness texture, low surface emission, directional key/rim lighting, and a PMREM studio environment for bevel reflections. Each saber carries a short-range colored point light that follows the visible blade, lighting nearby notes and floor. `src/render/floor.ts` adds a softened, Fresnel-weighted HDR reflection above the shaded floor. Its low-resolution planar pass sees only luminous rails, trails, sparks, and stretched reflection-only blade copies; the copies extend into the visible runway because a literal mirror of the interaction-plane blades falls below this camera's field of view. Those copies share geometry/materials and follow tracking visibility. The target is sized at 60% of the CSS viewport, capped at 768 × 512, with no MSAA. Reduced effects skips this extra render pass. `src/render/sparks.ts` uses one fixed GPU pool (16 bursts × 28 streaks), with directional initial velocities, gravity, 0.3–0.6 second lifetimes, and HDR colors. Successful sweeps emit at the note face; misses do not emit. Reduced motion or effects suppresses sparks. Clock rewind, retry, and effect disable clear old particles so practice sparks cannot reappear in scored play. Rendering uses half-float HDR targets, 2-sample MSAA, Unreal bloom, and an ACES/sRGB output pass; pixel ratio is capped at 1.5. Rendering is capped at 60 FPS on faster displays to reserve GPU time for pose inference; input and scoring continue on the application clock. HDR direction marks, blade cores/sheaths, trails, note rims, and exposed cut faces feed the bloom. The React HUD is composited above the WebGL canvas and stays sharp. `src/render/lighting.ts` shares colors and musical light limits across states. Drop/hit illumination stays within 32% of the baseline; Reduced effects bypasses bloom and disables musical pulses and shader halos while retaining reflective materials and readable cores. Reflection targets, spark buffers/materials, environment maps, composer/bloom targets, and per-note roughness maps are disposed with the renderer; cut fragments own independent roughness-map objects. Successful cuts use a short synthesized noise slice with a low impact tone. The block visual reference is [Beat Saber’s official note-placement image](https://beatsaber.com/documentation/placing-notes/images/2.jpg); the geometry, materials, markings and sound are implemented locally, without game asset files. Short fading ribbons record base/tip sweeps and respect reduced motion/effects. Optional timing is stored separately under `timing:sabers-v1`. Personal best keys include track ID, track version and difficulty. Ending/retrying releases the camera and worker; leaving the app disposes audio, graphics, listeners and animation work. Storage failures are reported without blocking play.

## End-to-end regression checks

`pnpm test` also covers complete controller sessions, versioned best-score persistence, retry, focused-control keyboard shortcuts, delayed cancellation, stalled/stale tracking, and camera permission/resource handling. For real-browser scored-session checks without a person, use the explicitly labeled [local synthetic fixture](../tests/README.md). Its real music, renderer, interpreter, engine and IndexedDB exercise the application flow, while its synthetic landmarks do not establish real-camera quality. It is excluded from the production build. For diagnosing actual wrist failures, the local `/tests/tracking.html` recorder captures a silent 20-second camera clip and timestamped model trace, with mirrored overlays and candidate failure review. Recordings stay local and are never part of a production build; see the fixture guide for capture and privacy details.

## Music, maps and models

**Neon Pulse is an original, deterministic instrumental development demo generated locally by `scripts/generate-track.py`. It is not Suno-generated and is not the proposed final soundtrack.** It is 72 seconds, mono PCM WAV at 22,050 Hz, with fixed 120 BPM percussion, bass, arpeggios and pads. Maps are authored as repeating choreographed phrases against this exact rendered audio. Easy has 56 slices; Normal has 112 slices. The version 4.0.0 package adds top-to-bottom and bottom-to-top arrows for each hand alongside sideways cuts; Normal also retains diagonal cuts. The exact original delivery audio and event times/counts are unchanged. Personal bests are separate from the previous choreography. All assets and JSON are versioned in `public/content/neon-pulse/`.

```sh
pnpm prepare:track  # deterministic; overwrites only the demo package
pnpm prepare:model # public official MoveNet Lightning v4 download; no credentials
pnpm check:content # checks maps, audio SHA-256 and local model fingerprints
```

`pnpm prepare:hands` downloads the official version-1 hand model and copies the pinned `@mediapipe/tasks-vision@0.10.32` WASM/CJS runtime into `public/models/hands/`. All model/runtime fingerprints are checked by `pnpm check:content`. The runtime is served locally and supports two hands; it adds roughly 30 MB of uncompressed assets.

`prepare:model` downloads through the official TensorFlow Hub URL (which redirects to Google's Kaggle storage), serves files locally at runtime, and records provenance plus SHA-256 hashes. Model input is 192×192 RGB int32; output is 17 normalized y/x/confidence triples. Frames are letterboxed and output coordinates are unpadded. The model uses the Apache 2.0 license; see its local license and [third-party notices](THIRD_PARTY.md).

See [content production and replacement](CONTENT.md) for the Suno workflow, exact event schema, movement-review checklist and versioning rules. Do not reuse old map fingerprints after changing music without reauthoring and reviewing timing.

## Deploy

Brand artwork, source PNGs, export dimensions, and regeneration notes live in [public/brand](../public/brand/README.md). The page includes the matching favicon, home-screen icons, web manifest, and social preview. Social image URLs in `index.html` use `https://bodybeat.vercel.app`; update them when deploying under a different public hostname. The root `logo.png` is the cropped README logo.

Run `pnpm install --frozen-lockfile && pnpm build`, then serve **all of `dist/`** on any HTTPS static host. No backend, API keys, account system or analytics are needed. Keep model/audio/map files at their built paths. The app currently targets the origin root; configuring a subpath requires updating the absolute content/model URLs. For restrictive Content Security Policy, allow same-origin module and classic workers, local WASM/assets, blob image handling, WebGPU and WebGL2; do not add runtime CDNs.

Use a stable HTTPS origin so IndexedDB results survive sessions. Test camera permission and WebGPU adapter/backend initialization on the actual deployment. The app is hosted at [bodybeat.vercel.app](https://bodybeat.vercel.app), linked to this repository’s `main` branch. Ordered CI delivery is not configured; Git pushes trigger Vercel builds.

## Privacy and limitations

Only settings, optional timing and best scores are persisted in IndexedDB. Previously saved body-calibration data is ignored. Gameplay frames stay in memory and are never uploaded or saved. The explicit local development recorder can retain and export its silent video and diagnostic trace for a user-requested investigation; keep those artifacts under ignored `work/` paths. The initial install/model-preparation commands need the network; normal runtime assets are local. Browser permissions and hardware availability remain under the player's control.

The 60 FPS / approximately 30 pose Hz goals must be measured together on representative hardware. Diagnostics distinguish inference p50/p95, pose rate, frame p95, confidence, sample age, timestamp basis, output latency, timing offset and live tensors. None of these alone measures total sensor-to-visible-response latency. Synthetic tests do not validate real-camera ergonomics or perceptual synchronization. Read [the verification report](VERIFICATION.md) before treating this build as release-ready.
