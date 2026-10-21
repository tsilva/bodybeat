# Browser session fixture

Run `pnpm dev --port auto`, then open `/tests/browser.html` at the printed localhost origin. This development-only page uses the real App, session controller, audio transport, renderer, interpreter, engine and IndexedDB with a substituted landmark camera. It never calls getUserMedia or represents its landmarks as inference output. Vite's production build includes only the normal `index.html` entry; the fixture is not deployed.

The fixed banner labels every run as synthetic. Use a fresh local origin; its IndexedDB is independent of the live Vercel origin. Synthetic scores must never be copied to live personal bests.

1. Click Start moving with Fixture: Neutral selected. After 30 samples, set the center.
2. Select Fixture: T pose, then set reach.
3. Select Fixture: Lean left and Fixture: Lean right, then set lean.
4. Select Fixture: Raise left and Fixture: Raise right, then confirm controls.
5. Play timing clicks, press Space while the Play button has focus, and verify the tap counter increments instead of restarting. Use the explicit 0 ms option for deterministic choreography.
6. Select Fixture: Auto choreography, choose a difficulty and play the full 72-second song.
7. Pause by mouse and press Escape while the Pause button retains focus. Verify a count-in resumes the same score and position.
8. Select Fixture: Stall frames. The session must remain in recovery, with position/score/combo frozen. Auto choreography supplies fresh frames and should resume only after stable reacquisition plus a count-in. Fixture: Low confidence tests the distinct invalid-landmark path.
9. Inspect completion, accuracy, judgment counts, max combo and local personal best. Retry must clear the run's score and preserve its previous best. Reload then reselect the difficulty to check IndexedDB persistence.
10. The deny/disconnect fixture buttons exercise user-facing error/retry handling. Unit tests separately cover real CameraService permission mapping, unsupported WebGPU and cancellation lifecycle with fake host APIs.

The fixture does not establish camera accuracy, GPU performance, sensor timestamps, comfortable human movement or perceptual timing. Use the real camera and GPU self-test for those separate checks. `pnpm test` includes controller integration tests and both full-map recognition sequences.
