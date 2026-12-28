# Bodybeat Production delivery

The [Production delivery workflow](../.github/workflows/production-delivery.yml)
runs after successful main-push CI. The shared `production-ci-check.yml`
workflow verifies the CI workflow, repository,
run attempt and commit against GitHub and checks that the commit is still at
the tip of `main`. Manual dispatches use the same gate and require already
successful main-push CI for the exact commit.

The destination check verifies the pinned Vercel team, project and linked
GitHub repository. Bodybeat has no private app configuration to sync. The
source allowlist stays empty. The standalone Sentry uploader is the only job
that uses the trusted Infisical reader.
The build receives the explicitly public Production Config values
`VITE_GA4_MEASUREMENT_ID` and `VITE_SENTRY_DSN`. The pinned broker reads
`VERCEL_TOKEN` through GitHub OIDC from `bodybeat-vercel-broker` in Infisical
(`prod`, root). Only the trusted Vercel operations receive it.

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

## Protected delivery through Cloudflare

Keep Vercel Authentication enabled on `bodybeat.tsilva.eu`.
The repository is public, but the deployed app requires Vercel sign-in.
Set both `Cloudflare-CDN-Cache-Control` and `CDN-Cache-Control` to
`no-store` on every path in `vercel.json`, including static files.

After deployment or rollback, request `/` and a same-origin path twice without
cookies or redirect following. Both must redirect to Vercel SSO with
`Cache-Control: no-store`. Reject a cache hit, a challenge or public content.

## Public assets behind a protected application

Keep Vercel Authentication enabled on all deployments. The shared release
workflow publishes the following files to `assets-bodybeat.tsilva.eu`
using immutable release URLs. Styles and the bundled MoveNet and MediaPipe runtime files are public.
Keep the worker entry points and their parent module on the application origin.

The model JSON, weight shards, hand landmark model and both WebAssembly
variants use the bundle digest in `?v=` so Cloudflare caches their responses.
The worker stays on the application origin. Local development uses plain URLs.

The release packager stages six MediaPipe files and three MoveNet files
separately, checks their hashes and drops just those nine files from the
Vercel output. Local builds still contain them. Verify every published URL,
its hash, CORS and cache headers before staging on Vercel. Check that the
promoted deployment has no matching model paths in Resources and still serves
the protected worker. For rollback, restore the previous deployment with its
original immutable bundle.
After deployment or rollback, verify signed-in rendering and CDN cache hits.
Signed-out visits to the app must still redirect to Vercel SSO with
`no-store` and no shared cache hit. Retain prior assets for rollback.

## Design originals

Keep the three source PNGs under `image-assets/sources/` alongside the
provenance record. Vite copies everything under `public/` to the deployment.
Keep only the generated browser exports there. Verify the source hashes against
`image-assets/provenance.json` before regenerating exports.
