# Bodybeat Production delivery

The [Production delivery workflow](../.github/workflows/production-delivery.yml)
runs after successful main-push CI. It verifies the CI workflow, repository,
run attempt and commit against GitHub and checks that the commit is still at
the tip of `main`. Manual dispatches use the same gate and require already
successful main-push CI for the exact commit.

The destination check verifies the pinned Vercel team, project and linked
GitHub repository. Bodybeat has no private app configuration to sync. The
source allowlist stays empty and the workflow has no Infisical reader access.
The build receives the explicitly public Production Config values
`VITE_GA4_MEASUREMENT_ID` and `VITE_SENTRY_DSN`. The project-scoped
`VERCEL_TOKEN` is available only in the main-only GitHub Production environment
and is scoped to the steps that call Vercel.

Vite removes the Sentry SDK's internal debug statements from Production builds.
Browser error capture still starts before React renders.
The shared Sentry build uploads the browser source maps to `tsilva/bodybeat` under the exact commit
and removes them from the deployable output. GitHub Production supplies
`SENTRY_AUTH_TOKEN` to that build. The prerender build produces the static
initial page without uploading source maps.

The pinned shared prebuilt workflow builds the exact CI commit on a GitHub
Actions runner. It uploads the build output as a staged Production deployment
with no domains assigned. Before promotion, it verifies the staged deployment
is READY and prebuilt and that Vercel metadata matches the commit and Actions
run. It rechecks the current main commit before promoting and then verifies
`bodybeat.tsilva.eu` points to that deployment. Automatic Vercel Git deployments
remain disabled.

To check a release, match the successful CI SHA and the Production delivery
run. In the delivery log, match **Verified staged prebuilt deployment** and
**bodybeat.tsilva.eu is serving** to the same Vercel deployment ID.
