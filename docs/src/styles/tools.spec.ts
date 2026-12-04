import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const COMPONENTS = new URL('../components/tools/', import.meta.url);
const RAW_COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/i;

/** The tools' CSS: tools.css and every component's `<style>` block, comments stripped. */
const stylesheets: [string, string][] = [
	['tools.css', readFileSync(new URL('./tools.css', import.meta.url), 'utf8')],
	...readdirSync(COMPONENTS, { recursive: true, encoding: 'utf8' })
		.filter((p) => p.endsWith('.svelte'))
		.map((p): [string, string] => {
			const text = readFileSync(new URL(p.replaceAll('\\', '/'), COMPONENTS), 'utf8');
			return [p, text.match(/<style[^>]*>([\s\S]*?)<\/style>/)?.[1] ?? ''];
		})
];

describe('the tools stylesheets', () => {
	it('declare no raw colour, so they follow the Starlight theme in light and dark', () => {
		// Use a `--sl-*` token or a `--tool-*` alias of one. The theme generator's slider
		// tracks are the one exception, and they are painted from script, not CSS.
		const raw = stylesheets.flatMap(([file, css]) =>
			css
				.replace(/\/\*[\s\S]*?\*\//g, '')
				.split('\n')
				.filter((line) => RAW_COLOUR.test(line))
				.map((line) => `${file}: ${line.trim()}`)
		);
		expect(raw).toEqual([]);
	});
});
