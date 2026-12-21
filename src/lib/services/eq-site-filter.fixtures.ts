/** Site filters as an admin would list them in `EQUALIZER.FILTERS`, for the specs that need some. */
import type { EqSiteFilterDef } from './eq-site-filter.js';

export const BASS_FILTER: EqSiteFilterDef = {
	id: 'bass',
	name: 'Bass (dB)',
	type: 'LSQ',
	freq: 105,
	q: 0.707
};

export const EAR_FILTER: EqSiteFilterDef = {
	id: 'ear',
	name: 'Ear (dB)',
	type: 'PK',
	freq: 2750,
	q: 1
};

/** A tilt has no frequency or Q of its own: the app makes it of two shelves. */
export const TILT_FILTER: EqSiteFilterDef = {
	id: 'tilt',
	name: 'Tilt',
	type: 'TILT',
	freq: 0,
	q: 0
};

/** Give a browser spec's page `EQUALIZER.FILTERS`, beside whatever config the spec set. */
export function setSiteFilters(filters: readonly unknown[] = [BASS_FILTER, EAR_FILTER]): void {
	const config = (window.GRAPHTOOL_CONFIG ??= {});
	config.EQUALIZER = { ...(config.EQUALIZER as object | undefined), FILTERS: filters };
}
