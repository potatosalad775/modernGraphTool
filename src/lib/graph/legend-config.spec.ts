import { describe, it, expect } from 'vitest';
import { pixelSize, readLegendConfig } from './legend-config.js';

describe('pixelSize', () => {
	it('reads a bare number or a px length', () => {
		expect(pixelSize('12')).toBe(12);
		expect(pixelSize('15px')).toBe(15);
		expect(pixelSize(' 13.5 PX ')).toBe(13.5);
	});

	it('reads any other unit as unset, not as that many graph units', () => {
		expect(pixelSize('1.2em')).toBeUndefined();
		expect(pixelSize('110%')).toBeUndefined();
		expect(pixelSize('large')).toBeUndefined();
		expect(pixelSize(undefined)).toBeUndefined();
	});
});

describe('readLegendConfig', () => {
	it('defaults to the GraphLegend card: 11-unit text, names at 650, 8 lines, bottom left', () => {
		expect(readLegendConfig()).toEqual({
			location: 'BOTTOM_LEFT',
			offsets: { left: undefined, right: undefined, up: undefined, down: undefined },
			textSize: 11,
			// The readout card is drawn for 12; it follows `TEXT_SIZE` only once that is set.
			readoutTextSize: 12,
			weight: '650',
			maxRows: 8
		});
	});
});
