/**
 * Listening-range (frequency-selection mode) helpers.
 *
 * The range band is built from a 2nd-order Butterworth highpass at `fromHz` and a
 * matching lowpass at `toHz`. Those roll off gradually rather than switching on at
 * the corner, so a frequency sitting *inside* the selected band still loses level —
 * and the narrower the band, the more the two roll-offs overlap in the middle. Users
 * read that as "selecting a range turns the volume down", which is the opposite of
 * what a selection is supposed to mean.
 *
 * {@link rangeMakeupGain} returns the compensating gain that puts the band's center
 * back at unity.
 */

/** Q of the highpass/lowpass pair — Butterworth, i.e. maximally flat, no resonance. */
export const RANGE_FILTER_Q = 0.707;

/**
 * Constrain a frequency to the selected band.
 *
 * For the tone and a sweep endpoint the user sets, which the player moves into the band instead
 * of filtering. When the band itself moves, `#syncSweepToRange` gives the sweep the whole span.
 */
export function clampToBand(hz: number, fromHz: number, toHz: number): number {
	const lo = Math.min(fromHz, toHz);
	const hi = Math.max(fromHz, toHz);
	return Math.min(Math.max(hz, lo), hi);
}

/**
 * Makeup gain (linear) that restores unity at the geometric center of [fromHz, toHz].
 *
 * For a Butterworth (Q = 1/√2) pair, magnitude at the center works out to the same
 * value for both filters. With `k² = toHz / fromHz`, the center sits at `k` times the
 * highpass corner and `1/k` times the lowpass corner, giving
 *
 *     |H_hp| = |H_lp| = k² / √(1 + k⁴)
 *
 * so the combined loss is `k⁴ / (1 + k⁴)` and the compensating gain reduces to
 *
 *     1 + (fromHz / toHz)²
 *
 * That is inherently bounded: it tends to 1 (0 dB) for a wide band and to 2 (+6 dB)
 * as the band closes, so no clamp is needed to keep the output from blowing up.
 */
export function rangeMakeupGain(fromHz: number, toHz: number): number {
	const lo = Math.min(fromHz, toHz);
	const hi = Math.max(fromHz, toHz);
	if (!(lo > 0) || !(hi > 0)) return 1;
	const ratio = lo / hi;
	return 1 + ratio * ratio;
}
