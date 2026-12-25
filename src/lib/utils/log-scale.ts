/**
 * Logarithmic scale utilities for slider ↔ value mapping.
 * Used by EQ filter sliders (frequency, Q factor) where linear sliders
 * don't distribute the range usefully.
 */

const STEPS = 1000;

/** The slider position (a whole number, 0 to 1000) of `value` on a log scale from `min` to `max`. */
export function logToLinear(value: number, min: number, max: number): number {
	const logMin = Math.log10(min);
	const logMax = Math.log10(max);
	return Math.round(((Math.log10(value) - logMin) / (logMax - logMin)) * STEPS);
}

/** The value at a slider position: the inverse of `logToLinear`. */
export function linearToLog(position: number, min: number, max: number): number {
	const logMin = Math.log10(min);
	const logMax = Math.log10(max);
	return Math.pow(10, logMin + (position / STEPS) * (logMax - logMin));
}
