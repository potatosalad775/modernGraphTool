# Utils

## `search-query.ts`

`|` was the other candidate for the alternative separator. It collides with no device name, but it
is buried on mobile keyboards, so `//` stays.

## FR pipeline

- REW's smoothing was measured off its API, never decompiled: its EULA bars decompiling.
- A path that hits `smoothChannels`' dev throw is caching smoothed data as raw. Fix the cache, not
  the guard.

## Sample sets

- **`hptfs[]` is deprecated and slated for removal**, along with the `MULTI_SAMPLE` / `HPTF` config
  sections. modernGraphTool invented it and no other CrinGraph-derived tool ever wrote it, so the
  case for keeping the CrinGraph dialect readable covers it only thinly. Keep the read path working
  until it is removed.
- The envelope is computed whenever a set is present, not only while `showFill` is on. Computing it
  on toggle would mean threading the processing params through the UI.
