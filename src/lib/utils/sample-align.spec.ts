import { describe, expect, it } from 'vitest';
import type { ChannelData, SampleData } from '#lib/types/data-types.js';
import { alignSamples } from './sample-align.js';

const FREQS = [100, 300, 1000, 3000, 8000];
const channel = (...db: number[]): ChannelData => ({
	data: FREQS.map((freq, i) => [freq, db[i]]),
	metadata: {} as ChannelData['metadata']
});
const flat = (level: number) => channel(...FREQS.map(() => level));
const values = (c: ChannelData | undefined) => c?.data.map(([, db]) => db);
/** Each run's L and R level, for runs that are flat. */
const levels = (samples: SampleData[]) => samples.map((s) => [values(s.L)?.[0], values(s.R)?.[0]]);

describe('alignSamples', () => {
	it('returns the runs as they are for none', () => {
		const runs = [{ L: flat(100) }, { L: flat(104) }];
		expect(alignSamples(runs, 'none')).toBe(runs);
	});

	it('keeps the channel balance of each run', () => {
		const runs = [
			{ label: 'A', L: flat(100), R: flat(100) },
			{ label: 'B', L: flat(104), R: flat(102) }
		];
		const aligned = alignSamples(runs, 'mid');
		expect(levels(aligned)).toEqual([
			[101.5, 101.5],
			[102.5, 100.5]
		]);
		expect(aligned.map((s) => s.label)).toEqual(['A', 'B']);
		expect(levels(runs)).toEqual([
			[100, 100],
			[104, 102]
		]);
	});

	it('matches the 300 Hz to 3 kHz average for mid', () => {
		const [a, b] = alignSamples(
			[{ L: channel(90, 99, 100, 101, 90) }, { L: channel(90, 103, 104, 108, 120) }],
			'mid'
		);
		expect(values(a.L)).toEqual([92.5, 101.5, 102.5, 103.5, 92.5]);
		expect(values(b.L)).toEqual([87.5, 100.5, 101.5, 105.5, 117.5]);
	});

	it('matches one frequency for a number', () => {
		const aligned = alignSamples(
			[{ L: channel(90, 99, 100, 101, 90) }, { L: channel(90, 103, 104, 108, 120) }],
			8000
		);
		expect(aligned.map((s) => values(s.L)![4])).toEqual([105, 105]);
	});

	it('places a run with one channel by the left-right gap of the runs with both', () => {
		const aligned = alignSamples(
			[{ L: flat(104), R: flat(100) }, { L: flat(110) }, { R: flat(97) }, {}],
			'mid'
		);
		expect(levels(aligned)).toEqual([
			[105, 101],
			[105, undefined],
			[undefined, 101],
			[undefined, undefined]
		]);
	});

	it('levels each side on its own when no run has both', () => {
		const aligned = alignSamples(
			[{ L: flat(100) }, { L: flat(104) }, { R: flat(90) }, { R: flat(92) }],
			'mid'
		);
		expect(levels(aligned)).toEqual([
			[102, undefined],
			[102, undefined],
			[undefined, 91],
			[undefined, 91]
		]);
	});
});
