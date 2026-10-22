# Browser session fixture

Run `pnpm dev --port auto`, then open `/tests/browser.html` at the printed localhost origin. This development-only page runs the real App, controller, decoded audio, Three.js renderer, fixed wrist mapping, blade collisions, scoring and IndexedDB with a substituted landmark camera. It never calls getUserMedia and does not represent its input as real inference. The production build excludes it.

The fixed banner labels the run as synthetic. Its localhost storage is separate from the live origin; never copy synthetic scores to Production.

1. With Fixture: Neutral selected, press **Play**. The app must load directly into **WARMUP · NO SCORE**, with two red/blue sabers following the synthetic forearms, one solid beveled cube, a 0/6 practice count and no calibration prompts. Stationary wrists must never progress practice.
2. Select Fixture: Auto slicing. During practice, the fixture uses the current visible target to generate real swept cuts, alternating hands through sideways, downward, then upward cuts. The practice swing repeats so a startup rendering stall cannot leave the synthetic hand stuck past a target. It supplies **only wrists**: no face, shoulders, elbows, hips or legs. The wrist-only fallback must lean with movement. After 3+3 cuts and stable fresh tracking, a three-second count-in must start the song automatically with score/combo zero.
3. **Fixture: Auto slicing + arm angles** adds synthetic moving elbows to exercise blade orientation, ribbon trails, diagonal cubes, and the split-cube feedback. It does not measure real wrist rotation. Switch between this and wrist-only Auto slicing to verify optional elbows never block play.
4. Finish Easy. Inspect all 56 judgments, accuracy, combo, score and version-4 personal best. Choose Normal, press Play, complete practice and all 112 targets, including simultaneous, downward, upward, and diagonal cuts. Verify both hands receive down/up arrows. The audio remains 72 seconds.
5. Pause by mouse, then press Escape with the Pause button still focused. Verify a count-in resumes the saved score and position. During practice, pause/resume must retain cut counts and clear motion history.
6. Select Fixture: Left hand lost or Right hand lost. The fixture still animates wrist-only input but drops that wrist's confidence. That saber must disappear; the other can keep cutting. A persistent gap pauses music without draining combo. Auto slicing returns fresh tracking and should resume only after stable reacquisition plus a count-in. Targets affected by uncertainty must be left unjudged rather than becoming deferred misses.
7. Fixture: Stall frames tests absent packets; Low confidence tests arriving invalid packets. Stopped/stale inference must never start practice completion or recovery. Bring back fresh Auto slicing input and check coherent recovery.
8. Retry must create a clean engine and fresh unscored practice while preserving the selected difficulty's best. Reload the page and repeat to check IndexedDB persistence. Old version-1 scores and body calibration must not affect version-4 controls or bests.
9. Optional timing stays in Settings. Play 12 clicks, then press Space near a beat while its button retains focus; the tap count increments rather than restarting. It must never be needed to play.
10. The deny/disconnect controls test distinct errors, retry and Home cleanup. Unit tests separately exercise the real CameraService lifecycle using fake host APIs.

These tests do not establish camera accuracy, actual standing-distance comfort, sensor timestamps, or perceptual timing. Validate those with a person and the real camera. The real-model GPU self-test separately checks inference during stage/music playback.

## Real-camera tracking recording

Open `/tests/tracking.html` at the same local dev-server origin. This development-only recorder uses the real `CameraService`, GPU hand/pose workers, fixed mapping, and confidence/freshness rules. Enable the camera preview, then press **Record 20 seconds**. A five-second countdown precedes the recording; it stops the camera automatically after 20 seconds. Stop can end a recording early. Audio is never requested.

Keep both wrists visible and reproduce slow/fast sideways and vertical swings. The mirrored overlay shows wrist coordinates and confidence, arm landmarks, inference time, and frame delivery age. After recording, use the time slider and candidate failure buttons to compare visible wrists against low-confidence, out-of-frame, or stale detections. These flags are not ground-truth tracking accuracy: verify wrist visibility in the video. Camera media timestamps align the trace to the recording; encoder startup can add a small offset.

The raw WebM and JSON detection trace remain in browser memory until saved explicitly. Nothing is uploaded or added to game scores. Save private recordings under the ignored `work/` directory when analyzing locally; do not commit recordings or biometric traces. Closing or reloading the page discards unsaved recordings. The recorder is excluded from production builds.

`/tests/hand-replay.html` replays an ignored local capture directory containing `recording.webm` and `baseline.json` through the hand model, then applies the same `HandFusion` used by the camera service. The summary counts in-frame accepted controls; it is availability, not ground-truth accuracy. It supports numeric time inspection and exposes a JSON trace for local comparison. Original video, traces, and screenshots remain under ignored `work/` paths. Do not commit personal capture artifacts.
