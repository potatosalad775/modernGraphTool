import { describe, it, expect } from 'vitest';
import { pixelSize } from './legend-config.js';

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
