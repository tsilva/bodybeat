# Browser session fixture

Run `pnpm dev --port auto`, then open `/tests/browser.html` at the printed localhost origin. This development-only page runs the real App, controller, decoded audio, Three.js renderer, fixed wrist mapping, blade collisions, scoring and IndexedDB with a substituted landmark camera. It never calls getUserMedia and does not represent its input as real inference. The production build excludes it.

The fixed banner labels the run as synthetic. Its localhost storage is separate from the live origin; never copy synthetic scores to Production.

1. With Fixture: Neutral selected, press **Play**. The app must load directly into **WARMUP · NO SCORE**, with two red/blue sabers following the synthetic forearms, one solid beveled cube, a 0/6 practice count and no calibration prompts. Stationary wrists must never progress practice.
2. Select Fixture: Auto slicing. During practice, the fixture uses the current visible target to generate real swept cuts, alternating hands through sideways, downward, then upward cuts. The practice swing repeats so a startup rendering stall cannot leave the synthetic hand stuck past a target. It supplies **only wrists**: no face, shoulders, elbows, hips or legs. The wrist-only fallback must lean with movement. After 3+3 cuts and stable fresh tracking, a three-second count-in must start the song automatically with score/combo zero.
3. **Fixture: Auto slicing + arm angles** adds synthetic moving elbows to exercise blade orientation, ribbon trails, diagonal cubes, and the split-cube feedback. It does not measure real wrist rotation. Switch between this and wrist-only Auto slicing to verify optional elbows never block play.
4. Finish Easy. Inspect all 56 judgments, accuracy, combo, score and version-4 personal best. Choose Normal, press Play, complete practice and all 112 targets, including simultaneous, downward, upward, and diagonal cuts. Verify both hands receive down/up arrows. The audio remains 72 seconds.
5. Pause by mouse, then press Escape with the Pause button still focused. Verify a count-in resumes the saved score and position. During practice, pause/resume must retain cut counts and clear motion history.
6. Select Fixture: Left hand lost or Right hand lost. The fixture still animates wrist-only input but drops that wrist's confidence. That saber must disappear; the other hand can keep cutting. Left/right HUD labels must independently show POSITION ONLY / OUT OF VIEW for wrist-only fixtures. Articulated-hand input additionally shows its measured glove and FINGERS TRACKED. When packets stall for more than 250 ms, both hands and both labels must become unavailable. A persistent gap pauses music without draining combo. Auto slicing returns fresh tracking and should resume only after stable reacquisition plus a count-in. Targets affected by uncertainty must be left unjudged rather than becoming deferred misses.
7. Fixture: Stall frames tests absent packets; Low confidence tests arriving invalid packets. Stopped/stale inference must never start practice completion or recovery. Bring back fresh Auto slicing input and check coherent recovery.
8. Retry must create a clean engine and fresh unscored practice while preserving the selected difficulty's best. Reload the page and repeat to check IndexedDB persistence. Old version-1 scores and body calibration must not affect version-4 controls or bests.
9. Optional timing stays in Settings. Play 12 clicks, then press Space near a beat while its button retains focus; the tap count increments rather than restarting. It must never be needed to play.
10. The deny/disconnect controls test distinct errors, retry and Home cleanup. Unit tests separately exercise the real CameraService lifecycle using fake host APIs.

These tests do not establish camera accuracy, actual standing-distance comfort, sensor timestamps, or perceptual timing. Validate those with a person and the real camera. The real-model GPU self-test separately checks inference during stage/music playback.

## Wireframe body QA

**Fixture: Wireframe body** supplies a labelled synthetic upper-body pose with
asymmetric arms. Inspect the translucent lavender torso/head, red left arm, blue
right arm, joint rings and continuous forearm-to-hilt connection. Use
**Articulated hands** to verify that each forearm joins its measured glove wrist
through palm rotation. The body must not move the scoring blades or delay them.
**Wireframe auto slicing** adds body landmarks to the existing practice/song
sequence for moving-stage inspection.

Use **Body left hand lost**, **Body right hand lost**, **Body left elbow lost**
and **Body hips lost** to verify independent fading. Missing elbows must hide
that arm without hiding its usable wrist-driven saber; missing hips must hide
the torso while arms remain. Fresh input replaces the fading shape immediately.
**Stall frames** must fade all body contours completely by 250 ms and clear both
sabers. **Neutral** supplies wrists only and must show usable sabers with no
fabricated body or gloves. Repeat with Reduced motion and Reduced effects:
loss hides immediately with reduced motion; the wireframe remains readable
without bloom or reflections with reduced effects.

Use **Hide fixture controls** for an unobstructed stage capture and **Show fixture controls** to change inputs. The fixed synthetic-input badge must remain visible in screenshots. These
checks validate rendering and missing-data behavior, not real-camera accuracy.

## Real-camera tracking recording

For repeatable capture/replay investigations and responsiveness checks, use the project [bodybeat_tracking-qa skill](../.agents/skills/bodybeat_tracking-qa/SKILL.md), invoked as `$bodybeat_tracking-qa`. It includes a read-only privacy preflight:

```sh
python3 .agents/skills/bodybeat_tracking-qa/scripts/check_local_capture.py
# Replace YOUR_CAPTURE with the local directory name before running:
python3 .agents/skills/bodybeat_tracking-qa/scripts/check_local_capture.py work/tracking/YOUR_CAPTURE
```

Keep all videos, traces, extracted frames, and detailed review artifacts local under ignored `work/tracking/` directories. The preflight rejects tracked/staged capture files, unignored artifacts, and symlinks; it never reads media contents or uploads data. Recheck before publication and inspect staged paths for private files moved outside that namespace. Serve captures only through the loopback development server. Do not copy them into public assets, hosted previews, or remote analysis services.

Open `/tests/tracking.html` at the same local dev-server origin. This development-only recorder uses the real `CameraService`, GPU hand/pose workers, fixed mapping, and confidence/freshness rules. Enable the camera preview, then press **Record 20 seconds**. A five-second countdown precedes the recording; it stops the camera automatically after 20 seconds. Stop can end a recording early. Audio is never requested.

Keep both wrists visible and reproduce slow/fast sideways and vertical swings. The mirrored overlay shows wrist coordinates and confidence, arm landmarks, inference time, and frame delivery age. After recording, use the time slider and candidate failure buttons to compare visible wrists against low-confidence, out-of-frame, or stale detections. These flags are not ground-truth tracking accuracy: verify wrist visibility in the video. Camera media timestamps align the trace to the recording; encoder startup can add a small offset.

The raw WebM and JSON detection trace remain in browser memory until saved explicitly. Nothing is uploaded or added to game scores. Save private recordings under the ignored `work/` directory when analyzing locally; do not commit recordings or biometric traces. Closing or reloading the page discards unsaved recordings. The recorder is excluded from production builds.

`/tests/hand-replay.html` replays an ignored local capture directory containing `recording.webm` and `baseline.json` through the hand model, then applies the same `HandFusion` used by the camera service. The summary counts in-frame accepted controls; it is availability, not ground-truth accuracy. It supports numeric time inspection, explicit palm/presence/tracking threshold comparisons, and exposes a JSON trace with all 21 hand landmarks for local comparison. Defaults match production (0.35/0.35/0.5). Threshold overrides apply only to that worker instance; they do not change the running game. Original video, traces, and screenshots remain under ignored `work/` paths. Do not commit personal capture artifacts.

## Articulated hand QA

**Fixture: Articulated hands** supplies explicitly synthetic 21-joint image/world poses that flex fingers and rotate palms independently. Check matching motion in the glove and camera joint overlay. **Fixture: Neutral** supplies wrist-only input: sabers remain usable, gloves disappear, and labels read POSITION ONLY. Stalled packets must clear finger tracking as well as wrist tracking. These are fixture inputs, not evidence of human accuracy.

For private captured poses, expand **Local recorded hand poses** in `/tests/browser.html`, supply an ignored local capture directory and candidate trace filename from `/tests/hand-replay.html`, then choose **Replay recorded hands** and **Play**. After the trace loads, **Recorded hand time** / **Inspect recorded hand pose** holds a chosen frame. The banner labels recorded input and its paused/playing timestamp; it does not represent current live camera tracking. Existing image-only traces and newer traces with world coordinates are both supported. Keep all captures and review images ignored and local.

Glove smoothing affects only relative joint shape. During articulated/recorded replay, verify fast bends and rotations stay responsive, wrist/saber movement stays immediate, and loss/reacquisition never blends a stale hand. Camera joint overlays intentionally remain raw. The deterministic smoothing tests quantify stationary jitter and fast response separately; they are not human latency measurements.

Run the focused production-code checks with:

```sh
node --experimental-strip-types --test src/core/hand-smoothing.test.ts src/core/articulation.test.ts
```

When changing diagnostic pages, also type-check their separate development entry points:

```sh
pnpm exec tsc --noEmit --target ES2023 --lib ES2023,DOM,DOM.Iterable --module ESNext --moduleResolution Bundler --allowImportingTsExtensions --strict --skipLibCheck --jsx react-jsx tests/browser.tsx tests/hand-pose.ts tests/hand-replay.ts tests/tracking.ts node_modules/vite/client.d.ts
```

## License

[MIT License](../LICENSE).
