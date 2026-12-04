# Device PEQ

Users see it as **Hardware EQ**; the code, message keys and the docs slug `features/device-peq` keep
the old name, so translations and inbound links survive. Don't rename them to match.

A protocol bug or a missing device is fixed in `../eqcaps` (GitHub `potatosalad775/eqcaps`), in a
handler or a data file, not here. `peq-link` (`../uniPEQ_link`) is a git dependency pinned by
semver tag, never a `file:` link, and a protocol change lands there first.

`eqcaps-core` is in the boot bundle, because the constraint store needs it at boot. Keep it the
only eqcaps package there.

## Invariants

- **Hardware EQ holds one connection at a time**, a local device or uniPEQ's, and the services
  enforce it. Nothing downstream arbitrates between a local device and a linked one: don't
  reintroduce a precedence rule.
- **No silent rewrite anywhere on the write path.** The eqcaps `plan` and its review replaced
  `normalizeFiltersForDevice`, which moved out-of-range frequencies to 100 Hz and turned shelves
  into flat peaks behind a `console.warn`.
- **Device EQ is what the device plays.** It replaced a Preset dropdown that only retargeted
  Read/Write, beside an on/off switch that also, invisibly, switched to that preset: you could write
  a preset the device wasn't playing and hear nothing.
- **"Is this still the same device" compares against `devicePeqStore.opened`, not `connection`**,
  which is the device viewed as one of its EQs. `reopen` and `onLost` belong to `opened`. For a
  one-EQ device the two are the same object.
- **Picking an EQ reads nothing.** uniPEQ reads the EQ and asks about unwritten changes because its
  list is the device's document; here the list is the user's EQ for a headphone, and connecting
  never reads either. Don't port that dialog.
- **EarFun Tune Pro and Topping network devices were dropped** with the old bridge (no eqcaps
  profile; Topping was never registered).

## Testing

Codec correctness is eqcaps' job: its specs decode recorded device captures. Don't port byte-level
handler tests here.
