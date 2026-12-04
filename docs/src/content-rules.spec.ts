import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sidebar } from './sidebar';

// Each rule here guards a mistake the build lets through: the page still ships, just wrong.

const ROOT = new URL('./content/docs/', import.meta.url);
const paths = readdirSync(ROOT, { recursive: true, encoding: 'utf8' }).map((p) =>
	p.replaceAll('\\', '/')
);
const pages = paths.filter((p) => /\.mdx?$/.test(p));
const source = new Map(pages.map((p) => [p, readFileSync(new URL(p, ROOT), 'utf8')]));
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---/;

/** Every line outside frontmatter and code fences, plus each fence's info string. */
const prose: string[] = [];
const fenceInfo: string[] = [];
for (const [page, text] of source) {
	// The delimiter that opened the current fence. Only a bare run of the same character, at
	// least as long, closes it: a four-backtick block can show a three-backtick one.
	let open = '';
	for (const line of text.replace(FRONTMATTER, '').split(/\r?\n/)) {
		const [, delimiter = '', info = ''] = line.match(/^\s*(`{3,}|~{3,})\s*(\S*)/) ?? [];
		if (open) {
			if (delimiter.startsWith(open) && !info) open = '';
		} else if (delimiter) {
			open = delimiter;
			if (info) fenceInfo.push(`${page}: ${info}`);
		} else prose.push(`${page}: ${line.trim()}`);
	}
}
const proseMatching = (pattern: RegExp) => prose.filter((line) => pattern.test(line));

describe('docs content', () => {
	it('prefixes no file or folder with a number, which Starlight keeps in the URL', () => {
		// Order pages with `sidebar: { order: N }` or in src/sidebar.ts instead.
		expect(paths.filter((p) => p.split('/').some((part) => /^\d+-/.test(part)))).toEqual([]);
	});

	it('uses only the aside types Starlight ships, with the bracket title form', () => {
		// note / tip / caution / danger. `:::info`, `:::warning` and `:::tip Title` render as text.
		const asides = proseMatching(/: :::\S/);
		const valid = /: :::(note|tip|caution|danger)(\[.*\])?$/;
		expect(asides.filter((line) => !valid.test(line))).toEqual([]);
	});

	it('writes no `--` in an explicit heading id, which smartypants turns into a dash', () => {
		// The marker then ships as literal `{#…}` text. Pick a shorter id and update its links.
		expect(proseMatching(/\\\{#[^}]*--/)).toEqual([]);
	});

	it('writes no H1, since Starlight renders the frontmatter title as one', () => {
		expect(proseMatching(/: # /)).toEqual([]);
	});

	it('writes code fence languages in lower case, which Shiki requires', () => {
		expect(fenceInfo.filter((info) => /[A-Z]/.test(info.split(': ')[1]))).toEqual([]);
	});

	it('gives <TabItem> a label only: it takes no value or default', () => {
		// Attribute names only: `label="Default value"` is a fine label.
		const named = (line: string) =>
			/<TabItem\b[^>]*\s(value|default)\b/.test(line.replace(/"[^"]*"|'[^']*'/g, '""'));
		expect(prose.filter(named)).toEqual([]);
	});

	it('carries the unmaintained banner on every frozen v1 page', () => {
		const v1 = pages.filter((p) => p.startsWith('1.x/') || p.startsWith('ko/1.x/'));
		const bannerless = v1.filter(
			(p) => !/^banner:/m.test(source.get(p)?.match(FRONTMATTER)?.[1] ?? '')
		);
		expect(bannerless).toEqual([]);
	});

	it('lists every English page in the sidebar, which is explicit rather than generated', () => {
		const slugs = new Set<string>();
		const dirs: string[] = [];
		const walk = (items: unknown[]) => {
			for (const item of items as Record<string, unknown>[]) {
				if (typeof item.slug === 'string') slugs.add(item.slug);
				const auto = item.autogenerate as { directory: string } | undefined;
				if (auto) dirs.push(`${auto.directory}/`);
				if (Array.isArray(item.items)) walk(item.items);
			}
		};
		walk(sidebar ?? []);
		const ids = pages
			.filter((p) => !p.startsWith('ko/'))
			.map((p) => p.replace(/\.mdx?$/, '').replace(/\/index$/, ''))
			.filter((id) => id !== 'index');
		const missing = ids.filter((id) => !slugs.has(id) && !dirs.some((d) => id.startsWith(d)));
		expect(missing).toEqual([]);
	});
});
