# Bodybeat

Move with the music. Bodybeat is a single-page webcam rhythm game with a neon concert stage, arm sweeps, pose gates and torso leans. Camera images are processed on your device, in a dedicated WebGPU worker. There are no accounts, analytics or application servers.

**MVP status:** the application and deterministic recognition tests are implemented. Real-player webcam calibration, end-to-end timing and movement comfort still require device validation. See [verification](docs/VERIFICATION.md) for exactly what was measured.

## Run

Use Node.js 22.18+ (or Node.js 24+) and pnpm 10.33.0. The repository includes the local MoveNet model, demo audio and maps; no runtime CDN is needed.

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

Desktop/laptop requirements: a functioning WebGPU adapter **including inside module workers**, WebGL2, OffscreenCanvas, transferable ImageBitmap, a webcam, and Web Audio. Use HTTPS or localhost. Enable hardware acceleration if the GPU check fails. Current desktop Chrome or Edge is a useful starting point; actual support is tested at setup. No CPU or WebGL inference fallback is used. Headphones and a clear, well-lit space help.

**Try before allowing a camera:** “Take a look at the stage” plays the complete 72-second demo with targets. Stage preview never judges actions or saves a personal best. Settings → “Run stage + WebGPU self-test” runs the actual model on 90 synthetic frames alongside music/rendering. This checks the GPU/model path, not human tracking.

## Play and calibrate

1. Choose **Start moving** and allow the camera while you are still at the computer. The audio and local model initialize here.
2. Fit your **whole head, hips and both hands** inside the camera guide. Your knees and feet can stay outside the picture. Keep shoulders and elbows visible too. The camera card checks head/hips/hands and tells you when to step closer, step back, move to the middle, or bring a missing body region into view. Wait for the green **Good framing** message. **You do not need to touch the computer again during setup.** Follow the large mirrored pose picture.
3. Hold each movement steadily for two seconds: relaxed arms → comfortable T → lean left → lean right → left hand up → right hand up → relaxed arms in the middle. Each hold fills a visible bar, saves automatically, and plays a short confirmation sound. Lime L is your left; lilac R is your right.
4. The hold timer waits for good framing, including visible headroom, and the requested pose. Wrong poses, clipped joints, weak tracking, packet gaps or drifting reset the current hold. Completed steps remain complete. Opening a menu or hiding the tab pauses capture. Move gently; there is no time limit to find a pose.
5. After the final ready hold, calibration saves and the selected song/difficulty starts automatically with a three-second count-in. First play defaults to Easy. Stay in your space.
6. Timing taps are optional under Settings → **Optional keyboard timing check**. They estimate audio/keyboard timing, not camera latency. The current movement offset is preserved during body setup (0 ms on first use); tune it after playing if needed. Choose Normal from song selection after a run, or redo body setup from Settings.

Sweep the indicated wrist through the broad arrow target in its displayed direction as it reaches the hit line. Open-arm, raised-V and specified diagonal poses need a short continuous hold. Leans use the calibrated torso center, a comfortable threshold and a short hold. Feet stay planted; no jumps or kicks. Targets are judged in a calibrated **2D** interaction plane, even though they approach in 3D.

Press **Escape** or the pause button to pause. Escape works even when a menu button retains keyboard focus. Resume includes a three-second preparation period. Tracking uncertainty suppresses miss finalization immediately; loss lasting 450 ms pauses the song and preserves combo. Stable reacquisition for 800 ms with a fresh frame within 250 ms starts a new count-in. Stopped or stale inference cannot restart recovery. Tracking recovery rewinds at most 500 ms; previously resolved events stay resolved. Hiding the tab pauses immediately. Results show weighted accuracy, all judgment counts, maximum combo, personal best and retry. Switching difficulty reuses completed calibration and restarts the camera when needed; personal bests load automatically for the selected map.

Settings include reduced motion, reduced effects, optional gameplay camera preview, volume, timing offset, recalibration and live diagnostics. Menus work with a mouse/keyboard. OS reduced-motion preference is used initially. Settings and help dialogs support Escape and contain keyboard focus.

## Timing, recognition and scoring

The decoded audio buffer is the song. Playback position comes from the `AudioContext` clock; target positions derive from `event.time - songPosition`, not accumulated animation steps. Frame timestamps survive transfer/inference and are mapped to the audio clock before applying the timing offset. Positive offset shifts movement timestamps earlier.

The video-frame callback uses browser `captureTime` where exposed, otherwise `presentationTime`. Neither is universally a precise sensor exposure timestamp. The explicit fallback polls fresh video using requestAnimationFrame at at most 30 Hz; diagnostics identify it. One inference is allowed in flight: busy frames are skipped, ImageBitmaps are transferred and closed, and tensors are disposed. There is no inference queue.

Sweeps use wrist segment/target intersection and interpolated crossing time, correct arm, direction cosine ≥0.65, ≥0.07 reach units of recent movement over 180 ms and a tiny per-segment noise floor. Jitter and stationary hands cannot score; speed has no points bonus. Simultaneous left/right events are independent. Low-confidence required landmarks (<0.35) cannot generate actions. Visual wrist smoothing is separate from unsmoothed judgment samples.

Initial tuning defaults (seconds; values are product defaults, not scientific thresholds):

| Difficulty | Perfect |   Good |    Hit | Pose hold |
| ---------- | ------: | -----: | -----: | --------: |
| Easy       |  ±0.110 | ±0.190 | ±0.280 |     0.120 |
| Normal     |  ±0.080 | ±0.150 | ±0.230 |     0.120 |

Leans use the map's duration (demo: 150 ms). Every event gets one judgment. A miss becomes final only after its outer timing window **plus 350 ms of input-delivery grace**; samples older than 350 ms are rejected. This bounded policy prevents a render tick from preempting an eligible delayed inference sample. Devices consistently exceeding the bound need performance tuning; this is not unlimited latency compensation. Recent uncertainty blocks miss finalization until the tracking pause takes over.

Perfect/Good/Hit award 1000/700/400 base points. Combo multiplies points by 1×, 2×, 3× and then caps at 4×, advancing every ten successful events. Miss resets combo; it never ends the song. Accuracy is `(Perfect + 0.7×Good + 0.4×Hit) / all events`. Feedback is brief and uses quiet procedural audio so it complements the music.

## Architecture

| Module                       | Responsibility                                                             |
| ---------------------------- | -------------------------------------------------------------------------- |
| `src/services/session.ts`    | State transitions, count-ins, recovery, lifecycle, UI snapshots            |
| `src/services/camera.ts`     | Permission, stream, frame timestamps, one-in-flight delivery               |
| `src/workers/pose.worker.ts` | WebGPU initialization, MoveNet warmup/inference, resource disposal         |
| `src/core/input.ts`          | Body normalization, sweep intersection, joint relationships, leans         |
| `src/services/audio.ts`      | Decoded music, authoritative clock, pause/resume, quiet effects            |
| `src/core/engine.ts`         | Scheduling, bounded judgments, combo/score, completion                     |
| `src/render/stage.ts`        | Three.js WebGL2 stage, cues, outline, wrist markers/trails, light feedback |
| `src/core/content.ts`        | Manifest/map schema checks and audio fingerprint validation                |
| `src/services/store.ts`      | IndexedDB settings, geometry/timing calibration and personal bests         |
| `src/App.tsx`                | React menus, overlays, setup, results and diagnostics                      |

Per-frame recognition and rendering live outside React. UI snapshots update at approximately 8 Hz. Calibration geometry and timing are separate fields. Personal best keys include track ID, track version and difficulty. Ending/retrying releases the camera and worker; leaving the app disposes audio, graphics, listeners and animation work. Storage failures are reported without blocking play.

## End-to-end regression checks

`pnpm test` also covers complete controller sessions, versioned best-score persistence, retry, focused-control keyboard shortcuts, delayed cancellation, stalled/stale tracking, and camera permission/resource handling. For real-browser scored-session checks without a person, use the explicitly labeled [local synthetic fixture](tests/README.md). Its real music, renderer, interpreter, engine and IndexedDB exercise the application flow, while its synthetic landmarks do not establish real-camera quality. It is excluded from the production build.

## Music, maps and models

**Neon Pulse is an original, deterministic instrumental development demo generated locally by `scripts/generate-track.py`. It is not Suno-generated and is not the proposed final soundtrack.** It is 72 seconds, mono PCM WAV at 22,050 Hz, with fixed 120 BPM percussion, bass, arpeggios and pads. Maps are authored as repeating choreographed phrases against this exact rendered audio. Easy has 59 events; Normal has 110 events. All assets and JSON are versioned in `public/content/neon-pulse/`.

```sh
pnpm prepare:track  # deterministic; overwrites only the demo package
pnpm prepare:model # public official MoveNet Lightning v4 download; no credentials
pnpm check:content # checks maps, audio SHA-256 and local model fingerprints
```

`prepare:model` downloads through the official TensorFlow Hub URL (which redirects to Google's Kaggle storage), serves files locally at runtime, and records provenance plus SHA-256 hashes. Model input is 192×192 RGB int32; output is 17 normalized y/x/confidence triples. Frames are letterboxed and output coordinates are unpadded. The model uses the Apache 2.0 license; see its local license and [third-party notices](docs/THIRD_PARTY.md).

See [content production and replacement](docs/CONTENT.md) for the Suno workflow, exact event schema, movement-review checklist and versioning rules. Do not reuse old map fingerprints after changing music without reauthoring and reviewing timing.

## Deploy

Run `pnpm install --frozen-lockfile && pnpm build`, then serve **all of `dist/`** on any HTTPS static host. No backend, API keys, account system or analytics are needed. Keep model/audio/map files at their built paths. The app currently targets the origin root; configuring a subpath requires updating the absolute content/model URLs. For restrictive Content Security Policy, allow same-origin module workers, local assets, blob image handling and WebGPU; do not add runtime CDNs.

Use a stable HTTPS origin so IndexedDB results survive sessions. Test camera permission and WebGPU adapter/backend initialization on the actual deployment. The app is hosted at [bodybeat.vercel.app](https://bodybeat.vercel.app), linked to this repository’s `main` branch. Ordered CI delivery is not configured; Git pushes trigger Vercel builds.

## Privacy and limitations

Only settings, calibration and best scores are persisted in IndexedDB. Frames stay in memory and are never uploaded or saved. The initial install/model-preparation commands need the network; normal runtime assets are local. Browser permissions and hardware availability remain under the player's control.

The 60 FPS / approximately 30 pose Hz goals must be measured together on representative hardware. Diagnostics distinguish inference p50/p95, pose rate, frame p95, confidence, sample age, timestamp basis, output latency, timing offset and live tensors. None of these alone measures total sensor-to-visible-response latency. Synthetic tests do not validate real-camera ergonomics or perceptual synchronization. Read [the verification report](docs/VERIFICATION.md) before treating this build as release-ready.
