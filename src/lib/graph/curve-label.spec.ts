import { describe, it, expect } from 'vitest';
import { sampleKeyParts } from './curve-label.js';
import type { FRDataObject } from '#lib/types/data-types.js';

/**
 * How a run key names its run. The names the legend and the readout print from
 * it are covered by curve-label-rows.spec.ts.
 */

function obj(extra: Partial<FRDataObject> = {}): FRDataObject {
	return {
		uuid: 'a',
		type: 'phone',
		identifier: 'Phone A',
		channels: {},
		dispChannel: ['AVG'],
		colors: {},
		dash: '',
		...extra
	} as FRDataObject;
}

describe('sampleKeyParts', () => {
	const withRuns = () =>
		obj({ samples: [{ label: 'Center' }, { label: 'Front' }, {}] } as Partial<FRDataObject>);

	it('resolves the label and channel of a run key', () => {
		expect(sampleKeyParts(withRuns(), 'sample1_R')).toEqual({
			label: 'Front',
			channel: 'R',
			index: 1
		});
	});

	it('falls back to a 1-based ordinal for an unlabelled run', () => {
		// Keys are 0-based internally; "Sample 3" is how the operator numbered it.
		expect(sampleKeyParts(withRuns(), 'sample2_AVG')!.label).toBe('Sample 3');
	});

	it('falls back to the ordinal for an index past the end of the set', () => {
		expect(sampleKeyParts(withRuns(), 'sample9_L')!.label).toBe('Sample 10');
	});

	it('returns null for a key it cannot parse', () => {
		expect(sampleKeyParts(withRuns(), 'L1')).toBeNull();
		expect(sampleKeyParts(withRuns(), 'garbage')).toBeNull();
		expect(sampleKeyParts(withRuns(), 'sample0_X')).toBeNull();
	});
});
