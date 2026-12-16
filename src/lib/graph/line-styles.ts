import { sameDash } from './curve-traces.js';

/**
 * The line styles a visitor picks from, and the ones a target starts with. Each is a whole
 * `stroke-dasharray`, so a style that was changed can always be picked again.
 */
export const LINE_STYLES = [
	{ id: 'solid', dash: '1 0' },
	{ id: 'dashed', dash: '8 6' },
	{ id: 'long_dash', dash: '16 6' },
	{ id: 'dotted', dash: '2 4' },
	{ id: 'dash_dot', dash: '8 6 2 6' },
	{ id: 'long_short', dash: '16 6 6 6' }
] as const;

export type LineStyleId = (typeof LINE_STYLES)[number]['id'];

/** The style that draws the same line as `dash`, if there is one. */
export function lineStyleOf(dash: string): LineStyleId | undefined {
	return LINE_STYLES.find((style) => sameDash(style.dash, dash))?.id;
}

/** The dash a new target takes: the broken style the fewest of `used` draw, the first on a tie. */
export function nextTargetDash(used: readonly string[]): string {
	const ids = used.map(lineStyleOf);
	const count = (id: LineStyleId) => ids.filter((other) => other === id).length;
	return LINE_STYLES.filter((style) => style.id !== 'solid').reduce((best, style) =>
		count(style.id) < count(best.id) ? style : best
	).dash;
}
