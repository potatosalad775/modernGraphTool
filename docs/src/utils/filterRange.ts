import type { FilterForm } from './configDefaults';

/**
 * What the app does with a Target Customizer or site filter, restated for the generator so it can
 * say so before the config ships: which filters it skips (`parseFilterDefs` in the app's
 * `src/lib/utils/filter-range.ts`), and what it makes of `min` / `max` / `step`.
 */

/** The types both lists take, Target Customizer and site filters, as the select offers them. */
export const FILTER_TYPES = ['TILT', 'LSQ', 'HSQ', 'PK'];

/**
 * Why the app would skip this filter in a list that takes `types`, or `null` when it keeps it.
 * A duplicate id is the one reason not said here: it is a fault of the list, not of the filter.
 */
export function filterSkipReason(f: FilterForm, types: readonly string[]): string | null {
	if (typeof f.id !== 'string' || !f.id) return 'The app skips a filter without an ID.';
	if (!hasName(f.name)) {
		return isRecord(f.name)
			? 'The app skips a filter whose translated name has no default, or has a translation that is not text.'
			: 'The app skips a filter without a name.';
	}
	if (!types.includes(f.type)) {
		return `The app skips a filter of type ${f.type} here. Pick one of ${types.join(', ')}.`;
	}
	// A tilt is a slope across the whole curve: it has no frequency or Q.
	if (f.type === 'TILT') return null;
	if (!isPositive(f.freq)) return `The app skips a ${f.type} filter whose Freq is not above 0.`;
	if (!isPositive(f.q)) return `The app skips a ${f.type} filter whose Q is not above 0.`;
	return null;
}

/** Whether the app finds a name in `name`: a text, or `{ default, i18n }` with texts and a default. */
function hasName(name: unknown): boolean {
	if (typeof name === 'string') return name !== '';
	if (!isRecord(name)) return false;
	const { default: fallback, i18n = {} } = name;
	return (
		typeof fallback === 'string' &&
		fallback.trim() !== '' &&
		isRecord(i18n) &&
		Object.values(i18n).every((text) => typeof text === 'string')
	);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** What the editor calls the filter: its name, the default text of a translated one, else its id. */
export function filterTitle(f: FilterForm): string {
	const name: unknown = isRecord(f.name) ? f.name.default : f.name;
	return typeof name === 'string' && name.trim() ? name : f.id;
}

/** A finite number above 0, as the app's own `isPositive` has it: an imported config can hold anything. */
function isPositive(value: unknown): boolean {
	return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

const FINEST_STEP = 0.001;
const FALLBACK_STEPS = [0.1, 0.01, FINEST_STEP];

export interface FilterRange {
	min: number;
	max: number;
	step: number;
}

function defaultRange(type: string): FilterRange {
	return type === 'TILT' ? { min: -2, max: 2, step: 0.1 } : { min: -20, max: 20, step: 0.5 };
}

function isMultipleOf(value: number, step: number): boolean {
	const count = value / step;
	return Math.abs(count - Math.round(count)) < 1e-6;
}

function stepFits(step: number, min: number, max: number): boolean {
	return (
		step >= FINEST_STEP && step <= max - min && isMultipleOf(min, step) && isMultipleOf(max, step)
	);
}

/**
 * The range the app gives this filter's slider, and what it would ignore to get there. Each key
 * falls back on its own, as in the app: a bad step does not cost the filter its limits.
 */
export function resolveFilterRange(f: FilterForm): { range: FilterRange; problems: string[] } {
	const base = defaultRange(f.type);
	const problems: string[] = [];
	let { min, max } = base;
	if (f.min !== undefined) {
		if (f.min <= 0) min = f.min;
		else problems.push('Min gain cannot be above 0.');
	}
	if (f.max !== undefined) {
		if (f.max >= 0) max = f.max;
		else problems.push('Max gain cannot be below 0.');
	}
	if (min === max) {
		problems.push('Min and max gain cannot both be 0.');
		({ min, max } = base);
	}

	if (f.step !== undefined) {
		if (stepFits(f.step, min, max)) return { range: { min, max, step: f.step }, problems };
		problems.push(
			`Step has to be at least ${FINEST_STEP}, no larger than the range from min to max, and ` +
				'divide both evenly, or the slider cannot sit on 0 or reach max.'
		);
	}
	const step = [base.step, ...FALLBACK_STEPS].find((candidate) => stepFits(candidate, min, max));
	if (step === undefined) {
		problems.push(`Min and max gain cannot be finer than ${FINEST_STEP}.`);
		return { range: base, problems };
	}
	return { range: { min, max, step }, problems };
}

/** What is wrong with the range as entered, or `null`. The app would ignore the keys it names. */
export function filterRangeProblem(f: FilterForm): string | null {
	const { problems } = resolveFilterRange(f);
	return problems.length > 0 ? problems.join(' ') : null;
}

/** Whether a preset or initial gain lies outside the filter's slider. */
export function isGainOutsideRange(f: FilterForm, gain: number | undefined): boolean {
	if (gain === undefined) return false;
	const { min, max } = resolveFilterRange(f).range;
	return gain < min || gain > max;
}
