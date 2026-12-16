/**
 * The web fonts of an exported SVG, as `@font-face` rules that carry their own font data.
 *
 * An SVG drawn through an `<img>` cannot load anything, so its text falls back to a system font
 * while the legend pills keep the widths measured in the page's font (#180). The rules come from
 * the page's stylesheets, so a font an operator swaps in is embedded too; a stylesheet whose rules
 * cannot be read (cross-origin without CORS) is skipped, and its text keeps the fallback.
 */

const FETCH_TIMEOUT_MS = 5000;

/** The file at `url` as a data URL, or null when it cannot be had in time. */
export async function fetchAsDataUrl(url: string): Promise<string | null> {
	try {
		const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
		if (!res.ok) return null;
		const blob = await res.blob();
		return await new Promise<string>((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(reader.result as string);
			reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
			reader.readAsDataURL(blob);
		});
	} catch {
		return null;
	}
}

interface FontFace {
	style: CSSStyleDeclaration;
	/** What the rule's relative URLs resolve against. */
	base: string;
}

function collectFontFaces(sheet: CSSStyleSheet, base: string, into: FontFace[]): void {
	const walk = (rules: CSSRuleList) => {
		for (const rule of rules) {
			if (rule instanceof CSSFontFaceRule) into.push({ style: rule.style, base });
			else if (rule instanceof CSSImportRule) {
				if (rule.styleSheet) collectFontFaces(rule.styleSheet, rule.styleSheet.href ?? base, into);
			} else if (rule instanceof CSSGroupingRule) walk(rule.cssRules);
		}
	};
	try {
		walk(sheet.cssRules);
	} catch {
		// cross-origin, or not loaded yet
	}
}

const familyKey = (name: string) =>
	name
		.trim()
		.replace(/^(["'])(.*)\1$/, '$2')
		.toLowerCase();

/** The code points drawn in each font family `svg` names. Reads inline styles, so inline them first. */
function codePointsByFamily(svg: SVGSVGElement): Map<string, Set<number>> {
	const used = new Map<string, Set<number>>();
	const walker = document.createTreeWalker(svg, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) {
		const parent = walker.currentNode.parentElement as Element | null;
		if (!(parent instanceof SVGTextContentElement)) continue;
		for (const name of parent.style.fontFamily.split(',')) {
			const key = familyKey(name);
			const points = used.get(key) ?? new Set<number>();
			for (const char of walker.currentNode.textContent ?? '') points.add(char.codePointAt(0) ?? 0);
			used.set(key, points);
		}
	}
	return used;
}

/** Whether a `unicode-range` descriptor covers any of `points`; an absent one covers everything. */
export function coversAny(unicodeRange: string, points: Iterable<number>): boolean {
	if (!unicodeRange.trim()) return true;
	const ranges = unicodeRange.split(',').map((part) => {
		const [from, to = from] = part.trim().replace(/^u\+/i, '').split('-');
		return [parseInt(from.replaceAll('?', '0'), 16), parseInt(to.replaceAll('?', 'f'), 16)];
	});
	for (const point of points) {
		if (ranges.some(([from, to]) => point >= from && point <= to)) return true;
	}
	return false;
}

/** `url(...)` with the `format()` and `tech()` hints after it. */
const SRC_URL = /url\(\s*(["']?)(.*?)\1\s*\)((?:\s*(?:format|tech)\([^)]*\))*)/g;

async function embedFace({ style, base }: FontFace): Promise<string | null> {
	const sources = [...style.getPropertyValue('src').matchAll(SRC_URL)];
	const source = sources.find(([, , url, hints]) => /woff2/i.test(url + hints)) ?? sources.at(0);
	if (!source) return null;
	const [, , url, hints] = source;
	const data = url.startsWith('data:') ? url : await fetchAsDataUrl(new URL(url, base).href);
	if (!data) return null;
	const descriptors = [
		'font-family',
		'font-style',
		'font-weight',
		'font-stretch',
		'unicode-range',
		'size-adjust',
		'ascent-override',
		'descent-override',
		'line-gap-override'
	].flatMap((name) => {
		const value = style.getPropertyValue(name);
		return value ? [`${name}:${value}`] : [];
	});
	return `@font-face{${descriptors.join(';')};src:url("${data}")${hints}}`;
}

/**
 * `@font-face` rules, font data included, for the web fonts `svg`'s text is drawn in. Only the
 * subsets its characters need: the default font alone is 92 files. A font that cannot be fetched is
 * left out.
 */
export async function embeddedFontCss(svg: SVGSVGElement): Promise<string> {
	const faces: FontFace[] = [];
	for (const sheet of document.styleSheets) {
		collectFontFaces(sheet, sheet.href ?? document.baseURI, faces);
	}
	const used = codePointsByFamily(svg);
	const needed = faces.filter(({ style }) => {
		const points = used.get(familyKey(style.getPropertyValue('font-family')));
		return points && coversAny(style.getPropertyValue('unicode-range'), points);
	});
	const rules = await Promise.all(needed.map(embedFace));
	return rules.filter((rule) => rule !== null).join('\n');
}
