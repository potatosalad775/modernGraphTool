import { describe, it, expect } from 'vitest';
import { averageChannels, isAveragable, type AverageSource } from './fr-average.js';
import type { Channel, ChannelData, FRDataObject, FRDataType } from '#lib/types/data-types.js';

/** A flat channel at `db`, on the two-point grid the other utils' specs use. */
function channel(db: number, freqs: number[] = [20, 1000, 20000]): ChannelData {
	return {
		data: freqs.map((f) => [f, db] as [number, number]),
		metadata: { minFreq: freqs[0], maxFreq: freqs[freqs.length - 1] }
	};
}

function source(channels: Record<string, ChannelData>, dispChannel: Channel[]): AverageSource {
	return { channels, dispChannel };
}

function makeItem(overrides: Partial<FRDataObject> = {}): FRDataObject {
	return {
		uuid: 'uuid-1',
		type: 'phone',
		identifier: 'Foo',
		channels: { AVG: channel(80) },
		dispChannel: ['AVG'],
		colors: { AVG: '#000' },
		dash: '1 0',
		...overrides
	};
}

describe('isAveragable', () => {
	it('accepts a visible phone that is displaying a channel it has', () => {
		expect(isAveragable(makeItem())).toBe(true);
	});

	it('accepts an inserted phone — an upload is the case the feature exists for', () => {
		expect(isAveragable(makeItem({ type: 'inserted-phone' }))).toBe(true);
	});

	it('rejects hidden items', () => {
		expect(isAveragable(makeItem({ hidden: true }))).toBe(false);
	});

	it.each(['target', 'eq', 'inserted-target', 'inserted-eq'] as FRDataType[])(
		'rejects %s — averaging it against a measurement is meaningless',
		(type) => {
			expect(isAveragable(makeItem({ type }))).toBe(false);
		}
	);

	it('rejects an item displaying a channel it has no data for', () => {
		expect(isAveragable(makeItem({ channels: { AVG: channel(80) }, dispChannel: ['L'] }))).toBe(
			false
		);
	});
});

describe('averageChannels', () => {
	it('averages a channel point-by-point across contributors', () => {
		const result = averageChannels([
			source({ AVG: channel(80) }, ['AVG']),
			source({ AVG: channel(90) }, ['AVG'])
		]);
		expect(result.AVG!.data.map(([, db]) => db)).toEqual([85, 85, 85]);
	});

	it('keeps the frequency grid of its contributors', () => {
		const result = averageChannels([
			source({ AVG: channel(80) }, ['AVG']),
			source({ AVG: channel(90) }, ['AVG'])
		]);
		expect(result.AVG!.data.map(([f]) => f)).toEqual([20, 1000, 20000]);
	});

	it('only counts a channel the item is actually displaying', () => {
		// Both hold L, but the second is drawn as AVG — so L has one contributor
		// and is dropped, and AVG never had two.
		const result = averageChannels([
			source({ L: channel(80) }, ['L']),
			source({ L: channel(90), AVG: channel(70) }, ['AVG'])
		]);
		expect(result.L).toBeUndefined();
		expect(result.AVG).toBeUndefined();
	});

	it('averages each channel over its own contributor count', () => {
		const result = averageChannels([
			source({ L: channel(80), R: channel(80) }, ['L', 'R']),
			source({ L: channel(90), R: channel(90) }, ['L', 'R']),
			source({ AVG: channel(0) }, ['AVG'])
		]);
		expect(result.L!.data[0][1]).toBe(85);
		expect(result.R!.data[0][1]).toBe(85);
		expect(result.AVG).toBeUndefined();
	});

	it('clamps to the shortest contributor instead of reading past its end', () => {
		const result = averageChannels([
			source({ AVG: channel(80, [20, 1000, 20000]) }, ['AVG']),
			source({ AVG: channel(90, [20, 1000]) }, ['AVG'])
		]);
		expect(result.AVG!.data).toHaveLength(2);
		expect(result.AVG!.data.every(([, db]) => Number.isFinite(db))).toBe(true);
	});

	it('narrows metadata to the range every contributor covers', () => {
		const result = averageChannels([
			source({ AVG: channel(80, [20, 1000, 20000]) }, ['AVG']),
			source({ AVG: channel(90, [50, 1000, 10000]) }, ['AVG'])
		]);
		expect(result.AVG!.metadata.minFreq).toBe(50);
		expect(result.AVG!.metadata.maxFreq).toBe(10000);
	});
});
