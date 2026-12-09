import { describe, it, expect } from 'vitest';
import type { FilterForm } from './configDefaults';
import {
	filterRangeProblem,
	filterSkipReason,
	isGainOutsideRange,
	resolveFilterRange
} from './filterRange';

const pk: FilterForm = { id: 'ear', name: 'Ear', type: 'PK', freq: 2750, q: 1 };
const tilt: FilterForm = { id: 'tilt', name: 'Tilt', type: 'TILT', freq: 0, q: 0 };
const ALL_TYPES = ['TILT', 'LSQ', 'HSQ', 'PK'];

describe('filterSkipReason', () => {
	it('keeps a shelf or peak with a freq and q above 0, and a tilt with neither', () => {
		expect(filterSkipReason(pk, ALL_TYPES)).toBeNull();
		expect(filterSkipReason(tilt, ALL_TYPES)).toBeNull();
	});

	it.each([
		['no ID', { id: '' }, /without an ID/],
		['no name', { name: '' }, /without a name/],
		['an ID that is not text', { id: 5 as unknown as string }, /without an ID/],
		['a name that is not text', { name: true as unknown as string }, /without a name/],
		['a Freq of 0', { freq: 0 }, /PK filter whose Freq is not above 0/],
		['an endless Freq', { freq: Infinity }, /PK filter whose Freq is not above 0/],
		['a Q written as text', { q: '1' as unknown as number }, /PK filter whose Q is not above 0/],
		['a cleared Q', { q: null as unknown as number }, /PK filter whose Q is not above 0/]
	])('names a filter with %s', (_name, keys, reason) => {
		expect(filterSkipReason({ ...pk, ...keys }, ALL_TYPES)).toMatch(reason);
	});

	it('names a type the list does not take', () => {
		expect(filterSkipReason(tilt, ['LSQ', 'HSQ', 'PK'])).toBe(
			'The app skips a filter of type TILT here. Pick one of LSQ, HSQ, PK.'
		);
	});
});

describe('filterRangeProblem', () => {
	it('accepts a filter with no range, and one the app takes as written', () => {
		expect(filterRangeProblem(pk)).toBeNull();
		expect(filterRangeProblem({ ...pk, min: -3, max: 3, step: 0.1 })).toBeNull();
		expect(filterRangeProblem({ ...pk, min: 0, max: 6 })).toBeNull();
		expect(filterRangeProblem({ ...pk, min: -0.3, max: 0.3 })).toBeNull();
	});

	it.each([
		['a min above 0', { min: 1, max: 6 }],
		['a max below 0', { max: -3 }],
		['limits that are both 0', { min: 0, max: 0 }],
		['a step of 0', { step: 0 }],
		['a step wider than the range', { min: -3, max: 3, step: 10 }],
		['a step that skips 0', { min: -2.5, max: 2.5, step: 1 }],
		['a step that never reaches max', { min: 0, max: 2, step: 0.3 }],
		['limits finer than any step, with no step set', { min: -0.0005, max: 1 }]
	])('names %s', (_name, keys) => {
		expect(filterRangeProblem({ ...pk, ...keys })).toEqual(expect.any(String));
	});
});

describe('resolveFilterRange', () => {
	const range = (f: FilterForm) => resolveFilterRange(f).range;

	it('gives the type default for a filter with no range', () => {
		expect(range(pk)).toEqual({ min: -20, max: 20, step: 0.5 });
		expect(range(tilt)).toEqual({ min: -2, max: 2, step: 0.1 });
	});

	it('gives the range the filter sets', () => {
		expect(range({ ...pk, min: -3, max: 3, step: 0.1 })).toEqual({ min: -3, max: 3, step: 0.1 });
	});

	it('picks the step the app would where none is set', () => {
		expect(range({ ...pk, min: -0.3, max: 0.3 }).step).toBe(0.1);
		expect(range({ ...pk, min: -1.25, max: 1.25 }).step).toBe(0.01);
	});

	it('keeps the limits when only the step is wrong', () => {
		expect(range({ ...pk, min: -3, max: 3, step: 0.4 })).toEqual({ min: -3, max: 3, step: 0.5 });
	});

	it('keeps the good limit when the other is wrong', () => {
		expect(range({ ...pk, min: 1, max: 6 })).toEqual({ min: -20, max: 6, step: 0.5 });
	});

	it('gives the default where no step fits the limits', () => {
		expect(range({ ...pk, min: -0.0005, max: 1 })).toEqual({ min: -20, max: 20, step: 0.5 });
	});
});

describe('isGainOutsideRange', () => {
	it('flags a gain beyond the limits only', () => {
		const hrtf = { ...pk, min: -3, max: 3 };
		expect(isGainOutsideRange(hrtf, 6)).toBe(true);
		expect(isGainOutsideRange(hrtf, -3)).toBe(false);
		expect(isGainOutsideRange(hrtf, undefined)).toBe(false);
		expect(isGainOutsideRange(pk, 6)).toBe(false);
		// A bad step leaves the limits standing, so the gain is still outside them.
		expect(isGainOutsideRange({ ...hrtf, step: 0.4 }, 6)).toBe(true);
	});
});
