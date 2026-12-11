/**
 * Cutting a graph label short with an ellipsis. The graph text is SVG, which
 * has no `text-overflow`, so the cut is measured: `fitText` reads the full text
 * as rendered, `cutLine` writes what is kept.
 */

export const ELLIPSIS = '…';
/** Between a row's name and its muted suffix: two no-break spaces, which SVG does not collapse. */
export const SUFFIX_GAP = String.fromCharCode(0xa0).repeat(2);

export interface TextFit {
	/** Characters kept before the ellipsis; null when the whole text fits. */
	kept: number | null;
	/** The width of what is drawn, ellipsis included. */
	width: number;
}

/**
 * How much of `node`'s text fits in `cap`, with room for an ellipsis
 * `ellipsisWidth` wide. Reads only (one layout for any number of calls between
 * two writes).
 *
 * A prefix is measured between character positions, not with
 * `getSubStringLength`: WebKit stops that count at the end of the first text
 * chunk, so every cut inside the suffix `<tspan>` measured as wide as the name
 * alone, and the row was drawn whole over a chip sized for its name.
 */
export function fitText(node: SVGTextElement, cap: number, ellipsisWidth: number): TextFit {
	const full = node.getComputedTextLength();
	if (full <= cap) return { kept: null, width: full };
	const start = node.getStartPositionOfChar(0).x;
	const prefix = (n: number) => (n > 0 ? node.getEndPositionOfChar(n - 1).x - start : 0);
	let lo = 0;
	let hi = node.getNumberOfChars();
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (prefix(mid) + ellipsisWidth <= cap) lo = mid;
		else hi = mid - 1;
	}
	return { kept: lo, width: prefix(lo) + ellipsisWidth };
}

const trimEnd = (text: string) => text.replace(/[\s·]+$/u, '');

/** The first `count` UTF-16 units of `text`, as SVG counts characters, never half a surrogate pair. */
function head(text: string, count: number): string {
	const code = text.charCodeAt(count - 1);
	const split = count > 0 && count < text.length && code >= 0xd800 && code <= 0xdbff;
	return text.slice(0, split ? count - 1 : count);
}

/**
 * A row's name and suffix, drawn as `name`, `SUFFIX_GAP`, `suffix`, cut after
 * `kept` characters of that line. A cut inside the suffix keeps the name whole;
 * a cut inside the name drops the suffix. `kept` counts the text as rendered, so
 * the strings must hold no runs of spaces for SVG to collapse (`legendItems` and
 * `readoutItems` collapse them).
 */
export function cutLine(
	name: string,
	suffix: string | null,
	kept: number | null
): { name: string; suffix: string | null } {
	if (kept === null) return { name, suffix };
	if (kept <= name.length || !suffix) {
		return { name: trimEnd(head(name, kept)) + ELLIPSIS, suffix: null };
	}
	const rest = trimEnd(head(suffix, Math.max(0, kept - name.length - SUFFIX_GAP.length)));
	return rest ? { name, suffix: rest + ELLIPSIS } : { name: name + ELLIPSIS, suffix: null };
}
