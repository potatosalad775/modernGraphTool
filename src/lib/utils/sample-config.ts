/**
 * Config resolution for sample sets.
 *
 * `SAMPLES` replaced the old `MULTI_SAMPLE` and `HPTF` sections. Both legacy
 * sections are still read here and mapped onto the new tokens, so a `config.js`
 * written before the two concepts were unified keeps behaving identically —
 * operators host these files themselves and are never forced to migrate.
 */
import type { SampleAlign, SampleDisplayMode, SampleFillRange } from '#lib/types/data-types.js';
import { getConfigValue } from './config.js';

const VALID_MODES: SampleDisplayMode[] = ['avg', 'curves', 'fill'];

/**
 * Keep only recognized tokens, in a stable order, without duplicates.
 *
 * `null` means "nothing usable was declared", so the caller's `??` chain moves on
 * to the next fallback. An array that named only garbage counts as nothing
 * usable; an explicitly empty array is a real choice ("draw no layer") and comes
 * back as `[]`.
 */
export function normalizeDisplayModes(input: unknown): SampleDisplayMode[] | null {
	if (!Array.isArray(input)) return null;
	const out = VALID_MODES.filter((mode) => input.includes(mode));
	if (out.length === 0 && input.length > 0) return null;
	return out;
}

/**
 * Site-wide default display set.
 *
 * `SAMPLES.DEFAULT_DISPLAY` wins. Failing that, `MULTI_SAMPLE.DEFAULT_DISPLAY`
 * maps `'all'` → averaged line plus per-run curves and `'average'` → the
 * averaged line alone, which is what those two values meant.
 */
export function defaultSampleDisplay(): SampleDisplayMode[] {
	const configured = normalizeDisplayModes(getConfigValue('SAMPLES.DEFAULT_DISPLAY'));
	if (configured) return configured;

	const legacy = getConfigValue('MULTI_SAMPLE.DEFAULT_DISPLAY') as string | undefined;
	if (legacy === 'all') return ['avg', 'curves'];
	return ['avg'];
}

/** Site-wide default run count for variants that declare no sample set. */
export function defaultSampleCount(): number {
	const configured = getConfigValue('SAMPLES.DEFAULT_COUNT');
	const n =
		typeof configured === 'number'
			? configured
			: typeof configured === 'string'
				? parseInt(configured, 10)
				: NaN;
	return Number.isFinite(n) && n > 0 ? n : 1;
}

/** A recognized fill range, or `null` so the caller's `??` chain moves on to the next fallback. */
export function normalizeFillRange(input: unknown): SampleFillRange | null {
	return input === 'minmax' || input === 'percentile' ? input : null;
}

/** Site-wide default for how much of a sample set the deviation fill covers. */
export function defaultFillRange(): SampleFillRange {
	return normalizeFillRange(getConfigValue('SAMPLES.FILL_RANGE')) ?? 'minmax';
}

/**
 * A usable alignment, or `null` so the caller's `??` chain moves on to the next fallback. The
 * frequency may be quoted (`"1000"`), as the two named values are.
 */
export function normalizeAlign(input: unknown): SampleAlign | null {
	if (input === 'none' || input === 'mid') return input;
	const hz = typeof input === 'string' ? Number(input) : input;
	return typeof hz === 'number' && hz >= 20 && hz <= 20000 ? hz : null;
}

/** Site-wide default for where a sample set's runs are brought to one level. */
export function defaultAlign(): SampleAlign {
	return normalizeAlign(getConfigValue('SAMPLES.ALIGN')) ?? 'none';
}

/** Opacity of the deviation fill area. `HPTF.FILL_OPACITY` is the legacy source. */
export function sampleFillOpacity(): number {
	const configured = getConfigValue('SAMPLES.FILL_OPACITY') ?? getConfigValue('HPTF.FILL_OPACITY');
	const n =
		typeof configured === 'number'
			? configured
			: typeof configured === 'string'
				? parseFloat(configured)
				: NaN;
	return Number.isFinite(n) ? n : 0.3;
}

/**
 * Display set for a legacy `hptfs[]` entry, derived from `HPTF.DEFAULT_DISPLAY`
 * and the entry's own `fillOnly` flag.
 */
export function legacyHptfDisplay(fillOnly: boolean): SampleDisplayMode[] {
	const mode = (getConfigValue('HPTF.DEFAULT_DISPLAY') as string | undefined) ?? 'fill+curves';
	const modes: SampleDisplayMode[] = [];
	if (mode !== 'none') modes.push('avg');
	if (!fillOnly && (mode === 'curves' || mode === 'fill+curves')) modes.push('curves');
	if (mode === 'fill' || mode === 'fill+curves') modes.push('fill');
	return modes;
}
