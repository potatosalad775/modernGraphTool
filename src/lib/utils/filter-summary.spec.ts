import { describe, it, expect } from 'vitest';
import { filterSummary } from './filter-summary.js';

describe('filterSummary', () => {
	it('names a shelf or a peak by its type and frequency', () => {
		expect(filterSummary({ type: 'LSQ', freq: 105 })).toBe('Low Shelf, 105 Hz');
		expect(filterSummary({ type: 'HSQ', freq: 2500 })).toBe('High Shelf, 2500 Hz');
		expect(filterSummary({ type: 'PK', freq: 2750 })).toBe('Peak, 2750 Hz');
	});

	it('has nothing to say of a tilt, which has no frequency', () => {
		expect(filterSummary({ type: 'TILT', freq: 0 })).toBeUndefined();
	});
});
