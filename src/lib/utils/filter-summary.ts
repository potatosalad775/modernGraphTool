import * as m from '#lib/paraglide/messages.js';
import type { FilterDef, FilterType } from '#lib/utils/filter-range.js';

const TYPE_LABELS: Record<Exclude<FilterType, 'TILT'>, () => string> = {
	PK: m.equalizer_filter_list_peak,
	LSQ: m.equalizer_filter_list_lowshelf,
	HSQ: m.equalizer_filter_list_highshelf
};

/**
 * What an admin's filter is, in a line: its type, frequency and Q, as "Low Shelf, 105 Hz, Q 0.707".
 * Nothing for a `TILT`, which has neither and whose name already carries its unit. Q is rounded to
 * three decimals, as `config.js` may compute it (`Math.SQRT1_2`).
 */
export function filterSummary(def: Pick<FilterDef, 'type' | 'freq' | 'q'>): string | undefined {
	if (def.type === 'TILT') return undefined;
	return m.equalizer_site_filter_summary({
		type: TYPE_LABELS[def.type](),
		freq: def.freq,
		q: Number(def.q.toFixed(3))
	});
}
