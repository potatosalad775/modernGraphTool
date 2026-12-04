# Components

## Atoms

`Button`:

- Reach for a `size` before `class`: six components once duplicated one hand-written height string
  because `toolbar` didn't exist.
- `toolbar`'s height is `--toolbar-height`, shared with `NormalizerInput`'s wrapper and `ShopLink`'s
  anchor. `ShopLink` renders only on squig.link, so a height changed in the other two drifts
  invisibly in local dev. It stays a variable, not an `@utility`, so `h-(--toolbar-height)` is a
  plain `h-` class that `tailwind-merge` resolves against a caller's override.
- `xs` and `icon-xs` carry a positioned 24px hit area, which wins hit-testing over non-positioned
  neighbours. A caller passing its own `absolute` / `fixed` replaces the atom's `relative` and loses
  the area's anchor.
- Put _why a button is disabled_ in `hint` and keep the name constant. A label that changes visibly
  with state (AutoEQ's Run shows `...`) pins its name with an explicit `aria-label`.
- `blocked` is for a moment, `disabled` for can't-here: a focused control that turns `disabled`
  drops focus to `<body>`. A native `<select>` or slider takes `aria-disabled` itself (the Hardware
  EQ rows). In specs, `click()`, `selectOptions` and `toBeEnabled()` treat `aria-disabled` as
  disabled: assert the attribute and focus, and force a press on a blocked control.

`Dialog`: a new modal uses it, not a raw bits-ui `Dialog`. `SponsorBanner` and `TutorialModal` stay
raw on purpose: one has a creative image and hand-laid link buttons, the other positions itself
beside a spotlight.

`PopoverPanel`: a scrolling list inside a panel is `min-h-0` in a flex column, so the header stays
put (`EqOptionButton`). Pass a translated `label` for every panel that holds more than a sentence.

`InfoPopover` replaced five hand-rolled `?` buttons, three with hardcoded English titles, one
pasted from another option.

`AccordionItem`'s `revealOnOpen` is opt-in so accordions inside popovers and the graph controls
don't move.

### Tooltips

- **Touch never opens one.** Nothing may live only in a tooltip; `InfoPopover` is for that.
- Focus opens one when it is `:focus-visible`, so after a key press it still opens: don't send
  initial focus to a button that is off-screen or still animating in.
- `npm run test:smoke` checks a disabled button's tooltip in Playwright's WebKit, which is close to
  Safari but not iOS.
- Raw elements with a native `title` (truncated names, the `SiteSelector` rows) keep it: native is
  right for "show the whole text".

### Raw elements

On a raw element (the inputs in `EqFilterCard`) two conflicting utilities tie on specificity, so
`!` remains the way to force one. These stay raw:

- **Checkboxes and radios.** `Input` is a text field; `Switch` covers only the toggle switch.
- Anything bits-ui owns through a `child` snippet (`Popover.Trigger`, `Combobox.Input`, …).
- **A row in a list or menu**: the brand and device rows in `PhoneSelector`, the variant rows in
  `SelectionList`, the preset rows in `EqOptionButton`. Its content is its accessible name, which
  `Button`'s `title` mode would replace, and `Button` wraps every instance in a tooltip trigger,
  1500 of them in a large phone book. A tooltip opens below its button and covers the same button
  in the next row, taking the click meant for it: measured on `SelectionList`'s add-variant button,
  which keeps a native `title` for that reason.
- **A control with its own shape**: the tab buttons in `MenuCarousel` (fixed width, dragged), the
  step dots in `TutorialModal`, the colour swatch in `GraphColorPicker`.

A raw `<button>` still needs a visible focus style and a disabled style. Lint does not ban the
element: 10 of the 11 raw buttons are one of the cases above. The eleventh, the inline link in
`EqFilterList`, fits `Button variant="link"` and shows only while uniPEQ is linked.

## Equalizer panel stays out of the boot chunk

- After touching imports around the panel, check the app chunk's size (`bundle-report.mjs`).
- `MiscPanel` cannot move out until `AppShell` stops importing `CHANGELOG_URL` from its module
  script.

## Component tests

- **bits-ui popovers render into a portal.** Query the document via `page`, not the render result's
  `container`.
- **Component specs load no Tailwind** (`layout.css` comes through `+layout.svelte`, which specs
  never mount). `truncate`, `overflow-y-auto`, `h-full` and `focus-visible:*` don't apply, so
  computed-style assertions fail and layout or paint timings say nothing: measure those against a
  built `dist/`. A component's scoped `<style>` does apply.
- **Text locators match substrings.** A one-character label like the color picker's `L` collides
  with "Pick color", and a short `Button` label (`PK`, `Stop`) with longer names: pass
  `{ exact: true }`. A `<label>` that wraps the input and a unit span (`From … Hz`) has that whole
  string as its name, so `exact` fails there: anchor a regex on the leading word.
- **`fill()` fires `input`, not `change`.** A field on `onchange` (the sweep and range Hz boxes in
  `EqAudioPlayer`, every number box in `EqFilterCard`) needs a blur afterwards to commit.
- **`rerender` is the only way to test a reaction to a changed prop**: a `.svelte.spec.ts` file is
  not a rune module (the Svelte plugin matches `*.svelte.ts`). See the Escape-reverts case in
  `equalizer/EqFilterCard.svelte.spec.ts`.
- **`locator.all()` is synchronous here**, unlike Playwright's: it reads the DOM once. To wait for a
  count, use `expect.poll`.
- **Query a `Button` or `Switch` by role and name**, never `getByTitle`. A `title` overrides the
  text content, so a title that changes with state changes the name. A `hint` is a hidden span
  inside the button, so `getByText('Label', { exact: true })` stops matching: read visible text
  with `innerText`, and assert the hint with `toHaveAccessibleDescription`. To see a tooltip,
  render `TooltipHost` beside the component.
- **Do not wait on something the handler does first.** `GraphUploader` clears `input.value` on its
  opening line, so waiting on that let in-flight uploads spill their calls into the next test. Poll
  the observable effect (spy calls, a toast) until it stops changing.

## Boot tests

- Add a store to `writeTargets()` in `layout/app-boot-harness.ts` when one starts carrying
  boot-time state.
- **The `AppShell` specs never run `hooks.client.ts`**, so they boot through `claimInitialLoad()`
  starting a fresh run on mount. The production path (data already in flight, or finished, before
  mount) is exercised only by `npm run test:smoke`: run it after touching boot order (see
  `services/AGENTS.md#initial-loadts--boot-data-load`).
