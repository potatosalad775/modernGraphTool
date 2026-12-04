# Utils

`config.ts`, `data-processor.ts`, `fr-parser.ts`, `fr-smoother.ts`, `fr-normalizer.ts`, `fr-lookup.ts`,
`fr-average.ts`, `listening-range.ts`, `log-scale.ts`, `metadata-parser.ts`, `sample-config.ts`,
`equalizer.ts`, `eq-channel.ts`, `eq-source.ts`, `eq-filter-parse.ts`, `eq-apo.ts`, `eq-file.ts`, `eq-constraint.ts`, `eq-domain-hint.ts`, `url-state.ts`, `base62.ts`, `html-sanitizer.ts`,
`search-query.ts`, `csv.ts`, `url-template.ts`, `preference-bound.ts`, `channel-choice.ts`, `scroll-anchor.ts` (see
`components/AGENTS.md`).

## `light-theme.ts` — the PNG export's palette

The screenshot always exports in light mode. `.dark` is on `<html>` and custom properties inherit, so
nothing under it can be asked for its light value, and toggling the class for a moment would start
transitions and wake the theme observers. `resolveLightTheme` instead reads the `:root` rules'
`--color-*` declarations from `document.styleSheets` (`theme.css` is a same-origin relative link on
the static and the CDN build; an unreadable sheet is skipped), resolves `var()` among them, and
`ScreenshotButton` sets the result inline on its off-screen container. Unlayered rules beat Tailwind's
`@layer theme` `--x: var(--x)` stubs. `FALLBACK_LIGHT_THEME` (the shipped light palette) fills any
token the sheet lacks and is the whole answer if nothing is readable. The background stays white;
a light `--color-graph-bg` that is not transparent is painted over it.

## `motion.svelte.ts` — reduced motion for JS-driven motion

The `prefers-reduced-motion` CSS rule can't reach a Svelte transition (it runs through
`element.animate()`) or a d3 tween. `flyOrFade` / `slideOrFade` are drop-in transition functions that
swap the spatial movement for a ≤120 ms opacity fade; `motionDuration(ms)` is 0 under the setting
(the d3 engine). All read `prefersReducedMotion` from `svelte/motion` at call time, so a changed OS
setting applies from the next transition, and it is plain `false` in the node test project. Only
spatial motion goes: plain opacity `fade` and colour transitions stay (the `motion` guide warns
against zeroing everything). Use `flyOrFade`/`slideOrFade` instead of `fly`/`slide` in new code.

`crossFade(change)` wraps the theme toggle in a view transition. The change runs a frame later,
inside the transition's callback, so a caller (or a spec) must not read the result on the next
line. Theme changes that come from the OS or another tab go straight through the store, unfaded.

## `curve-name.ts`

The only composers of identifier + suffix, so don't join the two by hand. Pick by purpose:
`curveAddress` is identity (`shareKey`: share links, `state=` keys, the baseline restore) and
`curveName` is what a person reads (graph labels, the selection list, the EQ pickers, download and
EQ export file names, the page title). They differ only for a variant `_uniqueSuffixes` labelled
(see Sample sets below): "Foam 2" against "Foam (deep insertion)". `curveVariant` resolves the
item's variant from `meta.files` at read time, so nothing on the curve item copies the label.

## `preference-bound.ts`

`alignDFToBoundCenter` aligns the preference band by its **center** (DF + (U+D)/2), not by the
DF's own value. Don't revert it to `normalize(df)`: the DF sits outside the band in the bass, so
DF anchoring at a low alignment frequency pushed the band ~6 dB off every device aligned there.
At a midrange anchor the two agree to a fraction of a dB, which is why the default look is unchanged.

`resolvePreferenceBoundEntries` turns `PREFERENCE_BOUND` into the selectable list. The legacy
`BASE_DF_TARGET_FILE` string must keep resolving to one entry when `BOUND_LIST` is absent — shipped
configs predate the list. It resolves an i18n `name` itself rather than importing `config.ts`, so
it stays a plain node-testable module.

## `search-query.ts`

`search-query.ts` is just `splitQueryGroups` — the query parser shared by the local device list and
cross-site search, so both read `A,B` as the same two groups. What "and" means then differs per
surface; see the cross-site search note in `services/AGENTS.md`.

Each group is a list of `//`-separated alternatives (other spellings of one device). The separator
is a _double_ slash on purpose: 67 names in the aggregate index contain a single `/` (`16/Cosmos`,
`HD650/HD6XX`) and none contain `//`, so don't "simplify" it to `/` or to `|` (collision-free too,
but buried on mobile keyboards).

A word starting with `-` is an exclusion for its whole group (`QueryGroup.exclude`), matched as a
**whole word** by `matchesQueryGroup`, which both surfaces call. Only a _leading_ `-` counts: 9 of
~14.5k index names have a word starting with `-` (`Nozzle -6dB Bass`), while `!`, the other
candidate, appears in 4 names and nobody expects it. Don't make it a substring match: with
whole words, a one-character `-p` is safe to apply while typing, which is why exclusions skip
`MIN_QUERY_LENGTH`. A group with only exclusions is dropped, not applied to everything: locally
the groups union, so `hd 600, -pro` would otherwise list almost the whole book.

## `csv.ts` / `url-template.ts`

`csv.ts` is an RFC 4180 parser, ported from squigRanking's so both read the same published sheets
identically. Quoted fields matter here rather than being pedantry — a ranking sheet's `Pros` / `Cons`
cells routinely hold one item per line inside one quoted field, so `split(',')` mangles real
operator data on the first row it meets.

`url-template.ts` is `buildRankingUrl`. `{slug}` is derived from brand and model **unless the caller
passes one** — a device matched to a ranking sheet passes the sheet's own anchor, because that is
what the ranking page built its card id from. See the ranking note in `services/AGENTS.md`.

## `eq-channel.ts` / `eq-apo.ts`

`eq-channel.ts` owns the per-channel rule in one place: a band's `channel` is `'L' | 'R' | undefined`
and **absent means shared**, so `effectiveFilters(filters, ch)` (shared ∪ that ear's) is what every
consumer feeds to the filter math, the biquad chain or `calculatePreamp`. Don't re-derive that union
inline. `countBandsPerOutput` is its `maxBands` counterpart — a shared band costs a slot on both ears
— and every function degenerates to the whole list when nothing is per-channel, which is why the
feature changed nothing for existing EQs. See `stores/AGENTS.md` for why the store stays one flat array.

`eq-apo.ts` is the Equalizer APO parametric text parser and serializer, extracted out of
`EqFilterList.svelte` where it sat untested. Two contracts worth keeping:

- **No `Channel:` line is emitted unless a band is pinned.** An ordinary EQ exports exactly what it
  did before per-channel EQ existed, so operator presets and other tools are unaffected.
- The parser is permissive by design: unknown `Channel:` layouts fall back to shared, unrepresentable
  filter types (APO's fixed-Q `LP`, `LS 6dB`, …) are skipped rather than imported as peaks, and
  `Preamp:` is ignored because ours is derived from the filter set. The gainless types (`LPQ`,
  `HPQ`, `BP`, `NO`, `AP`) are read and written without a `Gain` field, as APO writes them.

## `eq-file.ts`

What an EQ file import or export decides, pure so a node spec reaches it: the export file-name label
(`eqFileLabel`), the parametric and Graphic EQ exports (`parametricExport`, `graphicEqExport`, with the
band pickers `graphicEqBands` / `omittedPerEarCount`), and what an imported file amounts to
(`importOutcome`). `EqFilterList` keeps the effects: the reader, toasts, download and store writes.

- **`parametricExport`'s band filter has no `enabled` check, on purpose.** A disabled band is exported
  and written `OFF`, so the file matches the EQ on screen and round-trips. It is not `isPlayableBand`;
  folding it in drops every parked band from the file.
- The Graphic EQ export takes playable, shared bands only — `isPlayableBand(f) && f.channel == null`
  (a `GraphicEQ:` line has no ON/OFF and no channel syntax). A band not filled in yet is left out:
  the curve maths skips it, but without the check a list of only such bands exported a flat curve.
  `omitted` counts the playable per-ear bands it leaves out, not the disabled or incomplete ones.
- `importOutcome` is `none` when no filter parsed, even if lines were skipped.

## `eq-source.ts`

What "the EQ source" means: the device's channels, or one run of its sample set
(`eqStore.sourceSample`). **Every reader goes through `eqSourceChannels` / `eqSourceRun`** — the EQ
curve, AutoEQ's inputs, the overlay's fallback, `EqChannelSelect`, the graph's ghost and the hover
readout. Reading `frStore.get(source).channels` directly silently EQs the average again. A pick is
stale when the source's `dispSuffix` no longer matches the variant it recorded; stale reads as the
average rather than being reset, so no variant-changing path has to remember it.

## `eq-constraint.ts` / `eq-domain-hint.ts`

`eq-constraint.ts` translates between the band list and an eqcaps `Profile`; the engine itself
(`assign`, `validateList`, `resolveSlot`, `project`, `fit`) is `@potatosalad775/eqcaps-core`'s.

- **Types convert at this boundary only:** the app writes `LSQ`/`HSQ`, eqcaps `LSC`/`HSC`; every
  other eqcaps v1 type is spelled the same, and an `x-` type has no app row. A gainless band's gain
  is 0 (`usesGain` in `equalizer.ts`), and `projectFilter` keeps it 0 whatever the slot's gain
  domain says.
- **Every check runs per output** (`effectiveFilters`' rule): a profile describes one ear's slots,
  so shared + L and shared + R are assigned and validated separately; a shared band takes the slot
  it gets on the left.
- **Edits project, bulk changes conform.** `projectFilter` moves one band onto its slot's domains
  (type first, then freq/Q/gain, each resolved against the fields already settled so conditional
  domains apply). `conformFilters` trims to the cap and projects every band — or, for a graphic
  profile, lays one row per band and takes the nearest source gain within an octave.
  **Neither ever adds bands.** Picking a hardware profile once padded the list to its band count
  with flat bands at one-third-octave nominals, which made a free parametric device look like a
  graphic EQ with fixed frequencies. The push already fills empty slots flat from the device's own
  preset (`device-peq/AGENTS.md`), so don't reintroduce padding on the list.
- Bands without a slot from `assign` (inactive, incomplete, disabled) are placed by position, which
  is exact for every uniform profile.

`eq-domain-hint.ts` formats a domain for a tooltip, and `limitsSummaryOf` a profile's one-line
summary (shared by the Device PEQ panel and the band list's constraint row). eqcaps' own
`describeDomain` is English-only, so this one keeps the words in Paraglide.

## `fr-parser.ts` / `fr-smoother.ts` / `fr-normalizer.ts` — the FR pipeline

Every curve is resampled onto one 1/48oct grid (20 Hz–20 kHz, 479 points), then smoothed on it.

- **Input is sorted by frequency.** `parseFRData` sorts before `_resampleToStandard`, whose cursors
  depend on it. An unsorted array gives wrong output silently.
- **Resampling averages dense data.** A grid point whose half-open 1/48oct cell holds two or more raw
  points takes their power mean; otherwise it is linearly interpolated, exactly as the original
  `findIndex` pass did (the spec keeps that pass as the reference for sparse input). Plain
  interpolation at the grid frequencies used to skip most samples of an REW export.
- **The smoother is REW's, not an approximation of it.** Four forward/backward first-order
  recursions over power (Alvarez–Mazorra), σ = 0.375 × the octave fraction, steady-state starts at
  both ends. `fr-smoother.spec.ts` checks it against REW's own output in
  `__fixtures__/rew-smoothing.json` to 0.002 dB; regenerate that with
  `scripts/rew-smoothing-fixture.mjs` (needs REW 5.40 beta's API). Don't swap in a true Gaussian —
  REW's kernel has heavier tails, and a notch reads up to 2.4 dB apart at 1/3oct. Don't zero-start
  the recursions either: the ends drop by up to 13 dB.
- **`Var` and `Psy` are REW's too, and a different filter.** Not the recursion above with a varying
  σ: a bilinear (Tustin) first-order section, τ = 0.139472 × the local octave fraction, run six times
  forward and only then six times backward. The fraction eases between anchors in log width
  (`B₀·(B₁/B₀)^(t(2−t))`). `Psy` averages power^1.5 — the cubic mean. All of it was measured off
  REW's API (its EULA bars decompiling) and matches to 0.0002 dB on every curve in `defaults/data`;
  the same fixture covers both. Keep the pass order — alternating passes only differ at the top edge,
  which is exactly where they would stop matching. Var's 1/48 has τ < 0.5, a negative pole: an
  extreme spike can drive a point below zero power, hence the floor at the input's minimum.
- **1/48 is not floored to 1/24.** On a 48ppo grid REW smooths no narrower than two points, so its
  1/48 equals its 1/24 there. Unfloored is closer to REW's 1/48 on the dense source data, so the
  fixture has no 1/48 entry.
- **The smoother needs evenly log-spaced input** and reads the spacing off the endpoints. Every
  caller passes the parser's grid; anything else gives the wrong width silently. The output keeps
  the input's frequencies.
- **Smoothing always starts from raw data.** It is not idempotent: every pass blurs further.
  `smoothChannels` tags its output `metadata.smoothing`; a channel tagged with the requested value
  passes through untouched (stored channels, the live EQ curve built on them), and one tagged with
  another value throws in dev and passes through with a warning in production. A path that hits that
  throw is caching smoothed data as raw — fix the cache, not the guard. `smooth()` (bare arrays, for
  preference bounds) has no tag and no guard.

`_shiftChannel` copies with `map` rather than `structuredClone`; it must still never mutate its input.

## `fr-average.ts` — average all visible

Backs the toolbar's Average button (`DataProvider.averageVisiblePhones`). `isAveragable` is the
eligibility rule — visible phones and inserted phones only — and `averageChannels` is the math.

- **A channel is averaged only over the items currently displaying it.** A device shown as AVG does
  not contribute to L/R. Channels are averaged independently and each over its own contributor
  count, and one with fewer than two contributors is dropped rather than passed through.
- **Feed it raw channels, process afterwards.** Smoothing averages power, so averaging raw and
  averaging the drawn curves differ wherever the curves have sharp features in different places
  (`fr-average.spec.ts` pins both that and normalization still commuting). The raw order is the one
  `reSmoothAll` repeats, so the average never jumps between the two, and it gives the result a real
  `_rawData`, so it is rebuilt with everything else instead of stranded at the smoothing that was
  active when it was made.
- **`yOffset` is deliberately ignored.** It is a frequency-independent constant, so it survives the
  mean as a constant and normalization strips it straight back off — it cannot change the result's
  shape.
- Index-wise averaging is safe because `FRParser.parseFRData` puts every curve on the same 1/48oct
  grid; the length clamp in `meanOf` is only there so a truncated curve can't produce NaN.

## `trusted-types.ts`

The app's Trusted Types policy (`mgt`): `trustedHtml` for the three `{@html}` sites, and
`trustedScriptUrl` for a script's `src` and the `Worker` constructor (same origin, `https:` or
`blob:` only; `http:` too when the page itself is http, or the policy would break an http-only
deployment in every browser that has Trusted Types, CSP or not). `createHTML` does not sanitize: its callers pass operator config or the output of
`sanitizeHtml`, and the policy only marks that hand-over. Both return the string unchanged where the
browser has no Trusted Types. See the Security Headers section of the root guide.

## `html-sanitizer.ts`

The allowlist sanitizer for operator-authored strings — currently the `description` field in
`phone_book.json`, which `PhoneSelector` renders through `{@html}`. It exports:

- `sanitizeHtml` — inline tags only, unknown tags unwrapped, `<script>`/`<style>`/`<iframe>` dropped
  with their content, output always balanced
- `stripHtml` — the same input flattened to text, for `title` attributes
- `sanitizeUrl` — http / https / mailto / tel / relative only, after entity and control-character
  decoding. `metadata-parser` uses it for a phone's `links[]`, `reviewLink` and `shopLink`, with
  `entities: false`: those are JSON values, and decoding entities eats `&tab=` / `&lt=` out of a
  query string. Only a URL lifted from HTML (an `href` in `sanitizeHtml`) is decoded: once, and as
  a browser reads an attribute, so `&lt=` (no `;`, then `=`) stays a query parameter there too.

Hand-rolled rather than DOMPurify-backed: it has to give identical results in the `server` (node, no
DOM) test project and the browser, and this is a static site operators self-host.

## URL state

`url-state.ts` holds the **pure** share-URL encoding/decoding (`smartSplit`, `parseShareParam`,
`parseStateParam`, `encodeShareNames`, `hasNonDefaultState`, `buildQueryString`); `URLProvider`
(`services/url-provider.ts`, since it reads the stores) keeps only what touches `window`,
`document`, `goto` and the stores, and delegates the rest.

- Share names go through `encodeURIComponent`, **not** `encodeURI` — the latter leaves `&`, `+` and
  `#` untouched, and over a thousand device names contain one of them. Reading is unaffected either
  way, since `URLSearchParams` decodes both forms identically.
- **`state=` is untrusted input.** `parseStateParam` runs the decoded object through `sanitizeState`:
  each part is checked on its own and an invalid one is dropped, never the whole state. Numbers must
  be finite, EQ bands go through `parseFilter` (`eq-filter-parse.ts`, shared with the bookmark store)
  and are capped at `MAX_BANDS`, and records keyed by device name skip `__proto__`. Lookups by
  device name use `Object.hasOwn`, not `in` — a device called `constructor` exists. `initial-load`
  also wraps `applyStateFromURL` in a try/catch so a state that still slips through can't stop boot.
  Don't change what the encoder writes to suit this; the checks only narrow what is read.
- **A reload the app causes goes through `urlProvider.keepAcrossReload()` first** (the locale
  switch in `MiscPanel`: Paraglide's `setLocale` reloads). It leaves the query, EQ included, and the
  EQ master switch in `sessionStorage`, and the next `init()` reads them once in place of
  `window.location.search`. The address bar alone loses the EQ, and loses everything with
  `URL.AUTO_UPDATE_URL` off. It is not written back to the bar, so that setting keeps its meaning.
  `restoresSession` tells `initial-load` that an empty selection is the session's own, so it loads
  no `INITIAL_PHONES` and still applies the state. The switch stays out of `state=`: a share link
  always switches its EQ on. Only what the share query can say is kept: an uploaded curve, the
  open panel and the display settings still reset.
- `url-provider.ts` updates the URL with a **shallow** `goto(path, { shallow: true, replace: true })`
  (SvelteKit 3's replacement for `replaceState`) — never a full `goto()`, which would run a
  navigation. The path already carries the deployment base, so it is not passed through `resolve()`.

## Sample sets

A **sample set** is a variant measured more than once — repeat runs, seating positions, one
measurement per ear pad. `samples` and `hptfs` in `phone_book.json` used to be two separate concepts
for this, with parallel state, fetch, process and render paths; they are now one.

- **Schema:** `variants[]` with a per-variant `samples` (a number, or
  `{ count | files, labels, display, description }`). `metadata-parser` emits the same
  `PhoneFileVariant[]` from either form, so **nothing downstream branches on which form was
  authored**.
- **`variants[]` composes with the terse form, it does not replace it** (`_mergeVariants`). Matching
  is by `fileName`, against legacy entries only and each at most once: an entry naming a
  legacy-declared file replaces that variant **in place**, anything else appends. Explicit entries
  never replace each other — two sample sets with the same first file share a `fileName`. Two invariants ride on this — position 0 is the phone's default curve
  (`fr-parser` loads `files[0]` when no suffix is requested, `searchFRInfoWithFullName` reports
  `files[0].suffix` as `dispSuffix`), and `_parseLegacyVariants`' name-derived fallback must stay
  suppressed when `variants[]` is present or every such phone grows a phantom variant.
  It replaced a precedence rule that silently dropped `file`, which cost operators CrinGraph
  compatibility: `variants[]` is mGT's own key, so a phone declared only there is invisible to
  CrinGraph. `hptfs[]` — which `variants[]` supersedes — has always been additive with `file[]`, so
  precedence also made the advertised `hptfs[]` → `variants[]` conversion silently reorder selectors.
- **A phone with `variants[]` still needs a phone-level `file`.** squig.link's search
  (`squigsites.js`) reads `phone.file` out of every listed site's book with no guard: a phone
  without one throws there, which drops it and every phone after it in that book. The parser warns
  for any object phone without one (`_warnMissingFile`), and the phone_book.json Editor exports the
  mirror (`fileMirror` in `docs/src/utils/phoneBookConverter.ts`): the first variant, then each
  variant with its own `file`, each filename once. The merge makes it a no-op here.
- **A `variants[]` that names every legacy entry sets the order itself** (`_mergeVariants` returns
  it as written); the in-place rule above is for a partial listing, which has no order for the
  entries it leaves out. Position 0 can then differ from `file[0]`, which is what squig.link and
  CrinGraph open, so `_warnSplitDefault` says so. Every entry the editor mirrors is named in
  `variants[]`, and the first is the first variant, so its exports never split.
- **Suffixes are unique per phone** (`_uniqueSuffixes`, after the merge). The suffix addresses a
  variant — `fr-parser` loads by it and `SelectionList` keys its picker rows on it — so a repeat
  (`file[]` with no `suffix`/`prefix` leaves every entry at `""`) crashed the picker. Later repeats
  get a counter; the first keeps its suffix, so `files[0]` and existing share links are unchanged.
  The counter is the address, not necessarily what the UI shows: a repeat whose note
  (`variantNote`: `description ?? sampleDescription`) tells it apart keeps the authored suffix as
  `label` and reads as `Foam (deep insertion)` (`curveName`). It gets one only if no two variants
  of the phone then read alike, by picker row (suffix over note, notes compared in parentheses) or
  by name, the first holder's suffix-plus-set-caption included; a repeat with no note,
  or the same note as another `Foam`, still shows its counter. Everything that addresses a variant
  (`fr-parser`, picker keys, `dispSuffix`, `shareKey`, bookmarks, analytics) stays on `suffix`.
- **The CrinGraph dialect stays readable permanently** — `file` / `suffix` / `prefix` arrays and the
  phone-level `samples: N`. Operators hand-author `phone_book.json`, and most existing databases
  predate `variants[]`; those files have to keep loading untouched. Cross-site search is _not_ the
  reason: the GraphAggregator index carries its own schema, and the squig.link phone-book crawl that
  used to back it up (since removed) only lifted brand and device names out of a foreign book, never
  its file or sample keys.
- **`hptfs[]` is deprecated and slated for removal**, along with the `MULTI_SAMPLE` / `HPTF` config
  sections. It was modernGraphTool's own invention — no other CrinGraph-derived tool ever wrote it —
  so the argument above covers it far more thinly than it covers the rest of the dialect. Keep the
  read path working until it is removed; do not add new features to it. The docs' phone_book.json
  Editor converts a file in one import/export round-trip.
- **Model:** `FRDataObject.samples[]` (each run carrying an optional `label`), `dispSamples` keyed
  `sample{n}_{ch}` (zero-based — legacy `?state=` URLs already use this shape), plus `showAvg` /
  `showFill` / `envelope` / `sampleDescription`. `showAvg` absent means **drawn**; an item with no
  set is just the averaged-channels layer.
- **`sample-key.ts` is the one builder and parser of `sample{n}_{ch}`** (`sampleKey`,
  `parseSampleKey`). The zero-based shape is fixed by legacy `?state=` URLs, so don't spell the
  template or the regex out elsewhere.
- **`display` is a set, not an enum:** `avg` · `curves` · `fill` compose. `['avg','fill']` is an
  averaged line with a variance band, which neither old schema could express.
- **Processing anchor-normalizes** (`anchorAndNormalizeSamples`): every run shares one pooled offset,
  so run-to-run spread survives the user's normalization choice. The old multi-sample path normalized
  each run independently and flattened that spread at the anchor frequency. The pooled offset is the
  same one `normalizeChannels` computes for the main channels, so runs and average stay on a common
  reference.
- **The envelope is always computed** when a set is present, not only when `showFill` is on — the
  user can toggle the fill at any time and recomputing on toggle would mean threading the processing
  params through the UI.
- **Config:** `SAMPLES` (`DEFAULT_COUNT` / `DEFAULT_DISPLAY` / `FILL_OPACITY`), resolved in
  `sample-config.ts`, which also maps the deprecated `MULTI_SAMPLE` / `HPTF` sections onto the new
  tokens.
- **Share URLs:** `sampleDisplay` carries `{ keys, fill, avg }`. `normalizeSampleDisplay` in
  `url-state.ts` folds in the two legacy shapes (a flat `L{n}`/`R{n}` array, and the separate
  `hptfDisplay` key). Only the current shape is written.
