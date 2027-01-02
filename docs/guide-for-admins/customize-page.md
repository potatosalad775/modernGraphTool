---
title: Customizing the Page
editUrl: true
head: []
template: doc
sidebar:
  order: 3
  hidden: false
  attrs: {}
pagefind: true
draft: false
---

import { Tabs, TabItem } from '@astrojs/starlight/components';

You can change the initial display content, design theme, etc., of the modernGraphTool page to suit your needs.

You will primarily personalize the page by editing `index.html`, `theme.css`, and `config.js` — in that order, from simplest to most involved.

:::note[File Locations]

- **Pre-built release users**: These files are in the root of your extracted release folder.
- **Source builders**: Default configuration and data files are in the `defaults/` folder. The HTML entry point is `src/app.html`. After building (`npm run build`), everything is output to `dist/`.
  :::

## Changing Page Metadata (`index.html`)

The `index.html` file defines the basic HTML structure and metadata for modernGraphTool — the page title, description, preview image, favicon, and other `<head>` fields picked up by browsers and social media scrapers.

:::note[File Location]

- **Pre-built release**: Edit `index.html` directly in your release folder.
- **Source builders**: Edit `src/app.html` (SvelteKit template). After building, the output `dist/index.html` is generated from this template.
  :::

:::caution[Caution]
The HTML file follows HTML syntax. You must check for syntax errors after modification.
:::

### `TITLE`

```html
<title>modernGraphTool</title>
<meta name="title" content="modernGraphTool" />
<meta property="og:title" content="modernGraphTool" />
```

Sets the page title.

### `DESCRIPTION`

```html
<meta
	name="description"
	content="View and compare frequency response graphs for earphones/headphones."
/>
<meta
	property="og:description"
	content="View and compare frequency response graphs for earphones/headphones."
/>
```

Sets the page description.

### `KEYWORDS`

Sets the page keywords (used for search engine optimization).

```html
<meta
	name="keywords"
	content="earphone,headphone,IEM,frequency response,graph,comparison,measurement,FR"
/>
```

### `URL` / `LINK`

Sets the page URL and link.

```html
<meta property="og:url" content="/?" /> <link rel="canonical" href="/?" />
```

### `IMAGE`

Sets the page preview image.

```html
<meta property="og:image" content="/preview.png" />
```

:::tip[Tip]
Images used in modernGraphTool can be located in any path, but it is recommended to place them in the `assets/images` folder.
:::

### `FAVICON`

Sets the page favicon (tab icon).

```html
<link rel="icon" type="image/png" sizes="32x32" href="/favicon.png" />
```

:::tip[Tip]
Images used in modernGraphTool can be located in any path, but it is recommended to place them in the `assets/images` folder.
:::

## Customizing Page Styles (`theme.css`)

The `theme.css` file contains CSS custom properties (variables) that drive modernGraphTool's visual theme — both the D3.js frequency response graph and the surrounding UI chrome. All variables switch automatically between light and dark mode.

:::tip[Generate a theme visually]
The docs site ships a live **[Theme Generator](/theme-generator)** that lets you pick colors, preview the graph and UI in both light and dark mode, and download a ready-to-drop `theme.css` file. Use it if you don't want to hand-edit the CSS variables below.
:::

:::tip[Tip]
The `theme.css` file should be co-located with `index.html` at the root of your deployment.
:::

### Graph Variables

These drive the SVG rendering where Tailwind classes cannot be used:

```css
:root {
	--color-graph-bg: transparent; /* Graph background */
	--color-graph-watermark-opacity: 0.08; /* Watermark opacity */
	--color-graph-grid-major: rgba(0, 0, 0, 0.15); /* Major grid lines */
	--color-graph-grid-minor: rgba(0, 0, 0, 0.06); /* Minor grid lines */
	--color-graph-axis-label: rgba(0, 0, 0, 0.7); /* Axis labels (Hz, dB) */
	--color-graph-grid-text: rgba(0, 0, 0, 0.58); /* Grid value labels */
	--color-graph-baseline: rgba(0, 0, 0, 0.25); /* Baseline indicator */
	--color-graph-compare: rgba(0, 0, 0, 0.55); /* History & Compare A/B ghost trace */
	--color-graph-label: var(--color-base-content); /* Legend and readout names */
	--color-graph-label-muted: color-mix(in oklab, var(--color-base-content) 80%, transparent); /* Their captions and key lines */
}

.dark {
	--color-graph-grid-major: rgba(255, 255, 255, 0.15);
	--color-graph-grid-minor: rgba(255, 255, 255, 0.06);
	--color-graph-axis-label: rgba(255, 255, 255, 0.72);
	--color-graph-grid-text: rgba(255, 255, 255, 0.6);
	--color-graph-baseline: rgba(255, 255, 255, 0.25);
	--color-graph-compare: rgba(255, 255, 255, 0.55);
}
```

The text of the legend and the pointer readout takes `--color-graph-label` and `--color-graph-label-muted`, never the curve colour, so a pale curve still has a readable name. They follow `--color-base-content` in every mode, which is why they have no `.dark` value; set one in `.dark` to give the dark theme its own. A `theme.css` without them falls back to the same values.

A legend pill is tinted in its curve's colour over `--color-base-100`. How much of the colour it takes is set by `--color-graph-pill-tint` for the fill (`10%`, and `18%` in `.dark`) and `--color-graph-pill-border` for the border (`62%`, and `55%` in `.dark`). They are not in `theme.css`; add them there to change the amounts.

The [uniPEQ Link](../features/unipeq-link.mdx) QR code has two more. They have no `.dark` value on purpose: the code stays dark on light in both modes, since not every camera app reads an inverted one. A `theme.css` without them falls back to the base content and background colors.

```css
:root {
	--color-qr-dark: oklch(20% 0.042 265.755); /* QR code modules */
	--color-qr-light: oklch(100% 0 0); /* QR code background */
}
```

The veil behind dialogs, the mobile menu and the guided tour has its own token. It carries its own alpha, so set the opacity in the value itself. A `theme.css` without it falls back to 40% black.

```css
:root {
	--color-scrim: oklch(0% 0 0 / 40%); /* Overlay behind dialogs, menu and tour */
}

.dark {
	--color-scrim: oklch(0% 0 0 / 40%);
}
```

The rank stars in the device list have their own colour as well, because `--color-warning` is too light to read as text on a light surface. Keep it at 4.5:1 or more against the base surfaces. A `theme.css` without it falls back to the shipped amber.

```css
:root {
	--color-rating: oklch(53% 0.11 75); /* Rank stars in the device list */
}

.dark {
	--color-rating: oklch(82% 0.165 84.429);
}
```

### Base UI Variables

The UI chrome — backgrounds, text, buttons, accents — is driven by a DaisyUI-style base palette. Every variable has a light (`:root`) and dark (`.dark`) value:

```css
:root {
	--color-base-100: oklch(98% 0.003 247.858); /* Background */
	--color-base-200: oklch(96% 0.007 247.896); /* Elevated surface */
	--color-base-300: oklch(92% 0.013 255.508); /* Highest surface */
	--color-base-content: oklch(17% 0.042 265.755); /* Default text */
	--color-primary: oklch(52% 0.111 163.225); /* Primary accent */
	--color-primary-content: oklch(98% 0.015 166.113);
	--color-secondary: oklch(53% 0.098 221.723);
	--color-secondary-content: oklch(98% 0.012 200.873);
	--color-accent: oklch(44% 0.017 285.786);
	--color-accent-content: oklch(98% 0 0);
	--color-neutral: oklch(44% 0.043 257.281);
	--color-neutral-content: oklch(98% 0.003 247.858);
	--color-info: oklch(53% 0.115 237.323);
	--color-info-content: oklch(98% 0.01 236.62);
	--color-success: oklch(52.5% 0.143 130.85);
	--color-success-content: oklch(98% 0.02 120.757);
	--color-warning: oklch(80% 0.16 86.047);
	--color-warning-content: oklch(24% 0.05 80);
	--color-error: oklch(56% 0.2 16.439);
	--color-error-content: oklch(98% 0.008 12.422);
}
```

Each `--color-*` role has a matching `--color-*-content` variable that sets the foreground (text/icon) color rendered on top of it, so contrast is preserved automatically when you change the base.

The shipped defaults keep every role against its `-content` at 4.5:1 or better (WCAG AA), bright enough to stay colorful, and `base-content` at 80% opacity at 7:1 or better on the base surfaces. If you change a color, check the pair again. `warning` is the one role whose light-mode value is too light to read as text on a light surface; it carries a dark `-content` instead. A `@media (prefers-contrast: more)` block at the end of the shipped `theme.css` pushes `base-content` to pure black or white, strengthens the graph lines and darkens the light theme's roles to 7:1 (WCAG AAA) for visitors who ask their OS for more contrast; keep it if you want that behavior, and put your own darker values there if you change the roles. A theme exported from the [Theme Generator](/theme-generator) has that block filled in from the colors you picked, and the generator marks a role that falls below 4.5:1.

:::note[Color format]
Values use the [OKLCH color space](https://developer.mozilla.org/en-US/docs/Web/CSS/color_value/oklch). You can still supply `rgb()`, `hsl()`, or hex values if you prefer, but OKLCH gives more predictable perceptual lightness across the palette.
:::

## Changing Basic Settings (`config.js`)

:::tip[Prefer a visual editor?]
The docs site ships a live **[Config Editor](/config-generator)** that lets you build and export a valid `config.js` without hand-editing. It covers every field described below — this reference page is still useful when you want to understand what each field does or tweak an existing file by hand.
:::

The `config.js` file contains various settings related to the operation of modernGraphTool. You can open this file with a text editor and modify the necessary parts.

:::note[Not every option is in the file you downloaded]
The shipped `config.js` is deliberately short. It sets **live values only for the options most deployments change** — everything else is a commented-out stub with a one-line description and a pointer to the section on this page.

An option that is absent or commented out falls back to a built-in default; it does not break. So to switch a feature on, uncomment its stub and fill in what you need — you never have to add a whole section from scratch. This page documents every field either way, including ones not present in the file at all.
:::

:::caution[Caution]
The `config.js` file follows JavaScript syntax. Strings must be enclosed in quotes (`"` or `'`), and a comma (`,`) must be appended to the end of each setting item (except for the last item). You must check for syntax errors after modification.
:::

### `INITIAL_PHONES`

```javascript
// Brand : Sennheiser
// Model : IE200
// Suffix : (Foam Tip)
INITIAL_PHONES: ["Sennheiser IE200 (Foam Tip)"],

// You can add multiple phones to the list.
INITIAL_PHONES: ["Sennheiser IE200", "Sony IER-Z1R"],
```

Specifies the names of the Phone (measurement data) to be displayed by default when the page loads, in array format.

- You must use the brand + device name defined in `phone_book.json`.
  - The device name to be displayed can include a suffix. If no suffix is specified, the first file will be displayed by default.
- You can choose to display multiple Phones (measurement data).

### `INITIAL_TARGETS`

```javascript
INITIAL_TARGETS: ["Harman IE 2019v2 Target"],

// You can add multiple targets to the list.
INITIAL_TARGETS: ["Harman IE 2019v2 Target", "KEMAR DF Target"],
```

Specifies the names of the Target (target curve) to be displayed by default when the page loads, in array format.

- Use the file names (excluding extension) in the `data/target` folder.

### `INITIAL_PANEL`

```javascript
INITIAL_PANEL: "graph",
```

Specifies the panel to be displayed by default when the page loads.

- You can choose from `phone`, `graph`, `equalizer`, or `misc`.

### `NORMALIZATION`

```javascript
NORMALIZATION: {
  TYPE: "Hz",
  HZ_VALUE: 500,
},
```

Specifies the default settings for graph normalization.

#### `TYPE`

Sets the normalization method.

- You can choose between `Hz (based on a specific frequency)` or `Avg (based on the average of 300~3000Hz)`.

#### `HZ_VALUE`

If `TYPE` is set to 'Hz', the entered number will be used as the default frequency.

### `VISUALIZATION`

```javascript
VISUALIZATION: {
  ASPECT_RATIO: "16:9",
  DEFAULT_Y_SCALE: 60,
  LABEL: {
    LOCATION: "BOTTOM_LEFT",
    POSITION: {
      LEFT: "0", RIGHT: "45", UP: "21", DOWN: "0",
    },
    TEXT_SIZE: "11px",
    TEXT_WEIGHT: "650",
    MAX_ROWS: 10,
    BACKGROUND_OPACITY: 0.8,
    ENLARGE_ON_PHONE: false,
  },
  BASELINE_LABEL: {
    LOCATION: "TOP_LEFT",
    POSITION: {
      LEFT: "0", RIGHT: "0", UP: "0", DOWN: "0",
    },
    TEXT_SIZE: "15px",
    TEXT_WEIGHT: "500",
  },
  RIG_DESCRIPTION: "Measured with IEC 60318-4 (711)",
},
```

Specifies settings related to graph visualization.

#### `ASPECT_RATIO`

Sets the aspect ratio of the frequency response graph.

- `"16:9"` — Standard widescreen (800×450 viewBox).
- `"CrinGraph"` — Matches CrinGraph's proportions (800×346 viewBox).

#### `DEFAULT_Y_SCALE`

Sets the default display range for the Y-axis (dB).

- You can choose from 30, 40, 50, 60, or 80.

#### `LABEL`

Sets the position, size, weight and row limit of the legend drawn on the graph: one pill per Phone/Target, with its name and, under it, a word that names each of its lines (`Left`, `Right`, a sample run's label) followed by a sample of that line. A sample set whose curves are drawn for more than one channel is listed run by run instead: each run's label, then `Left`, `Right` or `AVG` with a sample for each channel it is drawn for. Up to three runs take a line each; with more, two or more share a line where the pill is wide enough, and each takes a line of its own where it is not. When a device and its EQ curve are shown together, the legend lists the lines with EQ first, then the lines before EQ, then the runs by label. If these lines span several channels, each sample names its channel, for example `With EQ · Left`, `Before EQ · Right` and `Sample 1 · Left`. A shared channel follows the device name. Optional — the defaults below produce the layout modernGraphTool ships with, so set this only to move or resize the legend.

- `LOCATION` : Legend corner — default `BOTTOM_LEFT`
  - Choose from `BOTTOM_LEFT`, `BOTTOM_RIGHT`, `TOP_LEFT`, `TOP_RIGHT`. In a right-hand corner the pills line up on their right edges; the text inside each one still reads from the left.
- `POSITION` : Fine-tune the legend position — by default the legend sits 45 units in from the side of its corner and 21 from its top or bottom
  - Applied as `x + RIGHT - LEFT` and `y + DOWN - UP`, from whichever corner `LOCATION` anchors to. All four always apply — they are not specific to the chosen corner.
  - A key you leave out keeps the default inset toward the inside of the plot (45 for `LEFT` or `RIGHT`, 21 for `UP` or `DOWN`) and 0 away from it. A key you set, `"0"` included, is used as written.
- `TEXT_SIZE` : Legend text size (in px) — default `"11px"`. The lines under a name are drawn a little smaller: 10 for 11. The legend keeps this size at every graph width (see `ENLARGE_ON_PHONE`). The pointer readout uses the same size, or `12px` when this is not set, and on a graph rendered under 600px wide its text is kept at least 9 screen pixels tall.
- `TEXT_WEIGHT` : Name weight (a number from 100 to 900) — default `"650"`. It applies to the name of the device or target. A variant's `suffix` after it, such as `Foam Tip`, is always drawn at regular weight (400), as are the caption and the lines under the name. The one exception is the label of a run in a sample set listed run by run: it is drawn at 600, or at this weight when this is lighter.
- `MAX_ROWS` : The most lines the legend shows, at every graph width — default `10`. Every line of a pill counts: its name, a caption that moved under the name, and each line of samples. A pill is shown whole or left out; past the limit, a `+N more` pill ends the list. The first pill is always shown, even when it alone has more lines than the limit. With `ENLARGE_ON_PHONE`, fewer lines are shown on a narrow graph when the pills would otherwise stand taller than the plot.
- `BACKGROUND_OPACITY` : How solid the background of a pill is, from `0` (clear) to `1` (solid) — default `0.8`. Lower it to let a curve that runs behind the legend show through, such as the bass roll-off of an open-back headphone under a bottom-left legend. Only the background fades: the outline, the names and the samples stay solid. A value outside 0 to 1 is ignored. The pointer readout keeps its solid background.
- `ENLARGE_ON_PHONE` : Whether the legend's text is drawn larger on a graph rendered under 600px wide, so that it is at least 9 screen pixels tall — default `false`. By default the legend takes the same share of the graph on a phone as on a desktop, as in other graph tools, so a screenshot looks the same from either; its text is then small on a phone (about 5 pixels on a 360px-wide graph) until the visitor zooms in or turns the phone. Set it to `true` to keep the legend readable on a phone at the cost of a larger legend over the curves. The pointer readout is always enlarged.

#### `BASELINE_LABEL`

Sets the position, size, weight, etc., of the baseline label displayed on the graph when a baseline (compensation) target is active. Also optional.

- Same options as `LABEL` above except `MAX_ROWS`, `BACKGROUND_OPACITY` and `ENLARGE_ON_PHONE`, with defaults `LOCATION: "TOP_LEFT"`, `POSITION: { RIGHT: "44", DOWN: "24", LEFT: "0", UP: "0" }`, `TEXT_SIZE: "14px"`, `TEXT_WEIGHT: "500"`.

#### `RIG_DESCRIPTION`

Enter the description of the measurement equipment to be displayed in the upper right corner of the graph.

### `INTERFACE`

```javascript
INTERFACE: {
  PREFERRED_DARK_MODE_THEME: "light",
  PANEL_POSITION: "left",
  ALLOW_REMOVING_PHONE_FROM_SELECTOR: true,
  SWITCH_PHONE_PANEL_ON_BRAND_CLICK: true,
  SHOW_BRAND_SUFFIX_IN_DEVICE_NAME: false,
  SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD: false,
  TARGET: {
    ALLOW_MULTIPLE_LINE_PER_TYPE: true,
    OMIT_TARGET_SUFFIX: true,
    COLLAPSE_TARGET_LIST_ON_INITIAL: { DESKTOP: false, MOBILE: true },
  },
  HIDE_DEV_DONATE_BUTTON: false,
},
```

Specifies settings related to the user interface.

#### `PREFERRED_DARK_MODE_THEME`

Specifies the dark mode setting.

- Choose from `light`, `dark`, `system`.

#### `PANEL_POSITION`

Sets which side the menu + panel column appears on in the desktop UI. The mobile UI is unaffected.

- Choose `left` (default — controls on the left, graph on the right; matches the legacy CrinGraph layout) or `right` (graph on the left, controls on the right).

#### `ALLOW_REMOVING_PHONE_FROM_SELECTOR`

Sets whether to remove an already added item from the graph when reselected in the Phone (measurement data) selector.

- Choose `true` or `false`.

#### `SWITCH_PHONE_PANEL_ON_BRAND_CLICK`

Sets whether to automatically switch to the phone list when a brand button is clicked in the mobile UI.

- Choose `true` or `false`.

#### `SHOW_BRAND_SUFFIX_IN_DEVICE_NAME`

Sets whether a [brand's `suffix`](./manage-data.mdx#brand-object-keys) from `phone_book.json` is also shown in device names: the device list, the graph legend, download file names and so on.

- Choose `true` or `false` (default `false` — shown only in the brand list, as in CrinGraph).
- Either way, visitors can search by the suffix, and existing share links keep working.

#### `SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD`

Sets whether the [Frequency Tutorial](../features/frequency-tutorial.mdx) strip is shown under the graph on a visitor's first load. Visitors toggle it with the **Freq. Guide** button in the graph toolbar, and their choice is remembered over this default.

- Choose `true` or `false` (default `false` — hidden, to keep the space for the graph and panels).

#### `TARGET`

Specifies settings related to the Target selector.

##### `ALLOW_MULTIPLE_LINE_PER_TYPE`

Sets whether to display the Target list in multiple lines per type. This also wraps the list in a collapsible section.

- Choose `true` or `false`.

##### `OMIT_TARGET_SUFFIX`

Sets whether to omit the 'Target' suffix for each target item.

- Choose `true` or `false`.

##### `COLLAPSE_TARGET_LIST_ON_INITIAL`

Sets whether the target list starts collapsed. Only applies when `ALLOW_MULTIPLE_LINE_PER_TYPE` is `true`, since that is what makes the list collapsible.

- Choose `true` or `false` to use the same setting on every device, or `{ DESKTOP: …, MOBILE: … }` to set the desktop and mobile layouts separately (the mobile layout is used below 1000px wide). A layout left out of the object starts expanded.
- When the key is omitted, the list starts expanded.
- The setting is read once when the page opens. Once a visitor expands or collapses the list themselves, their choice is kept for the rest of the visit.

#### `HIDE_DEV_DONATE_BUTTON`

Sets whether to hide the 'Donate' button.

- Choose `true` or `false`.

### `URL`

```javascript
URL: {
  AUTO_UPDATE_URL: true,
  COMPRESS_URL: true,
},
```

- `AUTO_UPDATE_URL`: Sets whether to automatically update the URL according to the selected device and target.
  - Choose `true` or `false`.
- `COMPRESS_URL`: Sets whether to compress the URL.
  - When activated, the URL is compressed using the base62 algorithm.
  - Choose `true` or `false`.

### `RANKING`

Controls the rank indicator on an expanded row in the device selector. It has **two independent halves**, and most deploys only ever want the first:

1. **Link the rank somewhere.** `URL` alone turns the `reviewScore` already in your `phone_book.json` into a link — to a spreadsheet, a review site, a [squigRanking](https://github.com/potatosalad775/squigRanking) page, anything. No sheet is fetched and nothing about the score changes.
2. **Read the ranks from a published CSV.** `CONFIG_URL` or `SOURCE` makes a spreadsheet the source of truth for ranks, so editing the sheet updates the tool without touching `phone_book.json`. Opt-in, and only this half talks to the network.

```javascript
// The whole feature is optional — omitting RANKING keeps today's behavior:
// the phone_book.json score renders as plain text with no link.

// 1. Link only. Works with any ranking page, spreadsheet or blog:
RANKING: {
  URL: "https://docs.google.com/spreadsheets/.../pubhtml",  // no placeholders → used verbatim
},

// 2. A squigRanking page on the same deploy, with ranks read from its sheet:
RANKING: {
  URL: "/ranking/?type={type}#{slug}",
  TYPE: "earphone",
  CONFIG_URL: "/ranking/ranking-config.js",
},

// 3. A plain published CSV, with no squigRanking page involved:
RANKING: {
  URL: "https://reviews.example.com/#{slug}",
  SOURCE: {
    CSV_URL: "https://docs.google.com/spreadsheets/d/e/.../pub?output=csv",
    RANK_COLUMN: "Rank",
    SCALE: [
      { value: "S", color: "#6c63ff" },
      { value: "A", color: "#00bfff" },
      { value: "B", color: "#8bc34a" },
    ],
  },
},
```

| Option       | What it does                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `URL`        | Link template for the rank indicator. Empty or unset leaves the rank display-only.                                                    |
| `TYPE`       | Which squigRanking `types` key this deploy measures (`earphone`, `headphone`, …). Picks the sheet, and fills `{type}`. Default `earphone`. |
| `CONFIG_URL` | A squigRanking `ranking-config.js`. Read for the sheet URL, the rank column and its grade scale.                                        |
| `SOURCE`     | A published CSV declared inline instead. Ignored when `CONFIG_URL` resolves.                                                           |
| `DISPLAY`    | `auto` (default), `badge`, `stars` or `text`. See below.                                                                               |
| `MATCH`      | `strict` (default) or `loose`. See below.                                                                                              |
| `CACHE_TTL`  | Seconds a fetched sheet is reused before it is read again. Default `900` (15 minutes).                                                 |

#### Linking

`URL` is a template. The following placeholders are substituted per row and URL-encoded (except `{slug}`, which keeps `-` readable):

| Placeholder  | Expands to                                                                                     |
| ------------ | ---------------------------------------------------------------------------------------------- |
| `{brand}`    | The device's brand                                                                             |
| `{model}`    | The device's model                                                                             |
| `{slug}`     | `{brand}-{model}` lowercased, whitespace → `-` (matches squigRanking's `deepLink` slug format) |
| `{fullName}` | `{brand} {model}` joined                                                                       |
| `{type}`     | The `TYPE` value                                                                               |

If the template contains **no** placeholders (e.g. a Google Sheet URL), it is used verbatim — no slug or query string is appended.

:::note[`{type}` is a setting, not a detection]
`phone_book.json` records no device type, so `{type}` is simply whatever you put in `TYPE`. A headphone deploy needs `TYPE: "headphone"` — without it, `{type}` resolves to `earphone` and, if you also set `CONFIG_URL`, a multi-type ranking config will refuse to pick a sheet at all rather than show the wrong one.
:::

#### Reading ranks from a sheet

Set **either** `CONFIG_URL` or `SOURCE`:

- **`CONFIG_URL`** points at a squigRanking deploy's `ranking-config.js`. It is loaded as a plain `<script>`, exactly as the ranking page loads it, and read for the sheet URL, the rank column, its `scale` and the card anchor format. Your grades stay defined in one place, and recoloring or renaming one on the ranking page updates the device list too. Only the keys listed above are read — anything else in that config is ignored, including a `configVersion` newer than this tool knows about.
- **`SOURCE`** describes a CSV directly, for deploys with no ranking page. `CSV_URL` is required; `RANK_COLUMN`, `BRAND_COLUMN` and `MODEL_COLUMN` default to `Rank`, `Brand` and `Model`, and `SCALE` is an ordered list of `{ value, color, textColor, label, score }` steps. `ROW_FILTER: { FIELD, VALUES }` keeps only matching rows, for one sheet shared between an earphone and a headphone deploy.

A few behaviors worth knowing:

- **A device with no matching row keeps its `phone_book.json` score.** Turning this on can only add ranks, never remove ones that already showed. A blank rank cell counts as no row.
- **A sheet that fails to load changes nothing** — the list renders from `phone_book.json` as if the feature were off, and the reason is logged to the browser console for you (a 404, or a CSV served without CORS headers, are the usual causes).
- **The sheet is re-read, not snapshotted.** After `CACHE_TTL` seconds, the next time a visitor opens the device list the sheet is fetched again, so an edited grade appears without a redeploy. Note that Google Sheets caches its own published CSV for a few minutes on top of this.
- **The link points at the row's own card.** When a row matched, `{slug}` is built from the sheet's spelling of the device rather than the phone book's, so the deep link lands on the right card even where the two files spell a device differently.

#### `DISPLAY`

| Value    | Renders                                                                                                                     |
| -------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `auto`   | A colored badge when the scale describes the value, the 0–5 star row for a bare number, plain text otherwise. **Default.** |
| `badge`  | Always a badge. Values outside the scale get the neutral theme colors.                                                      |
| `stars`  | Always the star row, using the scale's `score` for the step. Falls back to text for values with no number behind them.       |
| `text`   | Always plain text.                                                                                                          |

Badge text color is picked automatically for contrast against the scale's `color` unless the scale sets `textColor` explicitly.

:::caution[A numeric scale changes the look]
With `auto`, a deploy that previously showed `reviewScore: 4` as ★★★★☆ will show a **badge** once a scale defines `4` as a step, because the scale is a more specific statement about the value than "it is a number". Set `DISPLAY: "stars"` to keep the stars.
:::

#### `MATCH`

Sheet rows are matched to devices by brand and model, since neither file carries an id for the other.

- **`strict`** (default) accepts an exact match, before and after case, spacing and punctuation are normalized — so `True-Ear` / `Projekt.Wen` still matches `TrueEar` / `Projekt Wen`.
- **`loose`** additionally accepts partial names, which matches more devices and also mismatches more of them: `Blessing 2` will match a `Blessing 2 Dusk` row and silently show its grade.

Strict is the default deliberately — a device showing no rank is a visible gap you can fix in the sheet, while a device showing *someone else's* rank looks entirely normal.

:::note[Migrating from `RANKING_URL`]
`RANKING_URL` still works and is read as a fallback for `RANKING.URL`, so no existing deploy breaks. New deploys should use `RANKING.URL`; only the new object supports reading ranks from a sheet.
:::

### `CDN_MODE`

```javascript
CDN_MODE: {
  MAJOR_VERSION: 2,
  // BASE: "https://cdn.jsdelivr.net/gh/potatosalad775/modernGraphTool@cdn",
  // BASE_PATH: "/headphones",
  // VERSIONS_URL: "https://raw.githubusercontent.com/potatosalad775/modernGraphTool/cdn/versions.json",
  // VERSION: "2.3.4",
  // BOOT_INTEGRITY: "sha384-…",
},
```

Configures CDN deployment settings. **Only used when deploying with `cdn-index.html`** — leave this section commented out for standard `dist/` deployments.

- `MAJOR_VERSION`: Pins the app to a specific major version (e.g., `2` means auto-update within v2.x.x).
- `BASE`: Custom CDN base URL. Only change this if you're hosting the CDN assets yourself (advanced use).
- `BASE_PATH`: Deployment subpath (e.g. `"/headphones"`), with no trailing slash. **Required for any deployment not at the (sub)domain root.** For a site at `example.com/headphones/` or `username.squig.link/headphones/`, set `BASE_PATH: "/headphones"`. Only leave this unset if your site is served at the root of its (sub)domain — e.g. `example.com/` or `username.squig.link/`. Without it, share-link deep routes will 404 even though the home page loads fine. For the full explanation of why this is effectively always required, see the [CDN deployment guide](./deployment/cdn.mdx#why-base_path-is-almost-always-required).
- `VERSION`: Pins one exact release, e.g. `"2.3.4"`. The site stops updating itself and the loader no longer asks for `versions.json`. Wins over `MAJOR_VERSION`. See [Pinning a release](./deployment/cdn.mdx#pinning-a-release).
- `BOOT_INTEGRITY`: The `sha384-…` hash of that release's `boot.json`; needs `VERSION`. The loader refuses to start from a `boot.json` that does not match. The value for each release is published in `pins.json`.
- `VERSIONS_URL`: Full URL to `versions.json`. By default, the loader derives a `raw.githubusercontent.com` URL from `BASE` and fetches `versions.json` directly from GitHub — **not** through jsDelivr. This is intentional: jsDelivr's edge cache can pin stale `versions.json` responses for hours, which delays new releases from reaching users. `versions.json` is the one file where that matters, so the loader sidesteps it. Only override `VERSIONS_URL` if you host your own fork of the `cdn` branch or serve from a non-GitHub origin.

:::note[Standard Deployment]
If you are using the [Pre-built Release](./deployment/prebuilt.mdx) method (uploading the full `dist/` folder), you do not need this section. It is only relevant for [CDN deployments](./deployment/cdn.mdx) using `cdn-index.html`.
:::

### `LANGUAGE`

```javascript
LANGUAGE: {
  LANGUAGE_LIST: [
    ["en", "English"], ["ko", "한국어"]
  ],
  ENABLE_I18N: true,
  ENABLE_SYSTEM_LANG_DETECTION: true,
},
```

- `LANGUAGE_LIST`: Sets the list of available languages. Leave it out to offer every language modernGraphTool has.
  - Add each language in the format `["language_code", "language_name"]`.
- `ENABLE_I18N`: Sets whether to enable multilingual support.
  - If disabled, the language selection UI is removed, and only English is displayed.
  - Choose `true` or `false`.
- `ENABLE_SYSTEM_LANG_DETECTION`: Sets whether to detect the user's system language automatically.
  - If disabled, a first visit starts in English, or in the first listed language if English is not listed.
  - Choose `true` or `false`.

### `PATH`

```javascript
PATH: {
  PHONE_MEASUREMENT: "./data/phones",
  TARGET_MEASUREMENT: "./data/target",
  PHONE_BOOK: "./data/phone_book.json",
},
```

- `PHONE_MEASUREMENT`: Sets the folder path where Phone (measurement data) files are stored.
- `TARGET_MEASUREMENT`: Sets the folder path where Target (target curve) files are stored.
- `PHONE_BOOK`: Sets the file path for `phone_book.json`, which records Phone (measurement data) information.

:::caution[Caution]
It is recommended **not to modify** the data file paths unless absolutely necessary. Modifying the path of the `phone_book.json` file, in particular, may cause compatibility issues with services like squig.link.
:::

### `WATERMARK`

```javascript
WATERMARK: [
  {
    TYPE: "TEXT",
    CONTENT: "© 2025 modernGraphTool", LOCATION: "BOTTOM_RIGHT",
    SIZE: "15px", FONT_FAMILY: "sans-serif", FONT_WEIGHT: "600", COLOR: "#000000", OPACITY: "0.4",
  },
  // You can even put multiple TEXT or IMAGE in Array.
  // Randomly picked content will be rendered on every load.
  {
    TYPE: "IMAGE",
    SIZE: "50px", LOCATION: "TOP_LEFT", POSITION: {UP: "20", DOWN: "0", LEFT: "0", RIGHT: "10"}, OPACITY: "0.2",
    CONTENT: [
      "./assets/images/icon_1.png", "./assets/images/icon_2.png", "./assets/images/icon_3.png",
    ]
  }
],
```

Sets the watermark to be displayed on the graph.

- Multiple watermarks can be displayed simultaneously. Each watermark is distinguished by a `{}` object.
- modernGraphTool supports two types of watermarks: `TEXT` and `IMAGE`.
  - Specify the watermark type with the `TYPE` field within the object.

:::tip[Tip]
Images used in modernGraphTool can be located in any path, but it is recommended to place them in the `assets/images` folder.
:::

<Tabs>
	<TabItem label="TEXT">
		- `TYPE` : Specifies the watermark type. - Set to `TEXT`. - `CONTENT` : Sets the text to be
		displayed in the watermark. - Multiple strings can be entered in array format (enclosed in
		`[]`). - If 2 or more strings are specified, a randomly selected string will be displayed on
		initial load. - `LOCATION` : Sets the watermark position. - Choose from `TOP_LEFT`, `TOP_RIGHT`,
		`BOTTOM_LEFT`, `BOTTOM_RIGHT`. - `SIZE` : Sets the watermark size (in px). - `FONT_FAMILY` :
		Sets the watermark font. - `FONT_WEIGHT` : Sets the watermark font weight (a multiple of 100
		from 100 to 900). - `COLOR` : Sets the watermark color (HEX code). - `OPACITY` : Sets the
		watermark opacity (0 to 1).
	</TabItem>
	<TabItem label="IMAGE">
		- `TYPE` : Specifies the watermark type. - Set to `IMAGE`. - `CONTENT` : Sets the image file
		path to be displayed in the watermark. - Multiple image file paths can be entered in array
		format (enclosed in `[]`). - If 2 or more image paths are specified, a randomly selected image
		will be displayed on initial load. - `LOCATION` : Sets the watermark position. - Choose from
		`TOP_LEFT`, `TOP_RIGHT`, `BOTTOM_LEFT`, `BOTTOM_RIGHT`. - `SIZE` : Sets the watermark size (in
		px). - `POSITION` : Fine-tunes the watermark position. - Set the top, bottom, left, and right
		positions of the watermark with the `UP`, `DOWN`, `LEFT`, `RIGHT` fields (in px). - `OPACITY` :
		Sets the watermark opacity (0 to 1).
	</TabItem>
</Tabs>

### `TARGET_MANIFEST`

```javascript
TARGET_MANIFEST: [
  { type:"Harman",      files:["Harman IE 2019v2","Harman IE 2017v2"] },
  { type:"Neutral",     files:["KEMAR DF (KB006x)","ISO 11904-2 DF","IEF Neutral 2023"] },
  { type:"Reviewer",    files:["Banbeucmas","HBB","Precogvision","Super 22 Adjusted"] },
  { type:"Preference",  files:["AutoEQ","Rtings","Sonarworks"] },
  { type:"Δ",           files:["Universal ∆"] }
],
```

Defines how targets displayed in the Target selector are grouped and sorted.

- The `type` field defines the name of the target group.
- The `files` field specifies the file names of the targets belonging to that group in array format.

:::tip[Multilingual Support]
`TARGET_MANIFEST` supports multilingual configuration. See the [Multilingual Support](#multilingual-support-configjs) section below for details.
:::

### `SAMPLES`

```javascript
SAMPLES: {
  DEFAULT_COUNT: 1,
  DEFAULT_DISPLAY: ["avg"],
  FILL_OPACITY: 0.3,
  FILL_RANGE: "minmax",
},
```

Site-wide defaults for **sample sets** — variants measured more than once (repeat
runs, seating positions, one measurement per ear pad). See
[Sample Sets](./manage-data.mdx#sample-sets) for the `phone_book.json` side.

- `DEFAULT_COUNT`: How many runs a variant has when it declares no `samples` of its
  own. Leave at `1` unless every device in your database is measured the same number
  of times — then set it once here instead of on every entry.
- `DEFAULT_DISPLAY`: How a sample set is drawn when it declares no `display`. Any
  combination of:
  - `"avg"` — the averaged curve across every run.
  - `"curves"` — each run as its own toggleable curve.
  - `"fill"` — a shaded band showing how far the runs vary.
    `["avg", "fill"]` gives an averaged line with a variance band around it.
- `FILL_OPACITY`: Opacity of the fill band (0 to 1).
- `FILL_RANGE`: How much of a set the fill band covers at each frequency. A set can
  override it with [`fillRange`](./manage-data.mdx#sample-sets) in `phone_book.json`.
  - `"minmax"` (default) — from the lowest run to the highest.
  - `"percentile"` — from the 5th to the 95th percentile, so one odd run widens the band
    less. It suits sets of about 10 runs or more; with 3 it looks nearly the same as
    `"minmax"`. A run's own curve can sit slightly outside the band.

:::note[Deprecated: `MULTI_SAMPLE` and `HPTF`]
`SAMPLES` replaces both, and the old sections **will be removed in a future release**.
They are still read as a fallback today, so an existing `config.js` keeps working
unchanged — but set `SAMPLES` and delete them when you next touch the file. The
[Config Editor](/config-generator) does the translation for you: import your current
`config.js` and export it again. The same goes for the `hptfs[]` key in
`phone_book.json` — see [Managing Data](./manage-data.mdx#deprecated-hptfs).

- `MULTI_SAMPLE.DEFAULT_DISPLAY: "average"` → `DEFAULT_DISPLAY: ["avg"]`
- `MULTI_SAMPLE.DEFAULT_DISPLAY: "all"` → `DEFAULT_DISPLAY: ["avg", "curves"]`
- `HPTF.FILL_OPACITY` → `SAMPLES.FILL_OPACITY`

`HPTF.DEFAULT_DISPLAY` has no `SAMPLES` equivalent. It applies only to the legacy
`hptfs[]` entries in `phone_book.json` and does not set a site-wide default for
sample sets — convert those entries to `variants[]` with their own `display` instead.
:::

### `TRACE_STYLING`

```javascript
TRACE_STYLING: {
  PHONE_TRACE_THICKNESS: 2,
  TARGET_TRACE_THICKNESS: 1,
  CURVE_COLOR_PALETTE: [
    "#0072B2", "#E69F00", "#009E73", "#CC79A7",
    "#56B4E9", "#D55E00", "#F0E442",
  ],
  CURVE_COLOR_PALETTE_RANDOMIZE: false,
  TARGET_TRACE_DASH: [{ name: "KEMAR DF (KB006x)", dash: "10 10" }],
  TARGET_TRACE_COLOR: [{ name: "KEMAR DF (KB006x)", color: "#7a8ea8" }],
},
```

Sets the thickness, dash style, color palette, etc., of graph lines. You can also specify different line styles and colors for specific targets.

- `PHONE_TRACE_THICKNESS` : Sets the thickness of Phone (measurement data) graph lines (in px).
- `TARGET_TRACE_THICKNESS` : Sets the thickness of Target (target curve) graph lines (in px).
- `CURVE_COLOR_PALETTE` : Curated palette consumed in order when assigning a color to a newly added curve.
  - Accepts any CSS color string (`#hex`, `oklch(...)`, `hsl(...)`, `rgb(...)`).
  - Once exhausted (or every preset is too close to a color the user already manually picked), modernGraphTool falls back to OKLCH-based generation that picks the next color farthest in perceptual distance from every color already on the graph.
  - Leave empty or omit to use the built-in [Okabe-Ito](https://jfly.uni-koeln.de/color/) default (7 colorblind-safe colors; its black is left out, since it disappears on a dark theme).
  - The color picker's **Random** button picks a palette entry that differs from the curve's current color and from every other visible curve. Once none is left, or with no palette configured, it generates a color whose lightness stays readable against the graph background (`--color-graph-bg`, or `--color-base-100` when that is transparent). Your palette entries are always used as written.
- `CURVE_COLOR_PALETTE_RANDOMIZE` : When `true`, `CURVE_COLOR_PALETTE` is shuffled once per page load so each session starts from a different color.
  - The shuffled order stays stable within the session, so add / undo / redo remain consistent.
  - Has no effect when `CURVE_COLOR_PALETTE` is empty or omitted.
  - Defaults to `false`.
- `TARGET_TRACE_DASH` : Sets the line style for a specific target.
  - The `name` field specifies the target's name.
  - The `dash` field sets the target's line style.
    - Accepts values according to the 'stroke-dasharray' attribute. For a detailed explanation, refer to the [MDN documentation](https://developer.mozilla.org/en-US/docs/Web/SVG/Reference/Attribute/stroke-dasharray).
    - Setting to `0 1` will not display the line.
    - Setting to `1 0` will display the line as solid.
    - Setting to `null`, or leaving the target out of the list, gives it an automatic [line style](../guide-for-users/appearance-and-language.mdx#per-curve-color).
- `TARGET_TRACE_COLOR` : Sets the color a specific target starts with.
  - The `name` field specifies the target's name, written as in `TARGET_TRACE_DASH`.
  - The `color` field accepts an opaque color: `#rgb` or `#rrggbb`, `oklch(L C H)` with plain numbers, `rgb(...)`, `hsl(...)` or a CSS color name. A value with transparency, or one that is not a color, is ignored and the target gets its default color.
  - A target without an entry gets a default color. The first target on the graph is a neutral gray, and each further one takes a different muted shade (blue-gray, ochre, green-gray and so on), so several targets can be told apart. These shades are far less saturated than `CURVE_COLOR_PALETTE`, so a target does not look like a measurement, and they never use up a palette entry.
  - A visitor can still change a target's color in the color picker.

### `TOPBAR`

```javascript
TOPBAR: {
  TITLE: {
    //TYPE: "TEXT", CONTENT: "modernGraphTool",
    //TYPE: "IMAGE", CONTENT: "./assets/images/sample.jpg",
    //ALT: "modernGraphTool",
    TYPE: "HTML", CONTENT: "<span>modernGraphTool</span>",
  },
  LINK_LIST: [
    { TITLE: "Home", URL: "/" },
    { TITLE: "Docs", URL: "https://example.com/docs" },
  ],
},
```

Sets the title and link list for the page's top bar.

- `TITLE` : Sets the title for the page's top bar.
  - `TYPE` : Specifies the title type.
    - Set to `TEXT` to display a text-formatted title.
    - Set to `IMAGE` to display an image-formatted title.
    - Set to `HTML` to display an HTML-formatted title.
  - `CONTENT` : Sets the title content.
    - If `TYPE` is `TEXT`, sets a text-formatted title.
    - If `TYPE` is `IMAGE`, sets an image file path.
    - If `TYPE` is `HTML`, sets an HTML-formatted title. Don't use heading tags (`<h1>`–`<h6>`) in it: the page already has its own headings, and the title sits inside the home link.
  - `ALT` : Optional. The site's name as plain text, for screen readers and the page's hidden main heading.
    - An image has no text of its own and an HTML title is markup, so set it when `TYPE` is `IMAGE` or `HTML`. A `TEXT` title already is the name, and `ALT` only backs up an empty one.
    - With an `IMAGE` title, it becomes the image's text alternative; the home link is announced as the site name followed by "Home". Without it, the link is announced as "Home" alone.
    - It accepts the same multilingual form as `LINK_LIST` (`{ default: "…", i18n: { ko: "…" } }`).
    - Leave it out and nothing changes.
- `LINK_LIST` : Sets the link list for the page's top bar.
  - The `TITLE` field specifies the link's title.
  - The `URL` field specifies the link's URL.
  - You must include `http(s)://` for external URLs.
  - Links that don't fit in the top bar move into a **More** menu, starting from the end of the list, so put the most important links first.

:::tip[Multilingual Support]
`LINK_LIST` and `TITLE.ALT` support multilingual configuration. See the [Multilingual Support](#multilingual-support-configjs) section below for details.
:::

### `PREFERENCE_BOUND`

```javascript
PREFERENCE_BOUND: {
  ENABLE_BOUND_ON_INITIAL_LOAD: false,
  BOUND_LIST: [
    { target: "KEMAR DF (KB006x)" },
    { name: "5128", target: "5128 DF", upper: "Bounds U 5128.txt", lower: "Bounds D 5128.txt" },
  ],
  COLOR_FILL: "rgba(180,180,180,0.2)",
  COLOR_BORDER: "rgba(120,120,120,0.5)",
},
```

Configures the preference bound overlay that draws a shaded upper/lower preference range on the graph. Visitors pick a bound from a row at the bottom of the target list — one at a time, or none.

- `ENABLE_BOUND_ON_INITIAL_LOAD`: Selects the first `BOUND_LIST` entry on page load.
  - Choose `true` or `false`.
- `BOUND_LIST`: The selectable bounds. An empty list disables the feature. Each entry takes:
  - `target` (required): The base DF target, as named in your target folder. ` Target` is appended when missing.
  - `name` (optional): The chip label; defaults to the target name. Must be unique. Accepts `{ default, i18n }`.
  - `upper` / `lower` (optional): Bound files relative to `data/`; default `Bounds U.txt` / `Bounds D.txt`.
- `BASE_DF_TARGET_FILE` (legacy): Used only when `BOUND_LIST` is absent, as a single entry with the default bound files.
- `COLOR_FILL`: Fill color of the shaded area (CSS color value).
- `COLOR_BORDER`: Border color of the shaded area (CSS color value).

:::note[Data Files]
Each entry's bound files (`Bounds U.txt` / `Bounds D.txt` unless set) must exist in the `data/` folder for its bound to display. See [Preference Bound](../features/preference-bound.mdx#offering-more-than-one-bound) for when to offer several.
:::

### `TARGET_CUSTOMIZER`

```javascript
TARGET_CUSTOMIZER: {
  CUSTOMIZABLE_TARGETS: ["KEMAR DF (KB006x) Target", "ISO 11904-2 DF"],
  FILTERS: [
    { id: "tilt", name: "Tilt", type: "TILT", freq: 0, q: 0 },
    { id: "bass", name: "Bass", type: "LSQ", freq: 105, q: 0.707 },
    { id: "treble", name: "Treble", type: "HSQ", freq: 2500, q: 0.42 },
    { id: "ear", name: "Ear", type: "PK", freq: 2750, q: 1 },
    { id: "pssr", name: "PSSR", type: "HSQ", freq: 500, q: 0.4 },
  ],
  FILTER_PRESET: [
    { name: "Harman 2013", filter: { bass: 6.6, treble: -1.4 } },
    { name: "Harman 2015", filter: { bass: 6.6, treble: -3, ear: -1.8 } },
    { name: "Harman 2018", filter: { bass: 4.8, treble: -4.4 } },
  ],
  INITIAL_TARGET_FILTERS: [
    { name: "KEMAR DF (KB006x)", filter: { tilt: -0.8, bass: 6 } },
    { name: "ISO 11904-2 DF", filter: { tilt: -0.8, bass: 6 } },
  ],
},
```

Configures the target customizer, which allows per-target filter adjustments for specified target curves.

Only `CUSTOMIZABLE_TARGETS` is required. `FILTERS` defaults to Tilt / Bass / Treble / Ear, and `FILTER_PRESET` to the three Harman presets shown above — omit both unless you want something different.

:::caution[`FILTERS` replaces the list, it does not extend it]
Setting `FILTERS` discards the four built-in filters entirely. If you are adding one filter, restate the built-ins you want to keep alongside it. The shipped `config.js` carries a commented-out example that does exactly this, adding the Harman 2025 MoA set on top of the defaults.
:::

- `CUSTOMIZABLE_TARGETS`: Array of target file names that can be customized.
- `FILTERS`: Available filter definitions. Each filter has:
  - `id` — Unique identifier for the filter.
  - `name` — Display name. It can be translated: see [Filter names](#filter-names).
  - `type` — Filter type: `TILT`, `LSQ` (Low Shelf), `HSQ` (High Shelf), or `PK` (Peaking).
  - `freq` — Center or corner frequency in Hz, above 0. A `TILT` has none: write `0` or leave it out.
  - `q` — Q factor (bandwidth), above 0. A `TILT` has none either.
  - `description` — Optional. Text shown behind an info button next to the slider. It takes formatting, paragraphs and translations: see [Filter descriptions](#filter-descriptions).
  - `min`, `max`, `step` — Optional. The slider's limits and step, in dB (dB/oct for `TILT`). Each one left out keeps the default: -20 to 20 in steps of 0.5, or -2 to 2 in steps of 0.1 for `TILT`. For a filter meant for small corrections: `{ id: "hrtf", name: "HRTF", type: "PK", freq: 8000, q: 2, min: -3, max: 3, step: 0.1 }`. The limits apply to the slider only, so keep the values in `FILTER_PRESET` and `INITIAL_TARGET_FILTERS` inside them.
    - The range has to include 0, where a filter does nothing and where a newly added one starts: `min` at or below 0, `max` at or above it.
    - `step` has to be at least 0.001, no larger than `max - min`, and divide both `min` and `max` evenly, so the slider can sit on 0 and reach both ends. With `step` left out, the default is used when it fits the limits, otherwise 0.1, 0.01 or 0.001.
    - A key that breaks these rules is ignored in favour of the default, with a warning in the browser console that names the filter.
  - A filter the app can't use is skipped, with a warning in the browser console that names it by its `id`, or by its position in the list when it has none: one without an `id` or a `name`, with another `type`, with an `id` already used, or an `LSQ`, `HSQ` or `PK` whose `freq` or `q` is not a number above 0. The curve can't take a shelf or peak without both, so its slider would move nothing. `FILTER_PRESET` and `INITIAL_TARGET_FILTERS` leave a skipped filter out.
- `FILTER_PRESET`: Preset filter configurations selectable from a dropdown.
  - `name` — Preset display name.
  - `filter` — Object mapping filter IDs to gain values.
- `INITIAL_TARGET_FILTERS`: Automatically applied filters on initial page load.
  - `name` — Target name to apply filters to.
  - `filter` — Object mapping filter IDs to gain values.

### `CROSS_SITE_SEARCH`

```javascript
CROSS_SITE_SEARCH: {
  ENABLED: true,
  INDEX_URLS: [],
},
```

Lets visitors search other measurement databases from your search box. Works on any host — squig.link is not required. See [Cross-Site Search](../features/cross-site-search.mdx).

- `ENABLED`: Enables cross-site device search.
- `INDEX_URLS`: Index documents to try, in order. Leave empty to use the official [GraphAggregator](https://github.com/HarutoHiroki/GraphAggregator) index and its GitHub Pages mirror. Set your own URLs to self-host an index following the same schema.

### `SITE_SELECTOR`

```javascript
SITE_SELECTOR: {
  ENABLED: 'auto',
  INDEX_URLS: [],
},
```

Adds a top-bar dropdown for switching between measurement databases across sites. Works on any host — squig.link is not required. See [Site Selector](../features/site-selector.mdx).

- `ENABLED`: `'auto'` shows the selector only when this deployment is listed in the shared index (register at [graphaggregator.harutohiroki.com](https://graphaggregator.harutohiroki.com/)) or is hosted on squig.link. `true` always shows it; `false` never does and skips the fetch.
- `INDEX_URLS`: Directory documents to try, in order. Leave empty to use the official [GAA](https://github.com/potatosalad775/GAA) index. Set your own URLs to self-host one following the same schema.

### `DOWNLOAD`

```javascript
DOWNLOAD: {
  ENABLED: true,
},
```

Adds a per-curve download button to the selection list. Exports the curve exactly as displayed — smoothing, normalization, target adjustments and parametric EQ are all baked in — as one tab-separated `Frequency` / `dB` `.txt` file per displayed channel (`Name Suffix L.txt`, `Name Suffix R.txt`, …). More than one file is saved as a single `.zip`.

For a [sample set](./manage-data.mdx#sample-sets) the button asks first: **Average only** exports the averaged curve, and **All samples** adds every run on the same channels (`Name Suffix - Sample 1 L.txt`, or the run's label in place of `Sample 1`).

- `ENABLED`: Shows the download button. Off by default.

### `EQUALIZER`

```javascript
EQUALIZER: {
  AUTOEQ_DEFAULT_BAND_COUNT: 8,
  EQCAPS_URL: 'https://potatosalad775.github.io/eqcaps/v1/',
},
```

Defaults for the Equalizer panel. See [Equalizer](../features/equalizer.mdx).

- `AUTOEQ_DEFAULT_BAND_COUNT`: How many filter bands **Run AutoEQ** generates when the filter list is empty. Defaults to `8`. A non-empty list always wins, so users can still pick a count by adding or removing bands before running. Values below `1` are ignored, and the active EQ constraint's band cap still applies — a connected 5-band device gets 5.
- `EQCAPS_URL`: Where [Hardware EQ](../features/device-peq.mdx) and the [EQ constraint](../features/equalizer.mdx#eq-constraints) picker read device and app EQ limits from — a copy of the [eqcaps](https://github.com/potatosalad775/eqcaps) `/v1/` channel. Defaults to the official one on GitHub Pages; set it for a mirror or a self-hosted copy. The URL must serve `index.json` and `profiles/` with CORS. If it can't be reached, the built-in constraints still work and devices from known makers still connect.
- `FILTERS`: Site filters, described below. None by default.

#### `FILTERS`

```javascript
EQUALIZER: {
  FILTERS: [
    { id: "bass", name: "Bass", type: "LSQ", freq: 105, q: 0.707,
      description: "Low shelf at 105 Hz.", min: -6, max: 12 },
    { id: "ear", name: "Ear gain", type: "PK", freq: 2750, q: 1, min: -6, max: 6, step: 0.1 },
  ],
},
```

Site filters are named filters you define for visitors to add to their EQ. With `FILTERS` set, an arrow beside the Equalizer's **Add** button opens a menu: a **Peak**, **Low Shelf** or **High Shelf** band, then your filters under **Site filters**. **Add** itself adds a Peak band straight away. Without `FILTERS`, which is the default, there is no arrow and no menu.

A site filter is added at 0 dB as a band for both ears, at its `type`, `freq` and `q`. It is listed by name above the visitor's other bands, and only its gain can be changed, with a slider or by typing a value. Everywhere else it is a band like any other: on the graph, in the audio player, in exports, History and share links, and in Hardware EQ, where it counts toward the device's band limit.

Each entry has the same fields as a target customizer filter:

- `id` — Unique identifier. Share links carry it, so a link to a filter whose `id`, `type`, `freq` or `q` has since changed opens with an ordinary band in its place.
- `name` — The name visitors see. It can be translated: see [Filter names](#filter-names).
- `type` — `LSQ` (Low Shelf), `HSQ` (High Shelf), `PK` (Peaking) or `TILT`, described below.
- `freq` — Center or corner frequency in Hz, above 0. A `TILT` has none: write `0` or leave it out.
- `q` — Q factor, above 0. A `TILT` has none either.
- `description` — Optional. Text shown behind an info button next to the name. It takes formatting, paragraphs and translations: see [Filter descriptions](#filter-descriptions).
- `min`, `max`, `step` — Optional. The gain's limits and step in dB (dB/oct for `TILT`), with the defaults and rules of a [target customizer filter](#target_customizer): -20 to 20 in steps of 0.5, or -2 to 2 in steps of 0.1 for `TILT`, a range that includes 0, and a step that divides both limits.

A `TILT` is a slope across the whole curve, in dB per octave: `{ id: "tilt", name: "Tilt", type: "TILT" }`. As in the target customizer, a positive value raises the treble and lowers the bass. In the EQ it is two bands that move together, a low shelf at 112 Hz and a high shelf at 3550 Hz, both at Q 0.35, and each moves 5 dB for 1 dB/oct. Between 20 Hz and 20 kHz the two follow a straight line to within about 0.4 dB for each dB/oct. The visitor gets one row with one slider. The graph, an export and a device get the two shelves, so a tilt counts as two bands toward a device's band limit.

As in the target customizer, an entry without an `id` or a `name`, with another `type`, with a `freq` or `q` that is not a number above 0, or with an `id` already used is skipped. A `min`, `max` or `step` that breaks the rules falls back to its default. For `step`, where the default of 0.5 does not fit the limits, as with `min: -0.7` and `max: 0.7`, that is 0.1, 0.01 or 0.001 instead. Both are reported once in the browser console, with the filter's `id`, or its position in the list when it has none.

:::tip[One list for both]
`config.js` is plain JavaScript, so to offer the same filters in the target customizer, declare the list once above `const CONFIG` and use it in both places. The shared list can hold a `TILT` too. In this example only the target customizer has one:

```javascript
const SITE_FILTERS = [
  { id: "bass", name: "Bass", type: "LSQ", freq: 105, q: 0.707 },
  { id: "ear", name: "Ear gain", type: "PK", freq: 2750, q: 1 },
];

const CONFIG = {
  // ...
  TARGET_CUSTOMIZER: {
    CUSTOMIZABLE_TARGETS: ["KEMAR DF (KB006x) Target"],
    FILTERS: [
      { id: "tilt", name: "Tilt", type: "TILT", freq: 0, q: 0 },
      ...SITE_FILTERS, // the three dots are required here
    ],
  },
  EQUALIZER: {
    FILTERS: SITE_FILTERS, // no dots here
  },
  // ...
};
```

The three dots in `...SITE_FILTERS` are part of the code, not an omission: they add each filter of the shared list to the surrounding `[ ]`. Without them, the target customizer gets the whole list as one broken entry and skips it, leaving only Tilt to add.

Both `FILTERS` and `SITE_FILTERS` list the filters a visitor can add, not the sliders on screen. A target starts with a slider only for the filters named in `INITIAL_TARGET_FILTERS`; with none, as in this example, it starts with no slider and Tilt, Bass and Ear gain wait in its add-filter list.
:::

#### Filter names

```javascript
{ id: "bass", name: { default: "Bass", i18n: { ko: "저음" } }, type: "LSQ", freq: 105, q: 0.707 },
```

The `name` of a filter, in `TARGET_CUSTOMIZER.FILTERS` and in `EQUALIZER.FILTERS` alike, is one text for everyone or `{ default: "…", i18n: { ko: "…" } }` with one per language. A visitor reads the name in their language, or `default` when it has none. The keys of `i18n` are the language codes of `LANGUAGE.LANGUAGE_LIST`.

The graph is not translated. Its curve labels and tilt handles always show `default`, and so does the line under a customized target in the selection list, so write the English name there. A translated name without a `default` counts as no name, and the filter is skipped.

#### Filter descriptions

```javascript
{ id: "bass", name: "Bass", type: "LSQ", freq: 105, q: 0.707,
  description: {
    default: "Low shelf at <b>105 Hz</b>.\nSee <a href='https://example.com/bass'>how to set it</a>.",
    i18n: { ko: "<b>105 Hz</b> 로우 쉘프.\n<a href='https://example.com/ko/bass'>설정 방법</a>을 참고하세요." },
  } },
```

The `description` of a filter, in `TARGET_CUSTOMIZER.FILTERS` and in `EQUALIZER.FILTERS` alike, can be more than one plain sentence:

- **Formatting and links**: the same inline HTML as a device's description in `phone_book.json`, such as `<b>`, `<i>`, `<code>` and `<a>` for a link. Other markup is removed and links open in a new tab. The text is read as HTML, so write `&lt;` for a `<` that is not a tag. See [Rich Descriptions](./manage-data.mdx#rich-descriptions) for the tags and the rules.
- **Paragraphs**: each line break (`\n`) starts a new paragraph. Use `<br>` for a line break inside one.
- **Languages**: write `{ default: "…", i18n: { ko: "…" } }` in place of the text. A visitor reads the text of their language, or `default` when it has none. The keys of `i18n` are the language codes of `LANGUAGE.LANGUAGE_LIST`.

### `UNIPEQ_LINK`

```javascript
UNIPEQ_LINK: {
  ENABLE: true,
  SERVER: 'https://link.unipeq.com',
},
```

The **Link with uniPEQ** section of the Equalizer panel. See [uniPEQ Link](../features/unipeq-link.mdx). Leaving the whole section out is the same as the block above: the link is on, through uniPEQ's own server.

- `ENABLE`: Set `false` to hide the section.
- `SERVER`: The link's signaling server, a [uniPEQ_link](https://github.com/potatosalad775/uniPEQ_link) Worker. It only introduces the two apps; the EQ then travels directly between them. On your own server, the QR code and **Open uniPEQ** still work, but a code typed into uniPEQ looks on uniPEQ's server and won't find yours (the panel says so next to the code), and the QR code opens the server's web page first rather than uniPEQ itself, since uniPEQ's App Link is verified for `link.unipeq.com` only.

The link opens a WebSocket to `SERVER` and a WebRTC connection to the other app. A site with a `Content-Security-Policy` must allow `SERVER` (and its `wss:` form) in `connect-src`.

### `SQUIGLINK`

```javascript
SQUIGLINK: {
  ENABLED: true,
  ANALYTICS_MEASUREMENT_IDS: [],
  ANALYTICS_SITE: "",
  LOG_ANALYTICS: true,
  ENABLE_ANALYTICS: true,
  ANALYTICS_CONSENT: "granted",
  ENABLE_CROSS_SITE_SEARCH: true,
  ENABLE_SPONSOR: true,
},
```

Configures the squig.link integration. These features are only active when hosted on `*.squig.link` domains.

- `ENABLED`: Master toggle for squig.link integration.
- `ANALYTICS_MEASUREMENT_IDS`: Optional. IDs of your own to report to as well: GA4 measurement IDs (`"G-…"`) or Tag Manager containers (`"GTM-…"`). squig.link's own container is built in, so leave this empty unless you keep statistics of your own.
- `ANALYTICS_SITE`: The name squig.link's statistics list your site under.
- `LOG_ANALYTICS`: Whether to log analytics events to the browser console.
- `ENABLE_ANALYTICS`: Master toggle for analytics, squig.link's container included.
- `ANALYTICS_CONSENT`: What Google's [Consent Mode](https://developers.google.com/tag-platform/security/guides/consent) starts from, until a visitor answers with the **Usage statistics** switch in the Misc panel. `"granted"` (the default) measures as before. `"denied"` stores no analytics cookie and sends only cookieless pings until a visitor switches it on. See [squig.link Integration](../features/squiglink-integration.mdx#analytics-and-consent).
- `ENABLE_CROSS_SITE_SEARCH`: **Deprecated** — use `CROSS_SITE_SEARCH.ENABLED`. Still read as a fallback for configs that predate that section.
- `ENABLE_SPONSOR`: Enables sponsor banner and shop link features.

### `DESCRIPTION`

```javascript
DESCRIPTION: [
  //{ TYPE: "TEXT", CONTENT: "Every measurements are done by using IEC 60318-4 (711) Ear Simulator." },
  { TYPE: "HTML", CONTENT: "<p>Every measurements are done by using IEC 60318-4 (711) Ear Simulator.</p>" },
],
```

Adds the text / image / HTML element to the 'description' area of the Misc panel.
Multiple descriptions can be added simultaneously. Each description is distinguished by a `{}` object.

- `TYPE` : Specifies the content type.
  - Set to `TEXT` to display plain text.
  - Set to `IMAGE` to display an image.
  - Set to `HTML` to display HTML-formatted content.
- `CONTENT` : Sets the content.
  - If `TYPE` is `TEXT`, sets a text string.
  - If `TYPE` is `IMAGE`, sets an image file path.
  - If `TYPE` is `HTML`, sets HTML-formatted content.

:::tip[Multilingual Support]
`DESCRIPTION` supports multilingual configuration. See the [Multilingual Support](#multilingual-support-configjs) section below for details.
:::

## Multilingual Support (`config.js`)

Some items in `config.js` can be written in languages other than English.

- To enable multilingual support, you need to modify the `LANGUAGE` item in the `config.js` file.
- The items that support multilingual configuration are:
  - `TARGET_MANIFEST`
  - `TOPBAR` → `LINK_LIST`
  - `TOPBAR` → `TITLE` → `ALT` (a single text, written as `{ default: "…", i18n: { ko: "…" } }`)
  - `DESCRIPTION`
  - `TARGET_CUSTOMIZER` → `FILTERS` and `EQUALIZER` → `FILTERS` → `name` and `description` (a single text each, see [Filter names](#filter-names) and [Filter descriptions](#filter-descriptions))

```javascript
// Example: TOPBAR.LINK_LIST with multilingual support
TOPBAR: {
  LINK_LIST: {
    default: [
      { TITLE: "Google", URL: "https://www.google.com" },
      { TITLE: "Github", URL: "https://www.github.com" },
    ],
    i18n: {
      ko: [
        { TITLE: "구글", URL: "https://www.google.com" },
        { TITLE: "깃허브", URL: "https://www.github.com" },
      ]
    }
  },
},
```

For multilingual support items, objects written in the default language (English) should be in the `default` field, and objects written in other languages should be in the `i18n` field.

- The `i18n` field must have an object that matches the language code registered in the `LANGUAGE_LIST` item within the `LANGUAGE` item.
- A language that is missing from `i18n`, or whose value is `null`, blank or not the same kind of value as `default`, shows `default`.
- If you don't need multilingual support, you can use the simpler flat array format (without `default` and `i18n` wrappers).