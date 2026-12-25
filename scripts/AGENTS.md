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

`npm run release -- <patch|minor|major|X.Y.Z>` checks, bumps, pushes `main` and publishes once CI
passes ([release.js](release.js); `--dry-run` previews). Write the changelog section first, in both
languages. A red CI publishes nothing: fix it, push, and run `npm run release` with no version.
