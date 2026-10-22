# Playing Bodybeat

This reference describes the calibration-free slicing controls. For installation, see [the README](../README.md#try-locally).

## Play

1. Press **Play** and allow the camera. The local model and music load once before practice.
2. Move both hands where the camera can see them. Red L follows your left wrist; blue R follows your right. There are no head/hip/foot visibility requirements, pose holds, reach measurements or calibration screens. Leave room below both hands for downward cuts; step back if your palms leave the bottom edge. The camera prefers 60 FPS on capable devices while accepting slower webcams.
3. Slice the matching warmup arrow in its shown direction. Land **three cuts per hand**: sideways, top to bottom (↓), then bottom to top (↑). Practice has no score, misses, time limit or saved personal best; standing still cannot complete it.
4. After six cuts and fresh stable tracking, the scored song starts automatically with a three-second count-in. The mapping and sensitivity remain fixed. First play defaults to Easy; choose Normal from song selection after a run.

Articulated gloves follow the current hand model’s 21 finger/palm landmarks. Open, curl, spread and turn your hands to inspect tracking; red/blue cuffs identify left/right. FINGERS TRACKED means a complete current joint pose is available. POSITION ONLY means a palm or body-wrist observation can control the saber but no usable finger pose is available, so the glove is hidden. OUT OF VIEW means that hand cannot control a saber. Gloves and labels expire when input is invalid or more than 250 ms old; missing fingers never replay a preset grip. Small finger/palm-pose jitter is smoothed adaptively, with filtering released during fast flexion or rotation. Wrist position, blade endpoints and scoring remain immediate. The camera preview shows the raw detected joints and connections, so you can still inspect model quality. Filtering resets on loss, source changes and long gaps rather than blending a returning hand with its old pose.

The glove follows model-estimated 3D palm orientation and finger positions, using world landmarks when available and aspect-corrected relative image depth otherwise. Its size stays consistent rather than growing with camera proximity. This is a webcam estimate, including inferred occluded joints, not precise physical finger/depth measurement. The blade follows the projected direction across the palm from the little-finger knuckle toward the index knuckle when it is readable; otherwise it follows the visible forearm or a relaxed movement-based angle. Rendering and scoring use the same planar blade endpoints and fixed length. Position is not delayed. Losing or recovering articulation clears motion history to prevent a direction jump from creating a cut. No special grip, calibration, or depth gesture is needed. The entire visible blade is eligible to cut a target, using the same swept geometry as scoring. Both maps mix sideways and vertical slicing targets for both hands; Normal also includes diagonal cuts. Follow the white wedge: ↓ means top to bottom and ↑ means bottom to top. Broad targets and relaxed timing make comfortable movements sufficient; speed adds no points bonus.

Press **Escape** or the pause button to pause, including during practice. Practice progress survives a pause; its motion history is cleared before resuming. Song resume uses a three-second count-in. A brief wrist-tracking gap hides that blade and leaves affected targets unjudged instead of creating misses; the other hand can keep cutting. If either wrist stays unavailable for 900 ms, music pauses and combo is preserved. Both wrists must return for 800 ms, with a fresh packet within 250 ms, before an automatic count-in. Recovery rewinds at most 500 ms; resolved targets remain resolved. Hiding the tab pauses immediately.

Results show accuracy, judgment counts, maximum combo, tracking-unjudged targets, personal best and retry. The slice-only package is version **4.0.0**; its expanded choreography has separate personal bests from previous packages. Retry starts a new unscored practice with a clean run score.

Settings include reduced motion, reduced effects, optional camera preview, volume, diagnostics and an **optional** timing adjustment. Timing starts at 0 ms for this mode; old body-calibration geometry and offsets are ignored. Optional keyboard timing estimates audio/keyboard timing, not camera latency. Menus support mouse/keyboard, Escape and contained focus.

## Timing, recognition and scoring

The decoded audio buffer is the song. Playback position comes from the `AudioContext` clock; target positions derive from `event.time - songPosition`, not accumulated animation steps. Frame timestamps survive transfer/inference and are mapped to the audio clock before applying the timing offset. Positive offset shifts movement timestamps earlier.

The video-frame callback uses browser `captureTime` where exposed, otherwise `presentationTime`. Neither is universally a precise sensor exposure timestamp. The explicit fallback polls fresh video using requestAnimationFrame at at most 30 Hz; diagnostics identify it. One inference is allowed in flight: busy frames are skipped, ImageBitmaps are transferred and closed, and tensors are disposed. There is no inference queue.

The fixed mirrored mapping is `x = (0.5 - cameraX) / 0.45`, `y = (0.55 - cameraY) / 0.45`. A blade extends 0.36 interaction units from the wrist at its estimated angle. Elbows can improve blade direction but never gate tracking or scoring. The hand detector requires palm detection and hand presence scores of at least 0.35 (tracking overlap remains 0.5). Accepted tracks use the average wrist/MCP palm centre, so a visible palm can remain usable when its wrist leaves the image. A hand point score of 1 marks an accepted thresholded track; handedness probability is identity evidence, not localization confidence. The fallback still requires a body-wrist confidence of at least 0.35. Both sources require finite in-frame coordinates and fresh samples. Temporal assignment uses recent observed velocity to keep two same-label hand predictions separate during fast swings. The bounded prediction only chooses hand ownership; it never supplies a scoring position. Near-coincident palm copies count as one observation, so a duplicated right hand cannot become a left-hand recovery. Changing sources clears that hand’s slash and trail history so an anchor jump cannot create a hit. Shoulders, elbows, head and hips never gate this mode. Rendering uses the same current base/tip positions as scoring; trails do not create hits.

Targets are solid beveled cubes, red for left and blue for right, with a white direction wedge; diagonal notes rotate as a whole. Successful cuts use the measured stroke accepted by scoring to split the displayed cube, expose a bright cut surface, and carry its two halves and sparks along that stroke while separating across the cut. Short fading blade ribbons show recent swings. Reduced motion disables ribbons and fragment travel; reduced effects disables ribbons and cut fragments.

Cuts use continuous swept rotating-blade/oriented-target-box intersection and interpolated crossing time, correct hand, direction cosine ≥0.4, ≥0.07 units of recent movement over 180 ms and a small per-sample noise floor. Stationary hands, jitter, stale packets and motion across tracking gaps cannot create hits. Simultaneous hand events are independent.

Initial timing defaults (seconds; product defaults pending human tuning):

| Difficulty | Perfect |   Good |    Hit |
| ---------- | ------: | -----: | -----: |
| Easy       |  ±0.160 | ±0.260 | ±0.380 |
| Normal     |  ±0.120 | ±0.210 | ±0.320 |

Miss finalization waits for the outer hit window plus 350 ms of input-delivery grace. Samples older than 350 ms are rejected. If a wrist was unavailable during a target's judgment window and no valid cut arrived, that target is left unjudged; it earns no points, does not reduce combo and is excluded from accuracy. A tracking interruption cannot turn into deferred misses when fresh input returns.

Perfect/Good/Hit award 1000/700/400 base points. Combo multiplies points by 1×, 2×, 3× and then caps at 4×, advancing every ten successful events. Miss resets combo; it never ends the song. Accuracy is `(Perfect + 0.7×Good + 0.4×Hit) / judged events`, displayed as a percentage. Judged events include misses and exclude tracking-unjudged targets. Feedback is brief and uses quiet procedural audio so it complements the music.
