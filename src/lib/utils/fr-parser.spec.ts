import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import FRParser from './fr-parser.js';
import type { ChannelData, FRDataPoint } from '#lib/types/data-types.js';

/** Helper: create ChannelData with a given base dB and point count */
function makeChannelData(baseDb: number, count = 480): ChannelData {
	const step = Math.pow(2, 1 / 48);
	let freq = 20;
	const data: FRDataPoint[] = [];
	for (let i = 0; i < count; i++) {
		data.push([freq, baseDb + Math.sin(i * 0.1) * 3]);
		freq *= step;
	}
	return { data, metadata: { minFreq: 20, maxFreq: freq } };
}

/** The original `findIndex`-per-target interpolation, kept as the equivalence reference. */
function referenceInterpolate(raw: FRDataPoint[]): FRDataPoint[] {
	return FRParser.standardFrequencies.map((target) => {
		const index = raw.findIndex(([freq]) => freq > target);
		if (index === -1) return [target, raw[raw.length - 1][1]] as FRDataPoint;
		if (index === 0) return [target, raw[0][1]] as FRDataPoint;
		const [freq1, db1] = raw[index - 1];
		const [freq2, db2] = raw[index];
		return [target, db1 + (db2 - db1) * ((target - freq1) / (freq2 - freq1))] as FRDataPoint;
	});
}

/** `count` log-spaced points from `from` to `to` Hz, off the 1/48oct grid. */
function logSpaced(count: number, from = 20, to = 20000): FRDataPoint[] {
	return Array.from({ length: count }, (_, i) => {
		const f = from * Math.pow(to / from, i / (count - 1));
		return [f, 75 + Math.sin(i * 0.05) * 8 + Math.cos(i * 1.7)] as FRDataPoint;
	});
}

/** Deterministic pseudo-random numbers in [0, 1), so a failure reproduces. */
function seeded(seed: number): () => number {
	let state = seed;
	return () => (state = (state * 1664525 + 1013904223) % 4294967296) / 4294967296;
}

describe('FRParser', () => {
	describe('parseFRData', () => {
		it('parses tab-separated frequency/dB data', async () => {
			const raw = '100\t80\n1000\t85\n10000\t75';
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBeGreaterThan(0);
			// All points should be interpolated to standard 1/48-octave frequencies
			expect(result.metadata.minFreq).toBe(20);
		});

		it('parses space-separated data', async () => {
			const raw = '100 80\n1000 85\n10000 75';
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBeGreaterThan(0);
		});

		it('parses comma-separated data', async () => {
			const raw = '100,80\n1000,85\n10000,75';
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBeGreaterThan(0);
		});

		it('skips comment lines starting with #', async () => {
			const raw = '# This is a comment\n100\t80\n1000\t85\n10000\t75';
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBeGreaterThan(0);
		});

		it('skips non-numeric header lines', async () => {
			const raw = 'Frequency\tSPL\n100\t80\n1000\t85\n10000\t75';
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBeGreaterThan(0);
		});

		it('handles empty input gracefully', async () => {
			const raw = '';
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBe(0);
		});

		it('handles data with weight column', async () => {
			const raw = '100\t80\t1.0\n1000\t85\t0.8\n10000\t75\t0.5';
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBeGreaterThan(0);
			expect(result.metadata.weights!.length).toBeGreaterThan(0);
		});

		it('filters out data points outside valid range', async () => {
			// frequency < 20 and > 20000 should be filtered
			const raw = '5\t80\n100\t80\n1000\t85\n25000\t70';
			const result = await FRParser.parseFRData(raw);
			// Only points within 20-20000 Hz are kept, then interpolated
			expect(result.data.length).toBeGreaterThan(0);
			expect(result.data[0][0]).toBeGreaterThanOrEqual(20);
		});

		it('filters out extreme dB values', async () => {
			// dB < -40 and > 120 should be filtered
			const raw = '100\t-50\n1000\t85\n10000\t130';
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBeGreaterThan(0);
		});

		it('interpolates data to standard 1/48 octave frequencies', async () => {
			const raw = '20\t80\n20000\t60';
			const result = await FRParser.parseFRData(raw);
			// Standard frequencies start at 20 Hz with 1/48 octave steps
			expect(result.data[0][0]).toBeCloseTo(20, 0);
			// Should have many interpolated points between 20 and 20000
			expect(result.data.length).toBeGreaterThan(100);
		});

		it('sorts data by frequency', async () => {
			const raw = '10000\t75\n100\t80\n1000\t85';
			const result = await FRParser.parseFRData(raw);
			for (let i = 1; i < result.data.length; i++) {
				expect(result.data[i][0]).toBeGreaterThanOrEqual(result.data[i - 1][0]);
			}
		});
	});

	describe('parseFRData edge cases', () => {
		it('handles Windows-style CRLF line endings', async () => {
			const raw = '100\t80\r\n1000\t85\r\n10000\t75';
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBeGreaterThan(0);
		});

		it('handles extra whitespace padding', async () => {
			const raw = '  100  \t  80  \n  1000  \t  85  \n  10000  \t  75  ';
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBeGreaterThan(0);
		});

		it('handles mixed valid and invalid lines', async () => {
			const raw = '100\t80\n---invalid---\n1000\t85\nXYZ\n10000\t75';
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBeGreaterThan(0);
		});

		it('handles only comment lines gracefully', async () => {
			const raw = '# comment 1\n# comment 2\n# comment 3';
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBe(0);
		});

		it('handles large file (1000+ raw points)', async () => {
			const lines: string[] = [];
			for (let f = 20; f <= 20000; f += 20) {
				lines.push(`${f}\t${80 + Math.sin(f / 1000) * 5}`);
			}
			const raw = lines.join('\n');
			const result = await FRParser.parseFRData(raw);
			expect(result.data.length).toBeGreaterThan(0);
			// Should still interpolate to standard 1/48 octave
			expect(result.data[0][0]).toBeCloseTo(20, 0);
		});
	});

	describe('_parseFrequency', () => {
		it('parses a plain number', () => {
			expect(FRParser._parseFrequency('1000')).toBe(1000);
		});

		it('parses decimal frequencies', () => {
			expect(FRParser._parseFrequency('20.5')).toBeCloseTo(20.5);
		});
	});

	describe('_isValidDataPoint', () => {
		it('accepts valid data in range', () => {
			expect(FRParser._isValidDataPoint(1000, 80)).toBe(true);
		});

		it('rejects frequency below 20 Hz', () => {
			expect(FRParser._isValidDataPoint(10, 80)).toBe(false);
		});

		it('rejects frequency above 20000 Hz', () => {
			expect(FRParser._isValidDataPoint(25000, 80)).toBe(false);
		});

		it('rejects dB below -40', () => {
			expect(FRParser._isValidDataPoint(1000, -50)).toBe(false);
		});

		it('rejects dB above 120', () => {
			expect(FRParser._isValidDataPoint(1000, 130)).toBe(false);
		});

		it('rejects NaN values', () => {
			expect(FRParser._isValidDataPoint(NaN, 80)).toBe(false);
			expect(FRParser._isValidDataPoint(1000, NaN)).toBe(false);
		});

		it('rejects Infinity', () => {
			expect(FRParser._isValidDataPoint(Infinity, 80)).toBe(false);
		});

		it('accepts boundary values', () => {
			expect(FRParser._isValidDataPoint(20, -40)).toBe(true);
			expect(FRParser._isValidDataPoint(20000, 120)).toBe(true);
		});
	});

	describe('_resampleToStandard', () => {
		it('interpolates between two points', () => {
			const raw: [number, number][] = [
				[20, 80],
				[20000, 60]
			];
			const result = FRParser._resampleToStandard(raw);
			expect(result.length).toBeGreaterThan(2);
			// First point should be at 20 Hz
			expect(result[0][0]).toBeCloseTo(20, 0);
			// Intermediate points should be interpolated
			const midPoint = result[Math.floor(result.length / 2)];
			expect(midPoint[1]).toBeGreaterThan(60);
			expect(midPoint[1]).toBeLessThan(80);
		});

		it('extrapolates before first data point', () => {
			const raw: [number, number][] = [
				[100, 80],
				[20000, 60]
			];
			const result = FRParser._resampleToStandard(raw);
			// Points before 100 Hz should use the first value
			expect(result[0][1]).toBe(80);
		});

		it('extrapolates after last data point', () => {
			const raw: [number, number][] = [
				[20, 80],
				[10000, 60]
			];
			const result = FRParser._resampleToStandard(raw);
			// Points after 10000 Hz should use the last value
			const lastPoint = result[result.length - 1];
			expect(lastPoint[1]).toBe(60);
		});
	});

	// Data no denser than the grid — at most one raw point per 1/48oct cell — is still
	// interpolated exactly as the original `findIndex` pass did.
	describe('_resampleToStandard — sparse input matches the reference interpolation', () => {
		it('matches when the raw points are the standard grid itself', () => {
			const raw = FRParser.standardFrequencies.map(
				(f, i) => [f, 80 + Math.sin(i * 0.1) * 3] as FRDataPoint
			);
			expect(FRParser._resampleToStandard(raw)).toEqual(referenceInterpolate(raw));
		});

		it('matches on a 300-point log-spaced file that starts and ends inside the band', () => {
			const raw = logSpaced(300, 23.5, 19000);
			expect(FRParser._resampleToStandard(raw)).toEqual(referenceInterpolate(raw));
		});

		it('matches on a ragged raw file', () => {
			const next = seeded(48);
			const raw: FRDataPoint[] = [];
			// Every step wider than a 1/48oct cell (×1.0146)
			for (let f = 20; f <= 20000; f *= 1.015 + next() * 0.2) raw.push([f, 60 + next() * 30]);
			expect(FRParser._resampleToStandard(raw)).toEqual(referenceInterpolate(raw));
		});

		it('matches with a single raw point', () => {
			const raw: FRDataPoint[] = [[1000, 85]];
			expect(FRParser._resampleToStandard(raw)).toEqual(referenceInterpolate(raw));
		});
	});

	describe('_resampleToStandard — dense input', () => {
		const grid = FRParser.standardFrequencies;
		const powerMean = (...db: number[]) =>
			10 * Math.log10(db.reduce((sum, d) => sum + Math.pow(10, d / 10), 0) / db.length);

		it('takes the power mean of the raw points in a cell', () => {
			const k = 240;
			const raw: FRDataPoint[] = [
				[20, 60],
				[grid[k] * 0.999, 80],
				[grid[k] * 1.001, 70],
				[20000, 60]
			];
			expect(FRParser._resampleToStandard(raw)[k][1]).toBeCloseTo(powerMean(80, 70), 10);
		});

		// Plain interpolation at the grid frequencies would read only every other sample
		// here and draw a flat 80 dB line.
		it('uses every sample of a 96ppo file', () => {
			const raw: FRDataPoint[] = [];
			// Half a step off the grid, so no sample sits on a cell boundary
			for (let i = 0; 20 * Math.pow(2, (i + 0.5) / 96) <= 20000; i++) {
				raw.push([20 * Math.pow(2, (i + 0.5) / 96), i % 2 === 0 ? 80 : 70]);
			}
			const result = FRParser._resampleToStandard(raw);
			for (const [, db] of result.slice(1, -1)) expect(db).toBeCloseTo(powerMean(80, 70), 6);
		});

		it('averages duplicate frequencies', () => {
			const raw = logSpaced(300).flatMap(([f, db]) => [
				[f, db] as FRDataPoint,
				[f, db + 2] as FRDataPoint
			]);
			const result = FRParser._resampleToStandard(raw);
			const exact = result.findIndex(([f]) => raw.some(([r]) => Math.abs(r / f - 1) < 1e-3));
			const [rawFreq, rawDb] = raw.find(([r]) => Math.abs(r / result[exact][0] - 1) < 1e-3)!;
			expect(rawFreq).toBeGreaterThan(0);
			expect(result[exact][1]).toBeCloseTo(powerMean(rawDb, rawDb + 2), 10);
		});

		it('counts a raw point on a cell boundary in one cell only', () => {
			const k = 240;
			const edge = grid[k] * Math.pow(2, 1 / 96); // upper edge of cell k, lower of k+1
			const raw: FRDataPoint[] = [
				[20, 60],
				[grid[k], 70],
				[edge, 90],
				[grid[k + 1], 80],
				[20000, 60]
			];
			const result = FRParser._resampleToStandard(raw);
			expect(result[k][1]).toBe(70); // alone in its cell: interpolated, i.e. itself
			expect(result[k + 1][1]).toBeCloseTo(powerMean(90, 80), 10);
		});
	});

	// ── Multi-sample averaging ──────────────────────────────────────────────

	describe('_averageChannelData', () => {
		it('returns same data for a single channel', () => {
			const ch = makeChannelData(80, 10);
			const result = FRParser._averageChannelData([ch]);
			expect(result.data.length).toBe(10);
			for (let i = 0; i < 10; i++) {
				expect(result.data[i][1]).toBeCloseTo(ch.data[i][1], 10);
			}
		});

		it('averages two channels point-by-point', () => {
			const ch1 = makeChannelData(80, 10);
			const ch2 = makeChannelData(90, 10);
			const result = FRParser._averageChannelData([ch1, ch2]);
			expect(result.data.length).toBe(10);
			for (let i = 0; i < 10; i++) {
				const expected = (ch1.data[i][1] + ch2.data[i][1]) / 2;
				expect(result.data[i][1]).toBeCloseTo(expected, 10);
			}
		});

		it('averages three channels correctly', () => {
			const ch1 = makeChannelData(70, 5);
			const ch2 = makeChannelData(80, 5);
			const ch3 = makeChannelData(90, 5);
			const result = FRParser._averageChannelData([ch1, ch2, ch3]);
			expect(result.data.length).toBe(5);
			for (let i = 0; i < 5; i++) {
				const expected = (ch1.data[i][1] + ch2.data[i][1] + ch3.data[i][1]) / 3;
				expect(result.data[i][1]).toBeCloseTo(expected, 10);
			}
		});

		it('preserves frequency values from the first channel', () => {
			const ch1 = makeChannelData(80, 5);
			const ch2 = makeChannelData(90, 5);
			const result = FRParser._averageChannelData([ch1, ch2]);
			for (let i = 0; i < 5; i++) {
				expect(result.data[i][0]).toBe(ch1.data[i][0]);
			}
		});

		it('preserves metadata from the first channel', () => {
			const ch1 = makeChannelData(80, 5);
			ch1.metadata.minFreq = 20;
			ch1.metadata.maxFreq = 20000;
			const ch2 = makeChannelData(90, 5);
			const result = FRParser._averageChannelData([ch1, ch2]);
			expect(result.metadata.minFreq).toBe(20);
			expect(result.metadata.maxFreq).toBe(20000);
		});
	});

	// ── Sample sets ─────────────────────────────────────────────────────────
	//
	// One fetch path now serves both filename conventions. The numbered form's
	// unnumbered fallback and the explicit form's labels are both parameters of
	// the same function rather than two near-identical copies of it.

	describe('getFRSampleData', () => {
		const realFetch = globalThis.fetch;
		afterEach(() => {
			globalThis.fetch = realFetch;
		});

		/** Serve only the filenames in `available`; 404 everything else. */
		const serve = (available: Record<string, number>) => {
			globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
				const name = String(url);
				const match = Object.keys(available).find((f) => name.endsWith(f));
				if (!match) return new Response('', { status: 404 });
				return new Response(`20\t${available[match]}\n20000\t${available[match]}\n`, {
					status: 200
				});
			}) as unknown as typeof fetch;
		};

		it('handles empty sample array', async () => {
			const result = await FRParser.getFRSampleData([]);
			expect(result.samples).toEqual([]);
			expect(result.averaged.L).toBeUndefined();
			expect(result.averaged.R).toBeUndefined();
			expect(result.averaged.AVG).toBeUndefined();
		});

		it('produces empty samples when all files fail to load', async () => {
			// Non-existent files will fail fetch and return null
			const result = await FRParser.getFRSampleData([
				{ L: 'nonexistent_L1.txt', R: 'nonexistent_R1.txt' },
				{ L: 'nonexistent_L2.txt', R: 'nonexistent_R2.txt' }
			]);
			// Samples should exist but be empty objects
			expect(result.samples.length).toBe(2);
			expect(result.samples[0].L).toBeUndefined();
			expect(result.samples[0].R).toBeUndefined();
			// Averaged channels should be empty
			expect(result.averaged.L).toBeUndefined();
			expect(result.averaged.R).toBeUndefined();
			expect(result.averaged.AVG).toBeUndefined();
		});

		it('attaches the curator label to each run', async () => {
			serve({ 'A L.txt': 80, 'A R.txt': 78, 'B L.txt': 90, 'B R.txt': 88 });
			const result = await FRParser.getFRSampleData(
				[
					{ L: 'A L.txt', R: 'A R.txt' },
					{ L: 'B L.txt', R: 'B R.txt' }
				],
				['Center', 'Front']
			);
			expect(result.samples.map((s) => s.label)).toEqual(['Center', 'Front']);
			// Averaged main channels are the mean across runs.
			expect(result.averaged.L!.data[0][1]).toBeCloseTo(85, 5);
			expect(result.averaged.AVG!.data[0][1]).toBeCloseTo(84, 5);
		});

		it('leaves labels off when none are supplied', async () => {
			serve({ 'A L.txt': 80, 'A R.txt': 80 });
			const result = await FRParser.getFRSampleData([{ L: 'A L.txt', R: 'A R.txt' }]);
			expect(result.samples[0].label).toBeUndefined();
		});

		it('falls back to the unnumbered pair for run 1 when the numbered one 404s', async () => {
			// The `count` form only: run 1 is the one that can also be named
			// "Foo L.txt" on a database that started out single-sample.
			serve({ 'Foo L.txt': 80, 'Foo R.txt': 78 });
			const result = await FRParser.getFRSampleData([
				{
					L: 'Foo L1.txt',
					R: 'Foo R1.txt',
					fallback: { L: 'Foo L.txt', R: 'Foo R.txt' }
				},
				{ L: 'Foo L2.txt', R: 'Foo R2.txt' }
			]);
			expect(result.samples[0].L).toBeDefined();
			expect(result.samples[0].L!.data[0][1]).toBeCloseTo(80, 5);
			expect(result.samples[1].L).toBeUndefined();
		});

		it('counts a page served in place of a missing file as missing', async () => {
			// The bundled .htaccess answers a missing file with index.html and a 200.
			globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
				const name = String(url);
				const isData = ['Foo L.txt', 'Foo R.txt', 'Foo L2.txt'].some((f) => name.endsWith(f));
				return new Response(isData ? '20\t80\n20000\t80\n' : '<!doctype html>\n<p>App</p>');
			}) as unknown as typeof fetch;
			const { samples, averaged } = await FRParser.getFRSampleData([
				{ L: 'Foo L1.txt', R: 'Foo R1.txt', fallback: { L: 'Foo L.txt', R: 'Foo R.txt' } },
				{ L: 'Foo L2.txt', R: 'Foo R2.txt' }
			]);
			expect(samples.map((s) => Object.keys(s))).toEqual([['L', 'R'], ['L']]);
			expect(averaged.AVG!.data[0][1]).toBeCloseTo(80, 5);
		});

		it('does not use the fallback when the numbered pair resolves', async () => {
			serve({ 'Foo L1.txt': 70, 'Foo R1.txt': 70, 'Foo L.txt': 99, 'Foo R.txt': 99 });
			const result = await FRParser.getFRSampleData([
				{ L: 'Foo L1.txt', R: 'Foo R1.txt', fallback: { L: 'Foo L.txt', R: 'Foo R.txt' } }
			]);
			expect(result.samples[0].L!.data[0][1]).toBeCloseTo(70, 5);
		});
	});

	describe('getFRDataFromMetadata', () => {
		it('throws when a variant has neither sample files nor an L/R pair', async () => {
			await expect(
				FRParser.getFRDataFromMetadata('phone', {
					brand: 'B',
					name: 'N',
					identifier: 'B N',
					files: [{ suffix: '', fullName: 'B N', fileName: 'N' }]
				})
			).rejects.toThrow(/neither sample files nor an L\/R pair/);
		});

		describe('with files on the server', () => {
			const realFetch = globalThis.fetch;
			let served: string[];

			beforeEach(() => {
				served = [];
				globalThis.fetch = vi.fn(async (url: string | URL | Request) => {
					const name = String(url);
					return served.some((f) => name.endsWith(f))
						? new Response(`20\t${name.includes('Foam') ? 70 : 80}\n`)
						: new Response('', { status: 404 });
				}) as unknown as typeof fetch;
			});

			afterEach(() => {
				globalThis.fetch = realFetch;
			});

			const pair = (name: string, suffix: string) => ({
				suffix,
				fullName: `B ${name}`,
				fileName: name,
				files: { L: `${name} L.txt`, R: `${name} R.txt` }
			});
			const phone = {
				brand: 'B',
				name: 'X',
				identifier: 'B X',
				files: [pair('X Foam', 'Foam'), pair('X Stock', '')]
			};

			it('throws when no file of the variant loads', async () => {
				await expect(FRParser.getFRDataFromMetadata('phone', phone)).rejects.toThrow(
					'X Foam L.txt'
				);
			});

			it('loads the unsuffixed variant for an empty suffix, wherever it is listed', async () => {
				served = ['X Foam L.txt', 'X Stock L.txt'];
				const stock = await FRParser.getFRDataFromMetadata('phone', phone, '');
				expect(stock.L!.data[0][1]).toBeCloseTo(80, 5);
				const first = await FRParser.getFRDataFromMetadata('phone', phone);
				expect(first.L!.data[0][1]).toBeCloseTo(70, 5);
			});
		});
	});
});
