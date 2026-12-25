/**
 * Post-build link check over `dist/`.
 *
 * Fails on a relative internal href (see `remark-docs-links` for why those break)
 * and on a base-absolute href with no page behind it: Astro does not validate
 * sidebar `link:` entries or hand-written hrefs. Anchors are not checked.
 */
import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const BASE = '/modernGraphTool/docs';

async function* htmlFiles(dir) {
	for (const entry of await readdir(dir, { withFileTypes: true })) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) yield* htmlFiles(full);
		else if (entry.name.endsWith('.html')) yield full;
	}
}

/**
 * Does a built page exist for this site-absolute path?
 *
 * A path naming a file (`/llms.txt`) must match that file exactly. `join` folds a
 * trailing slash away, so testing `join(DIST, '/llms.txt/')` would find the real
 * file and pass — but a browser asking for `/llms.txt/` gets a 404. Splitting the
 * two cases is what catches that.
 */
function resolves(pathname) {
	const p = pathname.slice(BASE.length) || '/';
	if (extname(p)) return !p.endsWith('/') && existsSync(join(DIST, p));
	return existsSync(join(DIST, p, 'index.html'));
}

const relativeLinks = new Map(); // href -> Set(page)
const deadLinks = new Map();

for await (const file of htmlFiles(DIST)) {
	const page = '/' + relative(DIST, file).replace(/\\/g, '/');
	const html = await readFile(file, 'utf8');
	for (const [, href] of html.matchAll(/href="([^"]*)"/g)) {
		if (!href || href.startsWith('#') || href.startsWith('mailto:')) continue;
		if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) continue;

		if (!href.startsWith(BASE)) {
			if (!relativeLinks.has(href)) relativeLinks.set(href, new Set());
			relativeLinks.get(href).add(page);
			continue;
		}

		const pathname = href.split('#')[0].split('?')[0];
		if (!resolves(pathname)) {
			if (!deadLinks.has(href)) deadLinks.set(href, new Set());
			deadLinks.get(href).add(page);
		}
	}
}

const report = (title, map, hint) => {
	if (!map.size) return 0;
	console.error(`\n${title}`);
	for (const [href, pages] of map) {
		const shown = [...pages].slice(0, 3).join(', ');
		const more = pages.size > 3 ? ` (+${pages.size - 3} more)` : '';
		console.error(`  ${href}\n      on ${shown}${more}`);
	}
	console.error(`  ${hint}`);
	return map.size;
};

const bad =
	report(
		`Internal links that are not absolute under ${BASE} —`,
		relativeLinks,
		'These resolve against the current URL, so they break when the page is served without a trailing slash.'
	) +
	report(
		'Links with no built page behind them —',
		deadLinks,
		'Check the slug or the sidebar entry.'
	);

if (bad) {
	console.error(`\ncheck-links: ${bad} problem(s)\n`);
	process.exit(1);
}
console.log('check-links: all internal links are base-absolute and resolve.');
