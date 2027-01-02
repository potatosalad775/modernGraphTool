import { describe, it, expect } from 'vitest';
import type { FilterForm } from './configDefaults';
import {
	filterRangeProblem,
	filterSkipReason,
	filterTitle,
	isGainOutsideRange
} from './filterRange';

const pk: FilterForm = { id: 'ear', name: 'Ear', type: 'PK', freq: 2750, q: 1 };
const tilt: FilterForm = { id: 'tilt', name: 'Tilt', type: 'TILT', freq: 0, q: 0 };
const ALL_TYPES = ['TILT', 'LSQ', 'HSQ', 'PK'];

describe('filterSkipReason', () => {
	it.each([
		['no ID', { id: '' }, /without an ID/],
		['no name', { name: '' }, /without a name/],
		['an ID that is not text', { id: 5 as unknown as string }, /without an ID/],
		['a name that is not text', { name: true as unknown as string }, /without a name/],
		['a translated name without a default', { name: { i18n: { ko: '이어' } } }, /has no default/],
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

describe('filterTitle', () => {
	it('is the name, the default text of a translated one, or the ID', () => {
		expect(filterTitle(pk)).toBe('Ear');
		expect(filterTitle({ ...pk, name: { default: 'Ear', i18n: { ko: '이어' } } })).toBe('Ear');
		expect(filterTitle({ ...pk, name: { i18n: { ko: '이어' } } })).toBe('ear');
		expect(filterTitle({ ...pk, name: { default: ' ', i18n: { ko: '이어' } } })).toBe('ear');
		expect(filterTitle({ ...pk, name: '' })).toBe('ear');
	});
});

describe('filterRangeProblem', () => {
	it('accepts a filter with no range, and one the app takes as written', () => {
		expect(filterRangeProblem(pk)).toBeNull();
		expect(filterRangeProblem({ ...pk, min: -3, max: 3, step: 0.1 })).toBeNull();
		expect(filterRangeProblem({ ...pk, min: 0, max: 6 })).toBeNull();
		expect(filterRangeProblem({ ...pk, min: -0.3, max: 0.3 })).toBeNull();
	});

	it('names a min above 0', () => {
		expect(filterRangeProblem({ ...pk, min: 1, max: 6 })).toEqual(expect.any(String));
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
