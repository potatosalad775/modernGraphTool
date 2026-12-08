import { getConfigValue, uniqueBy } from '#lib/utils/config.js';
import type { EQFilter } from '#lib/utils/equalizer.js';
import { filterGainRange, type FilterDef } from '#lib/utils/filter-range.js';
import { isRecord } from '#lib/utils/type-guards.js';

/**
 * Site filters in the Equalizer: the admin's `EQUALIZER.FILTERS` added to the band list.
 *
 * A site filter is an ordinary entry of the one band list that also carries its filter's id
 * (`EQFilter.siteFilter`), so everything that reads the bands (the curve, the audio, exports,
 * history, share links, the device) takes it in with no change. What makes it a site filter is
 * decided here, from the band and this site's filters, never from the id alone.
 */

/** A site filter as the admin defines it: a shelf or a peak with a usable frequency and Q. */
export type EqSiteFilterDef = FilterDef & { type: 'LSQ' | 'HSQ' | 'PK' };

const KEY = 'EQUALIZER.FILTERS';
const BAND_TYPES: readonly unknown[] = ['LSQ', 'HSQ', 'PK'];

function warn(problem: string): void {
	console.warn(`[modernGraphTool] config.js: ${KEY} ${problem}`);
}

function isPositive(value: unknown): boolean {
	return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

/** What keeps `entry` from being a band, or null when nothing does. */
function faultOf(entry: Record<string, unknown>): string | null {
	if (typeof entry.name !== 'string' || !entry.name) return 'name has to be a non-empty string';
	if (!BAND_TYPES.includes(entry.type)) return 'type has to be LSQ, HSQ or PK';
	if (!isPositive(entry.freq)) return 'freq has to be a number above 0';
	if (!isPositive(entry.q)) return 'q has to be a number above 0';
	return null;
}

/** The entries of `raw` that can be bands, each fault in the rest said once. */
function parseSiteFilters(raw: unknown): EqSiteFilterDef[] {
	if (raw == null) return [];
	if (!Array.isArray(raw)) {
		warn('has to be an array, ignoring it');
		return [];
	}
	const bands = raw.filter((entry: unknown, i): entry is EqSiteFilterDef => {
		if (!isRecord(entry) || typeof entry.id !== 'string' || !entry.id) {
			warn(`entry ${i + 1}: id has to be a non-empty string, skipping it`);
			return false;
		}
		const fault = faultOf(entry);
		if (fault) warn(`"${entry.id}": ${fault}, skipping it`);
		return fault === null;
	});
	const defs = uniqueBy(bands, (def) => def.id, `${KEY} id`);
	// Said here, once: `filterGainRange` runs on every render.
	for (const def of defs) filterGainRange(def, (problem) => warn(`"${def.id}": ${problem}`));
	return defs;
}

let parsed: { raw: unknown; defs: EqSiteFilterDef[] } | undefined;

/**
 * This site's site filters, from `EQUALIZER.FILTERS`: none unless it sets some. Read on first use,
 * since config.js is a plain script that prerender never runs, and parsed once per value.
 */
export function siteFilterDefs(): readonly EqSiteFilterDef[] {
	const raw = getConfigValue(KEY);
	if (!parsed || parsed.raw !== raw) parsed = { raw, defs: parseSiteFilters(raw) };
	return parsed.defs;
}

/** Whether `band` still is `def`: its type, frequency and Q, on both ears. */
function isBandOf(band: EQFilter, def: EqSiteFilterDef): boolean {
	return (
		band.channel == null && band.type === def.type && band.freq === def.freq && band.q === def.q
	);
}

/**
 * The site filters in `filters`, by flat index. A band is one while its `siteFilter` names one of
 * `defs` and it is still that filter (`isBandOf`); only the first band of each filter counts.
 * Any other band is an ordinary band, whatever its `siteFilter` says: a link from another site, a
 * bookmark saved before the admin changed the filter.
 */
export function siteFiltersIn(
	filters: readonly EQFilter[],
	defs: readonly EqSiteFilterDef[]
): Map<number, EqSiteFilterDef> {
	const found = new Map<number, EqSiteFilterDef>();
	const taken = new Set<string>();
	filters.forEach((band, index) => {
		const def =
			band.siteFilter === undefined ? undefined : defs.find((d) => d.id === band.siteFilter);
		if (!def || taken.has(def.id) || !isBandOf(band, def)) return;
		taken.add(def.id);
		found.set(index, def);
	});
	return found;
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
 * that went through a device or the uniPEQ link comes back as plain bands. Where an ordinary band
 * has a site filter's type, frequency and Q, the one with the filter's gain is taken for it, and
 * the first of them where none has: the gain may have changed on the way.
 */
export function carrySiteFilters(
	previous: readonly EQFilter[],
	next: readonly EQFilter[],
	defs: readonly EqSiteFilterDef[]
): EQFilter[] {
	const named = new Map<number, string>();
	for (const [index, def] of siteFiltersIn(previous, defs)) {
		const free = (band: EQFilter, i: number) =>
			band.siteFilter === undefined && !named.has(i) && isBandOf(band, def);
		const gain = previous[index].gain;
		let at = next.findIndex((band, i) => free(band, i) && band.gain === gain);
		if (at < 0) at = next.findIndex(free);
		if (at >= 0) named.set(at, def.id);
	}
	return next.map((band, i) => (named.has(i) ? { ...band, siteFilter: named.get(i) } : band));
}

/** A site filter as it is added: on, for both ears, at 0 dB. */
export function siteFilterBand(def: EqSiteFilterDef): EQFilter {
	return { enabled: true, type: def.type, freq: def.freq, q: def.q, gain: 0, siteFilter: def.id };
}

/** `gain` on the filter's own grid: its step, inside its limits (`filterGainRange`). */
export function siteFilterGain(def: EqSiteFilterDef, gain: number): number {
	const { min, max, step } = filterGainRange(def);
	const stepped = Number((Math.round(gain / step) * step).toFixed(3));
	return Math.min(max, Math.max(min, stepped));
}

/** The part of an edit a site filter takes: switching it on or off, and its gain on its grid. */
export function siteFilterEdit(def: EqSiteFilterDef, edit: Partial<EQFilter>): Partial<EQFilter> {
	const taken: Partial<EQFilter> = {};
	if (edit.enabled !== undefined) taken.enabled = edit.enabled;
	if (edit.gain != null) taken.gain = siteFilterGain(def, edit.gain);
	return taken;
}
