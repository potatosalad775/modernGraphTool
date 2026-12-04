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
	let fenced = false;
	for (const line of text.replace(FRONTMATTER, '').split(/\r?\n/)) {
		const fence = line.match(/^\s*(?:`{3,}|~{3,})\s*(\S*)/);
		if (fence && !fenced && fence[1]) fenceInfo.push(`${page}: ${fence[1]}`);
		if (fence) fenced = !fenced;
		else if (!fenced) prose.push(`${page}: ${line.trim()}`);
	}
}
const proseMatching = (pattern: RegExp) => prose.filter((line) => pattern.test(line));

// A Korean word is not a directive name, so these render as literal `:::` text.
// Fix them to `:::note` / `:::caution`, then empty this list.
const KNOWN_BROKEN_ASIDES = [
	'ko/features/average-curves.mdx: :::안내[평균화 연산은 한 번만 수행됩니다]',
	'ko/features/average-curves.mdx: :::주의[평균 그래프는 공유 링크에 저장되지 않습니다]'
];

describe('docs content', () => {
	it('prefixes no file or folder with a number, which Starlight keeps in the URL', () => {
		// Order pages with `sidebar: { order: N }` or in src/sidebar.ts instead.
		expect(paths.filter((p) => p.split('/').some((part) => /^\d+-/.test(part)))).toEqual([]);
	});

	it('uses only the aside types Starlight ships, with the bracket title form', () => {
		// note / tip / caution / danger. `:::info`, `:::warning` and `:::tip Title` render as text.
		const asides = proseMatching(/: :::\S/);
		const valid = /: :::(note|tip|caution|danger)(\[.*\])?$/;
		expect(asides.filter((line) => !valid.test(line))).toEqual(KNOWN_BROKEN_ASIDES);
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
		expect(proseMatching(/<TabItem\b[^>]*\b(value|default)\b/)).toEqual([]);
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
