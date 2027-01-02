import type { ChannelData, SampleAlign, SampleData } from '#lib/types/data-types.js';
import { normalizationOffset } from './fr-normalizer.js';

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

/** A channel's level at the alignment point. */
function levelAt(channel: ChannelData, align: 'mid' | number): number {
	return align === 'mid'
		? -normalizationOffset(channel, 'Avg', 0)
		: -normalizationOffset(channel, 'Hz', align);
}

function shift(channel: ChannelData, offset: number): ChannelData {
	return { ...channel, data: channel.data.map(([freq, db]) => [freq, db + offset]) };
}

/**
 * Bring every run of a set to one level, so what is left between them is a difference in
 * shape. Each run moves as a whole: its L and R shift by the same amount, which keeps its
 * channel balance as measured. The runs meet at their own mean, so a set with both
 * channels in every run keeps its averaged curves exactly.
 *
 * A run's level is the middle of its L and R. One that has a single channel would sit half
 * the left-right gap away from the others, so its middle is worked out from the gap of the
 * runs that have both, or of the two sides' means when none has.
 *
 * Takes raw runs: the alignment point is the site's choice, and moves neither with the
 * visitor's normalization nor with their smoothing.
 */
export function alignSamples(samples: SampleData[], align: SampleAlign): SampleData[] {
	if (align === 'none') return samples;

	const levels = samples.map(({ L, R }) => ({
		L: L && levelAt(L, align),
		R: R && levelAt(R, align)
	}));
	const gaps = levels.flatMap(({ L, R }) => (L !== undefined && R !== undefined ? [L - R] : []));
	const lefts = levels.flatMap(({ L }) => L ?? []);
	const rights = levels.flatMap(({ R }) => R ?? []);
	const gap =
		gaps.length > 0
			? mean(gaps)
			: lefts.length > 0 && rights.length > 0
				? mean(lefts) - mean(rights)
				: 0;

	const middles = levels.map(({ L, R }) => {
		if (L !== undefined && R !== undefined) return (L + R) / 2;
		if (L !== undefined) return L - gap / 2;
		return R === undefined ? undefined : R + gap / 2;
	});
	const common = mean(middles.flatMap((middle) => middle ?? []));

	return samples.map((sample, i) => {
		const middle = middles[i];
		if (middle === undefined) return sample;
		const offset = common - middle;
		return {
			...sample,
			...(sample.L && { L: shift(sample.L, offset) }),
			...(sample.R && { R: shift(sample.R, offset) })
		};
	});
}
