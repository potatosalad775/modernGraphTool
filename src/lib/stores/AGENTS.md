# Stores

## `eq-store.svelte.ts`: one flat band array

Per-channel EQ is `EQFilter.channel` on one array, not three arrays. Every command in
`services/eq-commands.ts`, the burst coalescer, `EqFilterCard`'s `index` prop and
`GraphEqOverlay`'s d3 join key address a band by its position in that array, and a
`{channel, index}` address buys nothing. Because the field is optional, `?state=`, history snapshots
and the device-PEQ mapping stay byte-identical for an ordinary EQ (`JSON.stringify` drops
`undefined`), so old share links decode as shared bands.

## `eq-constraints-store.svelte.ts`: no bundled device list

Don't bring back a bundled or config-authored device list. One existed (a bundled
`eq-constraints.json`, an `EQ` config section, a phone-name auto-match) and was removed: it went
stale faster than it helped, and the auto-match silently clamped filters with the picker hidden.
eqcaps replaced it, so device data gets fixed there.

## Boot-time writes

When a store starts carrying boot-time state, add it to `writeTargets()` in
`components/layout/app-boot-harness.ts`, so a runaway boot-time effect fails loudly instead of
hanging.
