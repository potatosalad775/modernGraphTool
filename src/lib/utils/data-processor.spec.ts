import { describe, it, expect } from 'vitest';
import { DataProcessor, anchorAndNormalizeSamples } from './data-processor.js';
import { normalizeChannels } from './fr-normalizer.js';
import FRSmoother from './fr-smoother.js';
import type { ChannelData, FRDataPoint, SampleData } from '#lib/types/data-types.js';

// ── Fixtures ─────────────────────────────────────────────────────────────────

/** Evenly log-spaced, as the smoother requires of every curve the parser hands it. */
const GRID: number[] = Array.from({ length: 400 }, (_, i) => 20 * Math.pow(1000, i / 399));

function channel(shape: (hz: number) => number): ChannelData {
	return {
		data: GRID.map((hz) => [hz, shape(hz)] as FRDataPoint),
		metadata: { minFreq: 20, maxFreq: 20000 }
	};
}

/** Deterministic wiggle so channels are not trivially parallel. */
function wobble(hz: number, phase: number): number {
	return 3 * Math.sin(Math.log10(hz) * 4 + phase);
}

const PARAMS_AVG = { smoothValue: '1/12', normType: 'Avg', normHz: 500 };
const PARAMS_HZ = { smoothValue: '1/12', normType: 'Hz', normHz: 1000 };

function sample(offset: number): SampleData {
	return {
		L: channel((hz) => 80 + offset + wobble(hz, 0)),
		R: channel((hz) => 80 + offset + wobble(hz, 1.1) + 2)
	};
}

function labelledSample(label: string, offset: number): SampleData {
	return {
		label,
		L: channel((hz) => 80 + offset + wobble(hz, 0.3)),
		R: channel((hz) => 80 + offset + wobble(hz, 2.0) - 1)
	};
}

/** Index-wise L − R difference, the quantity a shared offset must preserve. */
function channelDelta(s: SampleData): number[] {
	return s.L!.data.map(([, l], i) => l - s.R!.data[i][1]);
}

// ── processSamples ───────────────────────────────────────────────────────────

describe('DataProcessor.processSamples', () => {
	const raw = [sample(0), sample(-4), sample(7)];

	it('carries the run label through unchanged', () => {
		const labelled = [labelledSample('Center', 0), labelledSample('Front', 3)];
		const out = DataProcessor.processSamples(labelled, PARAMS_AVG);
		expect(out.map((s) => s.label)).toEqual(['Center', 'Front']);
	});

	it('leaves the label absent when the run has none', () => {
		const out = DataProcessor.processSamples(raw, PARAMS_AVG);
		expect(out.every((s) => s.label === undefined)).toBe(true);
	});

	it('normalizes L and R of a run with a single shared offset', () => {
		// Within a run, channel balance survives normalization. Compare against
		// the same data smoothed but not normalized.
		const smoothed = raw.map((s) => ({
			L: FRSmoother.smoothChannels({ L: s.L }, PARAMS_AVG.smoothValue).L,
			R: FRSmoother.smoothChannels({ R: s.R }, PARAMS_AVG.smoothValue).R
		}));
		const processed = DataProcessor.processSamples(raw, PARAMS_AVG);

		for (let i = 0; i < raw.length; i++) {
			const before = channelDelta(smoothed[i]);
			const after = channelDelta(processed[i]);
			expect(after).toHaveLength(before.length);
			for (let k = 0; k < before.length; k++) {
				expect(after[k]).toBeCloseTo(before[k], 1);
			}
		}
	});

	it('anchors every run against one pooled mean, preserving the spread', () => {
		// Normalizing each run on its own would pull runs 4 dB apart onto the same midrange mean.
		const out = DataProcessor.processSamples([sample(0), sample(-4)], PARAMS_AVG);
		const mid = (s: SampleData) => {
			const pts = s.L!.data.filter(([hz]) => hz >= 300 && hz <= 3000);
			return pts.reduce((sum, [, db]) => sum + db, 0) / pts.length;
		};
		expect(mid(out[0]) - mid(out[1])).toBeCloseTo(4, 1);
	});

	it('translates the envelope vertically when normalization changes', () => {
		// Invariant span, but not invariant position — otherwise normalization
		// would have no effect on a sample set at all.
		const viaAvg = DataProcessor.processSamples(raw, PARAMS_AVG);
		const viaHz = DataProcessor.processSamples(raw, PARAMS_HZ);
		expect(viaAvg[0].L!.data[0][1]).not.toBeCloseTo(viaHz[0].L!.data[0][1], 2);
	});

	it('recomputes AVG as the mean of the resulting L and R', () => {
		const out = DataProcessor.processSamples(raw, PARAMS_AVG);
		for (const s of out) {
			expect(s.AVG).toBeDefined();
			for (let k = 0; k < s.AVG!.data.length; k++) {
				const expected = (s.L!.data[k][1] + s.R!.data[k][1]) / 2;
				expect(s.AVG!.data[k][1]).toBeCloseTo(expected, 6);
			}
		}
	});

	it('handles a run with only one channel', () => {
		const out = DataProcessor.processSamples(
			[{ L: channel((hz) => 80 + wobble(hz, 0)) }],
			PARAMS_AVG
		);
		expect(out[0].L).toBeDefined();
		expect(out[0].R).toBeUndefined();
	});
});

// ── anchorAndNormalizeSamples ────────────────────────────────────────────────

describe('anchorAndNormalizeSamples', () => {
	it.each(['Avg', 'Hz'])('keeps the runs on the main curves with fewer R runs (%s)', (type) => {
		// L sits 10 dB above R, and one R file is missing.
		const run = (db: number) => channel((hz) => db + wobble(hz, 0));
		const samples: SampleData[] = [
			{ L: run(89), R: run(79) },
			{ L: run(90), R: run(81) },
			{ L: run(91) }
		];
		const main = normalizeChannels({ L: run(90), R: run(80), AVG: run(85) }, type, 1000);

		const out = anchorAndNormalizeSamples(samples, type, 1000);

		out[1].L!.data.forEach(([, db], i) => expect(db).toBeCloseTo(main.L!.data[i][1], 1));
		out[1].R!.data.forEach(([, db], i) => expect(db).toBeCloseTo(main.R!.data[i][1] + 1, 1));
	});

	it('keeps the runs on the main curves where the set mean is below the dB floor', () => {
		// Far below the midrange above 10 kHz, but L is still inside the range there.
		const run = (db: number, top: number) => channel((hz) => (hz > 10000 ? top : db));
		const [L, R] = [run(80, 45), run(80, 25)];
		const main = normalizeChannels({ L, R }, 'Avg', 1000);

		const [out] = anchorAndNormalizeSamples([{ L, R }], 'Avg', 1000);

		expect(out.L!.data).toEqual(main.L!.data);
		expect(out.R!.data).toEqual(main.R!.data);
	});

	it('returns an empty list for empty input', () => {
		expect(anchorAndNormalizeSamples([], 'Avg', 500)).toEqual([]);
	});

	it('puts a lone curve at 0 dB on its own midrange mean', () => {
		const single: SampleData[] = [{ label: 'only', L: channel((hz) => 80 + wobble(hz, 0)) }];
		const out = anchorAndNormalizeSamples(single, 'Avg', 500);

		expect(out).toHaveLength(1);
		expect(out[0].label).toBe('only');
		expect(out[0].R).toBeUndefined();
		expect(out[0].AVG).toBeUndefined();

		// Avg normalization puts the midrange mean at 0 dB.
		const mid = out[0].L!.data.filter(([hz]) => hz >= 300 && hz <= 3000);
		const mean = mid.reduce((sum, [, db]) => sum + db, 0) / mid.length;
		expect(mean).toBeCloseTo(0, 1);
	});

	it('preserves every pairwise difference across runs and channels', () => {
		const raw = [labelledSample('A', 0), labelledSample('B', 5)];
		const smoothed = raw.map((s) => ({
			label: s.label,
			L: FRSmoother.smoothChannels({ L: s.L }, '1/12').L,
			R: FRSmoother.smoothChannels({ R: s.R }, '1/12').R
		}));
		const out = anchorAndNormalizeSamples(smoothed, 'Hz', 1000);

		const n = out[0].L!.data.length;
		for (let k = 0; k < n; k++) {
			// run-to-run within a channel
			expect(out[1].L!.data[k][1] - out[0].L!.data[k][1]).toBeCloseTo(
				smoothed[1].L!.data[k][1] - smoothed[0].L!.data[k][1],
				1
			);
			// L-to-R across channels
			expect(out[0].L!.data[k][1] - out[0].R!.data[k][1]).toBeCloseTo(
				smoothed[0].L!.data[k][1] - smoothed[0].R!.data[k][1],
				1
			);
		}
	});
});
