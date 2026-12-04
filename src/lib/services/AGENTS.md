# Services

## Undo

`mergeWith` on a command is the after-the-fact sibling of `EqEditCoalescer`, which defers the push:
use it where each tick must apply and record at once (the Y-offset buttons).

## `eq-channel-conflict.svelte.ts`

Don't replace the question with a picker that stays open for the per-ear bands.

## `link-service.svelte.ts`

- **Edits are diffed, not instrumented**: one effect compares `eqStore.filters` with the last shared
  lists, so every edit path is covered without touching it, the way auto-write's effect works.
- **`#shared` is the one owner of whether uniPEQ's channels are apart.** Don't add an `apart` flag
  beside it.

## `initial-load.ts` — boot data load

Both boot-order pieces were measured on throttled 4G:

- `hooks.client.ts` starts the load, not `AppShell.onMount`: the phone book request moved from
  ~700 ms to ~270 ms and the first curves drew ~220 ms earlier.
- `+layout.svelte`'s bare `AppShell` import: without it the 530 KB app chunk is fetched after the
  router starts, which cost ~40–50 ms to the last initial curve.

## `audio-player-service.svelte.ts`

- `#filterNodes` is the teardown bag, not the chain in order: wire with local references.
- Fixed headroom is off while a device applies the EQ, so the level jumps by up to 12 dB when a
  device takes the EQ over or hands it back (the user guide says so). With it on, the spectrum
  overlay draws lower.
- iOS ignores a generated signal's `duration: Infinity` and shows the 10 s loop's 0:10 bar,
  disabled because no seek handler is set.

## Analytics

squig.link's Tag Manager container has no trigger for `phone_removed`; harmless.

## Cross-site search and the site selector

- `PhoneSelector` gates the lazy index load on `parseCrossSiteGroups`. Don't add a
  `searchQuery.length >= 2` check beside it.
- A comma query is an AND over databases there, while the local device list unions the same terms
  (`splitQueryGroups`): one device is never both.
- **A squig.link `phone_book.json` crawl used to back cross-site search up and was removed.** It
  made one request per database (146 and climbing) for a strictly worse result than the one
  document, and ran only when both aggregator mirrors were down. Don't reintroduce it: an
  unreachable index means no cross-site results.
- The site selector reads GAA (https://github.com/potatosalad775/GAA), which unions
  GraphAggregator's index (https://github.com/HarutoHiroki/GraphAggregator) with squig.link's
  registry. The aggregator drops any database whose phone book failed its nightly crawl: right for
  search, wrong for navigation. GAA also resolves the URLs the old `squigsites.json` path built
  client-side (`urlType`, `altDomain`, lab folders).
- Unverified site rows render at full strength with a badge: half opacity failed contrast.

## Ranking

- Most deploys only want `RANKING.URL`'s link. Don't let the CSV half grow into the default path.
- The subset of `ranking-config.js` that `adaptSquigRankingConfig` reads is listed in squigRanking's
  own `AGENTS.md` under Contracts. Changing what's read here means changing it there too.
