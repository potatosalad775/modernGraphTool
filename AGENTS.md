# modernGraphTool

Web-based frequency response (FR) visualization tool for headphones and other audio devices: a fully
static SPA (SvelteKit, Svelte 5 runes, TypeScript, Tailwind 4, D3).

`npm run lint`, `npm run check` and `npm run test:coverage` are what CI runs. `npm run format` fixes
Prettier.
The root lint needs `docs/`'s dependencies (`cd docs && npm ci`); without them every `.js` file under
`docs/` fails to parse. The docs site's own specs, its content rules included, run with
`cd docs && npm test`, and its type check with `cd docs && npm run check`, which needs the root
`npm ci` as well. Not `npx astro check` on a tree without `docs/node_modules`: it stops at an
install prompt.

- **A rule a machine can check goes in [eslint.config.js](eslint.config.js), a test or a script,
  not in a guide.** Its message names the fix.
- **Commit messages: a subject line alone by default.** A body only when the why cannot be read off
  the diff, capped at one paragraph of two or three lines. The rest goes in the PR description.
- **Changelog entries are written only when asked for:** branches that all add to the top of
  `changelog.mdx` conflict. An entry says what changed for a visitor or a site admin, in a
  sentence or two, and links the guide page. How it works, the edge cases and the reasons go in
  that guide page or the PR, and a detail most readers would not miss is left out.
- Issues are GitHub Issues on `potatosalad775/modernGraphTool` through `gh`; tracker and label
  conventions are in [docs/agents/](docs/agents/).
- bits-ui docs: `https://bits-ui.com/llms.txt`, then a component's own `llms.txt`.
  `/llms-full.txt` is a 404.
