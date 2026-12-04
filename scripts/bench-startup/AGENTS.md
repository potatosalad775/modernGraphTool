# Startup performance

Startup speed is judged against the CrinGraph forks, so a "faster" claim has to survive a
side-by-side run with these scripts (each script's header says how to run it). Compare only within
one invocation: absolute numbers drift ~50 ms between sessions. A fresh context is a first visit,
which opens the welcome tour; `--returning` differs from it by more than most changes, so say which
one a number is. One phone and one target is too little FR work to show a pipeline change: use
`--scenario share`.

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
