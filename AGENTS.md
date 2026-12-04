# modernGraphTool — Development Guide

Web-based frequency response (FR) visualization tool for headphones and other audio devices: a fully
static SPA whose `dist/` folder operators copy to any web host. It succeeds CrinGraph and serves
operators who run measurement databases (e.g. on squig.link) as well as the users browsing them.

Detail for one area lives in that directory's `AGENTS.md`, which loads when you work on files
there. Human docs are the Starlight sources in [docs/src/content/docs/](docs/src/content/docs/)
(never `docs/dist/`); contributor rules are in
[contributing.mdx](docs/src/content/docs/guide-for-developers/contributing.mdx).

## Checks

`npm run lint`, `npm run check`, `npm run test` are what CI runs, and CI fails on a dirty tree
afterwards. `npm run format` fixes Prettier. `npm run i18n:check` after touching `messages/en.json`.
`npm run test:smoke` boots a built `dist/` in three engines with the CSP switched on.

- The root lint needs `docs/`'s dependencies (`cd docs && npm ci`); without them every `.js` file
  under `docs/` fails to parse.
- Lint findings get fixed, never suppressed: a function over the complexity limit gets split.
- **A rule a machine can check goes in [eslint.config.js](eslint.config.js) or a test, not in a
  guide.** Its message names the fix. When you add one, delete the sentence it replaces.

## Stack facts the code does not announce

- No `svelte.config.js`: Kit options go to `sveltekit({ ... })` in [vite.config.ts](vite.config.ts).
- `eqcaps` and `peq-link` have sibling repos (`../eqcaps`, `../uniPEQ_link`). `peq-link` is a git
  dependency pinned by semver tag, never a `file:` link, and a protocol change lands there first.
- Tailwind does not reach inside the D3 SVG; the graph reads CSS variables from
  `defaults/theme.css`.
- A page-lifetime singleton that needs an effect wraps it in `$effect.root(() => $effect(...))`,
  installs it lazily on first use and never disposes it. Precedent:
  [audio-player-service.svelte.ts](src/lib/services/audio-player-service.svelte.ts).
- A dependency an effect reads but does not use is `track(a, b)` from `#lib/utils/track.js`.

## Rules no check catches

- **Panels unmount on every panel switch**, and so does every component a panel renders. State that
  must survive belongs in a store, or in a service installed once from `AppShell.onMount`.
- **Reach for the atoms** in [src/lib/components/atoms/](src/lib/components/atoms/) before a raw
  HTML element: a raw `<button>` opts out of the focus ring, transitions, disabled styling and the
  token palette at once.
- **The CrinGraph `phone_book.json` dialect stays readable permanently.** Operators hand-author
  these files and most databases predate the current schema. A modernGraphTool-only key must
  compose with the dialect, not override it: CrinGraph reads `file` and nothing else, so a key that
  suppresses `file` makes the entry unreadable there. Precedent: `variants[]` (`_mergeVariants`).
- **Accessibility targets WCAG AAA**, with two deliberate stops at AA: the light theme's colored
  fills (4.5:1 by default, 7:1 under `prefers-contrast: more`, where every color lands at the same
  dim lightness) and pointer targets (24px, not 44px: the rows are data-dense).
- **UI strings go through Paraglide** (`m.some_key()`). A key missing from a non-`en` locale is
  fine: it falls back to English.
- **Commit messages: a subject line alone by default.** A body only when the why cannot be read
  off the diff, capped at one paragraph of two or three lines. The rest goes in the PR description.

## Config keys

`defaults/config.js` sets `window.GRAPHTOOL_CONFIG` from a plain `<script>`; read it with
`getConfigValue(path)`. It is a starting point for operators, not a reference: the exhaustive list
is [customize-page.mdx](docs/src/content/docs/guide-for-admins/customize-page.mdx) and the docs-site
config generator. When adding a key:

- Add it to the docs page (and its `ko/` twin) and the generator.
- Add it to `config.js` only if a typical deployment must set it. Otherwise extend or add a
  commented stub with a `→ docs:` pointer.
- Give it a code-side default and verify the absent case: `getConfigValue` returns `undefined` for
  a missing path. `LANGUAGE.ENABLE_I18N` reads as falsy when absent, which hides the language
  picker, so `LANGUAGE` stays uncommented.
- The code default reproduces the shipped look, so omitting the section changes nothing.
  Precedent: `VISUALIZATION.LABEL` offsets default to the shipped `44` / `43` / `39`, not `0`.
- A list-valued key replaces, never extends (`TARGET_CUSTOMIZER.FILTERS`): merging would make
  "remove a default" unexpressible. The config.js example restates the defaults beside additions.
- Operator text that can be multilingual goes through `resolveI18nValue()`.

## Design

Clean, restrained chrome with operator-customizable theming: every color is a semantic token from
[defaults/theme.css](defaults/theme.css), and the FR curves carry the informational color.

1. Data first, chrome second. The FR graph is the hero.
2. Quiet confidence: restraint in color, motion and decoration. Chrome text and dividers are
   opacity steps of `base-content` (`text-base-content/60`, `border-base-content/15`). Shadows only
   on popovers and dialogs. Motion is a 0.15s color transition, no springs, and
   `prefers-reduced-motion` is respected.
3. Instant clarity: obvious labels, states and affordances. No mystery icons.
4. Accessible by default: keyboard, focus, contrast, screen reader.
5. Desktop and mobile both feel intentional.

## Performance

Startup speed is judged against the CrinGraph forks, so a "faster" claim has to survive a
side-by-side run with [scripts/bench-startup/](scripts/bench-startup/) (each script's header says how
to run it). Compare only within one invocation: absolute numbers drift ~50 ms between sessions.
A fresh context is a first visit, which opens the welcome tour; `--returning` differs from it by
more than most changes, so say which one a number is. One phone and one target is too little FR
work to show a pipeline change: use `--scenario share`.

Measured and rejected. Do not retry without a new reason:

- Lazy-loading panels through dynamic `import()`: the initial panel becomes an extra round trip.
  A panel the page does not open on is different: the lazy Equalizer panel took 28 ms off a
  throttled startup.
- Lazy-loading the Device and Misc panels, the Frequency Tutorial strip and the toast layer too:
  13% less boot JavaScript, no change (826 against 834 ms). The curves wait for the FR files, which
  are requested only once the chunks `hooks.client.ts` needs have run. Preloading the FR files by
  hand made it worth 15 ms.
- Skipping `twMerge` for a `Button` without a `class`: its 18 ms at boot is building its class map
  on the first call; every later call costs 0.03 ms.
- `kit.output.bundleStrategy: 'single'`: one request instead of ~19, but ~160 ms slower throttled.
- `content-visibility: auto` on `PhoneSelector` rows: ~110 ms slower to paint a 1500-device panel
  (DOM creation is the cost, not layout), and it clips the rows' focus outline. List virtualization
  is the remaining lever.
- Paraglide per-locale splitting: no option fits a static, runtime-switchable SPA.
- Preloading Pretendard's subset files: they compete with the app chunk for the connection, so the
  font swaps sooner and the curves draw later.

Boot-critical pieces that look removable but are not: the initial load starting in
`hooks.client.ts` and the bare `AppShell` import in `+layout.svelte`; the `preload-boot-chunks.js`
step of `npm run build` (54 ms for the route nodes alone); the inline script in the three shells
that preloads the phone book (35 ms); and the Pretendard stylesheet loading as `rel="preload"`,
swapped in by an inline script. A plain stylesheet link there holds back every classic script after
it, `config.js` included, until jsDelivr answers.

## Security headers (CSP)

The policy lives in `scripts/csp.js` and ships switched off; `npm run test:smoke` enforces it,
Trusted Types included, against `dist/` only.

- A new third-party origin is a policy change: add it in `scripts/csp.js`, or to the "what to add"
  table of [security-headers.mdx](docs/src/content/docs/guide-for-admins/deployment/security-headers.mdx)
  when only some deployments use it.
- `worker-src` must list every origin a worker imports from. A miss reports no violation: the
  worker fails to load and AutoEQ returns nothing. Check the CDN build by hand after touching the
  worker or the policy.
- No new `eval`.

## Docs stay in sync

A change to behavior, configuration, build flow or conventions updates its docs in the same change.
One home per fact, linked from elsewhere: project-wide rules here, area detail in that directory's
`AGENTS.md`, anything an operator, user or contributor needs in `docs/src/content/docs/` (with its
`ko/` twin).

## Looking things up

- Svelte 5 and SvelteKit: the `mcp__plugin_svelte_svelte__*` tools.
- bits-ui: `https://bits-ui.com/llms.txt`, then a component's own `llms.txt`. `/llms-full.txt` is
  a 404.
- Driving the app in a browser after a visible change: `.claude/skills/verify-mgt/`.
- Issues are GitHub Issues on `potatosalad775/modernGraphTool` through `gh`. Tracker, labels and
  glossary conventions: [docs/agents/](docs/agents/), [GLOSSARY.md](GLOSSARY.md).
