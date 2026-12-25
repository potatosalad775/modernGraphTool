/**
 * Logarithmic scale utilities for slider ↔ value mapping.
 * Used by EQ filter sliders (frequency, Q factor) where linear sliders
 * don't distribute the range usefully.
 */

const STEPS = 1000;

/**
 * Convert a value in a logarithmic range to a linear slider position.
 * @param value - The actual value (e.g. 1000 Hz)
 * @param min - Range minimum (e.g. 20 Hz)
 * @param max - Range maximum (e.g. 20000 Hz)
 * @returns Integer slider position from 0 to 1000
 */
export function logToLinear(value: number, min: number, max: number): number {
	const logMin = Math.log10(min);
	const logMax = Math.log10(max);
	return Math.round(((Math.log10(value) - logMin) / (logMax - logMin)) * STEPS);
}

/**
 * Convert a linear slider position back to a value in a logarithmic range.
 * @param position - Slider position (0 to 1000)
 * @param min - Range minimum (e.g. 20 Hz)
 * @param max - Range maximum (e.g. 20000 Hz)
 * @returns The actual value in the log range
 */
export function linearToLog(position: number, min: number, max: number): number {
	const logMin = Math.log10(min);
	const logMax = Math.log10(max);
	return Math.pow(10, logMin + (position / STEPS) * (logMax - logMin));
}
