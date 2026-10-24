# Bodybeat project guidance

## Tracking QA

Use [bodybeat_tracking-qa](.agents/skills/bodybeat_tracking-qa/SKILL.md) for hand-tracking investigations, local recording replay, and hand/saber responsiveness regressions. It reuses the development recorder, GPU replay, browser fixture, and production-code tests.

Personal video, landmark traces, extracted frames, screenshots, and detailed capture reports must stay local under gitignored `work/tracking/<capture>/`. Never commit, force-add, upload, or copy them into public/build assets. Run the skill's read-only privacy check before capture/replay and again before publication. Keep only instructions, synthetic tests, and necessary aggregate findings in tracked files.
