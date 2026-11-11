# Production delivery template

Production builds remove Sentry SDK internal debug statements through Vite's
build-time definition. Browser error capture still starts before React renders,
and the existing privacy allowlist is unchanged. Remove the production debug
definition when rebuilding to investigate SDK internals.

This is the maintained source for ordered Vercel Production delivery in
`tsilva/private-skills`. It includes the separation-policy fix verified in all
18 Vercel delivery repositories on 20 October 2026. Source changes and fresh
repository setup are checked by the `Production delivery template` workflow.

Automatic delivery accepts only successful main-push CI from this repository,
for the same SHA as the delivery run and the current head of `main`. The CI
workflow path, immutable repository IDs, run ID and rerun attempt are checked
again against GitHub before secret access. Failed, cancelled, forked, stale or
superseded runs cannot deploy. Manual and secret-change relay dispatches remain
available, but fail immediately if the latest exact-commit CI is not already
successful. CI artifacts and caches are not imported into the trusted sync job.

## Install in a new Vercel repository

Use the maintained [new-repository setup command](https://github.com/tsilva/private-skills/blob/main/docs/new-repository-setup.md)
to install these files with a reviewed metadata manifest and provenance hashes:

| Source file                        | Repository destination                        |
| ---------------------------------- | --------------------------------------------- |
| `production_delivery.py`           | `.github/scripts/production_delivery.py`      |
| `test_production_delivery.py`      | `.github/scripts/test_production_delivery.py` |
| `production-delivery.json.example` | `.github/scripts/production-delivery.json`    |
| `production-delivery.yml`          | `.github/workflows/production-delivery.yml`   |
| `README.md`                        | `docs/production-delivery.md`                 |

Replace every manifest placeholder with verified repository, Infisical vault,
OIDC reader, Vercel team and project identifiers. Customize `secretNames` to the
exact source-key allowlist. Despite its legacy name, this list contains both
configuration keys and credentials; it never contains their values.

Static projects with no application configuration use `secretNames: []` and
`configNames: []`. The sync stage still verifies the Vercel destination, but
does not request Infisical credentials or read a vault. Set unused `identityId`
and `infisicalProjectId` to `null`; no Infisical reader grant is needed for that
case. Nonempty source lists still require verified Infisical identifiers.

Set `configNames` explicitly to the public subset of `secretNames`. An empty
list is valid for a repository containing only private credentials. Omitting
the field is rejected before any Vercel request. Supported public names are
listed in `config_names()`; recognized public prefixes are `NEXT_PUBLIC_`,
`PUBLIC_`, and `VITE_`. Never put a credential in that list or give it a public
prefix to work around the policy. Unknown configuration names require a
reviewed change to the source allowlist.

Keep Vercel's **Require Separate Values** policy enabled. Public settings use
Config visibility; private credentials remain write-only Secrets. Actual
Production credentials must differ from Preview, Development and custom
environments. Obtain equivalent Production credentials from their provider and
save them in the isolated Infisical `prod` environment; do not copy development
credentials into Production. Provider rejection holds delivery until the named
key is repaired at its source.

The script checks the pinned repository, main commit, source allowlist and
Vercel destination before writing. Existing Production variables are updated
by their exact IDs. A legacy Secret explicitly listed as public configuration
is replaced only in Production because Vercel cannot convert it to Config in
place. Preview and Development variables are preserved. Provider response
bodies and secret values are suppressed from logs.

The copied workflow expects an existing `ci.yml` workflow named `CI`. Its
completed main-push event starts delivery only after success for the exact
current main commit; no runner waits for CI. Before enabling delivery,
configure the repository's GitHub Production environment and project-scoped
`VERCEL_TOKEN`, authorize its exact repository/main/workflow claims in the
Infisical OIDC reader, and assign only the required source access. Keep the
repository's committed-secret scanning checks enabled. Disable automatic
Vercel Git deployments only once the ordered delivery replacement is verified,
so deployments cannot race secret synchronization. Copying these files does
not provision credentials, change policy, register webhooks, or deploy anything.

Run the credential-free regression suite in the new repository:

```sh
python3 -m unittest discover -s .github/scripts -p test_production_delivery.py
```

Then run **Actions → Production delivery → Run workflow → main**. Count delivery
as verified only when the workflow succeeds and logs `Production READY` for the
expected commit. Existing Production remains live if synchronization or the
build fails. A new repository's live delivery still requires this verification;
template fixture tests do not establish a live deployment.

## Verify the source template

From this template directory, run:

```sh
python3 -m unittest discover -p 'test*delivery*.py'
```

`test_delivery_template.py` assembles an isolated new-repository fixture from
these source files, runs the copied regression suite, and exercises sync followed
by deployment with a mocked provider that enforces secret separation. It makes
no real network requests and changes no provider settings.

A READY build is not a completed release until Vercel confirms Production domain
assignment. Required integration checks, including Clerk DNS verification,
remain enforced. The workflow waits for assignment, fails on alias errors or
timeout, and rechecks the current main commit before reporting `Production
READY`. Never bypass a failed integration check to make delivery green.
