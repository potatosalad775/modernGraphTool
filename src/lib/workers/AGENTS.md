# src/lib/workers/ — AutoEQ off the main thread

## Exact match is the default fit

On headphones, turboEQ's penalty on steep bands and its fifth-octave smoothing of the target were
what kept exact match out of the treble: on six of nine curves it placed no band above 10 kHz, and
8-band error went from 1.94 to 1.26 dB with both gone. On IEMs they cost almost nothing either way.

A free level (scoring the residual after removing its mean, since the preamp absorbs a constant)
was tried in turboEQ and removed. The two shelves together can then lift the whole curve at no
cost, so the fit drifted past its boost cap (5.4 dB against 3 dB) for a 0.02 dB gain.

turboEQ's run-level `maxGain` clips the correction the fit aims at, not the result: treble-safe's
6 dB came out at 7.2 at most over the benchmark's IEMs. **Nothing may treat it as a hard limit on
the result.**

- **Exact match has no whole-EQ cap.** AutoEq's 6 dB was most of what kept exact mode behind the
  TypeScript engine. The cost at the app's default ranges (Q 0.5–2, ±12 dB, bands up to 15 kHz),
  over 178 IEMs at 8 bands: median error and boost unchanged, p90 error 2.06 → 1.88 dB, largest
  boost 13 → 22 dB. The curves past 15 dB are nearly all IEMs whose treble rolls off: a +12 high
  shelf and one or two +12 peaks, every band at or below 15 kHz, overlapping into a boost that
  peaks between 11 and 19 kHz. One took two identical +12 peaks. That was weighed and accepted.
  Don't fix it with a hidden cap: a total limit would be a visible field. Hardware EQ warns that
  it may clip (`clipRisk` in `device-peq/push-plan.ts`).
- **Treble-safe keeps AutoEq's 6 dB**, part of the caution the mode is for: boost p90 8.2 → 6.2 dB
  and max 12.4 → 7.2, for 0.02–0.04 dB of error.

`conformFilters` (`utils/eq-constraint.ts`) is for hand-edited filters and per-slot domains turboEQ
can't express (a shelf-only band, a gain grid). On an ordinary AutoEQ result it is a no-op or a
snap onto the grid; the fit's bounds are what keep it inside the ranges.

Only `limits` is wired to the UI, never `loss`: a narrow frequency window should leave the treble
unequalized, not unscored.

## Loading the package

Nothing here names a wasm URL. The package's own `new URL(..., import.meta.url)` resolves against
the worker chunk, which is what keeps the CDN build fetching the wasm from jsDelivr.

An origin the worker imports from has to be in `worker-src`: see
[scripts/AGENTS.md](../../../scripts/AGENTS.md) before adding one.

Don't move the package from `optimizeDeps.exclude` to `include` (the reason is in `vite.config.ts`)
without re-running the client project from an empty `node_modules/.vite`.

After a build, `find dist -name '*.wasm'` should print exactly two files, both under
`_app/immutable/workers/assets/`. More means a value import of the package leaked into the main
build.

## Benchmarks

`scripts/bench-autoeq/` results and method are in
[autoeq-benchmarks.mdx](../../../docs/src/content/docs/features/autoeq-benchmarks.mdx). Re-run it
after anything that could move a fit, and update that page with the numbers.

The TypeScript engine is non-monotonic in band count: with shelves off, 10 bands scored worse than
8 (1.203 vs 1.170 RMSE). Its output is not broken, only less efficient per band. An earlier
measurement suggesting otherwise ignored its internal 1 kHz target alignment. turboEQ aligns by
AutoEq's `min_mean_error` over 100 Hz–10 kHz instead, so a unit with a wiggle at 1 kHz gets a
different level from each.

## Open items

- **At five bands the TypeScript engine still fits IEMs closer** (numbers on the benchmark page).
  Multiple starts, or a greedy seed, belong in turboEQ.
- **`EqConstraintPreset` is still hand-written.** The fit no longer depends on it (`planBands`
  owns the only conversion), and it is being replaced anyway.
- **Graphic EQ gain is still intersected with AutoEq's ±20 dB.** Parametric fits take the user's
  gain as given; the graphic path was left alone.
- **mGT pre-smooths to 1/48 octave**, so turboEQ's own curve preparation partly repeats work. If
  that ever matters, ask turboEQ for an opt-in fast path; it will not become the default.
