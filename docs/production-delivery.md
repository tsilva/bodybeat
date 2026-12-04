# Bodybeat Production delivery

The [Production delivery workflow](../.github/workflows/production-delivery.yml)
runs after successful main-push CI. The shared `production-ci-check.yml@main`
workflow verifies the CI workflow, repository,
run attempt and commit against GitHub and checks that the commit is still at
the tip of `main`. Manual dispatches use the same gate and require already
successful main-push CI for the exact commit.

The destination check verifies the pinned Vercel team, project and linked
GitHub repository. Bodybeat has no private app configuration to sync. The
source allowlist stays empty. The standalone Sentry uploader is the only job
that uses the trusted Infisical reader.
The build receives the explicitly public Production Config values
`VITE_GA4_MEASUREMENT_ID` and `VITE_SENTRY_DSN`. The project-scoped
`VERCEL_TOKEN` is available only in the main-only GitHub Production environment
and is scoped to the steps that call Vercel.

Vite removes the Sentry SDK's internal debug statements from Production builds.
Browser error capture still starts before React renders.

The shared Production Sentry workflow builds the exact CI commit in GitHub
Actions. It adds Debug IDs to the generated browser source maps, seals the
matching JavaScript and source maps for the separate trusted uploader, and
strips the maps from the deployment. Sentry must finish processing that
release before promotion can assign the Production domain. Automatic Vercel
Git deployments remain disabled.

To check a release, match successful CI and Production delivery runs for the
same SHA. The upload job confirms how many source-map pairs Sentry processed.
The promotion job verifies that `bodybeat.tsilva.eu` serves the same staged deployment.
