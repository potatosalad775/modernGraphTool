# Build scripts

## Security headers (CSP)

The policy lives in `csp.js` and ships switched off. `npm run test:smoke` boots a built `dist/` in
three engines with it switched on, Trusted Types included, against `dist/` only.

- A new third-party origin is a policy change: add it in `csp.js`, or to the "what to add" table of
  [security-headers.mdx](../docs/src/content/docs/guide-for-admins/deployment/security-headers.mdx)
  when only some deployments use it.
- `worker-src` must list every origin a worker imports from. A miss reports no violation: the
  worker fails to load and AutoEQ returns nothing. Check the CDN build by hand after touching the
  worker or the policy.

## Releasing

`npm run release -- patch` (or `minor`, `major`, `X.Y.Z`) runs lint, typecheck and tests, bumps the
version, commits it with any uncommitted changelog edits, pushes `main` and starts `publish.yml`.
That workflow runs CI on the pushed commit, then Release and Deploy CDN, so a red CI publishes
nothing: fix it, push, and run `npm run release` with no version. With no version it releases the
`package.json` version as it stands, for a bump already committed. `--dry-run` prints the steps and
changes nothing. The changelog section for the version must be
written first, in both languages.
