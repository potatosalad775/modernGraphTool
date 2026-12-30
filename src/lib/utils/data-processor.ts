import type { ChannelData, ParsedFRData, FRDataPoint, SampleData } from '#lib/types/data-types.js';
import FRSmoother from './fr-smoother.js';
import { normalizeChannels, normalize, clampDB } from './fr-normalizer.js';

interface ProcessingParams {
	smoothValue: string;
	normType: string;
	normHz: number;
}

/** Smooth, then normalize: the pipeline every drawn curve goes through. */
export const DataProcessor = {
	/** Smooth and normalize channel data. */
	processChannels(rawData: ParsedFRData, params: ProcessingParams): ParsedFRData {
		return normalizeChannels(
			FRSmoother.smoothChannels(rawData, params.smoothValue),
			params.normType,
			params.normHz
		);
	},
	/**
	 * Smooth a sample set, then anchor-normalize it (see anchorAndNormalizeSamples). One path for
	 * every sample set, because normalizing each run on its own would pin them all to one value at
	 * the anchor frequency. The anchor is also the offset `normalizeChannels` computes for the
	 * averaged main channels, so runs and average share a reference.
	 */
	processSamples(rawSamples: SampleData[], params: ProcessingParams): SampleData[] {
		const smoothed: SampleData[] = rawSamples.map((sample) => {
			const p: SampleData = {};
			if (sample.label) p.label = sample.label;
			if (sample.L) p.L = FRSmoother.smoothChannels({ L: sample.L }, params.smoothValue).L;
			if (sample.R) p.R = FRSmoother.smoothChannels({ R: sample.R }, params.smoothValue).R;
			return p;
		});
		return anchorAndNormalizeSamples(smoothed, params.normType, params.normHz);
	}
};

/** Index-wise mean. Every run is on the parser's 1/48oct grid and smoothing keeps it. */
function meanChannel(channels: ChannelData[]): ChannelData {
	const data = channels[0].data.map(([freq], k): FRDataPoint => {
		let sum = 0;
		for (const c of channels) sum += c.data[k][1];
		return [freq, sum / channels.length];
	});
	return { data, metadata: { ...channels[0].metadata } };
}

/**
 * Normalize `mean` and return the function that places a run on it: the normalized mean plus
 * the run's own delta from the raw mean.
 */
function placeOnMean(
	mean: ChannelData,
	normType: string,
	normHz: number
): (src: ChannelData) => ChannelData {
	const n = mean.data.length;
	const meanNorm = normalize(mean, normType, normHz);

	return (src) => {
		const out = new Array<FRDataPoint>(n);
		for (let k = 0; k < n; k++) {
			const v = meanNorm.data[k][1] + (src.data[k][1] - mean.data[k][1]);
			out[k] = [src.data[k][0], clampDB(v)];
		}
		return { data: out, metadata: { ...src.metadata } };
	};
}

/**
 * Anchor a sample set to a single shared mean at each frequency, then normalize
 * that mean using the user's normType/normHz. Every run value — L and R alike — is
 * placed by adding its raw delta from the mean onto the normalized mean.
 *
 * The mean is that of the L runs' mean and the R runs' mean, as the main AVG is. Over
 * all runs at once, the side with more of them would weigh more, and every run would
 * sit off the main curves by a share of the left-right gap.
 *
 * Because all runs share the same vertical shift, every pairwise difference
 * (run-to-run within a channel AND L-to-R across channels) is preserved
 * exactly. The span of each channel's envelope, and of the mean of the L and R
 * envelopes drawn for AVG, is invariant to the user's normalization choice.
 * Only the envelope's vertical position translates with the normalized mean.
 *
 * AVG is recomputed per run from the resulting L and R.
 */
export function anchorAndNormalizeSamples(
	samples: SampleData[],
	normType: string,
	normHz: number
): SampleData[] {
	const result: SampleData[] = samples.map((s) => (s.label ? { label: s.label } : {}));

	const sides = [samples.flatMap((s) => s.L ?? []), samples.flatMap((s) => s.R ?? [])]
		.filter((runs) => runs.length > 0)
		.map(meanChannel);

	if (sides.length === 0) return result;
	const place = placeOnMean(meanChannel(sides), normType, normHz);
	for (let i = 0; i < samples.length; i++) {
		const s = samples[i];
		if (s.L) result[i].L = place(s.L);
		if (s.R) result[i].R = place(s.R);
	}

	for (const s of result) {
		const { L, R } = s;
		if (L && R) {
			s.AVG = {
				data: L.data.map(([freq, lDb], idx) => [freq, (lDb + R.data[idx][1]) / 2] as FRDataPoint),
				metadata: { ...L.metadata }
			};
		}
	}

	return result;
}
