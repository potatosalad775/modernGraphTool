import { describe, it, expect } from 'vitest';
import { opacity, pixelSize, readLegendConfig } from './legend-config.js';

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
	it('defaults to 11-unit text, names at 650, 10 lines, bottom left, a background at 80%, one size at every width', () => {
		expect(readLegendConfig()).toEqual({
			location: 'BOTTOM_LEFT',
			offsets: { left: undefined, right: undefined, up: undefined, down: undefined },
			textSize: 11,
			// The readout card is drawn for 12; it follows `TEXT_SIZE` only once that is set.
			readoutTextSize: 12,
			weight: '650',
			maxRows: 10,
			backgroundOpacity: 0.8,
			enlargeOnPhone: false
		});
	});
});

describe('opacity', () => {
	it('keeps a number from 0 to 1, both ends included', () => {
		expect(opacity(0, 0.8)).toBe(0);
		expect(opacity(0.5, 0.8)).toBe(0.5);
		expect(opacity(1, 0.8)).toBe(1);
	});

	it('falls back for anything else', () => {
		expect(opacity(undefined, 0.8)).toBe(0.8);
		expect(opacity(80, 0.8)).toBe(0.8);
		expect(opacity(-0.1, 0.8)).toBe(0.8);
	});
});
