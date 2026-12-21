import { describe, it, expect, afterEach, vi } from 'vitest';
import type { EQFilter } from '#lib/utils/equalizer.js';
import {
	carrySiteFilters,
	resolveSiteFilters,
	siteBandGains,
	siteFilterBands,
	siteFilterDefs,
	siteFilterGain,
	siteFilterGainIn,
	siteFilterGroups,
	siteFiltersIn,
	type EqSiteFilterDef
} from './eq-site-filter.js';

// No config.js runs in node: the specs hand `getConfigValue` a whole config object instead.
const config = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock('#lib/utils/config.js', async (importOriginal) => {
	const actual = await importOriginal<typeof import('#lib/utils/config.js')>();
	return { ...actual, getConfigValue: (path: string) => actual.getNestedValue(config.value, path) };
});

const BASS: EqSiteFilterDef = { id: 'bass', name: 'Bass', type: 'LSQ', freq: 105, q: 0.707 };
const EAR: EqSiteFilterDef = {
	id: 'ear',
	name: 'Ear',
	type: 'PK',
	freq: 2750,
	q: 1,
	min: -6,
	max: 3,
	step: 1
};
const TILT: EqSiteFilterDef = { id: 'tilt', name: 'Tilt', type: 'TILT', freq: 0, q: 0 };
const DEFS = [BASS, EAR, TILT];
const PEAK: EQFilter = { enabled: true, type: 'PK', freq: 1000, q: 1, gain: 3 };

/** `def` as a band in the list, named for it. */
function siteBand(def: EqSiteFilterDef, overrides: Partial<EQFilter> = {}): EQFilter {
	return { ...siteFilterBands(def)[0], gain: 2, ...overrides };
}

/** A tilt of `slope` dB/oct as its two shelves in the list, low then high. */
function tiltBands(slope: number): EQFilter[] {
	const gains = siteBandGains(TILT, slope);
	return siteFilterBands(TILT).map((band, part) => ({ ...band, gain: gains[part] }));
}

/** `band` without the name of its filter, as a device or another build hands it back. */
function plain(band: EQFilter): EQFilter {
	const { siteFilter: _siteFilter, ...rest } = band;
	return rest;
}

describe('siteFilterDefs', () => {
	afterEach(() => {
		config.value = {};
		vi.restoreAllMocks();
	});

	/** `console.warn` silenced, and each warning it got. */
	function warnings() {
		return vi.spyOn(console, 'warn').mockImplementation(() => {});
	}

	it('offers none on a site that sets no EQUALIZER.FILTERS', () => {
		expect(siteFilterDefs()).toEqual([]);
	});

	it('reads them from EQUALIZER.FILTERS, as the admin wrote them', () => {
		const ear = { ...EAR, name: 'Ear gain (dB)', description: 'Around 3 kHz.' };
		config.value = { EQUALIZER: { FILTERS: [BASS, ear] } };
		expect(siteFilterDefs()).toEqual([BASS, ear]);
	});

	it('takes none from TARGET_CUSTOMIZER.FILTERS, even one with a site filter’s id', () => {
		config.value = { TARGET_CUSTOMIZER: { FILTERS: [BASS] } };
		expect(siteFilterDefs()).toEqual([]);
		expect(resolveSiteFilters([siteBand(BASS)], siteFilterDefs())).toEqual([plain(siteBand(BASS))]);
	});

	it('drops an entry that cannot be a band, with one warning that names it', () => {
		const warn = warnings();
		config.value = {
			EQUALIZER: {
				FILTERS: [
					{ id: 'notch', name: 'Notch', type: 'NO', freq: 6000, q: 4 },
					{ ...EAR, id: 'deaf', freq: 0 },
					{ ...EAR, id: 'wide', q: Number.NaN },
					{ ...EAR, id: 'nameless', name: '' },
					{ ...EAR, id: undefined },
					'bass',
					BASS,
					{ ...EAR, id: 'bass' }
				]
			}
		};

		expect(siteFilterDefs()).toEqual([BASS]);
		const said = warn.mock.calls.map(([message]) => String(message));
		expect(said).toHaveLength(7);
		for (const message of said)
			expect(message).toMatch(/^\[modernGraphTool\] config\.js: .*EQUALIZER\.FILTERS/);
		for (const id of ['notch', 'deaf', 'wide', 'nameless', 'entry 5', 'entry 6']) {
			expect(said.filter((message) => message.includes(id))).toHaveLength(1);
		}
		expect(said.at(-1)).toContain('duplicate EQUALIZER.FILTERS id "bass"');
	});

	it('takes a tilt, which needs no frequency or Q', () => {
		const warn = warnings();
		const tilt = { id: 'tilt', name: 'Tilt', type: 'TILT', min: -1 };
		config.value = { EQUALIZER: { FILTERS: [tilt] } };

		expect(siteFilterDefs()).toEqual([tilt]);
		expect(warn).not.toHaveBeenCalled();
	});

	it('says what is wrong with a range once, however often it is read', () => {
		const warn = warnings();
		config.value = { EQUALIZER: { FILTERS: [{ ...EAR, min: 2 }] } };

		siteFilterDefs();
		siteFilterDefs();

		expect(warn).toHaveBeenCalledOnce();
		expect(warn.mock.calls[0][0]).toContain('EQUALIZER.FILTERS "ear": min has to be');
	});

	it('ignores a value that is no list', () => {
		const warn = warnings();
		config.value = { EQUALIZER: { FILTERS: BASS } };
		expect(siteFilterDefs()).toEqual([]);
		expect(warn).toHaveBeenCalledOnce();
	});
});

describe('siteFiltersIn', () => {
	it('finds each site filter at its place in the list', () => {
		const found = siteFiltersIn([PEAK, siteBand(BASS), siteBand(EAR)], DEFS);
		expect([...found]).toEqual([
			[1, BASS],
			[2, EAR]
		]);
	});

	it('takes a band moved off its filter, or put on one ear, for an ordinary band', () => {
		const filters = [siteBand(BASS, { freq: 120 }), siteBand(EAR, { channel: 'L' })];
		expect(siteFiltersIn(filters, DEFS).size).toBe(0);
	});

	it('takes a band named for a filter this site does not have for an ordinary band', () => {
		expect(siteFiltersIn([{ ...PEAK, siteFilter: 'elsewhere' }], DEFS).size).toBe(0);
	});

	it('counts only the first band of a filter', () => {
		expect([...siteFiltersIn([siteBand(BASS), siteBand(BASS)], DEFS).keys()]).toEqual([0]);
	});

	it('finds both shelves of a tilt', () => {
		const [low, high] = tiltBands(-1);
		const found = siteFiltersIn([high, PEAK, low], DEFS);
		expect([...found]).toEqual([
			[0, TILT],
			[2, TILT]
		]);
	});
});

describe('siteFilterGroups', () => {
	it('lists the filters in list order, a tilt with its low shelf first', () => {
		const [low, high] = tiltBands(0.5);
		expect(siteFilterGroups([high, siteBand(BASS), low], DEFS)).toEqual([
			{ def: TILT, indices: [2, 0] },
			{ def: BASS, indices: [1] }
		]);
	});

	it('reads a tilt’s slope off its shelves: 5 dB each per dB/oct, the low one the other way', () => {
		const filters = tiltBands(-1);
		expect(filters.map((band) => band.gain)).toEqual([5, -5]);
		const [group] = siteFilterGroups(filters, DEFS);
		expect(siteFilterGainIn(filters, group)).toBe(-1);
	});

	it('takes two shelves that are not one slope, switched alike, for ordinary bands', () => {
		const [low, high] = tiltBands(1);
		const apart = [
			[low, { ...high, gain: 4 }],
			[low, { ...high, enabled: false }],
			[low, { ...high, channel: 'R' as const }],
			[low]
		];
		for (const filters of apart) expect(siteFilterGroups(filters, DEFS)).toEqual([]);
	});

	it('passes over a shelf that fits no slope for the pair that does', () => {
		const [low, high] = tiltBands(1);
		const filters = [{ ...low, gain: 3 }, low, high];
		expect(siteFilterGroups(filters, DEFS)).toEqual([{ def: TILT, indices: [1, 2] }]);
	});
});

describe('resolveSiteFilters', () => {
	it('leaves the name off every band that is not a site filter, and keeps the rest of it', () => {
		const filters = [siteBand(BASS), siteBand(BASS, { freq: 120 }), { ...PEAK, siteFilter: 'x' }];
		expect(resolveSiteFilters(filters, DEFS)).toEqual([
			siteBand(BASS),
			plain(siteBand(BASS, { freq: 120 })),
			PEAK
		]);
	});

	it('leaves the name off half a tilt', () => {
		const [low] = tiltBands(1);
		expect(resolveSiteFilters([low, PEAK], DEFS)).toEqual([plain(low), PEAK]);
	});
});

describe('carrySiteFilters', () => {
	it('names the bands that came back as the site filters they were', () => {
		const previous = [siteBand(BASS, { gain: 4 })];
		const next = [plain(siteBand(BASS, { gain: 5 })), PEAK];
		expect(carrySiteFilters(previous, next, DEFS)).toEqual([siteBand(BASS, { gain: 5 }), PEAK]);
	});

	// An ordinary band can sit on a site filter's type, frequency and Q, and come first.
	it('names the band with the filter’s gain, not an ordinary band shaped like it', () => {
		const twin = plain(siteBand(EAR, { gain: -5 }));
		const previous = [twin, siteBand(EAR, { gain: 3 })];
		const next = [twin, plain(siteBand(EAR, { gain: 3 }))];
		expect(carrySiteFilters(previous, next, DEFS)).toEqual(previous);
	});

	it('names each filter once, and none that was not one before', () => {
		const next = [plain(siteBand(BASS)), plain(siteBand(BASS)), plain(siteBand(EAR))];
		expect(carrySiteFilters([siteBand(BASS)], next, DEFS)).toEqual([
			siteBand(BASS),
			plain(siteBand(BASS)),
			plain(siteBand(EAR))
		]);
	});

	it('names both shelves of a tilt that came back, on a new slope or not', () => {
		const previous = tiltBands(1);
		for (const next of [tiltBands(1), tiltBands(-0.4)]) {
			expect(carrySiteFilters(previous, [PEAK, ...next.map(plain)], DEFS)).toEqual([PEAK, ...next]);
		}
	});

	it('names neither shelf of a tilt that came back as two slopes', () => {
		const [low, high] = tiltBands(1).map(plain);
		const next = [low, { ...high, gain: 3 }];
		expect(carrySiteFilters(tiltBands(1), next, DEFS)).toEqual(next);
	});
});

describe('siteFilterGain', () => {
	it('holds a gain to the admin’s step and limits', () => {
		expect(siteFilterGain(EAR, 1.4)).toBe(1);
		expect(siteFilterGain(EAR, 9)).toBe(3);
		expect(siteFilterGain(EAR, -9)).toBe(-6);
	});

	it('falls back to the type’s own range where the admin set none', () => {
		expect(siteFilterGain(BASS, 3.3)).toBe(3.5);
		expect(siteFilterGain(BASS, 50)).toBe(20);
	});

	it('holds a tilt to a tenth of a dB/oct, within 2 either way', () => {
		expect(siteFilterGain(TILT, 0.26)).toBe(0.3);
		expect(siteFilterGain(TILT, -9)).toBe(-2);
	});
});
