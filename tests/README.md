# Browser session fixture

Run `pnpm dev --port auto`, then open `/tests/browser.html` at the printed localhost origin. This development-only page uses the real App, session controller, audio transport, renderer, interpreter, engine and IndexedDB with a substituted landmark camera. It never calls getUserMedia or represents its landmarks as inference output. Vite's production build includes only the normal `index.html` entry; the fixture is not deployed.

The fixed banner labels every run as synthetic. Use a fresh local origin; its IndexedDB is independent of the live Vercel origin. Synthetic scores must never be copied to live personal bests.

1. Before starting, choose Fixture: Head cropped. Click Start moving; after more than two seconds the hold must remain at 0%, with a missing-head check and specific headroom guidance. Repeat with Hips cropped, Hand cropped, Too close, Too far and Off center; each must give matching guidance and stay on step 1. Switch to Fixture: Neutral; all body-region checks and the frame turn green without requiring knees/feet. Keep the mode unchanged: after a two-second hold and confirmation, the UI must advance to Open both arms without a capture-button click.
2. Keep Neutral briefly; it must not set reach. Select Fixture: T pose. Verify the bar fills, confirmation appears, and Lean a little left follows automatically.
3. Select Fixture: Lean left, wait for Now lean right, then select Fixture: Lean right. Each direction needs its own continuous hold.
4. At Raise your left hand, try Fixture: Raise right first; it must not progress. Then use Raise left, wait for Switch to your right hand, and use Raise right.
5. At Ready. Arms down, select Fixture: Neutral. The final hold must save and start a three-second game count-in automatically. There are no calibration capture, save, timing-tap or play-button clicks between Start moving and this count-in.
6. Select Fixture: Auto choreography for a scored song. Separately repeat setup with Fixture: Stall frames or Low confidence during a partly filled hold; the bar must reset and no later step may complete until fresh appropriate input returns. Opening Settings must pause capture. Optional timing clicks and Space are tested separately in Settings, where they cannot be required to finish body setup.
7. Pause by mouse and press Escape while the Pause button retains focus. Verify a count-in resumes the same score and position.
8. Select Fixture: Stall frames. The session must remain in recovery, with position/score/combo frozen. Auto choreography supplies fresh frames and should resume only after stable reacquisition plus a count-in. Fixture: Low confidence tests the distinct invalid-landmark path.
9. Inspect completion, accuracy, judgment counts, max combo and local personal best. Retry must clear the run's score and preserve its previous best. Reload then reselect the difficulty to check IndexedDB persistence.
10. The deny/disconnect fixture buttons exercise user-facing error/retry handling. Unit tests separately cover real CameraService permission mapping, unsupported WebGPU and cancellation lifecycle with fake host APIs.

The fixture does not establish camera accuracy, GPU performance, sensor timestamps, comfortable human movement or perceptual timing. Use the real camera and GPU self-test for those separate checks. `pnpm test` includes controller integration tests and both full-map recognition sequences.

Framing overlays share the video feed’s aspect ratio and coordinate space. Check camera/overlay bounds in the browser; do not simulate real-camera quality from the landmark fixture. The face landmark and estimated headroom are setup checks, not a head bounding-box measurement.
