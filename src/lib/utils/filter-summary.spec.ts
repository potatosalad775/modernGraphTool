import { describe, it, expect } from 'vitest';
import { filterSummary } from './filter-summary.js';

describe('filterSummary', () => {
	it('names a shelf or a peak by its type, frequency and Q', () => {
		expect(filterSummary({ type: 'LSQ', freq: 105, q: 0.7 })).toBe('Low Shelf, 105 Hz, Q 0.7');
		expect(filterSummary({ type: 'HSQ', freq: 2500, q: 0.42 })).toBe('High Shelf, 2500 Hz, Q 0.42');
		expect(filterSummary({ type: 'PK', freq: 2750, q: 1 })).toBe('Peak, 2750 Hz, Q 1');
	});

	it('rounds a computed Q to three decimals', () => {
		expect(filterSummary({ type: 'LSQ', freq: 105, q: Math.SQRT1_2 })).toBe(
			'Low Shelf, 105 Hz, Q 0.707'
		);
	});

	it('has nothing to say of a tilt, which has neither', () => {
		expect(filterSummary({ type: 'TILT', freq: 0, q: 0 })).toBeUndefined();
	});
});
