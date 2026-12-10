import * as m from '#lib/paraglide/messages.js';
import type { FilterDef, FilterType } from '#lib/utils/filter-range.js';

const TYPE_LABELS: Record<Exclude<FilterType, 'TILT'>, () => string> = {
	PK: m.equalizer_filter_list_peak,
	LSQ: m.equalizer_filter_list_lowshelf,
	HSQ: m.equalizer_filter_list_highshelf
};

/**
 * What an admin's filter is, in a line: its type and frequency, as "Low Shelf, 105 Hz". Nothing
 * for a `TILT`, which has no frequency and whose name already carries its unit.
 */
export function filterSummary(def: Pick<FilterDef, 'type' | 'freq'>): string | undefined {
	if (def.type === 'TILT') return undefined;
	return m.equalizer_site_filter_summary({ type: TYPE_LABELS[def.type](), freq: def.freq });
}
