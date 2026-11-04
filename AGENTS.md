# Bodybeat project guidance

## Tracking QA

Use [bodybeat_tracking-qa](.agents/skills/bodybeat_tracking-qa/SKILL.md) for hand-tracking investigations, local recording replay, and hand/saber responsiveness regressions. It reuses the development recorder, GPU replay, browser fixture, and production-code tests.

Personal video, landmark traces, extracted frames, and capture screenshots must stay local under gitignored `work/tracking/<capture>/`. Keep written investigation reports in `.internal/qa/`. Never commit, force-add, upload, or copy them into public/build assets. Run the skill's read-only privacy check before capture/replay and again before publication. Keep only instructions, synthetic tests, and necessary aggregate findings in tracked files.

## Internal reports

Keep session QA reports in `.internal/qa/YYYY-MM-DD-<topic>.md`, reusable private
notes in `.internal/reference/`, and browser captures/measurements in
`.internal/evidence/`, all beneath the Git root. Verify `/.internal/` is ignored
and contains no tracked files before writing. Public testing/development docs
retain reproducible checks and known limitations; do not link them to private
reports or add machine paths and operator/session details.
