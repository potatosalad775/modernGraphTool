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
 * alone, and the row was drawn whole over a chip sized for its name. Its width
 * is the extent its characters cover, not the last end minus the first start:
 * that difference is negative for right-to-left text, which then never got cut.
 */
export function fitText(node: SVGTextElement, cap: number, ellipsisWidth: number): TextFit {
	const full = node.getComputedTextLength();
	if (full <= cap) return { kept: null, width: full };
	const count = node.getNumberOfChars();
	/** `extents[n]`: the width the first `n` characters cover. */
	const extents = [0];
	let min = Infinity;
	let max = -Infinity;
	for (let i = 0; i < count; i++) {
		const from = node.getStartPositionOfChar(i).x;
		const to = node.getEndPositionOfChar(i).x;
		min = Math.min(min, from, to);
		max = Math.max(max, from, to);
		extents.push(max - min);
	}
	const prefix = (n: number) => extents[n];
	let lo = 0;
	let hi = count;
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
