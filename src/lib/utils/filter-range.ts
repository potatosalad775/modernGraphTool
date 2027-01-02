import { getLocale } from '#lib/paraglide/runtime.js';
import { uniqueBy } from '#lib/utils/config.js';
import { sanitizeParagraphs } from '#lib/utils/html-sanitizer.js';
import { isRecord } from '#lib/utils/type-guards.js';

/**
 * A filter an admin defines in config.js, how its list is read, and the gain range it allows. The
 * target customizer's sliders (`TARGET_CUSTOMIZER.FILTERS`) and the Equalizer's site filters
 * (`EQUALIZER.FILTERS`) share all three.
 */
export interface FilterDef {
	id: string;
	/**
	 * In the visitor's language, as `parseFilterDefs` leaves it: config.js may hold one text or
	 * `{ default, i18n }`. What is drawn on the graph takes `filterGraphName` instead.
	 */
	name: string;
	/** The name's `default` text, set by `parseFilterDefs` where `name` is a translation of it. */
	graphName?: string;
	type: FilterType;
	/** Above 0 for a shelf or a peak. A `TILT` has neither, so `parseFilterDefs` ignores both. */
	freq: number;
	q: number;
	/**
	 * In the visitor's language, as `parseFilterDefs` leaves it: config.js may hold one text or
	 * `{ default, i18n }`. Inline HTML, a line break between paragraphs (`sanitizeParagraphs`).
	 */
	description?: string;
	/**
	 * Gain limits and step, in the filter's own unit. Each falls back to the type's default, and
	 * `filterGainRange` says what it accepts.
	 */
	min?: number;
	max?: number;
	step?: number;
}

/** A slope across the whole curve, a low shelf, a high shelf, or a peak. */
export const FILTER_TYPES = ['TILT', 'LSQ', 'HSQ', 'PK'] as const;
export type FilterType = (typeof FILTER_TYPES)[number];

/** A filter of a list that takes only `T`, as `parseFilterDefs` hands it back. */
export type FilterDefOf<T extends FilterType> = FilterDef & { type: T };

/** The filter's name on the graph, whose texts are not translated: the `default` one. */
export function filterGraphName(def: FilterDef): string {
	return def.graphName ?? def.name;
}

export interface GainRange {
	min: number;
	max: number;
	step: number;
}

const TILT_RANGE: GainRange = { min: -2, max: 2, step: 0.1 };
const GAIN_RANGE: GainRange = { min: -20, max: 20, step: 0.5 };

/** The finest step a slider takes, and so the most decimals a gain is printed with (three). */
const FINEST_STEP = 0.001;
const MAX_DECIMALS = 3;

/** Steps tried, in order, when a filter sets none or sets one its limits cannot take. */
const FALLBACK_STEPS = [0.1, 0.01, FINEST_STEP];

/** Called with what was wrong in a filter's range, once per fault. */
type RangeReport = (problem: string) => void;

function isFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value);
}

/** Whether `value` is a whole number of `step`s, within float noise. */
function isMultipleOf(value: number, step: number): boolean {
	const count = value / step;
	return Math.abs(count - Math.round(count)) < 1e-6;
}

/**
 * Whether a range input with this step can sit on 0 and on both limits. It counts its positions
 * from `min`, so `min` and `max` both have to be a whole number of steps away from 0.
 */
function stepFits(step: number, min: number, max: number): boolean {
	return (
		step >= FINEST_STEP && step <= max - min && isMultipleOf(min, step) && isMultipleOf(max, step)
	);
}

/**
 * The limits a filter asks for, each checked on its own so one bad key does not cost the other.
 * 0 is "this filter does nothing" and where a newly added filter starts, so it has to stay inside
 * the range: `min` may not be above it, `max` not below it.
 */
function resolveLimits(
	def: FilterDef,
	base: GainRange,
	report?: RangeReport
): { min: number; max: number } {
	let { min, max } = base;
	if (def.min !== undefined) {
		if (isFiniteNumber(def.min) && def.min <= 0) min = def.min;
		else report?.(`min has to be a number at or below 0, using ${base.min}`);
	}
	if (def.max !== undefined) {
		if (isFiniteNumber(def.max) && def.max >= 0) max = def.max;
		else report?.(`max has to be a number at or above 0, using ${base.max}`);
	}
	if (min === max) {
		report?.(`min and max are both 0, using ${base.min} to ${base.max}`);
		return { min: base.min, max: base.max };
	}
	return { min, max };
}

/**
 * The gain range of a filter: the operator's `min` / `max` / `step` over the type's default.
 *
 * Whatever config.js holds, the result is a slider that moves, can sit on 0 and reaches both of
 * its limits. A key that would break that is dropped for the default (`report` hears why), and a
 * step that does not fit the limits gives way to the type's own, then to 0.1, 0.01 and 0.001.
 */
export function filterGainRange(def: FilterDef, report?: RangeReport): GainRange {
	const base = def.type === 'TILT' ? TILT_RANGE : GAIN_RANGE;
	const { min, max } = resolveLimits(def, base, report);

	if (def.step !== undefined) {
		if (isFiniteNumber(def.step) && stepFits(def.step, min, max)) {
			return { min, max, step: def.step };
		}
		report?.(
			`step has to be at least ${FINEST_STEP}, no larger than max - min, and divide both ` +
				'min and max evenly, using the nearest default'
		);
	}
	const step = [base.step, ...FALLBACK_STEPS].find((candidate) => stepFits(candidate, min, max));
	if (step === undefined) {
		report?.(`min and max are finer than ${FINEST_STEP}, using ${base.min} to ${base.max}`);
		return base;
	}
	return { min, max, step };
}

function isPositive(value: unknown): boolean {
	return isFiniteNumber(value) && value > 0;
}

/** `A`, `A or B`, `A, B or C`. */
function oneOf(types: readonly string[]): string {
	return types.length > 1 ? `${types.slice(0, -1).join(', ')} or ${types.at(-1)}` : types[0];
}

/** What keeps `entry` from being a filter of `types`, or null when nothing does. */
function faultOf(entry: Record<string, unknown>, types: readonly FilterType[]): string | null {
	if (typeof entry.name !== 'string' || !entry.name) {
		return 'name has to be a non-empty text or { default, i18n } with texts and a default';
	}
	if (!(types as readonly unknown[]).includes(entry.type)) return `type has to be ${oneOf(types)}`;
	if (entry.type === 'TILT') return null;
	if (!isPositive(entry.freq)) return 'freq has to be a number above 0';
	if (!isPositive(entry.q)) return 'q has to be a number above 0';
	return null;
}

const NUMERIC_KEYS = ['freq', 'q', 'min', 'max', 'step'] as const;

/**
 * `entry` with each number written as text (`"105"`) made the number. A hand-written config.js
 * may quote them, and the curve's maths took a quoted `freq` and `q` before filters were checked.
 * Made the number here and not merely let through: a site filter is matched to its band by `===`.
 */
function withNumbers(entry: unknown): unknown {
	if (!isRecord(entry)) return entry;
	const numbers: Record<string, number> = {};
	for (const key of NUMERIC_KEYS) {
		const value = entry[key];
		if (typeof value === 'string' && value.trim() !== '') numbers[key] = Number(value);
	}
	return Object.keys(numbers).length > 0 ? { ...entry, ...numbers } : entry;
}

/**
 * `entry` with a `{ default, i18n }` name made the text for `lang`, and its default kept as
 * `graphName`. A name of neither form, or without a default, is left for `faultOf` to report.
 */
function withName(entry: unknown, lang: string): unknown {
	if (!isRecord(entry) || !isRecord(entry.name)) return entry;
	const name = localizedText(entry.name, lang);
	const graphName = entry.name.default;
	if (name === null || typeof graphName !== 'string' || !graphName.trim()) return entry;
	return name === graphName ? { ...entry, name } : { ...entry, name, graphName };
}

/**
 * A filter's description in `lang`: the text itself, or out of `{ default, i18n }` the language's
 * text and else the default. `undefined` for no text; `report` hears of a value that is neither.
 */
function resolveDescription(raw: unknown, lang: string, report: RangeReport): string | undefined {
	if (raw == null) return undefined;
	const text = isRecord(raw) ? localizedText(raw, lang) : raw;
	if (typeof text !== 'string') {
		report('description has to be a text or { default, i18n } with texts, leaving it out');
		return undefined;
	}
	// Markup with nothing to read in it would open an empty popover.
	return sanitizeParagraphs(text).length > 0 ? text.trim() : undefined;
}

/** The text for `lang` out of `{ default, i18n }`, or null when `texts` is not of that form. */
function localizedText(texts: Record<string, unknown>, lang: string): string | null {
	const { default: fallback = '', i18n = {} } = texts;
	if (!('default' in texts) && !('i18n' in texts)) return null;
	if (typeof fallback !== 'string' || !isRecord(i18n)) return null;
	if (!Object.values(i18n).every((text) => typeof text === 'string')) return null;
	const localized = i18n[lang] as string | undefined;
	return localized?.trim() ? localized : fallback;
}

/**
 * The filters of the config.js list at `key`, keeping only `types`. An entry the app could not
 * use is skipped: no id or name, another type, a shelf or peak without a `freq` and `q` above 0,
 * an id already taken. Each skip and each range key `filterGainRange` drops is said once in the
 * console, here, since the range is read again on every render. `undefined` when there is no
 * list, so the caller picks its own default. A name and a description come back in `lang`.
 */
export function parseFilterDefs<T extends FilterType>(
	raw: unknown,
	key: string,
	types: readonly T[],
	lang: string = getLocale()
): FilterDefOf<T>[] | undefined {
	const warn = (problem: string) => console.warn(`[modernGraphTool] config.js: ${key} ${problem}`);
	if (raw == null) return undefined;
	if (!Array.isArray(raw)) {
		warn('has to be an array, ignoring it');
		return undefined;
	}
	const entries = raw.map((entry: unknown) => withName(withNumbers(entry), lang));
	const usable = entries.filter((entry, i): entry is FilterDefOf<T> => {
		if (!isRecord(entry) || typeof entry.id !== 'string' || !entry.id) {
			warn(`entry ${i + 1}: id has to be a non-empty string, skipping it`);
			return false;
		}
		const fault = faultOf(entry, types);
		if (fault) warn(`"${entry.id}": ${fault}, skipping it`);
		return fault === null;
	});
	const defs = uniqueBy(usable, (def) => def.id, `${key} id`);
	return defs.map((def) => {
		const report = (problem: string) => warn(`"${def.id}": ${problem}`);
		filterGainRange(def, report);
		const description = resolveDescription(def.description, lang, report);
		return description === def.description ? def : { ...def, description };
	});
}

/** How many decimals `value` needs to print exactly, up to `MAX_DECIMALS`. */
function decimalsOf(value: number): number {
	for (let decimals = 0; decimals < MAX_DECIMALS; decimals++) {
		if (isMultipleOf(value, 10 ** -decimals)) return decimals;
	}
	return MAX_DECIMALS;
}

/**
 * A filter's gain as the readout and the curve label print it: one decimal, or as many as the
 * filter's step or the value itself needs (a preset can sit off the slider's grid), so two
 * neighbouring slider positions never read the same.
 */
export function formatFilterGain(def: FilterDef, value: number): string {
	const { step } = filterGainRange(def);
	return value.toFixed(Math.max(1, decimalsOf(step), decimalsOf(value)));
}
