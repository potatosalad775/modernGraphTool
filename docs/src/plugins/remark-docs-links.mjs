/**
 * Resolves in-repo documentation links at build time.
 *
 * Astro does not rewrite relative links inside a content collection, and a relative href that
 * reaches the browser resolves against the current URL, so where it lands depends on the
 * trailing slash. `<LinkCard>` and `<LinkButton>` emit `href` untouched. Resolving here, rather
 * than writing absolute URLs into the content, removes that and keeps source links clickable.
 *
 * Three shapes are rewritten:
 *   `[x](./foo.mdx#bar)`      -> `<base>/<dir>/foo/#bar`   (Markdown, per file)
 *   `[x](/theme-generator)`   -> `<base>/theme-generator/` (root-absolute)
 *   `<LinkCard href="./foo/">`-> `<base>/<dir>/foo/`       (JSX attribute)
 *
 * The hero's `actions[].link` is frontmatter, out of remark's reach: see `src/routeData.ts`.
 * External, protocol-relative, bare `#anchor` and non-Markdown asset links are left untouched.
 */
import path from 'node:path';
import { visit } from 'unist-util-visit';
import { resolveUrl } from './resolve-docs-url.mjs';

const CONTENT_ROOT = path.join('src', 'content', 'docs');

export default function remarkDocsLinks({ base = '' } = {}) {
	return (tree, file) => {
		const filePath = file.history[0] ?? file.path ?? '';
		const idx = filePath.replace(/\\/g, '/').indexOf(CONTENT_ROOT.replace(/\\/g, '/'));
		if (idx === -1) return;

		// Directory of the current page, relative to src/content/docs.
		const selfDir = path.posix.dirname(
			filePath.replace(/\\/g, '/').slice(idx + CONTENT_ROOT.length + 1)
		);

		visit(tree, 'link', (node) => {
			const next = resolveUrl(node.url, selfDir, base, false);
			if (next !== undefined) node.url = next;
		});

		// `<LinkCard href="./foo/">` and friends. Attribute values that are MDX
		// expressions rather than plain strings have a non-string `value` and are
		// left alone — the author is computing the URL themselves.
		visit(tree, ['mdxJsxFlowElement', 'mdxJsxTextElement'], (node) => {
			for (const attr of node.attributes ?? []) {
				if (attr.type !== 'mdxJsxAttribute' || attr.name !== 'href') continue;
				if (typeof attr.value !== 'string') continue;
				const next = resolveUrl(attr.value, selfDir, base, true);
				if (next !== undefined) attr.value = next;
			}
		});
	};
}
