import { describe, it, expect, vi, afterEach } from 'vitest';
import {
	FILTER_TYPES,
	filterGainRange,
	filterGraphName,
	formatFilterGain,
	parseFilterDefs,
	type FilterDef
} from './filter-range.js';
import { filterSkipReason, resolveFilterRange } from '../../../docs/src/utils/filterRange.js';

const pk: FilterDef = { id: 'ear', name: 'Ear', type: 'PK', freq: 2750, q: 1 };
const tilt: FilterDef = { id: 'tilt', name: 'Tilt', type: 'TILT', freq: 0, q: 0 };

/** The range, and what `filterGainRange` reported on the way. */
function resolve(def: FilterDef) {
	const report = vi.fn<(problem: string) => void>();
	return { range: filterGainRange(def, report), problems: report.mock.calls.length };
}

describe('filterGainRange', () => {
	it('keeps the shipped ranges for a filter that sets none', () => {
		expect(resolve(pk)).toEqual({ range: { min: -20, max: 20, step: 0.5 }, problems: 0 });
		expect(resolve(tilt)).toEqual({ range: { min: -2, max: 2, step: 0.1 }, problems: 0 });
	});

	it('takes the limits and step a filter sets', () => {
		expect(resolve({ ...pk, min: -3, max: 3, step: 0.1 })).toEqual({
			range: { min: -3, max: 3, step: 0.1 },
			problems: 0
		});
	});

	it('fills a key left out from the default', () => {
		expect(resolve({ ...pk, max: 0 }).range).toEqual({ min: -20, max: 0, step: 0.5 });
		expect(resolve({ ...pk, min: 0, max: 6 }).range).toEqual({ min: 0, max: 6, step: 0.5 });
	});

	it('picks a finer step, unprompted, when the default does not fit the limits', () => {
		expect(resolve({ ...pk, min: -0.3, max: 0.3 })).toEqual({
			range: { min: -0.3, max: 0.3, step: 0.1 },
			problems: 0
		});
		expect(resolve({ ...pk, min: -1.25, max: 1.25 }).range.step).toBe(0.01);
	});

	describe('a range that would leave 0 outside', () => {
		it('drops a min above 0 and keeps the max', () => {
			expect(resolve({ ...pk, min: 1, max: 6 })).toEqual({
				range: { min: -20, max: 6, step: 0.5 },
				problems: 1
			});
		});

		it('drops a max below 0 and keeps the min', () => {
			expect(resolve({ ...tilt, min: -1, max: -3 })).toEqual({
				range: { min: -1, max: 2, step: 0.1 },
				problems: 1
			});
		});

		it('drops limits that are both 0', () => {
			expect(resolve({ ...pk, min: 0, max: 0 })).toEqual({
				range: { min: -20, max: 20, step: 0.5 },
				problems: 1
			});
		});

		it('drops a limit that is no finite number', () => {
			expect(resolve({ ...pk, min: '-3' as never, max: NaN })).toEqual({
				range: { min: -20, max: 20, step: 0.5 },
				problems: 2
			});
		});
	});

	describe('a step the slider could not use', () => {
		it.each([
			['zero', { min: -3, max: 3, step: 0 }, 0.5],
			['wider than the range', { min: -3, max: 3, step: 10 }, 0.5],
			['one that skips 0', { min: -2.5, max: 2.5, step: 1 }, 0.5],
			['one that skips 0 and the max', { min: -3, max: 3, step: 0.4 }, 0.5],
			['one that never lands on the max', { min: 0, max: 2, step: 0.3 }, 0.5],
			['finer than 0.001', { min: -1, max: 1, step: 0.0005 }, 0.5]
		])('replaces %s', (_name, keys, step) => {
			expect(resolve({ ...pk, ...keys })).toEqual({
				range: { min: keys.min, max: keys.max, step },
				problems: 1
			});
		});

		it('gives up on limits finer than any step it offers', () => {
			expect(resolve({ ...pk, min: -0.0005, max: 1 })).toEqual({
				range: { min: -20, max: 20, step: 0.5 },
				problems: 1
			});
		});
	});
});

describe('the docs generator', () => {
	// docs/src/utils/filterRange.ts restates filterGainRange, since the docs site cannot import it.
	it('gives every filter the range the app gives it, and flags the same keys', () => {
		const limits = [undefined, -20, -3, -2.5, -1.25, -1, -0.3, -0.0005, 0, 0.3, 1, 2, 3, 6];
		const steps = [undefined, 0, 0.0005, 0.005, 0.01, 0.1, 0.25, 0.3, 0.4, 0.5, 1, 10];
		const apart: string[] = [];
		for (const def of [pk, tilt])
			for (const min of limits)
				for (const max of limits)
					for (const step of steps) {
						const filter = { ...def, min, max, step };
						const app = resolve(filter);
						const docs = resolveFilterRange(filter);
						const same =
							app.range.min === docs.range.min &&
							app.range.max === docs.range.max &&
							app.range.step === docs.range.step &&
							app.problems === docs.problems.length;
						if (!same) apart.push(`${def.type} min ${min} max ${max} step ${step}`);
					}
		expect(apart).toEqual([]);
	});
});

describe('parseFilterDefs', () => {
	const KEY = 'TARGET_CUSTOMIZER.FILTERS';
	const shelf: FilterDef = { id: 'bass', name: 'Bass', type: 'LSQ', freq: 105, q: 0.707 };

	afterEach(() => vi.restoreAllMocks());

	/** `console.warn` silenced, and each warning it got. */
	function warnings() {
		return vi.spyOn(console, 'warn').mockImplementation(() => {});
	}

	it('takes the filters as the admin wrote them, and says nothing', () => {
		const warn = warnings();
		const ranged = { ...pk, min: -3, max: 3, step: 0.1, description: 'Around 3 kHz.' };
		expect(parseFilterDefs([tilt, shelf, ranged], KEY, FILTER_TYPES)).toEqual([
			tilt,
			shelf,
			ranged
		]);
		expect(warn).not.toHaveBeenCalled();
	});

	describe('a translated name', () => {
		const parse = (name: unknown, lang: string) =>
			parseFilterDefs([{ ...pk, name }], KEY, FILTER_TYPES, lang)?.[0];

		it('comes back in the visitor’s language, with the default kept for the graph', () => {
			const warn = warnings();
			const name = { default: 'Ear', i18n: { ko: '이어', ru: ' ' } };
			expect(parse(name, 'ko')).toEqual({ ...pk, name: '이어', graphName: 'Ear' });
			expect(filterGraphName(parse(name, 'ko')!)).toBe('Ear');
			// No text for the language, a blank one, and no translations at all.
			expect(parse(name, 'en')).toEqual(pk);
			expect(parse(name, 'ru')).toEqual(pk);
			expect(parse({ default: 'Ear' }, 'ko')).toEqual(pk);
			expect(filterGraphName(parse(name, 'en')!)).toBe('Ear');
			expect(warn).not.toHaveBeenCalled();
		});

		it('skips the filter without a default or with something other than texts, as the docs say', () => {
			const warn = warnings();
			const malformed = [
				{ i18n: { ko: '이어' } },
				{ default: ' ', i18n: { ko: '이어' } },
				{ en: 'Ear', ko: '이어' },
				{ default: 'Ear', i18n: { ko: 42 } },
				{ default: 'Ear', i18n: '이어' },
				['Ear'],
				42
			];
			for (const name of malformed) {
				expect(parse(name, 'ko')).toBeUndefined();
				expect(filterSkipReason({ ...pk, name } as never, FILTER_TYPES)).not.toBeNull();
			}
			const translated = { ...pk, name: { default: 'Ear', i18n: { ko: '이어' } } };
			expect(filterSkipReason(translated, FILTER_TYPES)).toBeNull();
			expect(warn).toHaveBeenCalledTimes(malformed.length);
			for (const [line] of warn.mock.calls) {
				expect(line).toMatch(/FILTERS "ear": name has to be .*skipping it/);
			}
		});
	});

	describe('a description', () => {
		const parse = (description: unknown, lang: string) =>
			parseFilterDefs([{ ...pk, description }], KEY, FILTER_TYPES, lang)?.[0].description;

		it('comes back in the visitor’s language, and in the default without one', () => {
			const warn = warnings();
			const texts = { default: 'Around 3 kHz.', i18n: { ko: '3 kHz 부근.' } };
			expect(parse(texts, 'ko')).toBe('3 kHz 부근.');
			expect(parse(texts, 'ru')).toBe('Around 3 kHz.');
			expect(parse({ default: 'Around 3 kHz.' }, 'ko')).toBe('Around 3 kHz.');
			expect(parse({ default: 'Around 3 kHz.', i18n: { ko: ' ' } }, 'ko')).toBe('Around 3 kHz.');
			expect(warn).not.toHaveBeenCalled();
		});

		it('is left out when there is no text for the language, and nothing is said', () => {
			const warn = warnings();
			expect(parse({ i18n: { ko: '3 kHz 부근.' } }, 'en')).toBeUndefined();
			expect(parse('  ', 'en')).toBeUndefined();
			expect(parse(null, 'en')).toBeUndefined();
			// Nothing of it would show, and the info button would open an empty popover.
			expect(parse('<style>b { color: red }</style>', 'en')).toBeUndefined();
			expect(warn).not.toHaveBeenCalled();
		});

		it('is left out with a warning when it is no text, and the filter stays', () => {
			const warn = warnings();
			expect(parseFilterDefs([{ ...pk, description: 42 }], KEY, FILTER_TYPES, 'en')).toEqual([
				{ ...pk, description: undefined }
			]);
			const malformed = [
				{ default: ['Around 3 kHz.'] },
				{ en: 'Around 3 kHz.', ko: '3 kHz 부근.' },
				{ i18n: '3 kHz 부근.' },
				{ default: 'Around 3 kHz.', i18n: { ko: 42 } }
			];
			for (const description of malformed) expect(parse(description, 'en')).toBeUndefined();
			expect(warn).toHaveBeenCalledTimes(1 + malformed.length);
			for (const [line] of warn.mock.calls) {
				expect(line).toMatch(/FILTERS "ear": description has to be a text/);
			}
		});
	});

	it('leaves the default to the caller where there is no list, or no array', () => {
		const warn = warnings();
		expect(parseFilterDefs(undefined, KEY, FILTER_TYPES)).toBeUndefined();
		expect(parseFilterDefs(null, KEY, FILTER_TYPES)).toBeUndefined();
		expect(warn).not.toHaveBeenCalled();

		expect(parseFilterDefs(shelf, KEY, FILTER_TYPES)).toBeUndefined();
		expect(warn).toHaveBeenCalledOnce();
		expect(warn.mock.calls[0][0]).toContain(`${KEY} has to be an array`);
	});

	// The curve drops a shelf or peak without a frequency and Q: its slider would move nothing.
	it('skips a shelf or peak without a freq and q above 0, with one warning that names it', () => {
		const warn = warnings();
		const { freq: _freq, q: _q, ...bare } = shelf;
		const defs = parseFilterDefs(
			[
				{ ...bare, id: 'bare' },
				{ ...pk, id: 'deaf', freq: 0 },
				{ ...pk, id: 'wide', q: -1 },
				{ ...pk, id: 'text', freq: 'high' },
				{ ...pk, id: 'blank', q: ' ' },
				tilt
			],
			KEY,
			FILTER_TYPES
		);

		expect(defs).toEqual([tilt]);
		const said = warn.mock.calls.map(([message]) => String(message));
		expect(said).toEqual([
			`[modernGraphTool] config.js: ${KEY} "bare": freq has to be a number above 0, skipping it`,
			`[modernGraphTool] config.js: ${KEY} "deaf": freq has to be a number above 0, skipping it`,
			`[modernGraphTool] config.js: ${KEY} "wide": q has to be a number above 0, skipping it`,
			`[modernGraphTool] config.js: ${KEY} "text": freq has to be a number above 0, skipping it`,
			`[modernGraphTool] config.js: ${KEY} "blank": q has to be a number above 0, skipping it`
		]);
	});

	// A hand-written config.js may quote its numbers, and the curve took them so before this check.
	it('takes a number written as text as the number, and says nothing', () => {
		const warn = warnings();
		const quoted = { ...pk, freq: '2750', q: '1', min: '-3', max: '3', step: '0.1' };
		expect(parseFilterDefs([quoted], KEY, FILTER_TYPES)).toEqual([
			{ ...pk, freq: 2750, q: 1, min: -3, max: 3, step: 0.1 }
		]);
		expect(warn).not.toHaveBeenCalled();
	});

	it('takes a tilt with no freq or q at all', () => {
		const { freq: _freq, q: _q, ...slope } = tilt;
		expect(parseFilterDefs([slope], KEY, FILTER_TYPES)).toEqual([slope]);
	});

	it('skips a type the list does not take, naming the ones it does', () => {
		const warn = warnings();
		expect(parseFilterDefs([tilt, { ...pk, type: 'NO' }], KEY, ['LSQ', 'HSQ', 'PK'])).toEqual([]);
		expect(warn.mock.calls.map(([message]) => String(message))).toEqual([
			`[modernGraphTool] config.js: ${KEY} "tilt": type has to be LSQ, HSQ or PK, skipping it`,
			`[modernGraphTool] config.js: ${KEY} "ear": type has to be LSQ, HSQ or PK, skipping it`
		]);
	});

	it('keeps a filter whose range it corrects, and says so', () => {
		const warn = warnings();
		expect(parseFilterDefs([{ ...pk, min: 2 }], KEY, FILTER_TYPES)).toHaveLength(1);
		expect(warn).toHaveBeenCalledOnce();
		expect(warn.mock.calls[0][0]).toContain(`${KEY} "ear": min has to be`);
	});
});

describe('the docs generator’s skipped filters', () => {
	// docs/src/utils/filterRange.ts restates parseFilterDefs's checks, as it does the range.
	it('skips the filters the app skips, and only those', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		const lists = [FILTER_TYPES, ['LSQ', 'HSQ', 'PK'] as const];
		const apart: string[] = [];
		for (const types of lists)
			for (const type of ['TILT', 'LSQ', 'PK', 'NO'])
				for (const freq of [-1, 0, 105])
					for (const q of [-1, 0, 0.707])
						for (const [id, name] of [
							['', 'Bass'],
							['bass', ''],
							['bass', 'Bass']
						]) {
							const filter = { id, name, type, freq, q } as FilterDef;
							const kept = parseFilterDefs([filter], 'KEY', types)!.length === 1;
							const docsKeeps = filterSkipReason(filter, types) === null;
							if (kept !== docsKeeps) apart.push(`${types.join('/')}: ${JSON.stringify(filter)}`);
						}
		expect(apart).toEqual([]);
		vi.restoreAllMocks();
	});
});

describe('formatFilterGain', () => {
	it('prints one decimal at the shipped steps', () => {
		expect(formatFilterGain(pk, -3.5)).toBe('-3.5');
		expect(formatFilterGain(tilt, 0.3)).toBe('0.3');
		expect(formatFilterGain({ ...pk, step: 1 }, 2)).toBe('2.0');
	});

	it('prints as many decimals as the step needs', () => {
		expect(formatFilterGain({ ...pk, step: 0.01 }, 0.04)).toBe('0.04');
		expect(formatFilterGain({ ...pk, step: 0.25 }, 1.5)).toBe('1.50');
		expect(formatFilterGain({ ...pk, min: -1, max: 1, step: 0.005 }, 0.005)).toBe('0.005');
		expect(formatFilterGain({ ...pk, min: -1, max: 1, step: 0.005 }, 0.01)).toBe('0.010');
	});

	it('prints a value off the grid, as a preset can be, in full', () => {
		expect(formatFilterGain(pk, 6.65)).toBe('6.65');
		expect(formatFilterGain(pk, 0.1 + 0.2)).toBe('0.3');
	});
});
