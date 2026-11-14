# Verification guide

## Automated checks

Run from the repository root:

```sh
pnpm test
pnpm check:content
pnpm build
pnpm format:check
```

Tests cover timing and scoring, directional cuts, continuous blade collision,
practice progression, independent hands, tracking gaps and recovery, articulation,
smoothing, camera cleanup and versioned personal bests. Content validation checks
map/audio consistency. Use [the browser fixture](../tests/README.md) to repeat
application-level checks; it substitutes landmarks and never enables a camera.
Diagnostic-page TypeScript checks are documented in that guide.

## Browser acceptance checks

- Complete practice and both difficulty maps with the labelled synthetic fixture.
  Stationary input must not start play; wrist-only input must remain usable.
- Test pause/resume, retry, missing hands, stale packets, stable reacquisition and
  device/GPU error states. Tracking uncertainty must not fabricate cuts or misses.
- Check FINGERS TRACKED, POSITION ONLY and OUT OF VIEW independently for each
  hand. Missing poses must not retain an old glove or saber.
- Inspect the wireframe-body fixture, each independent arm/hip loss, stalled
  packets and reacquisition. Missing contours must fade completely by 250 ms;
  wrist-only input must not fabricate a body. Repeat with reduced motion/effects.
- Check the homepage, both main actions and footer at short desktop and narrow
  portrait sizes; allow ordinary page scrolling without hiding controls.
- Inspect console errors, keyboard access, visible focus and labelled fixture
  states. Never represent synthetic or recorded input as live camera inference.

## Real-camera checks and limitations

Human webcam playtesting remains necessary for left/right identity, target reach,
comfortable standing distance, occlusion, crossing hands, responsiveness and
perceptual synchronization. Test permission denial, camera loss and GPU failure
on representative hardware. The 60 FPS and approximately 30 pose Hz figures are
performance targets, not guarantees.

Measure pose/render rates, confidence, sample age, timestamp basis, inference
latency and total camera-to-visible latency separately. Synthetic tests and
recording replay cannot establish ground-truth tracking accuracy or comfort.
Use the [tracking QA workflow](../.agents/skills/bodybeat_tracking-qa/SKILL.md) for
an authorized local investigation. Keep personal recordings/traces in its guarded
ignored storage and session observations in `.internal/`; publish only necessary
aggregate conclusions and repeatable procedures.

Local checks do not verify a Production deployment. Follow
[the delivery contract](production-delivery.md) for publication verification.

## Initial rendering

The production build prerenders the initial application and removes its temporary
server bundle. Production still serves static files. Browser error reporting
starts before hydration; controller setup remains in the existing client effect.
The server render does not read browser analytics preferences or initialize
analytics. Stored choices are applied by the existing client code.

Verify that the built HTML contains the welcome heading with controls disabled
until JavaScript is ready. Check hydration without console errors, Settings and
How to play, keyboard dismissal, and camera-free stage preview with pause, resume
and end-session. Startup tests cover reporting order and analytics opt-out for
both prerendered and client-only entry paths.
