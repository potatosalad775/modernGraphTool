import { describe, it, expect } from 'vitest';
import type { EQFilter } from './equalizer.js';
import {
	allowsShelves,
	appTypesOf,
	assignSlots,
	conformFilters,
	envelopeOf,
	filterViolations,
	fitsProfile,
	fromCapsFilter,
	fromCapsType,
	graphicBandsOf,
	isGraphicProfile,
	isPastMaxBands,
	maxBandsOf,
	projectFilter,
	toCapsFilter,
	toCapsType
} from './eq-constraint.js';
import { graphicPreset, hardwareProfile, parametricPreset } from './__fixtures__/eq-profiles.js';

const pk = (freq: number, gain: number, q = 1, extra: Partial<EQFilter> = {}): EQFilter => ({
	enabled: true,
	type: 'PK',
	freq,
	q,
	gain,
	...extra
});

const PARAM = parametricPreset('param', {
	maxBands: 3,
	types: ['PK'],
	freq: { min: 100, max: 10000 },
	q: { min: 0.5, max: 5 },
	gain: { min: -6, max: 6 }
}).profile;

const GRAPHIC = graphicPreset('graphic', [
	{ freq: 100, q: 1.4 },
	{ freq: 1000, q: 1.4 },
	{ freq: 10000, q: 1.4 }
]).profile;

/** JDS-style: a low-shelf-only first slot, then peaking slots. */
const PARTITIONED = hardwareProfile('partitioned', {
	bandCount: 3,
	band: {
		types: ['PK'],
		freq: { min: 20, max: 20000 },
		q: { min: 0.1, max: 10 },
		gain: { min: -12, max: 12, step: 0.5 }
	},
	bands: [{ index: 0, types: ['LSC'], freq: { min: 20, max: 300 } }]
});

describe('type mapping', () => {
	it('maps the app’s shelves to Equalizer APO codes and back', () => {
		expect(toCapsType('LSQ')).toBe('LSC');
		expect(toCapsType('HSQ')).toBe('HSC');
		expect(fromCapsType('HSC')).toBe('HSQ');
		expect(toCapsType('LPQ')).toBe('LPQ');
		expect(fromCapsType('LPQ')).toBe('LPQ');
		expect(fromCapsType('x-vendor')).toBeNull();
	});

	it('converts complete bands only', () => {
		expect(toCapsFilter(pk(1000, 3))).toEqual({ type: 'PK', freq: 1000, q: 1, gain: 3 });
		expect(toCapsFilter({ ...pk(1000, 3), gain: null })).toBeNull();
		expect(fromCapsFilter({ type: 'NO', freq: 1000, q: 1, gain: 2 })).toEqual({
			enabled: true,
			type: 'NO',
			freq: 1000,
			q: 1,
			gain: 0
		});
		expect(fromCapsFilter({ type: 'x-vendor', freq: 1000, q: 1, gain: 0 })).toBeNull();
	});

	it('lists the app types a slot takes, in its order', () => {
		expect(appTypesOf(['HSC', 'LPQ', 'PK'])).toEqual(['HSQ', 'LPQ', 'PK']);
	});
});

describe('reading profiles', () => {
	it('reads the band cap, 0 meaning unlimited', () => {
		expect(maxBandsOf(PARAM)).toBe(3);
		expect(maxBandsOf(parametricPreset('free').profile)).toBe(0);
	});

	it('recognizes a graphic EQ and lists its bands', () => {
		expect(isGraphicProfile(GRAPHIC)).toBe(true);
		expect(isGraphicProfile(PARAM)).toBe(false);
		expect(graphicBandsOf(GRAPHIC)).toEqual([
			{ freq: 100, q: 1.4 },
			{ freq: 1000, q: 1.4 },
			{ freq: 10000, q: 1.4 }
		]);
		expect(graphicBandsOf(PARAM)).toEqual([]);
	});

	it('takes the envelope over slots, optionally only those taking some types', () => {
		expect(envelopeOf(PARTITIONED, 'freq')).toEqual({ min: 20, max: 20000 });
		expect(envelopeOf(PARTITIONED, 'freq', ['LSC'])).toEqual({ min: 20, max: 300 });
		expect(envelopeOf(PARTITIONED, 'freq', ['HSC'])).toBeNull();
	});

	it('allows shelves only where a low and a high shelf both have a slot', () => {
		expect(allowsShelves(PARTITIONED)).toBe(false);
		expect(allowsShelves(parametricPreset('all').profile)).toBe(true);
	});
});

describe('projectFilter', () => {
	it('clamps every field into its range', () => {
		expect(projectFilter(pk(50, 9, 8), PARAM, 0)).toEqual(pk(100, 6, 5));
	});

	it('snaps onto a stepped grid', () => {
		expect(projectFilter(pk(1000, 3.3), PARTITIONED, 1).gain).toBe(3.5);
	});

	it('moves a disallowed type to the slot’s first type the app can hold', () => {
		expect(projectFilter({ ...pk(1000, 3), type: 'HSQ' }, PARAM, 0).type).toBe('PK');
		expect(projectFilter(pk(100, 3), PARTITIONED, 0).type).toBe('LSQ');
	});

	it('locks frequency and Q on a graphic band', () => {
		const out = projectFilter(pk(900, 3, 4), GRAPHIC, 1);
		expect(out.freq).toBe(1000);
		expect(out.q).toBe(1.4);
	});

	it('keeps a gainless band at 0 dB even where the slot allows no 0 dB gain', () => {
		const boostOnly = parametricPreset('boost-only', {
			types: ['PK', 'NO'],
			gain: { min: 3, max: 6 }
		}).profile;
		expect(projectFilter({ ...pk(1000, 0), type: 'NO' }, boostOnly, 0).gain).toBe(0);
	});

	it('leaves unset fields unset', () => {
		const out = projectFilter({ ...pk(50, 9), q: null }, PARAM, 0);
		expect(out.q).toBeNull();
		expect(out.freq).toBe(100);
	});
});

describe('assignSlots', () => {
	it('puts a low shelf in the low-shelf slot whatever its list position', () => {
		const filters = [pk(1000, 3), { ...pk(80, 4), type: 'LSQ' as const }];
		expect(assignSlots(filters, PARTITIONED)).toEqual([1, 0]);
	});

	it('places inactive and incomplete bands by position', () => {
		const filters = [pk(1000, 0), { ...pk(2000, 1), gain: null }];
		expect(assignSlots(filters, PARAM)).toEqual([0, 1]);
	});
});

describe('conformFilters', () => {
	it('trims to the band cap and projects what stays', () => {
		const out = conformFilters([pk(50, 9), pk(1000, 1), pk(2000, 2), pk(4000, 3)], PARAM);
		expect(out).toHaveLength(3);
		expect(out[0]).toEqual(pk(100, 6));
	});

	it('never pads a short list up to the band cap', () => {
		// Padding with flat bands at fixed frequencies once made a free parametric device look
		// like a graphic EQ. The device push fills empty slots flat from the device's own preset.
		expect(conformFilters([pk(1000, 1)], PARAM)).toEqual([pk(1000, 1)]);
	});

	it('does not trim when unlimited', () => {
		const free = parametricPreset('free').profile;
		expect(conformFilters([pk(100, 1), pk(200, 1), pk(400, 1), pk(800, 1)], free)).toHaveLength(4);
	});

	it('folds onto a graphic EQ: one row per band, nearest source gain within an octave', () => {
		const out = conformFilters([pk(950, 4), pk(9000, -3), pk(30, 5)], GRAPHIC);
		expect(out.map((f) => [f.freq, f.gain])).toEqual([
			[100, 0],
			[1000, 4],
			[10000, -3]
		]);
		expect(out.every((f) => f.type === 'PK' && f.q === 1.4)).toBe(true);
	});

	it('keeps a fixed band after a graphic EQ’s rows, out of the fold, with its gain projected', () => {
		const fixed = { ...pk(950, 30), type: 'LSQ' as const };
		const out = conformFilters([pk(1000, 4), fixed], GRAPHIC, new Set([fixed]));
		expect(out.map((f) => [f.type, f.freq, f.gain])).toEqual([
			['PK', 100, 0],
			['PK', 1000, 4],
			['PK', 10000, 0],
			['LSQ', 950, 10]
		]);
	});

	// An AutoEQ run fits every row, the one a site filter already is included.
	it('keeps a fixed band that is one of a graphic EQ’s rows as that row, over a band folded there', () => {
		const fixed = pk(1000, 4, 1.4, { siteFilter: 'ear' });
		const list = [pk(100, 2, 1.4), pk(1000, -2, 1.4), fixed];
		expect(conformFilters(list, GRAPHIC, new Set([fixed]))).toEqual([
			pk(100, 2, 1.4),
			fixed,
			pk(10000, 0, 1.4)
		]);
	});

	it('clamps folded gains to the graphic EQ’s gain range', () => {
		expect(conformFilters([pk(1000, 30)], GRAPHIC)[1].gain).toBe(10);
	});
});

describe('filterViolations', () => {
	it('flags out-of-domain fields per band', () => {
		const v = filterViolations([pk(50, 3), pk(1000, 9)], PARAM);
		expect(v[0]).toEqual({ type: false, freq: true, q: false, gain: false });
		expect(v[1]).toEqual({ type: false, freq: false, q: false, gain: true });
	});

	it('flags a type no slot takes', () => {
		expect(filterViolations([{ ...pk(1000, 3), type: 'HSQ' }], PARAM)[0].type).toBe(true);
	});

	it('flags an off-band frequency on a graphic EQ', () => {
		expect(filterViolations([pk(900, 3)], GRAPHIC)[0].freq).toBe(true);
	});

	it('never flags a disabled or incomplete band', () => {
		const v = filterViolations(
			[pk(50, 9, 1, { enabled: false }), { ...pk(50, 9), q: null }],
			PARAM
		);
		expect(v.every((f) => !f.type && !f.freq && !f.q && !f.gain)).toBe(true);
	});

	it('checks each ear on its own when bands are pinned', () => {
		// Two shared + one per ear = 3 per output: fits a 3-band profile.
		const filters = [
			pk(200, 1),
			pk(400, 1),
			pk(800, 1, 1, { channel: 'L' }),
			pk(1600, 9, 1, { channel: 'R' })
		];
		const v = filterViolations(filters, PARAM);
		expect(v[3].gain).toBe(true);
		expect(v.slice(0, 3).every((f) => !f.gain)).toBe(true);
	});
});

describe('isPastMaxBands', () => {
	it('flags indices past the cap', () => {
		const filters = [pk(200, 1), pk(400, 1), pk(800, 1), pk(1600, 1)];
		expect(isPastMaxBands(2, PARAM, filters)).toBe(false);
		expect(isPastMaxBands(3, PARAM, filters)).toBe(true);
	});

	it('counts per output when given the list', () => {
		const filters = [
			pk(200, 1),
			pk(400, 1),
			pk(800, 1, 1, { channel: 'L' }),
			pk(1600, 1, 1, { channel: 'R' })
		];
		expect(isPastMaxBands(3, PARAM, filters)).toBe(false);
	});

	it('returns false when unlimited', () => {
		expect(isPastMaxBands(0, parametricPreset('free').profile, [pk(200, 1)])).toBe(false);
	});
});

describe('fitsProfile', () => {
	it('accepts a list inside every domain and the cap', () => {
		expect(fitsProfile([pk(200, 1), pk(1000, -3)], PARAM)).toBe(true);
	});

	it('rejects a band outside its domains', () => {
		expect(fitsProfile([pk(1000, 9)], PARAM)).toBe(false);
	});

	it('rejects more bands than the cap', () => {
		expect(fitsProfile([pk(200, 1), pk(400, 1), pk(800, 1), pk(1600, 1)], PARAM)).toBe(false);
	});

	it('does not count disabled bands against the cap', () => {
		const filters = [pk(200, 1), pk(400, 1), pk(800, 1), pk(1600, 1, 1, { enabled: false })];
		expect(fitsProfile(filters, PARAM)).toBe(true);
	});

	it('counts the cap per output', () => {
		const filters = [
			pk(200, 1),
			pk(400, 1),
			pk(800, 1, 1, { channel: 'L' }),
			pk(1600, 1, 1, { channel: 'R' })
		];
		expect(fitsProfile(filters, PARAM)).toBe(true);
	});

	it('has no band cap under an unlimited profile', () => {
		const many = Array.from({ length: 40 }, (_, i) => pk(100 + i * 100, 1));
		expect(fitsProfile(many, parametricPreset('free').profile)).toBe(true);
	});

	it('rejects an off-band frequency on a graphic EQ', () => {
		expect(fitsProfile([pk(900, 3)], GRAPHIC)).toBe(false);
	});
});
