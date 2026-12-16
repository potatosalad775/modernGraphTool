/**
 * Drawing the graph SVG to a canvas in the page's web fonts, for the PNG export.
 *
 * An SVG drawn through an `<img>` cannot load anything, so its text falls back to a system font
 * while the legend pills keep the widths measured in the page's font (#180). The rules come from
 * the page's stylesheets, so a font an operator swaps in is embedded too; a stylesheet whose rules
 * cannot be read (cross-origin without CORS) is skipped, and its text keeps the fallback.
 */

const FONT_TIMEOUT_MS = 5000;

/** The file at `url` as a data URL, or null when it cannot be had. */
export async function fetchAsDataUrl(url: string, signal?: AbortSignal): Promise<string | null> {
	try {
		const res = await fetch(url, { signal });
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

const mediaMatches = ({ mediaText }: MediaList) => !mediaText || matchMedia(mediaText).matches;

/** Whether the rules inside `rule` apply: a face in `@media print` must not stand in for the page's. */
function groupApplies(rule: CSSGroupingRule): boolean {
	if (rule instanceof CSSMediaRule) return mediaMatches(rule.media);
	if (rule instanceof CSSSupportsRule) return CSS.supports(rule.conditionText);
	return true;
}

function collectFontFaces(sheet: CSSStyleSheet, base: string, into: FontFace[]): void {
	if (sheet.disabled || !mediaMatches(sheet.media)) return;
	const walk = (rules: CSSRuleList) => {
		for (const rule of rules) {
			if (rule instanceof CSSFontFaceRule) into.push({ style: rule.style, base });
			else if (rule instanceof CSSImportRule) {
				// WebKit leaves the media of an imported sheet empty, so the rule's own is checked.
				if (rule.styleSheet && mediaMatches(rule.media)) {
					collectFontFaces(rule.styleSheet, rule.styleSheet.href ?? base, into);
				}
			} else if (rule instanceof CSSGroupingRule && groupApplies(rule)) walk(rule.cssRules);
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
		.replace(/\\(.)/g, '$1')
		.toLowerCase();

/** The names of a `font-family` list. A quoted name may hold a comma. */
const familyKeys = (list: string) =>
	(list.match(/(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^,"'])+/g) ?? []).map(familyKey);

/** The code points drawn in each font family `svg` names. Reads inline styles, so inline them first. */
function codePointsByFamily(svg: SVGSVGElement): Map<string, Set<number>> {
	const used = new Map<string, Set<number>>();
	const walker = document.createTreeWalker(svg, NodeFilter.SHOW_TEXT);
	while (walker.nextNode()) {
		const parent = walker.currentNode.parentElement as Element | null;
		if (!(parent instanceof SVGTextContentElement)) continue;
		for (const key of familyKeys(parent.style.fontFamily)) {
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

/** Best first. The formats an SVG cannot use (`embedded-opentype`, `svg`) are not here. */
const FORMATS = [/woff2/i, /woff(?!2)/i, /truetype|["'(]opentype|\.[ot]tf\b/i];

/** The source to embed from a `src` descriptor, as its URL and the hints after it. */
export function pickSource(src: string): { url: string; hints: string } | null {
	const sources = [...src.matchAll(SRC_URL)].map(([, , url, hints]) => ({
		url,
		hints,
		// The hint names the format; the file name only stands in for a missing one.
		format: hints || (url.startsWith('data:') ? url.slice(0, 50) : url)
	}));
	for (const format of FORMATS) {
		const source = sources.find((candidate) => format.test(candidate.format));
		if (source) return source;
	}
	return null;
}

async function fontData(url: string, base: string): Promise<string | null> {
	if (url.startsWith('data:')) return url;
	try {
		return await fetchAsDataUrl(new URL(url, base).href, AbortSignal.timeout(FONT_TIMEOUT_MS));
	} catch {
		return null; // a malformed URL
	}
}

async function embedFace({ style, base }: FontFace): Promise<string | null> {
	const source = pickSource(style.getPropertyValue('src'));
	const data = source && (await fontData(source.url, base));
	if (!data) return null;
	const descriptors = [
		'font-family',
		'font-style',
		'font-weight',
		'font-stretch',
		'unicode-range',
		'font-feature-settings',
		'font-variation-settings',
		'size-adjust',
		'ascent-override',
		'descent-override',
		'line-gap-override'
	].flatMap((name) => {
		const value = style.getPropertyValue(name);
		return value ? [`${name}:${value}`] : [];
	});
	return `@font-face{${descriptors.join(';')};src:url("${data}")${source.hints}}`;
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

/** Between two looks at whether the fonts have been applied, and the longest to keep looking. */
const SETTLE_STEP_MS = 50;
const SETTLE_LIMIT_MS = 1500;

async function loadSvg(svg: SVGSVGElement): Promise<HTMLImageElement> {
	const markup = new XMLSerializer().serializeToString(svg);
	const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }));
	try {
		const img = new Image();
		await new Promise((resolve, reject) => {
			img.onload = resolve;
			img.onerror = () => reject(new Error('The graph SVG could not be drawn'));
			img.src = url;
		});
		return img;
	} finally {
		URL.revokeObjectURL(url);
	}
}

const samePixels = (a: Uint32Array, b: Uint32Array) => a.every((pixel, i) => pixel === b[i]);

/**
 * `svg` drawn on a canvas `scale` times its size, in the web fonts its text names. Adds a `<style>`
 * to `svg`.
 *
 * WebKit fires an SVG image's `load` before its embedded fonts are applied, and neither `decode()`
 * nor a second draw waits for them. So the image is drawn until it looks different from the same
 * SVG without the fonts, and the same twice in a row.
 */
export async function rasterizeSvg(
	svg: SVGSVGElement,
	width: number,
	height: number,
	scale: number
): Promise<HTMLCanvasElement> {
	const canvas = document.createElement('canvas');
	canvas.width = width * scale;
	canvas.height = height * scale;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) throw new Error('No 2d canvas context');
	ctx.scale(scale, scale);
	const draw = (img: HTMLImageElement) => {
		ctx.clearRect(0, 0, width, height);
		ctx.drawImage(img, 0, 0);
		return new Uint32Array(ctx.getImageData(0, 0, canvas.width, canvas.height).data.buffer);
	};

	const fallback = draw(await loadSvg(svg));
	const fontCss = await embeddedFontCss(svg);
	if (!fontCss) return canvas;

	const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
	style.textContent = fontCss;
	svg.prepend(style);
	const img = await loadSvg(svg);
	const deadline = performance.now() + SETTLE_LIMIT_MS;
	let last = draw(img);
	while (performance.now() < deadline) {
		await new Promise((resolve) => setTimeout(resolve, SETTLE_STEP_MS));
		const next = draw(img);
		if (samePixels(next, last) && !samePixels(next, fallback)) break;
		last = next;
	}
	return canvas;
}
