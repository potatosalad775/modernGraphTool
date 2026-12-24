import { getConfigValue } from '#lib/utils/config.js';
import type { EQFilter } from '#lib/utils/equalizer.js';
import {
	FILTER_TYPES,
	filterGainRange,
	parseFilterDefs,
	type FilterDefOf,
	type FilterType
} from '#lib/utils/filter-range.js';

/**
 * Site filters in the Equalizer: the admin's `EQUALIZER.FILTERS` added to the band list.
 *
 * A site filter is one ordinary entry of the one band list, or two for a `TILT`, that also carries
 * its filter's id (`EQFilter.siteFilter`), so everything that reads the bands (the curve, the
 * audio, exports, history, share links, the device) takes it in with no change. What makes it a
 * site filter is decided here, from the bands and this site's filters, never from the id alone.
 */

/** A site filter as the admin defines it: a tilt, or a shelf or peak with a usable frequency and Q. */
export type EqSiteFilterDef = FilterDefOf<FilterType>;

/**
 * One band of a site filter: its type, frequency and Q, and the gain it takes per unit of the
 * filter's own gain (`per`).
 */
export interface SiteFilterPart {
	type: 'LSQ' | 'HSQ' | 'PK';
	freq: number;
	q: number;
	per: number;
}

/**
 * A `TILT` as bands: a slope is no band, so it is a low and a high shelf moving opposite ways,
 * 5 dB each per dB/oct. From 20 Hz to 20 kHz the pair stays within 0.4 dB of a straight 1 dB/oct
 * line, set 0.7 dB off it. Whole hertz, as an export writes them and most devices take them.
 */
const TILT_PARTS: readonly SiteFilterPart[] = [
	{ type: 'LSQ', freq: 112, q: 0.35, per: -5 },
	{ type: 'HSQ', freq: 3550, q: 0.35, per: 5 }
];

/** The frequency a `TILT` leaves alone: halfway, in octaves, between its two shelves. */
export const TILT_PIVOT = Math.sqrt(TILT_PARTS[0].freq * TILT_PARTS[1].freq);

/** The bands `def` is made of: the filter itself for a shelf or a peak, two shelves for a `TILT`. */
export function siteFilterParts(def: EqSiteFilterDef): readonly SiteFilterPart[] {
	if (def.type === 'TILT') return TILT_PARTS;
	return [{ type: def.type, freq: def.freq, q: def.q, per: 1 }];
}

/** A site filter in a band list: the flat index of each of its bands, in `siteFilterParts` order. */
export interface SiteFilterGroup {
	def: EqSiteFilterDef;
	indices: number[];
}

const KEY = 'EQUALIZER.FILTERS';

let parsed: { raw: unknown; defs: EqSiteFilterDef[] } | undefined;

/**
 * This site's site filters, from `EQUALIZER.FILTERS`: none unless it sets some. Read on first use,
 * since config.js is a plain script that prerender never runs, and parsed once per value.
 */
export function siteFilterDefs(): readonly EqSiteFilterDef[] {
	const raw = getConfigValue(KEY);
	if (!parsed || parsed.raw !== raw) {
		parsed = { raw, defs: parseFilterDefs(raw, KEY, FILTER_TYPES) ?? [] };
	}
	return parsed.defs;
}

/** Whether `band` still is `part`: its type, frequency and Q, on both ears. */
function isBandOf(band: EQFilter, part: SiteFilterPart): boolean {
	return (
		band.channel == null && band.type === part.type && band.freq === part.freq && band.q === part.q
	);
}

/** The filter's gain that `band` holds as `part`. */
function gainAs(band: EQFilter, part: SiteFilterPart): number {
	return (band.gain ?? 0) / part.per + 0;
}

/**
 * The first bands of `filters` that together are `def`, one for each part, among those `free`
 * lets through. The bands of a `TILT` are switched alike and hold one slope: a pair that does not
 * is two ordinary shelves.
 */
function bandsOf(
	filters: readonly EQFilter[],
	def: EqSiteFilterDef,
	free: (band: EQFilter, index: number, part: number) => boolean
): number[] | undefined {
	const [lead, ...rest] = siteFilterParts(def);
	for (const [index, band] of filters.entries()) {
		if (!free(band, index, 0) || !isBandOf(band, lead)) continue;
		const indices = [index];
		for (const [k, part] of rest.entries()) {
			const at = filters.findIndex(
				(other, i) =>
					!indices.includes(i) &&
					free(other, i, k + 1) &&
					isBandOf(other, part) &&
					other.enabled === band.enabled &&
					Math.abs(gainAs(other, part) - gainAs(band, lead)) < 1e-6
			);
			if (at < 0) break;
			indices.push(at);
		}
		if (indices.length === rest.length + 1) return indices;
	}
	return undefined;
}

/**
 * The site filters in `filters`, in list order. Bands are one while their `siteFilter` names one
 * of `defs` and they are still that filter (`bandsOf`); only the first such bands of each filter
 * count. Any other band is an ordinary band, whatever its `siteFilter` says: a link from another
 * site, a bookmark saved before the admin changed the filter.
 */
export function siteFilterGroups(
	filters: readonly EQFilter[],
	defs: readonly EqSiteFilterDef[]
): SiteFilterGroup[] {
	const groups: SiteFilterGroup[] = [];
	for (const def of defs) {
		const indices = bandsOf(filters, def, (band) => band.siteFilter === def.id);
		if (indices) groups.push({ def, indices });
	}
	return groups.sort((a, b) => Math.min(...a.indices) - Math.min(...b.indices));
}

/** The bands of `filters` that are site filters (`siteFilterGroups`), by flat index. */
export function siteFiltersIn(
	filters: readonly EQFilter[],
	defs: readonly EqSiteFilterDef[]
): Map<number, EqSiteFilterDef> {
	const found = siteFilterGroups(filters, defs).flatMap(({ def, indices }) =>
		indices.map((index) => [index, def] as const)
	);
	return new Map(found.sort(([a], [b]) => a - b));
}

/** `filters` with `siteFilter` left off every band that is not a site filter (`siteFiltersIn`). */
export function resolveSiteFilters(
	filters: readonly EQFilter[],
	defs: readonly EqSiteFilterDef[]
): EQFilter[] {
	const sites = siteFiltersIn(filters, defs);
	return filters.map((band, index) => {
		if (band.siteFilter === undefined || sites.has(index)) return band;
		const { siteFilter: _siteFilter, ...plain } = band;
		return plain;
	});
}

/**
 * `next` with the site filters of `previous` put back on the bands that still are them. A list
 * that went through a device or the uniPEQ link comes back as plain bands. Where ordinary bands
 * have a site filter's type, frequency and Q, the ones with the filter's gain are taken for it,
 * and the first of them where none has: the gain may have changed on the way.
 */
export function carrySiteFilters(
	previous: readonly EQFilter[],
	next: readonly EQFilter[],
	defs: readonly EqSiteFilterDef[]
): EQFilter[] {
	const named = new Map<number, string>();
	for (const { def, indices } of siteFilterGroups(previous, defs)) {
		const free = (band: EQFilter, i: number) => band.siteFilter === undefined && !named.has(i);
		const at =
			bandsOf(next, def, (b, i, part) => free(b, i) && b.gain === previous[indices[part]].gain) ??
			bandsOf(next, def, free);
		for (const index of at ?? []) named.set(index, def.id);
	}
	return next.map((band, i) => (named.has(i) ? { ...band, siteFilter: named.get(i) } : band));
}

/** A site filter as it is added: its bands on, for both ears, at 0 dB. */
export function siteFilterBands(def: EqSiteFilterDef): EQFilter[] {
	return siteFilterParts(def).map(({ type, freq, q }) => ({
		enabled: true,
		type,
		freq,
		q,
		gain: 0,
		siteFilter: def.id
	}));
}

/** `gain` on the filter's own grid: its step, inside its limits (`filterGainRange`). */
export function siteFilterGain(def: EqSiteFilterDef, gain: number): number {
	const { min, max, step } = filterGainRange(def);
	const stepped = Number((Math.round(gain / step) * step).toFixed(3));
	return Math.min(max, Math.max(min, stepped));
}

/** The gain each band of `def` takes with the filter at `gain`, in `siteFilterParts` order. */
export function siteBandGains(def: EqSiteFilterDef, gain: number): number[] {
	return siteFilterParts(def).map((part) => Number((part.per * gain).toFixed(3)) + 0);
}

/** The filter's gain as its bands in `filters` hold it: dB, or dB/oct for a `TILT`. */
export function siteFilterGainIn(filters: readonly EQFilter[], group: SiteFilterGroup): number {
	const band = filters.at(group.indices[0]);
	return band ? gainAs(band, siteFilterParts(group.def)[0]) : 0;
}
