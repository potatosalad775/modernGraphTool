import { describe, it, expect } from 'vitest';
import { logToLinear, linearToLog } from './log-scale.js';

describe('logToLinear', () => {
	it('maps minimum value to 0', () => {
		expect(logToLinear(20, 20, 20000)).toBe(0);
	});

	it('maps maximum value to steps', () => {
		expect(logToLinear(20000, 20, 20000)).toBe(1000);
	});

	it('maps geometric midpoint to steps/2', () => {
		const geomMid = Math.sqrt(20 * 20000); // ~632.46
		expect(logToLinear(geomMid, 20, 20000)).toBe(500);
	});

	it('returns integer positions', () => {
		const freqs = [30, 100, 500, 1000, 5000, 15000];
		for (const f of freqs) {
			const result = logToLinear(f, 20, 20000);
			expect(result).toBe(Math.round(result));
		}
	});
});

describe('linearToLog', () => {
	it('maps position 0 to min', () => {
		expect(linearToLog(0, 20, 20000)).toBeCloseTo(20, 5);
	});

	it('maps position steps to max', () => {
		expect(linearToLog(1000, 20, 20000)).toBeCloseTo(20000, 0);
	});

	it('maps midpoint to geometric mean', () => {
		const geomMid = Math.sqrt(20 * 20000);
		expect(linearToLog(500, 20, 20000)).toBeCloseTo(geomMid, 2);
	});
});

describe('logToLinear / linearToLog roundtrip', () => {
	const testFreqs = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];

	it('roundtrips representative frequencies within rounding tolerance', () => {
		for (const freq of testFreqs) {
			const pos = logToLinear(freq, 20, 20000);
			const recovered = linearToLog(pos, 20, 20000);
			// Integer rounding in logToLinear causes proportionally larger absolute
			// error at higher frequencies — use relative tolerance (~1%)
			const relativeError = Math.abs(recovered - freq) / freq;
			expect(relativeError).toBeLessThan(0.02);
		}
	});

	it('roundtrips Q factor range (0.1 to 30)', () => {
		const qValues = [0.1, 0.5, 0.707, 1.0, 1.414, 5.0, 10.0, 30.0];
		for (const q of qValues) {
			const pos = logToLinear(q, 0.1, 30);
			const recovered = linearToLog(pos, 0.1, 30);
			expect(recovered).toBeCloseTo(q, 1);
		}
	});
});
