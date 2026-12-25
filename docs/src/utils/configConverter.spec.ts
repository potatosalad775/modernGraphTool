import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
	parseV1Config,
	parseCrinGraphConfig,
	convertV1ToV2,
	convertCrinGraphToV2,
	parseV2Config,
	configToFormState,
	formStateToConfigString
} from './configConverter';
import { createDefaultConfig, type ConfigFormState } from './configDefaults';

/**
 * These converters emit `config.js` files that operators paste into live
 * deployments, so the property under test is round-trip fidelity: whatever the
 * editor holds must survive emit → re-parse → re-import unchanged. A field that
 * silently drops here ships a wrong config with no error anywhere.
 */

/** state → config.js → state, the full path the editor's export/import takes */
function roundTrip(state: ConfigFormState): ConfigFormState {
	return configToFormState(parseV2Config(formStateToConfigString(state)));
}

describe('v2 round trip', () => {
	it('preserves the default config exactly', () => {
		const original = createDefaultConfig();
		expect(roundTrip(original)).toEqual(original);
	});

	it('emits a file that assigns window.GRAPHTOOL_CONFIG', () => {
		const source = formStateToConfigString(createDefaultConfig());
		expect(source).toContain('window.GRAPHTOOL_CONFIG = CONFIG;');
		// parseV2Config evals the source — a syntax error surfaces here
		expect(() => parseV2Config(source)).not.toThrow();
	});

	it('preserves every optional section when enabled', () => {
		const original: ConfigFormState = {
			...createDefaultConfig(),
			CDN_MODE_ENABLED: true,
			PREFERENCE_BOUND_ENABLED: true,
			TARGET_CUSTOMIZER_ENABLED: true,
			DOWNLOAD_ENABLED: true,
			EQUALIZER_ENABLED: true,
			SQUIGLINK_ENABLED: true
		};
		expect(roundTrip(original)).toEqual(original);
	});

	it('writes preference bounds without their blank optional fields', () => {
		const state = { ...createDefaultConfig(), PREFERENCE_BOUND_ENABLED: true };
		state.PREFERENCE_BOUND = {
			...state.PREFERENCE_BOUND,
			BOUND_LIST: [
				{ name: '', target: 'KEMAR DF (KB006x)', upper: '', lower: '' },
				{ name: 'Wide', target: '5128 DF', upper: 'U wide.txt', lower: 'D wide.txt' }
			]
		};
		const raw = parseV2Config(formStateToConfigString(state));
		expect(raw.PREFERENCE_BOUND.BOUND_LIST).toEqual([
			{ target: 'KEMAR DF (KB006x)' },
			{ name: 'Wide', target: '5128 DF', upper: 'U wide.txt', lower: 'D wide.txt' }
		]);
		expect(roundTrip(state)).toEqual(state);
	});

	it('imports a legacy BASE_DF_TARGET_FILE as a single bound', () => {
		const state = configToFormState({
			PREFERENCE_BOUND: { BASE_DF_TARGET_FILE: 'KEMAR DF (KB006x) Target' }
		});
		expect(state.PREFERENCE_BOUND.BOUND_LIST).toEqual([
			{ name: '', target: 'KEMAR DF (KB006x) Target', upper: '', lower: '' }
		]);
	});

	it('writes an eqcaps mirror only when one is set', () => {
		const state = { ...createDefaultConfig(), EQUALIZER_ENABLED: true };
		expect(formStateToConfigString(state)).not.toContain('EQCAPS_URL');

		state.EQUALIZER = { ...state.EQUALIZER, EQCAPS_URL: 'https://mirror.example/v1/' };
		expect(formStateToConfigString(state)).toContain('EQCAPS_URL: "https://mirror.example/v1/"');
		expect(roundTrip(state)).toEqual(state);
	});

	it('round-trips EQUALIZER.FILTERS, including a list shared with the target customizer', () => {
		// The admin guide's "one list for both" layout: one array, used by both keys.
		const source = `
			const SITE_FILTERS = [
				{ id: "bass", name: "Bass", type: "LSQ", freq: 105, q: 0.707,
					description: "Low shelf at 105 Hz.", min: -6, max: 12 },
				{ id: "ear", name: "Ear gain", type: "PK", freq: 2750, q: 1, min: -6, max: 6, step: 0.1 },
			];
			const CONFIG = {
				TARGET_CUSTOMIZER: {
					CUSTOMIZABLE_TARGETS: ["KEMAR DF (KB006x) Target"],
					FILTERS: [{ id: "tilt", name: "Tilt", type: "TILT", freq: 0, q: 0 }, ...SITE_FILTERS],
				},
				EQUALIZER: { FILTERS: SITE_FILTERS },
			};
			window.GRAPHTOOL_CONFIG = CONFIG;`;
		const imported = parseV2Config(source);
		const state = configToFormState(imported);

		const exported = parseV2Config(formStateToConfigString(state));
		expect(exported.EQUALIZER.FILTERS).toEqual(imported.EQUALIZER.FILTERS);
		expect(exported.TARGET_CUSTOMIZER.FILTERS).toEqual(imported.TARGET_CUSTOMIZER.FILTERS);
		expect(roundTrip(state)).toEqual(state);

		// Edited apart in the form, though config.js shared the one array.
		state.EQUALIZER.FILTERS[0].max = 6;
		expect(state.TARGET_CUSTOMIZER.FILTERS[1].max).toBe(12);
	});

	// The app reads a quoted number in a filter as the number, so the form holds it as one.
	it('imports a filter’s numbers written as text as numbers', () => {
		const source = `
			const CONFIG = {
				EQUALIZER: { FILTERS: [
					{ id: "ear", name: "Ear", type: "PK", freq: "2750", q: "1", min: "-3", max: "3", step: "wide" },
				] },
			};
			window.GRAPHTOOL_CONFIG = CONFIG;`;
		expect(configToFormState(parseV2Config(source)).EQUALIZER.FILTERS).toEqual([
			{ id: 'ear', name: 'Ear', type: 'PK', freq: 2750, q: 1, min: -3, max: 3 }
		]);
	});

	it('leaves EQUALIZER.FILTERS out when there are none', () => {
		const state = { ...createDefaultConfig(), EQUALIZER_ENABLED: true };
		expect(parseV2Config(formStateToConfigString(state)).EQUALIZER).not.toHaveProperty('FILTERS');
		expect(roundTrip(state)).toEqual(state);
	});

	it('drops optional sections when disabled and restores them as disabled', () => {
		const original = createDefaultConfig();
		const source = formStateToConfigString(original);

		expect(source).not.toContain('PREFERENCE_BOUND:');
		expect(source).not.toContain('TARGET_CUSTOMIZER:');
		expect(source).not.toContain('SQUIGLINK:');

		const back = roundTrip(original);
		expect(back.PREFERENCE_BOUND_ENABLED).toBe(false);
		expect(back.TARGET_CUSTOMIZER_ENABLED).toBe(false);
		expect(back.SQUIGLINK_ENABLED).toBe(false);
	});

	it('imports a boolean target-list collapse as the same value for both layouts', () => {
		const state = configToFormState({
			INTERFACE: { TARGET: { COLLAPSE_TARGET_LIST_ON_INITIAL: true } }
		});
		expect(state.INTERFACE.TARGET.COLLAPSE_TARGET_LIST_ON_INITIAL).toEqual({
			DESKTOP: true,
			MOBILE: true
		});
		expect(roundTrip(state)).toEqual(state);
	});

	it('round-trips CDN_MODE with only MAJOR_VERSION set', () => {
		// formStateToConfigString omits empty BASE/BASE_PATH/VERSIONS_URL, so this
		// is the asymmetric case: emitted narrow, re-imported wide.
		const original: ConfigFormState = {
			...createDefaultConfig(),
			CDN_MODE_ENABLED: true
		};
		const back = roundTrip(original);
		expect(back.CDN_MODE_ENABLED).toBe(true);
		expect(back.CDN_MODE.MAJOR_VERSION).toBe(original.CDN_MODE.MAJOR_VERSION);
	});
});

describe('i18n-wrapped fields', () => {
	it('preserves the plain-array form', () => {
		const original = createDefaultConfig();
		const back = roundTrip(original);
		expect(back.TARGET_MANIFEST.useI18n).toBe(false);
		expect(back.TARGET_MANIFEST.items).toEqual(original.TARGET_MANIFEST.items);
		expect(back.TOPBAR.LINK_LIST.useI18n).toBe(false);
		expect(back.DESCRIPTION.useI18n).toBe(false);
	});

	it('preserves the { default, i18n } wrapper form', () => {
		const base = createDefaultConfig();
		const original: ConfigFormState = {
			...base,
			TARGET_MANIFEST: {
				useI18n: true,
				items: [{ type: 'Harman', files: ['Harman IE 2019v2'] }],
				i18n: { ko: [{ type: '하만', files: ['Harman IE 2019v2'] }] }
			},
			TOPBAR: {
				...base.TOPBAR,
				LINK_LIST: {
					useI18n: true,
					items: [{ TITLE: 'Github', URL: 'https://www.github.com' }],
					i18n: { ko: [{ TITLE: '깃허브', URL: 'https://www.github.com' }] }
				}
			},
			DESCRIPTION: {
				useI18n: true,
				items: [{ TYPE: 'text', CONTENT: 'hello' }],
				i18n: { ko: [{ TYPE: 'text', CONTENT: '안녕하세요' }] }
			}
		} as ConfigFormState;

		const back = roundTrip(original);
		expect(back.TARGET_MANIFEST).toEqual(original.TARGET_MANIFEST);
		expect(back.TOPBAR.LINK_LIST).toEqual(original.TOPBAR.LINK_LIST);
		expect(back.DESCRIPTION).toEqual(original.DESCRIPTION);
	});
});

describe('TOPBAR.TITLE.ALT', () => {
	it('is left out of the output when empty', () => {
		const source = formStateToConfigString(createDefaultConfig());
		expect(parseV2Config(source).TOPBAR.TITLE).not.toHaveProperty('ALT');
	});

	it('round-trips a set value and trims it', () => {
		const base = createDefaultConfig();
		const original: ConfigFormState = {
			...base,
			TOPBAR: { ...base.TOPBAR, TITLE: { ...base.TOPBAR.TITLE, ALT: '  Acme Graphs ' } }
		};
		const source = formStateToConfigString(original);
		expect(parseV2Config(source).TOPBAR.TITLE.ALT).toBe('Acme Graphs');
		expect(roundTrip(original).TOPBAR.TITLE.ALT).toBe('Acme Graphs');
	});

	it('keeps the default text of a multilingual ALT on import', () => {
		const state = configToFormState({
			TOPBAR: {
				TITLE: {
					TYPE: 'IMAGE',
					CONTENT: './logo.png',
					ALT: { default: 'Acme Graphs', i18n: { ko: '에이크미 그래프' } }
				}
			}
		});
		expect(state.TOPBAR.TITLE.ALT).toBe('Acme Graphs');
	});
});

describe('VISUALIZATION.LABEL', () => {
	const written = (state: ConfigFormState) =>
		parseV2Config(formStateToConfigString(state)).VISUALIZATION.LABEL;

	it('leaves empty POSITION keys out, so the legend keeps its default inset', () => {
		expect(written(createDefaultConfig())).toEqual({
			LOCATION: 'BOTTOM_LEFT',
			TEXT_WEIGHT: '650',
			MAX_ROWS: 10,
			BACKGROUND_OPACITY: 0.8,
			ENLARGE_ON_PHONE: false
		});
	});

	it('writes a TEXT_SIZE that is set and round-trips it; left empty, the readout keeps its own default', () => {
		const state = createDefaultConfig();
		expect(written(state)).not.toHaveProperty('TEXT_SIZE');
		expect(roundTrip(state)).toEqual(state);
		state.VISUALIZATION.LABEL = { ...state.VISUALIZATION.LABEL, TEXT_SIZE: '11px' };
		expect(written(state).TEXT_SIZE).toBe('11px');
		expect(roundTrip(state)).toEqual(state);
	});

	it('writes a POSITION key that is set, 0 included, and round-trips it', () => {
		const state = createDefaultConfig();
		state.VISUALIZATION.LABEL = {
			...state.VISUALIZATION.LABEL,
			POSITION: { LEFT: '', RIGHT: '0', UP: '12', DOWN: '' }
		};
		expect(written(state).POSITION).toEqual({ RIGHT: '0', UP: '12' });
		expect(roundTrip(state)).toEqual(state);
	});

	it('round-trips MAX_ROWS, and imports one written as text as a number', () => {
		const state = createDefaultConfig();
		state.VISUALIZATION.LABEL = { ...state.VISUALIZATION.LABEL, MAX_ROWS: 5 };
		expect(roundTrip(state)).toEqual(state);
		const imported = configToFormState({ VISUALIZATION: { LABEL: { MAX_ROWS: '6' } } });
		expect(imported.VISUALIZATION.LABEL.MAX_ROWS).toBe(6);
	});

	it('round-trips BACKGROUND_OPACITY, 0 included, and leaves one out of range out', () => {
		const state = createDefaultConfig();
		state.VISUALIZATION.LABEL = { ...state.VISUALIZATION.LABEL, BACKGROUND_OPACITY: 0 };
		expect(written(state).BACKGROUND_OPACITY).toBe(0);
		expect(roundTrip(state)).toEqual(state);
		const imported = configToFormState({ VISUALIZATION: { LABEL: { BACKGROUND_OPACITY: '0.5' } } });
		expect(imported.VISUALIZATION.LABEL.BACKGROUND_OPACITY).toBe(0.5);
		state.VISUALIZATION.LABEL = { ...state.VISUALIZATION.LABEL, BACKGROUND_OPACITY: 80 };
		expect(written(state)).not.toHaveProperty('BACKGROUND_OPACITY');
	});

	it('round-trips ENLARGE_ON_PHONE and reads anything but true as off', () => {
		const state = createDefaultConfig();
		state.VISUALIZATION.LABEL = { ...state.VISUALIZATION.LABEL, ENLARGE_ON_PHONE: true };
		expect(written(state).ENLARGE_ON_PHONE).toBe(true);
		expect(roundTrip(state)).toEqual(state);
		const imported = configToFormState({ VISUALIZATION: { LABEL: { ENLARGE_ON_PHONE: 'true' } } });
		expect(imported.VISUALIZATION.LABEL.ENLARGE_ON_PHONE).toBe(false);
	});

	it('gives BASELINE_LABEL no MAX_ROWS', () => {
		const raw = parseV2Config(formStateToConfigString(createDefaultConfig()));
		expect(raw.VISUALIZATION.BASELINE_LABEL).not.toHaveProperty('MAX_ROWS');
		expect(raw.VISUALIZATION.BASELINE_LABEL).not.toHaveProperty('BACKGROUND_OPACITY');
		expect(raw.VISUALIZATION.BASELINE_LABEL).not.toHaveProperty('ENLARGE_ON_PHONE');
	});
});

describe('CDN_MODE.VERSION and BOOT_INTEGRITY', () => {
	function withCdn(patch: Partial<ConfigFormState['CDN_MODE']>): ConfigFormState {
		const base = createDefaultConfig();
		return { ...base, CDN_MODE_ENABLED: true, CDN_MODE: { ...base.CDN_MODE, ...patch } };
	}

	it('leaves both keys out when empty', () => {
		const cdn = parseV2Config(formStateToConfigString(withCdn({}))).CDN_MODE;
		expect(cdn).not.toHaveProperty('VERSION');
		expect(cdn).not.toHaveProperty('BOOT_INTEGRITY');
	});

	it('round-trips a pinned release with its hash', () => {
		const original = withCdn({ VERSION: '2.3.4', BOOT_INTEGRITY: 'sha384-abc+/=' });
		expect(parseV2Config(formStateToConfigString(original)).CDN_MODE).toMatchObject({
			VERSION: '2.3.4',
			BOOT_INTEGRITY: 'sha384-abc+/='
		});
		expect(roundTrip(original)).toEqual(original);
	});

	it('round-trips VERSION alone', () => {
		const original = withCdn({ VERSION: '2.3.4' });
		const cdn = parseV2Config(formStateToConfigString(original)).CDN_MODE;
		expect(cdn).not.toHaveProperty('BOOT_INTEGRITY');
		expect(roundTrip(original)).toEqual(original);
	});

	it('trims both values', () => {
		const original = withCdn({ VERSION: ' 2.3.4 ', BOOT_INTEGRITY: ' sha384-abc ' });
		expect(parseV2Config(formStateToConfigString(original)).CDN_MODE).toMatchObject({
			VERSION: '2.3.4',
			BOOT_INTEGRITY: 'sha384-abc'
		});
	});

	it('drops BOOT_INTEGRITY when there is no VERSION, because the loader rejects it', () => {
		const original = withCdn({ BOOT_INTEGRITY: 'sha384-abc' });
		const cdn = parseV2Config(formStateToConfigString(original)).CDN_MODE;
		expect(cdn).not.toHaveProperty('BOOT_INTEGRITY');
		expect(roundTrip(original).CDN_MODE.BOOT_INTEGRITY).toBe('');
	});

	it('defaults both to empty on import when the config has none', () => {
		const state = configToFormState({ CDN_MODE: { MAJOR_VERSION: 2 } });
		expect(state.CDN_MODE.VERSION).toBe('');
		expect(state.CDN_MODE.BOOT_INTEGRITY).toBe('');
	});
});

describe('SQUIGLINK.ANALYTICS_CONSENT', () => {
	function withConsent(value: 'granted' | 'denied'): ConfigFormState {
		const base = createDefaultConfig();
		return {
			...base,
			SQUIGLINK_ENABLED: true,
			SQUIGLINK: { ...base.SQUIGLINK, ANALYTICS_CONSENT: value }
		};
	}

	it('defaults to granted', () => {
		expect(createDefaultConfig().SQUIGLINK.ANALYTICS_CONSENT).toBe('granted');
		expect(configToFormState({ SQUIGLINK: {} }).SQUIGLINK.ANALYTICS_CONSENT).toBe('granted');
	});

	it('round-trips denied, and writes the key like its sibling keys', () => {
		const original = withConsent('denied');
		expect(parseV2Config(formStateToConfigString(original)).SQUIGLINK.ANALYTICS_CONSENT).toBe(
			'denied'
		);
		expect(roundTrip(original)).toEqual(original);
	});

	it('round-trips granted', () => {
		const original = withConsent('granted');
		expect(parseV2Config(formStateToConfigString(original)).SQUIGLINK.ANALYTICS_CONSENT).toBe(
			'granted'
		);
		expect(roundTrip(original)).toEqual(original);
	});

	it('falls back to granted for an unknown value', () => {
		const state = configToFormState({ SQUIGLINK: { ANALYTICS_CONSENT: 'maybe' } });
		expect(state.SQUIGLINK.ANALYTICS_CONSENT).toBe('granted');
	});
});

describe('string escaping', () => {
	// Device and target names routinely contain +, &, quotes and non-ASCII —
	// these go through prettyPrint into a JS source file, so a missed escape is
	// a syntax error in the operator's config.js rather than a wrong value.
	const hostile = [
		"O'Reilly IEM",
		'Moondrop "Blessing" 2',
		'Sennheiser HD 6XX + Amp',
		'Fiio & Jade Audio',
		'Δ Universal',
		'한국어 타겟',
		'back\\slash',
		'line\nbreak',
		'tab\there'
	];

	it('survives quotes, backslashes, newlines and non-ASCII in array values', () => {
		const original: ConfigFormState = {
			...createDefaultConfig(),
			INITIAL_PHONES: hostile
		};
		expect(roundTrip(original).INITIAL_PHONES).toEqual(hostile);
	});

	it('survives them in nested object values', () => {
		const base = createDefaultConfig();
		const original: ConfigFormState = {
			...base,
			VISUALIZATION: {
				...base.VISUALIZATION,
				RIG_DESCRIPTION: hostile.join(' / ')
			}
		};
		expect(roundTrip(original).VISUALIZATION.RIG_DESCRIPTION).toBe(hostile.join(' / '));
	});
});

describe('array ordering', () => {
	it('preserves order of the colour palette and target manifest', () => {
		const base = createDefaultConfig();
		const original: ConfigFormState = {
			...base,
			TRACE_STYLING: {
				...base.TRACE_STYLING,
				CURVE_COLOR_PALETTE: ['#111111', '#222222', '#333333', '#444444']
			}
		};
		const back = roundTrip(original);
		expect(back.TRACE_STYLING.CURVE_COLOR_PALETTE).toEqual([
			'#111111',
			'#222222',
			'#333333',
			'#444444'
		]);
		expect(back.TARGET_MANIFEST.items.map((t) => t.type)).toEqual(
			original.TARGET_MANIFEST.items.map((t) => t.type)
		);
	});
});

describe('per-target trace styling', () => {
	it('round-trips TARGET_TRACE_DASH and TARGET_TRACE_COLOR', () => {
		const base = createDefaultConfig();
		const state: ConfigFormState = {
			...base,
			TRACE_STYLING: {
				...base.TRACE_STYLING,
				TARGET_TRACE_DASH: [{ name: 'KEMAR DF (KB006x)', dash: '10 10' }],
				TARGET_TRACE_COLOR: [
					{ name: 'KEMAR DF (KB006x)', color: '#7a8ea8' },
					{ name: 'Harman IE 2019v2', color: 'oklch(0.62 0.07 250)' }
				]
			}
		};
		expect(roundTrip(state)).toEqual(state);
	});
});

describe('the shipped defaults/config.js', () => {
	// The generator must be able to import the file the project actually ships;
	// if defaults/config.js gains a key shape the parser chokes on, that is a
	// real break for every operator who starts from it.
	const shipped = readFileSync(
		fileURLToPath(new URL('../../../defaults/config.js', import.meta.url)),
		'utf8'
	);

	it('parses', () => {
		const raw = parseV2Config(shipped);
		expect(raw).toBeTypeOf('object');
		expect(raw.PATH).toBeDefined();
	});

	it('imports into form state and re-exports without loss', () => {
		const state = configToFormState(parseV2Config(shipped));
		expect(roundTrip(state)).toEqual(state);
	});

	it('keeps LANGUAGE live, since an absent LANGUAGE hides the language picker', () => {
		const raw = parseV2Config(shipped);
		expect(raw.LANGUAGE).toBeDefined();
		expect(raw.LANGUAGE.ENABLE_I18N).toBeTypeOf('boolean');
	});
});

describe('v1 import', () => {
	const v1Source = `const CONFIG = {
		INITIAL_PHONES: ["Aria 2"],
		INITIAL_TARGETS: ["Harman IE 2019v2"],
		INITIAL_PANEL: "graph",
		NORMALIZATION: { TYPE: "Hz", HZ_VALUE: 500 },
		VISUALIZATION: { DEFAULT_Y_SCALE: 45 },
		PATH: {
			PHONE_MEASUREMENT: "./data/phones",
			TARGET_MEASUREMENT: "./data/target",
			PHONE_BOOK: "./data/phone_book.json"
		},
		WATERMARK: [{ TYPE: "TEXT", CONTENT: "© 2024 someone" }]
	};
	window.GRAPHTOOL_CONFIG = CONFIG;`;

	it('parses and converts to an importable v2 config', () => {
		const v1 = parseV1Config(v1Source);
		expect(v1.INITIAL_PHONES).toEqual(['Aria 2']);

		const { output } = convertV1ToV2(v1, null);
		const state = configToFormState(parseV2Config(output));

		expect(state.INITIAL_PHONES).toEqual(['Aria 2']);
		expect(state.INITIAL_TARGETS).toEqual(['Harman IE 2019v2']);
		expect(state.PATH.PHONE_BOOK).toBe('./data/phone_book.json');
	});

	it('warns about a Y scale v2 does not support and maps it', () => {
		const { warnings } = convertV1ToV2(parseV1Config(v1Source), null);
		expect(warnings.some((w) => w.includes('DEFAULT_Y_SCALE'))).toBe(true);
	});

	it('produces output that itself round-trips', () => {
		const { output } = convertV1ToV2(parseV1Config(v1Source), null);
		const state = configToFormState(parseV2Config(output));
		expect(roundTrip(state)).toEqual(state);
	});
});

describe('CrinGraph import', () => {
	const crinSource = `
		var init_phones = ["Aria 2"];
		var default_normalization = "dB";
		var default_norm_db = 60;
		var watermark_text = "example.squig.link";
	`;

	it('parses and converts to an importable v2 config', () => {
		const crin = parseCrinGraphConfig(crinSource);
		const { output } = convertCrinGraphToV2(crin);
		const state = configToFormState(parseV2Config(output));

		expect(state.INITIAL_PHONES).toEqual(['Aria 2']);
	});

	it('maps CrinGraph dB normalization onto Hz, since v2 has no dB mode', () => {
		const { warnings } = convertCrinGraphToV2(parseCrinGraphConfig(crinSource));
		const state = configToFormState(
			parseV2Config(convertCrinGraphToV2(parseCrinGraphConfig(crinSource)).output)
		);
		expect(state.NORMALIZATION.TYPE).toBe('Hz');
		expect(warnings.some((w) => w.includes('dB'))).toBe(true);
	});

	it('produces output that itself round-trips', () => {
		const { output } = convertCrinGraphToV2(parseCrinGraphConfig(crinSource));
		const state = configToFormState(parseV2Config(output));
		expect(roundTrip(state)).toEqual(state);
	});

	it('writes the legend with the current defaults and no POSITION, keeping its inset', () => {
		const { output } = convertCrinGraphToV2(parseCrinGraphConfig(crinSource));
		expect(parseV2Config(output).VISUALIZATION.LABEL).toEqual({
			LOCATION: 'BOTTOM_LEFT',
			TEXT_WEIGHT: '650',
			MAX_ROWS: 10,
			BACKGROUND_OPACITY: 0.8,
			ENLARGE_ON_PHONE: false
		});
	});
});

describe('malformed input', () => {
	it('throws a useful error on a syntax error', () => {
		expect(() => parseV2Config('const CONFIG = { oops: ; };')).toThrow(/Syntax error/);
	});

	it('throws when no CONFIG object is present', () => {
		expect(() => parseV2Config('const NOT_CONFIG = 1;')).toThrow();
	});
});

describe('the default TARGET_MANIFEST', () => {
	it('names only target files that ship in defaults/data/target', () => {
		const missing = createDefaultConfig()
			.TARGET_MANIFEST.items.flatMap((group) => group.files)
			.filter(
				(file) =>
					!existsSync(new URL(`../../../defaults/data/target/${file} Target.txt`, import.meta.url))
			);
		expect(missing).toEqual([]);
	});
});

/** The config an operator gets back from importing `raw` and exporting it untouched. */
function reexport(raw: Record<string, unknown>) {
	return parseV2Config(formStateToConfigString(configToFormState(raw)));
}

describe('INTERFACE.PANEL_POSITION', () => {
	it('survives import and export', () => {
		expect(reexport({ INTERFACE: { PANEL_POSITION: 'right' } }).INTERFACE.PANEL_POSITION).toBe(
			'right'
		);
	});
});

describe('RANKING.SOURCE', () => {
	it('survives import and export', () => {
		const SOURCE = {
			CSV_URL: 'https://example.com/ranks.csv',
			RANK_COLUMN: 'Rank',
			SCALE: [{ value: 'S', color: '#6c63ff' }]
		};
		expect(reexport({ RANKING: { URL: '/r', SOURCE } }).RANKING.SOURCE).toEqual(SOURCE);
	});
});

describe('the legacy MULTI_SAMPLE and HPTF sections', () => {
	// The app reads each of them for old phone_book entries, which SAMPLES does not cover.
	const legacy = {
		MULTI_SAMPLE: { DEFAULT_DISPLAY: 'all' },
		HPTF: { DEFAULT_DISPLAY: 'avg', FILL_OPACITY: 0.5 }
	};

	it('are written back as they were', () => {
		const out = reexport(legacy);
		expect(out.MULTI_SAMPLE).toEqual(legacy.MULTI_SAMPLE);
		expect(out.HPTF).toEqual(legacy.HPTF);
	});

	it('lets HPTF.DEFAULT_DISPLAY set no site-wide default', () => {
		const display = (raw: Record<string, unknown>) =>
			configToFormState(raw).SAMPLES.DEFAULT_DISPLAY;
		expect(display({ HPTF: { DEFAULT_DISPLAY: 'none' } })).toEqual(['avg']);
		expect(
			display({
				HPTF: { DEFAULT_DISPLAY: 'fill+curves' },
				MULTI_SAMPLE: { DEFAULT_DISPLAY: 'average' }
			})
		).toEqual(['avg']);
		expect(display(legacy)).toEqual(['avg', 'curves']);
	});
});

describe('keys the imported config does not set', () => {
	it('stay absent', () => {
		const raws: Record<string, unknown>[] = [
			{ TARGET_CUSTOMIZER: { CUSTOMIZABLE_TARGETS: ['A'] } },
			{ INTERFACE: { PANEL_POSITION: 'right' }, URL: {}, DOWNLOAD: {} },
			{ VISUALIZATION: { BASELINE_LABEL: { LOCATION: 'BOTTOM_LEFT' } } },
			{ INTERFACE: { TARGET: { COLLAPSE_TARGET_LIST_ON_INITIAL: { DESKTOP: true } } } },
			{ TOPBAR: { TITLE: { TYPE: 'TEXT' } }, SQUIGLINK: { ANALYTICS_SITE: 'me' } },
			{ WATERMARK: [{ TYPE: 'TEXT', CONTENT: 'me' }] },
			{}
		];
		const { PATH } = createDefaultConfig();
		for (const raw of raws) expect(reexport({ PATH, ...raw })).toEqual({ PATH, ...raw });
	});

	it('are written for PATH, which the app cannot do without', () => {
		const { PATH } = createDefaultConfig();
		expect(reexport({})).toEqual({ PATH });
		expect(reexport({ PATH: { PHONE_MEASUREMENT: '/fr' } })).toEqual({
			PATH: { ...PATH, PHONE_MEASUREMENT: '/fr' }
		});
	});

	it('show in the editor as what the app does without them', () => {
		const state = configToFormState({ TARGET_CUSTOMIZER: {}, DOWNLOAD: {} });
		expect(state.WATERMARK).toEqual([]);
		expect(state.INTERFACE.PREFERRED_DARK_MODE_THEME).toBe('system');
		expect(state.INTERFACE.TARGET.OMIT_TARGET_SUFFIX).toBe(false);
		expect(state.TARGET_CUSTOMIZER.FILTERS.map((f) => f.id)).toEqual([
			'tilt',
			'bass',
			'treble',
			'ear'
		]);
		expect(state.TARGET_CUSTOMIZER.FILTER_PRESET).toHaveLength(3);
		expect(state.TARGET_CUSTOMIZER.INITIAL_TARGET_FILTERS).toEqual([]);
		expect(state.DOWNLOAD.ENABLED).toBe(false);
	});

	it('are written once the operator changes them', () => {
		const state = configToFormState({});
		state.INTERFACE.PANEL_POSITION = 'right';
		state.INITIAL_PHONES.push('Aria 2');
		state.TARGET_CUSTOMIZER_ENABLED = true;
		const out = parseV2Config(formStateToConfigString(state));
		expect(out.INITIAL_PHONES).toEqual(['Aria 2']);
		expect(out.INTERFACE).toEqual({ PANEL_POSITION: 'right' });
		expect(out.TARGET_CUSTOMIZER.FILTERS.length).toBeGreaterThan(0);
	});

	it('does not lose a setting written under its deprecated key', () => {
		expect(reexport({ RANKING_URL: '/r' }).RANKING).toEqual({ URL: '/r' });
		expect(reexport({ PREFERENCE_BOUND: { BASE_DF_TARGET_FILE: 'DF' } }).PREFERENCE_BOUND).toEqual({
			BOUND_LIST: [{ target: 'DF' }]
		});
	});

	it('adds no section to the shipped config', () => {
		const shipped = parseV2Config(
			readFileSync(new URL('../../../defaults/config.js', import.meta.url), 'utf8')
		);
		expect(Object.keys(reexport(shipped)).sort()).toEqual(Object.keys(shipped).sort());
	});
});
