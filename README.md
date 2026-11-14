<p align="center">
  <img src="logo.png" alt="Bodybeat — a sweeping figure framed by lime and lilac motion arcs" width="280" />
  <br />
  <!-- repo-tagline:start -->
  <strong>🎵 Move your hands to the beat ⚔️</strong>
  <!-- repo-tagline:end -->
</p>

<p align="center"><a href="https://bodybeat.vercel.app">Live Demo</a></p>

Bodybeat is a webcam rhythm game for players who want to move to music without a handheld controller. Your wrists steer two colored sabers: slice the matching arrows as they reach the hit line on a red-and-blue neon arena. Camera frames and gameplay data stay on your device. The production site reports browser errors to Sentry and measures visits with Google Analytics. You can turn off usage analytics in Settings and play without an account.

**Development MVP:** real-player tracking, movement comfort, and timing still need validation.

## Try locally

Use a desktop or laptop with a webcam and hardware acceleration enabled. The browser needs **WebGPU inside module workers**, WebGL2, OffscreenCanvas, transferable ImageBitmap, and Web Audio. The app checks GPU availability when starting; see [setup and troubleshooting](docs/DEVELOPMENT.md#local-setup).

Install Node.js 22.18+ (or 24+) and pnpm **10.33.0**, then run:

```sh
git clone https://github.com/tsilva/bodybeat.git
cd bodybeat
pnpm install --frozen-lockfile
pnpm dev --port auto
```

Open the URL printed by the server. It chooses an available local port. The repository includes the model, demo music, and maps; no API keys or runtime CDN are needed. Camera access requires localhost or HTTPS.

The homepage puts **Play** and **Take a look at the stage** together with the soundtrack and quick-start instructions. Choose **Take a look at the stage** to watch the full 72-second Neon Pulse demo without allowing a camera. Seeing the stage, moving targets, and song progress confirms that the preview loaded; it does not test tracking or save scores.

## Play

1. Press **Play**, allow the camera, and keep both hands visible. Headphones and a clear, well-lit space help.
2. Slice the practice arrows in their shown directions: **red is your left hand; blue is your right**. Land a sideways, top-to-bottom, and bottom-to-top cut with each hand; practice has no score or time limit.
3. After six cuts and stable tracking, a three-second count-in starts the song automatically. No body calibration, grip gesture, or wrist rotation is required.
4. Finish the track to see accuracy, judgments, maximum combo, and your personal best. First play uses Easy; choose Normal after a run, or retry with fresh practice.

The arena uses angular light tunnels, a dark runway, and saturated red/blue rails. Boxes use glossy clear-coated surfaces, subtle roughness texture, and shaded bevels. HDR bloom makes arrows, cut faces, and saber trails glow; moving red/blue saber lights illuminate nearby surfaces. Successful cuts split along the accepted stroke and carry both halves and short, white-hot sparks in that direction. Both song maps mix sideways, top-to-bottom, and bottom-to-top arrows; Normal also includes diagonals. The polished floor shows softened red/blue blade reflections and light spill. Reduced effects disables bloom, spark bursts, and floor reflections while keeping musical lighting steady. Menus and the score HUD share the same high-contrast arcade theme; Neon Pulse includes matching original cover art. The solid red/blue blocks have white direction wedges. A dedicated local hand detector follows visible palm centres, with body-wrist tracking as a fallback. Motion-aware hand assignment and duplicate rejection keep fast swings from switching saber ownership. The camera prefers 60 FPS when available; leave room below your hands for downward cuts. A translucent lavender wireframe body connects red/blue arms and joint markers to the saber grips. Measured shoulders, elbows and hips shape the body; missing parts fade independently, while wrist-only controls remain usable. Matching wireframe hands follow the hand model’s 21 joints, showing finger curl, spread and palm rotation. Motion-adaptive smoothing steadies the glove pose while wrist movement and saber collisions remain immediate. Labels distinguish FINGERS TRACKED, POSITION ONLY and OUT OF VIEW; missing finger poses hide the glove while wrist fallback can still control its saber. Sabers follow the projected hand axis when finger tracking is available, fall back to the visible forearm or hand movement, and leave short swing trails. Rotation and depth are webcam model estimates; no calibration or special grip is needed.

Press **Escape** to pause. If wrist tracking stays unavailable, the game pauses and preserves your combo. Targets affected by tracking uncertainty are left unjudged. Settings provide reduced motion/effects, optional camera preview, volume, diagnostics, and optional timing adjustment.

The included track is an original, locally generated instrumental development demo. Easy has **56 slices**; Normal has **112**. The final soundtrack and human-reviewed choreography are still pending.

## Further reading

- [Controls, tracking recovery, and scoring](docs/PLAYING.md) — blade behavior, timing windows, and results.
- [Development and deployment](docs/DEVELOPMENT.md) — checks, architecture, model preparation, and static hosting.
- [Production delivery](docs/production-delivery.md) — exact-commit CI gates and the project-scoped deployment token.
- [Verification guide](docs/testing.md) — automated checks, browser scenarios and human-test limitations.
- [Tracking QA and browser fixture](tests/README.md) — local recording replay, responsiveness checks, and synthetic application-flow tests; reusable through the project `$bodybeat_tracking-qa` skill.
- [Content production](docs/CONTENT.md) — authoring music/maps and preserving version compatibility.
- [Brand assets](public/brand/README.md) and [third-party notices](docs/THIRD_PARTY.md).

Settings, optional timing, and best scores stay in browser-local storage. Camera frames stay in memory and are never uploaded or saved. Reuse the same origin and port to retain your settings and scores between local sessions.

## License

[MIT License](LICENSE).
