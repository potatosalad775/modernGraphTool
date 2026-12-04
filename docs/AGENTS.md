# modernGraphTool Docs — Development Guide

The user-facing documentation site, Astro + Starlight, migrated from Docusaurus. The old site
published ~178 routes that the app, `README.md` and outside pages link to, and a broken one fails
silently.

## Development

Start the dev server with `astro dev --background`. `astro dev stop`, `status` and `logs` manage it.

`npm run build` is the real check. There is deliberately no `astro check` script: it needs
`@astrojs/check` and `typescript`, two dependencies this site does not otherwise declare.

The tools' form components have no specs on purpose. After editing one, run `npm test`: a mis-wired
field fails a converter round trip (`state → file → state`), which eyeballing the output misses.

## URLs

The sidebar groups pages by audience, not by folder. Don't move a file to match its sidebar group:
a move changes the URL and needs a redirect in `astro.config.mjs`.

## Writing content

- **One home per fact.** A `features/` page says what a feature does and how it behaves, how to
  click through it belongs in `guide-for-users/`, and its `config.js` options in
  `guide-for-admins/customize-page.mdx`. Link across instead of restating: the config blocks used
  to be copied into both and had drifted apart.
- Images live next to the page that uses them (`./img/foo.png`), so Astro optimises them.
- Korean is a partial translation, and that is fine: Starlight falls back to the English page per
  slug.
- `1.x/` and `ko/1.x/` are a frozen snapshot of the v1 docs. Content fixes go to the current docs
  only.

## Machine-readable output

- **`src/llms-txt.config.ts` patterns are micromatch**, so `'1.x'` matches only a page whose slug
  is exactly `1.x`; the v1 tree needs `'1.x/**'`. The wrong form fails silently: the build
  succeeds and the file still contains everything.
- **Don't set `rawContent: true`** to speed the build up. It bypasses the HTML pipeline, so
  `customSelectors` and every `minify` option stop applying. It is only needed for content built
  from framework components, and the docs collection has none: the Svelte islands live in
  `src/pages/`, outside it.

## The interactive tools

`src/styles/tools.css` is global rather than scoped because the `ce*` / `pb*` classes are shared
across ~50 components and Svelte scopes per component; the prefixes keep them apart. The `.astro`
pages import it, not the islands, because the page's own `.tool-root` wrapper needs it. A style for
one component (the theme generator, `ColorField`) stays in that component's scoped `<style>` and
inherits the tokens.
