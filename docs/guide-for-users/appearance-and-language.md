---
title: Appearance and language
description: Theme, language, per-curve colors, and the Frequency Tutorial overlay.
editUrl: true
head: []
template: doc
sidebar:
  order: 12
  hidden: false
  attrs: {}
pagefind: true
draft: false
---

Everything in this page is about the _look_ of the tool, not the data. Nothing here affects any measurement or EQ — just the way things are presented.

## Light and dark theme

Open the **Misc panel** (fourth menu icon, or press **4** on desktop). At the top is a **Sun/Moon icon** — click it to switch between light and dark mode. The whole UI cross-fades briefly during the swap, including the graph itself.

The theme you pick is saved in browser storage, so your next visit will remember it. If you've never touched the toggle, the initial theme comes from either the site operator's default or your operating system's light/dark preference, depending on how the site is configured.

Theme is purely a visual choice — dark mode doesn't affect graph data, colors of the curves, or any exported screenshots.

## Language

If the site has enabled internationalization, a **language selector** appears next to the theme toggle. modernGraphTool currently ships in **English**, **Čeština (Czech)**, **한국어 (Korean)**, **Русский (Russian)** and **Українська (Ukrainian)**. Some translations are partial; anything not yet translated shows in English.

Pick one and the UI strings switch immediately. Device names and target names are _not_ translated — they're whatever the site operator entered into the database. Other text the operator wrote, such as filter names and descriptions, changes only where they supplied a translation. Filter names on the graph stay the same in every language.

If the site hasn't enabled i18n, the selector is hidden and the UI uses whatever the operator picked as the default language.

Missing your language, or spotted a clumsy translation? You can fix it yourself in your browser, no code required. See [Translating](../guide-for-developers/translating.mdx).

## Per-curve color and line style \{#per-curve-color\}

The color swatch at the start of each selection-list row opens a small **color picker** popover. Use it when the auto-assigned palette doesn't give you enough contrast — for example, two loaded headphones ended up in similar blues and you can't tell which line is which.

The popover contains:

- A native **color field** you can click to open your system's color picker, or type a hex value into directly.
- **L, C and H inputs** (lightness, chroma, hue) for numeric precision.
- **Line style** tiles: solid, dashed, long dash, dotted, dash and dot, and long and short dash. Click the sample you want. This is useful for distinguishing a second copy of the same device or for matching a convention you've set elsewhere. A target the site gives a pattern that is not one of these styles also has a **Site default** tile, so you can always go back to it.
- A **randomize** button that picks a fresh color for you.

Changes apply live as you edit. Close the popover when you're done. A share URL does not carry colors or line styles. To show someone the styles you picked, send a [screenshot](./sharing-and-exporting.mdx).

A target starts with a line style that no other target on the graph uses, until all five broken styles are taken.

To reset a curve back to its auto-assigned color, remove it and reload it from the Device panel — or just pick a fresh color.

## Frequency Tutorial

The **Frequency Tutorial** is an overlay that labels each region of the graph (sub-bass, bass, lower mids, upper mids, presence, brilliance) with a short description of what lives there musically.

It's hidden by default. Turn it on with the **Freq. Guide** button in the graph toolbar (on mobile, in the Graph panel); the strip appears under the graph and stays on until you turn it off. It's a particularly useful aid if you're:

- New to reading frequency response graphs.
- Explaining a headphone's sound to someone who doesn't yet have the vocabulary.
- Trying to place a particular instrument on the X axis ("ok, the kick drum's fundamentals are roughly _here_").

The labels and descriptions come from the site's i18n files, so they'll switch language along with the rest of the UI. See [Frequency Tutorial](../features/frequency-tutorial.mdx) for the feature reference.

## Operator-supplied content

The Misc panel also shows any **description content** the site operator has configured — typically a short introduction, credits, donation links, or related-site links. This is free-form content and varies per deployment, so what you see here on one site won't match another.

At the bottom of the Misc panel you'll find the app version, links to the GitHub repo and documentation, and (unless the operator has hidden it) a donate button for the project's developer. These aren't per-site — they're consistent across all modernGraphTool installations.

---

One more page: [FAQ](./faq.mdx).