import {
	isTargetType,
	type Channel,
	type FRDataPoint,
	type FRDataObject,
	type FRDataType,
	type ParsedFRData,
	type RawFRCache,
	type SampleData,
	type SampleEnvelope,
	type SampleFillRange
} from '#lib/types/data-types.js';
import { graphStore } from '#lib/stores/graph-store.svelte.js';
import { normalizeChannels } from '#lib/utils/fr-normalizer.js';
import { defaultFillRange } from '#lib/utils/sample-config.js';
import { DataProcessor, anchorAndNormalizeSamples } from '#lib/utils/data-processor.js';

/**
 * The data a curve item draws, built from its source: channels, plus the runs and envelope
 * of a sample set (`undefined` for an item with none).
 *
 * There are two builders and they are not interchangeable. `curveDataFromRaw` smooths, so it takes
 * **raw** channels only; `renormalizedCurveData` only re-anchors what is already drawn. Smoothing is
 * not idempotent, so never hand already-smoothed channels to `curveDataFromRaw`.
 */
export interface CurveData {
	channels: ParsedFRData;
	samples: SampleData[] | undefined;
	envelope: Record<Channel, SampleEnvelope> | undefined;
	/**
	 * A target's channels before the user's adjustments. Left out for anything else, not set to
	 * `undefined`, so an item never gains the key.
	 */
	unadjustedChannels?: ParsedFRData;
}

/** The smoothing and normalization the graph currently asks for. */
export function processingParams(): { smoothValue: string; normType: string; normHz: number } {
	return {
		smoothValue: graphStore.smoothValue,
		normType: graphStore.normType,
		normHz: graphStore.normHzValue
	};
}

/** A fresh object holding only the L / R / AVG channels that are present in `data`. */
export function pickChannels(data: ParsedFRData): ParsedFRData {
	return {
		...(data.L && { L: data.L }),
		...(data.R && { R: data.R }),
		...(data.AVG && { AVG: data.AVG })
	};
}

/**
 * Smooth → normalize a curve's raw cache: what a freshly loaded item draws, and what a global
 * re-smooth rebuilds. The envelope follows the runs: a different smoothing window moves them, so a
 * stale envelope would no longer bound them. It is computed whether or not the fill is on, because
 * the user can turn the fill on at any time.
 *
 * A target's unadjusted channels are its processed channels: nothing has adjusted it yet. They are
 * the same object as `channels`, which is safe because drawn channel data is replaced, never edited
 * in place.
 */
export function curveDataFromRaw(raw: RawFRCache, type: FRDataType): CurveData {
	const params = processingParams();
	const channels = pickChannels(DataProcessor.processChannels(raw.channels, params));
	const unadjusted = isTargetType({ type }) ? { unadjustedChannels: channels } : {};
	if (!raw.samples) return { channels, samples: undefined, envelope: undefined, ...unadjusted };
	const samples = DataProcessor.processSamples(raw.samples, params);
	const envelope = computeAllEnvelopes(samples, raw.sampleFillRange);
	return { channels, samples, envelope, ...unadjusted };
}

/**
 * Normalize only: a changed normalization on what is already drawn. The channels are not smoothed
 * again, and the runs are re-anchored against the same pooled reference the channels use. An item
 * with no runs keeps its `samples` / `envelope` as they are. A target's unadjusted channels are
 * normalized the same way as its drawn ones, so the two stay on one reference.
 */
export function renormalizedCurveData(item: FRDataObject): CurveData {
	const { normType, normHz } = processingParams();
	const channels = pickChannels(normalizeChannels(item.channels, normType, normHz));
	const unadjusted = item.unadjustedChannels
		? { unadjustedChannels: normalizeChannels(item.unadjustedChannels, normType, normHz) }
		: {};
	if (!item.samples) {
		return { channels, samples: item.samples, envelope: item.envelope, ...unadjusted };
	}
	const samples = anchorAndNormalizeSamples(item.samples, normType, normHz);
	const envelope = computeAllEnvelopes(samples, item._rawData?.sampleFillRange);
	return { channels, samples, envelope, ...unadjusted };
}

/** The percentiles `percentile` covers between. */
const PERCENTILE_RANGE = [0.05, 0.95] as const;

/** The value a fraction `p` of the way through `sorted`, linearly between its neighbours. */
function percentile(sorted: number[], p: number): number {
	const at = (sorted.length - 1) * p;
	const below = Math.floor(at);
	const next = sorted[Math.min(below + 1, sorted.length - 1)];
	return sorted[below] + (next - sorted[below]) * (at - below);
}

/** Envelope for a single channel across every run in the set */
function computeEnvelope(
	samples: SampleData[],
	channel: Channel,
	range: SampleFillRange
): SampleEnvelope {
	const runs = samples.map((s) => s[channel]?.data).filter((d): d is FRDataPoint[] => !!d);

	if (runs.length < 2) return { upper: [], lower: [] };

	const [low, high] = range === 'percentile' ? PERCENTILE_RANGE : [0, 1];
	const upper: FRDataPoint[] = [];
	const lower: FRDataPoint[] = [];
	runs[0].forEach(([freq], idx) => {
		const sorted = runs.map((d) => d[idx][1]).sort((a, b) => a - b);
		upper.push([freq, percentile(sorted, high)]);
		lower.push([freq, percentile(sorted, low)]);
	});

	return { upper, lower };
}

function computeAllEnvelopes(
	samples: SampleData[],
	range: SampleFillRange = defaultFillRange()
): Record<Channel, SampleEnvelope> {
	return {
		L: computeEnvelope(samples, 'L', range),
		R: computeEnvelope(samples, 'R', range),
		AVG: computeEnvelope(samples, 'AVG', range)
	};
}
