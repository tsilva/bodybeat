---
name: bodybeat_tracking-qa
description: "Investigate Bodybeat hand-tracking gaps, replay local camera recordings through the GPU detector, and verify finger smoothing and saber responsiveness. Use for tracking, articulation, and fast-swing regressions; not for general visual design or deployment."
---

# Tracking QA

Run commands from the Git root. Read [the fixture guide](../../../tests/README.md) for current controls and [the verification guide](../../../docs/testing.md) for repeatable checks and limitations. Prefer an existing user-authorized capture over asking for another recording.

## Keep personal captures local

- Store video, baseline/candidate JSON, extracted frames, and capture screenshots only in `work/tracking/<capture>/`. Store the written review in `.internal/qa/YYYY-MM-DD-tracking.md`; verify `/.internal/` is ignored and untracked before writing. Keep additional comparison evidence under `.internal/evidence/tracking/`. The repository's `work/` ignore rule covers this directory. Never put captures in this skill, `public/`, `dist/`, fixtures, Git LFS, a commit, a PR attachment, cloud storage, or a remote QA service. Do not force-add ignored artifacts.
- Before recording, replay, export, or publication, run the privacy check below. With no argument it checks the storage namespace; with a capture directory it also requires nonempty `recording.webm` and `baseline.json` and checks every contained artifact. It rejects tracked/staged capture files, unignored paths and symlinks. Resolve failures before proceeding; do not delete a recording to make a check pass.

```sh
python3 .agents/skills/bodybeat_tracking-qa/scripts/check_local_capture.py
python3 .agents/skills/bodybeat_tracking-qa/scripts/check_local_capture.py work/tracking/YOUR_CAPTURE
```

Replace `YOUR_CAPTURE` with the chosen directory. The helper uses Python 3.10+ and Git, with no additional packages. The check is read-only and prints only aggregate counts. It does not inspect media contents or prove that a renamed private file elsewhere is safe: also review `git diff --cached --name-status` before any commit. Never copy a capture out of ignored storage to bypass a browser loading problem. When editing the privacy helper, run `python3 .agents/skills/bodybeat_tracking-qa/scripts/test_check_local_capture.py`; its disposable repositories contain only synthetic placeholders.

Use a loopback-only development origin. Reuse the existing server; otherwise run `pnpm dev --port auto` and report its printed URL. Do not expose captures through a LAN bind, tunnel or hosted preview. Follow the user's Brave Stable Agents-profile preference: load the bundled Browser runtime/documentation and explicitly select `agent.browsers.get("brave")`. If unavailable, request reconnection rather than selecting another browser. Read private pixels only with local browser tools; do not send them to external image/video analysis services.

## Capture and replay

1. Finish source edits before a long replay. HMR can reload diagnostics and discard unsaved browser-memory recordings/results. Save data locally before editing, navigating away, or restarting anything.
2. For a new user-requested capture, open `/tests/tracking.html` on the loopback origin. Let the user allow the camera, position themselves, and press **Record 20 seconds**. The recorder waits five seconds, records silent video plus timestamped landmarks, then stops the camera. Never start a fresh recording without user participation. Save exports as `recording.webm` and `baseline.json` in the ignored capture directory, then rerun the privacy check.
3. Open `/tests/hand-replay.html`. Set **Recording path** to `/work/tracking/<capture>` on that same origin. Keep `baseline.json` unchanged. Run **Run hand detector on the recording** with production defaults from `public/workers/hands.js` (currently detection/presence/tracking 0.35/0.35/0.5). Wait for **Replay complete**; compare candidates on identical source timestamps. Change one factor at a time and retain thresholds and the code revision locally with each result.
4. Save **Candidate trace JSON** under a distinct filename in the same ignored directory; do not overwrite the baseline or earlier candidates. Prefer supported local download/save controls. If browser tooling cannot download, read the textarea through DOM-backed APIs in bounded chunks (for example 50,000 characters), join and write locally, then verify byte count and JSON parsing. Never print the full trace or base64 video into tool output. The trace includes normalized/world joints and assigned wrist ownership.
5. Compare per-hand accepted availability, both/none counts, gap intervals, and inference p50/p95. Inspect **Jump to seconds** / **Inspect this time** around left-hand failures, fast swings, crossings, reversals, duplicates and the worst gaps. Compare visible palms with assigned overlays; distinguish out-of-frame hands, blur/occlusion, wrong ownership, bad position, and stale packets. Review recovered frames and newly lost frames, not just totals. Encoder startup can offset video/trace alignment slightly.

Availability is not annotated localization accuracy. Worker inference time is not camera-to-visible latency. Do not count a duplicated right palm, a held stale pose, or a predicted missing hand as recovered left-hand tracking. Current observations control positions; source changes must break scoring/trail continuity.

## Responsiveness and regression checks

Start with the existing deterministic checks, which import production implementations rather than duplicating filter logic:

```sh
node --experimental-strip-types --test src/core/hand-smoothing.test.ts src/core/articulation.test.ts
```

They cover 30/60 Hz stationary jitter reduction, immediate fast bends/reversals, palm rotation, the continuous fast-motion error budget, raw wrist/blade transforms, capture time advancing while song time is frozen, and filter resets. Report the actual pass/fail result. Any error/speed latency equivalent is a synthetic filter bound, not measured physical latency.

In `/tests/browser.html`, use **Fixture: Articulated hands** to inspect flex and rotation. Use **Fixture: Neutral**, each hand-lost mode, **Low confidence**, and **Stall frames** to check independent fallback, hiding, stale-label expiry, and recovery. Wrist-only input must retain its usable saber with POSITION ONLY and no glove; full poses show FINGERS TRACKED; missing/stale input becomes OUT OF VIEW. Missing data must not fabricate cuts or blend an old glove into reacquisition.

For captured poses, expand **Local recorded hand poses**, set **Local hand recording path** to `/work/tracking/<capture>` and **Candidate trace file** to the saved filename, then press **Replay recorded hands**. Wait for the loaded/RECORDED INPUT status before **Play** or time inspection; premature inspection can be overwritten by the asynchronous load. Use **Recorded hand time** / **Inspect recorded hand pose** to hold a frame. Verify fast fingers and palm rotation, immediate wrist/saber motion, and truthful loss/fallback. Keep the synthetic/recorded-input banner visible in review images. Raw joint overlays intentionally remain unsmoothed. Never label recorded input as live camera inference.

After changing tracking or rendering code, run `pnpm test`, `pnpm build`, `pnpm check:content`, `pnpm format:check`, and `git diff --check`. If diagnostic TypeScript changes, also run the explicit diagnostic-page type check documented in `tests/README.md`. Inspect the relevant browser path for UI/worker changes. Use the stage + GPU tracking self-test only when GPU/runtime performance is in scope; blank synthetic input does not validate real hands. Document changes and evidence in the existing guides. No new package/model is required for this workflow.

Report the tested revision, source sample count, candidate settings, per-hand outcomes, reviewed failure times, responsiveness results, and remaining uncertainty. Keep detailed personal reviews in the ignored report/evidence paths and share only necessary aggregate findings. Update public guides with reusable procedures and limitations, without personal recording receipts or private-report links. Confirm the privacy check still passes. This skill does not authorize pushing, deployment, publication of captures, or starting another recording.
