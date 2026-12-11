import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getColorForType, getDashForType } from './curve-insert.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { formatOklch, hexToOklch, parseOklch } from '#lib/utils/curve-palette.js';
import type { FRDataObject } from '#lib/types/data-types.js';

const GREY = formatOklch(0.65, 0, 0);

function target(uuid: string, color: string): FRDataObject {
	return {
		uuid,
		type: 'target',
		identifier: `${uuid} Target`,
		channels: { AVG: { data: [[1000, 75]], metadata: { minFreq: 20, maxFreq: 20000 } } },
		dispChannel: ['AVG'],
		dispSuffix: '',
		colors: { AVG: color },
		dash: '4 4'
	};
}

describe('curve-insert target styling', () => {
	let savedConfig: typeof window.GRAPHTOOL_CONFIG;

	beforeEach(() => {
		savedConfig = window.GRAPHTOOL_CONFIG;
		frStore.clear();
	});

	afterEach(() => {
		window.GRAPHTOOL_CONFIG = savedConfig;
		frStore.clear();
	});

	function setTraceStyling(styling: Record<string, unknown>): void {
		window.GRAPHTOOL_CONFIG = { TRACE_STYLING: styling } as typeof window.GRAPHTOOL_CONFIG;
	}

	it('starts a target at its TARGET_TRACE_COLOR, with or without the Target suffix', () => {
		setTraceStyling({
			TARGET_TRACE_COLOR: [
				{ name: 'Harman IE 2019v2', color: '#cc3344' },
				{ name: 'IEF Neutral 2023 Target', color: 'oklch(0.7 0.1 150)' }
			]
		});

		expect(getColorForType('target', 'Harman IE 2019v2 Target')).toEqual({
			AVG: formatOklch(...hexToOklch('#cc3344'))
		});
		expect(getColorForType('target', 'IEF Neutral 2023 Target')).toEqual({
			AVG: formatOklch(0.7, 0.1, 150)
		});
	});

	it('gives a target without an entry the next free muted shade', () => {
		setTraceStyling({ TARGET_TRACE_COLOR: [{ name: 'Harman IE 2019v2', color: '#cc3344' }] });

		const first = getColorForType('target', 'KEMAR DF Target').AVG;
		expect(first).toBe(GREY);

		frStore.set('a', target('a', first));
		const second = getColorForType('target', 'ISO 11904-2 DF Target').AVG;
		expect(second).not.toBe(first);
		expect(parseOklch(second)[1]).toBeLessThanOrEqual(0.07);
	});

	it('ignores an entry with no usable color, and a list that is not one', () => {
		setTraceStyling({ TARGET_TRACE_COLOR: [{ name: 'KEMAR DF', color: '  ' }, null] });
		expect(getColorForType('target', 'KEMAR DF Target').AVG).toBe(GREY);

		setTraceStyling({ TARGET_TRACE_COLOR: 'red' });
		expect(getColorForType('target', 'KEMAR DF Target').AVG).toBe(GREY);
	});

	it('leaves a measurement out of TARGET_TRACE_COLOR', () => {
		setTraceStyling({ TARGET_TRACE_COLOR: [{ name: 'KEMAR DF', color: '#cc3344' }] });

		const colors = getColorForType('phone', 'KEMAR DF Target');
		expect(colors.AVG).not.toBe(formatOklch(...hexToOklch('#cc3344')));
		expect(colors.L).toBeDefined();
	});

	it('still reads TARGET_TRACE_DASH by the same name rule', () => {
		setTraceStyling({ TARGET_TRACE_DASH: [{ name: 'KEMAR DF', dash: '10 10' }] });

		expect(getDashForType('target', 'KEMAR DF Target')).toBe('10 10');
		expect(getDashForType('phone', 'KEMAR DF Target')).toBe('1 0');
	});
});
