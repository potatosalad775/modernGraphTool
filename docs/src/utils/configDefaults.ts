/** The values the Config Editor starts from and fills gaps with. Not a copy of defaults/config.js. */

import type { SampleAlign } from './sampleAlign';

export interface ConfigFormState {
	INITIAL_PHONES: string[];
	INITIAL_TARGETS: string[];
	INITIAL_PANEL: string;
	NORMALIZATION: {
		TYPE: string;
		HZ_VALUE: number;
	};
	VISUALIZATION: {
		ASPECT_RATIO: string;
		DEFAULT_Y_SCALE: number;
		LABEL: LegendLabelFormState;
		BASELINE_LABEL: LabelFormState;
		RIG_DESCRIPTION: string;
	};
	INTERFACE: {
		PREFERRED_DARK_MODE_THEME: string;
		PANEL_POSITION: string;
		ALLOW_REMOVING_PHONE_FROM_SELECTOR: boolean;
		SWITCH_PHONE_PANEL_ON_BRAND_CLICK: boolean;
		SHOW_BRAND_SUFFIX_IN_DEVICE_NAME: boolean;
		SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD: boolean;
		TARGET: {
			ALLOW_MULTIPLE_LINE_PER_TYPE: boolean;
			OMIT_TARGET_SUFFIX: boolean;
			COLLAPSE_TARGET_LIST_ON_INITIAL: { DESKTOP: boolean; MOBILE: boolean };
		};
		HIDE_DEV_DONATE_BUTTON: boolean;
	};
	URL: {
		AUTO_UPDATE_URL: boolean;
		COMPRESS_URL: boolean;
	};
	CDN_MODE_ENABLED: boolean;
	CDN_MODE: {
		MAJOR_VERSION: number;
		BASE: string;
		BASE_PATH: string;
		VERSIONS_URL: string;
		/** Exact release (e.g. `2.3.4`); omitted from the output when empty */
		VERSION: string;
		/** `sha384-…` of that release's boot.json; only emitted together with VERSION */
		BOOT_INTEGRITY: string;
	};
	LANGUAGE: {
		LANGUAGE_LIST: [string, string][];
		ENABLE_I18N: boolean;
		ENABLE_SYSTEM_LANG_DETECTION: boolean;
	};
	PATH: {
		PHONE_MEASUREMENT: string;
		TARGET_MEASUREMENT: string;
		PHONE_BOOK: string;
	};
	WATERMARK: WatermarkFormState[];
	TARGET_MANIFEST: I18nArrayFormState<TargetManifestEntryForm>;
	SAMPLES: {
		DEFAULT_COUNT: number;
		/** Any of 'avg' | 'curves' | 'fill'. A set, not an enum — they compose. */
		DEFAULT_DISPLAY: string[];
		FILL_OPACITY: number;
		FILL_RANGE: 'minmax' | 'percentile';
		ALIGN: SampleAlign;
	};
	/**
	 * The sections `SAMPLES` replaced. The editor has no fields for them and keeps imported ones:
	 * the app still reads them for legacy `samples: N` and `hptfs[]` phone_book entries.
	 */
	MULTI_SAMPLE?: Record<string, unknown>;
	HPTF?: Record<string, unknown>;
	TRACE_STYLING: {
		PHONE_TRACE_THICKNESS: number;
		TARGET_TRACE_THICKNESS: number;
		CURVE_COLOR_PALETTE: string[];
		CURVE_COLOR_PALETTE_RANDOMIZE: boolean;
		TARGET_TRACE_DASH: Array<{ name: string; dash: string }>;
		TARGET_TRACE_COLOR: Array<{ name: string; color: string }>;
	};
	TOPBAR: {
		TITLE: {
			TYPE: string;
			CONTENT: string;
			/** Optional site name as text; omitted from the output when empty */
			ALT: string;
		};
		LINK_LIST: I18nArrayFormState<TopbarLinkForm>;
	};
	PREFERENCE_BOUND_ENABLED: boolean;
	PREFERENCE_BOUND: {
		ENABLE_BOUND_ON_INITIAL_LOAD: boolean;
		BOUND_LIST: PreferenceBoundForm[];
		COLOR_FILL: string;
		COLOR_BORDER: string;
	};
	TARGET_CUSTOMIZER_ENABLED: boolean;
	TARGET_CUSTOMIZER: {
		CUSTOMIZABLE_TARGETS: string[];
		FILTERS: FilterForm[];
		FILTER_PRESET: FilterPresetForm[];
		INITIAL_TARGET_FILTERS: InitialTargetFilterForm[];
	};
	CROSS_SITE_SEARCH: {
		ENABLED: boolean;
		INDEX_URLS: string[];
	};
	SITE_SELECTOR: {
		ENABLED: 'auto' | boolean;
		INDEX_URLS: string[];
	};
	RANKING_ENABLED: boolean;
	RANKING: {
		URL: string;
		TYPE: string;
		CONFIG_URL: string;
		DISPLAY: 'auto' | 'badge' | 'stars' | 'text';
		MATCH: 'strict' | 'loose';
		CACHE_TTL: number;
		/** Inline CSV source. The editor has no fields for it and keeps an imported one. */
		SOURCE?: Record<string, unknown>;
	};
	DOWNLOAD_ENABLED: boolean;
	DOWNLOAD: {
		ENABLED: boolean;
	};
	EQUALIZER_ENABLED: boolean;
	EQUALIZER: {
		AUTOEQ_DEFAULT_BAND_COUNT: number;
		/** Mirror of the eqcaps `/v1/` channel. Empty = the official one. */
		EQCAPS_URL: string;
		/** Site filters. Empty = none, and the key is left out. */
		FILTERS: FilterForm[];
	};
	UNIPEQ_LINK_ENABLED: boolean;
	UNIPEQ_LINK: {
		ENABLE: boolean;
		/** The link's signaling Worker. Empty = uniPEQ's own. */
		SERVER: string;
	};
	SQUIGLINK_ENABLED: boolean;
	SQUIGLINK: {
		ENABLED: boolean;
		DEBUG: boolean;
		ANALYTICS_MEASUREMENT_IDS: string[];
		ANALYTICS_SITE: string;
		LOG_ANALYTICS: boolean;
		ENABLE_ANALYTICS: boolean;
		/** Where Consent Mode starts until a visitor answers */
		ANALYTICS_CONSENT: 'granted' | 'denied';
		ENABLE_CROSS_SITE_SEARCH: boolean;
		ENABLE_SPONSOR: boolean;
	};
	DESCRIPTION: I18nArrayFormState<DescriptionItemForm>;
	/**
	 * What the form holds for keys the imported config.js left out. The export leaves such a key
	 * out again for as long as its value is unchanged.
	 */
	OMITTED?: OmittedSetting[];
}

export interface OmittedSetting {
	path: string[];
	value: unknown;
}

export interface LabelFormState {
	LOCATION: string;
	POSITION: { LEFT: string; RIGHT: string; UP: string; DOWN: string };
	TEXT_SIZE: string;
	TEXT_WEIGHT: string;
}

/** `VISUALIZATION.LABEL`: the legend, which alone has a row limit. */
export interface LegendLabelFormState extends LabelFormState {
	MAX_ROWS: number;
	/** 0 to 1; a cleared field is left out of the output, and the default applies. */
	BACKGROUND_OPACITY: number;
	ENLARGE_ON_PHONE: boolean;
}

export interface WatermarkFormState {
	TYPE: string;
	CONTENT: string | string[];
	LOCATION: string;
	SIZE: string;
	FONT_FAMILY?: string;
	FONT_WEIGHT?: string;
	COLOR?: string;
	OPACITY?: string;
	POSITION?: { UP: string; DOWN: string; LEFT: string; RIGHT: string };
}

export interface TargetManifestEntryForm {
	type: string;
	files: string[];
}

export interface TopbarLinkForm {
	TITLE: string;
	URL: string;
}

export interface FilterForm {
	id: string;
	/** One text, or one per language, which the editor keeps but has no field for. */
	name: string | { default?: string; i18n?: Record<string, string> };
	type: string;
	freq: number;
	q: number;
	/** One text, or one per language, which the editor keeps but has no field for. */
	description?: string | { default?: string; i18n?: Record<string, string> };
	min?: number;
	max?: number;
	step?: number;
}

/** `name`, `upper` and `lower` are optional in config.js; `''` means "use the default". */
export interface PreferenceBoundForm {
	name: string;
	target: string;
	upper: string;
	lower: string;
}

export interface FilterPresetForm {
	name: string;
	filter: Record<string, number>;
}

export interface InitialTargetFilterForm {
	name: string;
	filter: Record<string, number>;
}

export interface DescriptionItemForm {
	TYPE: string;
	CONTENT: string;
}

/** Generic i18n array form state: plain array or {default, i18n} wrapper */
export interface I18nArrayFormState<T> {
	useI18n: boolean;
	items: T[];
	i18n: Record<string, T[]>;
}

// ── Defaults ────────────────────────────────────────────────────────────────

/**
 * An empty `POSITION` key is left out of the output, which keeps the legend's
 * default inset from its corner; `'0'` would put it on the plot edge. An empty
 * `TEXT_SIZE` is left out too: unset, the legend is 11 and the pointer readout
 * 12, and writing `'11px'` would shrink the readout.
 */
export const DEFAULT_LABEL: LegendLabelFormState = {
	LOCATION: 'BOTTOM_LEFT',
	POSITION: { LEFT: '', RIGHT: '', UP: '', DOWN: '' },
	TEXT_SIZE: '',
	TEXT_WEIGHT: '650',
	MAX_ROWS: 10,
	BACKGROUND_OPACITY: 0.8,
	ENLARGE_ON_PHONE: false
};

export const DEFAULT_BASELINE_LABEL: LabelFormState = {
	LOCATION: 'TOP_LEFT',
	POSITION: { LEFT: '0', RIGHT: '0', UP: '0', DOWN: '0' },
	TEXT_SIZE: '14px',
	TEXT_WEIGHT: '500'
};

export function createDefaultConfig(): ConfigFormState {
	return {
		INITIAL_PHONES: [],
		INITIAL_TARGETS: [],
		INITIAL_PANEL: 'graph',
		NORMALIZATION: {
			TYPE: 'Hz',
			HZ_VALUE: 500
		},
		VISUALIZATION: {
			ASPECT_RATIO: '16:9',
			DEFAULT_Y_SCALE: 50,
			LABEL: { ...DEFAULT_LABEL },
			BASELINE_LABEL: { ...DEFAULT_BASELINE_LABEL },
			RIG_DESCRIPTION: 'Measured with IEC 60318-4 (711)'
		},
		INTERFACE: {
			PREFERRED_DARK_MODE_THEME: 'light',
			PANEL_POSITION: 'left',
			ALLOW_REMOVING_PHONE_FROM_SELECTOR: true,
			SWITCH_PHONE_PANEL_ON_BRAND_CLICK: true,
			SHOW_BRAND_SUFFIX_IN_DEVICE_NAME: false,
			SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD: false,
			TARGET: {
				ALLOW_MULTIPLE_LINE_PER_TYPE: true,
				OMIT_TARGET_SUFFIX: true,
				COLLAPSE_TARGET_LIST_ON_INITIAL: { DESKTOP: false, MOBILE: true }
			},
			HIDE_DEV_DONATE_BUTTON: false
		},
		URL: {
			AUTO_UPDATE_URL: true,
			COMPRESS_URL: true
		},
		CDN_MODE_ENABLED: false,
		CDN_MODE: {
			MAJOR_VERSION: 2,
			BASE: '',
			BASE_PATH: '',
			VERSIONS_URL: '',
			VERSION: '',
			BOOT_INTEGRITY: ''
		},
		LANGUAGE: {
			LANGUAGE_LIST: [
				['en', 'English'],
				['ko', '한국어']
			],
			ENABLE_I18N: true,
			ENABLE_SYSTEM_LANG_DETECTION: true
		},
		PATH: {
			PHONE_MEASUREMENT: './data/phones',
			TARGET_MEASUREMENT: './data/target',
			PHONE_BOOK: './data/phone_book.json'
		},
		WATERMARK: [
			{
				TYPE: 'TEXT',
				CONTENT: '\u00a9 2025 modernGraphTool',
				LOCATION: 'BOTTOM_RIGHT',
				SIZE: '14px',
				FONT_FAMILY: 'sans-serif',
				FONT_WEIGHT: '600'
			}
		],
		TARGET_MANIFEST: {
			useI18n: false,
			items: [
				{ type: 'Harman', files: ['Harman IE 2019v2', 'Harman IE 2017v2'] },
				{ type: 'Neutral', files: ['KEMAR DF (KB006x)', 'ISO 11904-2 DF', 'IEF Neutral 2023'] },
				{ type: 'Reviewer', files: ['Banbeucmas', 'HBB', 'Precogvision', 'Super 22 Adjusted'] },
				{ type: 'Preference', files: ['AutoEQ', 'Rtings', 'Sonarworks'] },
				{ type: '\u0394', files: ['Universal \u2206'] }
			],
			i18n: {}
		},
		SAMPLES: {
			DEFAULT_COUNT: 1,
			DEFAULT_DISPLAY: ['avg'],
			FILL_OPACITY: 0.3,
			FILL_RANGE: 'minmax',
			ALIGN: 'none'
		},
		TRACE_STYLING: {
			PHONE_TRACE_THICKNESS: 2,
			TARGET_TRACE_THICKNESS: 1,
			CURVE_COLOR_PALETTE: [
				'#0072B2',
				'#E69F00',
				'#009E73',
				'#CC79A7',
				'#56B4E9',
				'#D55E00',
				'#F0E442'
			],
			CURVE_COLOR_PALETTE_RANDOMIZE: false,
			TARGET_TRACE_DASH: [],
			TARGET_TRACE_COLOR: []
		},
		TOPBAR: {
			TITLE: {
				TYPE: 'HTML',
				CONTENT: '<span>modernGraphTool</span>',
				ALT: ''
			},
			LINK_LIST: {
				useI18n: false,
				items: [
					{ TITLE: 'Github', URL: 'https://www.github.com' },
					{ TITLE: 'Docs', URL: 'https://potatosalad775.github.io/modernGraphTool/docs' }
				],
				i18n: {}
			}
		},
		PREFERENCE_BOUND_ENABLED: false,
		PREFERENCE_BOUND: {
			ENABLE_BOUND_ON_INITIAL_LOAD: false,
			BOUND_LIST: [{ name: '', target: 'KEMAR DF (KB006x)', upper: '', lower: '' }],
			COLOR_FILL: 'rgba(180,180,180,0.2)',
			COLOR_BORDER: 'rgba(120,120,120,0.5)'
		},
		TARGET_CUSTOMIZER_ENABLED: false,
		TARGET_CUSTOMIZER: {
			CUSTOMIZABLE_TARGETS: ['KEMAR DF (KB006x) Target', 'ISO 11904-2 DF'],
			FILTERS: [
				{ id: 'tilt', name: 'Tilt', type: 'TILT', freq: 0, q: 0 },
				{ id: 'bass', name: 'Bass', type: 'LSQ', freq: 105, q: 0.707 },
				{ id: 'treble', name: 'Treble', type: 'HSQ', freq: 2500, q: 0.42 },
				{ id: 'ear', name: 'Ear', type: 'PK', freq: 2750, q: 1 },
				{
					id: 'h25bass',
					name: 'H25Bass',
					type: 'LSQ',
					freq: 164,
					q: 0.4,
					description: 'Bass Filter from Harman MoA 2025 study'
				},
				{
					id: 'h25treble',
					name: 'H25Treble',
					type: 'HSQ',
					freq: 4304,
					q: 0.41,
					description: 'Treble Filter from Harman MoA 2025 study'
				},
				{
					id: 'h25ear',
					name: 'H25Ear',
					type: 'PK',
					freq: 3000,
					q: 2,
					description: 'Ear-gain Filter from Harman MoA 2025 study'
				}
			],
			FILTER_PRESET: [
				{ name: 'Harman 2013', filter: { bass: 6.6, treble: -1.4 } },
				{ name: 'Harman 2015', filter: { bass: 6.6, treble: -3, ear: -1.8 } },
				{ name: 'Harman 2018', filter: { bass: 4.8, treble: -4.4 } },
				{
					name: 'Harman IE MoA 2025 Average',
					filter: { h25bass: 5.5, h25treble: -1.8, h25ear: 0.1 }
				},
				{
					name: 'Harman IE MoA 2025 C1',
					filter: { h25bass: 4.2, h25treble: -3.4, h25ear: 0.2 }
				},
				{
					name: 'Harman IE MoA 2025 C2',
					filter: { h25bass: 2, h25treble: 0.1, h25ear: -0.1 }
				},
				{
					name: 'Harman IE MoA 2025 C3',
					filter: { h25bass: 8.6, h25treble: 2, h25ear: -0.2 }
				},
				{
					name: 'Harman IE MoA 2025 C4',
					filter: { h25bass: 9, h25treble: -4.8, h25ear: 1 }
				}
			],
			INITIAL_TARGET_FILTERS: [
				{ name: 'KEMAR DF (KB006x)', filter: { tilt: -0.8, bass: 6 } },
				{ name: 'ISO 11904-2 DF', filter: { tilt: -0.8, bass: 6 } }
			]
		},
		CROSS_SITE_SEARCH: {
			ENABLED: true,
			INDEX_URLS: []
		},
		SITE_SELECTOR: {
			ENABLED: 'auto',
			INDEX_URLS: []
		},
		RANKING_ENABLED: false,
		RANKING: {
			URL: '',
			TYPE: 'earphone',
			CONFIG_URL: '',
			DISPLAY: 'auto',
			MATCH: 'strict',
			CACHE_TTL: 900
		},
		DOWNLOAD_ENABLED: false,
		DOWNLOAD: {
			ENABLED: true
		},
		EQUALIZER_ENABLED: false,
		EQUALIZER: {
			AUTOEQ_DEFAULT_BAND_COUNT: 8,
			EQCAPS_URL: '',
			FILTERS: []
		},
		UNIPEQ_LINK_ENABLED: false,
		UNIPEQ_LINK: {
			ENABLE: true,
			SERVER: ''
		},
		SQUIGLINK_ENABLED: false,
		SQUIGLINK: {
			ENABLED: true,
			DEBUG: false,
			ANALYTICS_MEASUREMENT_IDS: [],
			ANALYTICS_SITE: '',
			LOG_ANALYTICS: true,
			ENABLE_ANALYTICS: true,
			ANALYTICS_CONSENT: 'granted',
			ENABLE_CROSS_SITE_SEARCH: true,
			ENABLE_SPONSOR: true
		},
		DESCRIPTION: {
			useI18n: false,
			items: [
				{
					TYPE: 'HTML',
					CONTENT: '<p>Every measurements are done by using IEC 60318-4 (711) Ear Simulator.</p>'
				}
			],
			i18n: {}
		}
	};
}

/**
 * What the app does for a key config.js leaves out, which is what an imported config shows in
 * its place. `createDefaultConfig` is the other thing: the starting point of a new file. An
 * absent `PATH` key has no working fallback, so those keep the shipped values.
 */
export function createAppFallbackConfig(): ConfigFormState {
	const base = createDefaultConfig();
	return {
		...base,
		VISUALIZATION: {
			...base.VISUALIZATION,
			BASELINE_LABEL: {
				...base.VISUALIZATION.BASELINE_LABEL,
				POSITION: { LEFT: '0', RIGHT: '44', UP: '0', DOWN: '24' }
			}
		},
		INTERFACE: {
			...base.INTERFACE,
			PREFERRED_DARK_MODE_THEME: 'system',
			TARGET: {
				ALLOW_MULTIPLE_LINE_PER_TYPE: true,
				OMIT_TARGET_SUFFIX: false,
				COLLAPSE_TARGET_LIST_ON_INITIAL: { DESKTOP: false, MOBILE: false }
			}
		},
		URL: { AUTO_UPDATE_URL: true, COMPRESS_URL: false },
		LANGUAGE: {
			LANGUAGE_LIST: [],
			ENABLE_I18N: false,
			ENABLE_SYSTEM_LANG_DETECTION: true
		},
		WATERMARK: [],
		TARGET_MANIFEST: { useI18n: false, items: [], i18n: {} },
		TOPBAR: {
			TITLE: { TYPE: 'TEXT', CONTENT: 'modernGraphTool', ALT: '' },
			LINK_LIST: { useI18n: false, items: [], i18n: {} }
		},
		TARGET_CUSTOMIZER: {
			CUSTOMIZABLE_TARGETS: [],
			FILTERS: [
				{ id: 'tilt', name: 'Tilt (dB/oct)', type: 'TILT', freq: 0, q: 0 },
				{ id: 'bass', name: 'Bass (dB)', type: 'LSQ', freq: 105, q: 0.707 },
				{ id: 'treble', name: 'Treble (dB)', type: 'HSQ', freq: 2500, q: 0.42 },
				{ id: 'ear', name: 'Ear (dB)', type: 'PK', freq: 2750, q: 1 }
			],
			FILTER_PRESET: [
				{ name: 'Harman 2013', filter: { bass: 6.6, treble: -1.4 } },
				{ name: 'Harman 2015', filter: { bass: 6.6, treble: -3, ear: -1.8 } },
				{ name: 'Harman 2018', filter: { bass: 4.8, treble: -4.4 } }
			],
			INITIAL_TARGET_FILTERS: []
		},
		DOWNLOAD: { ENABLED: false },
		DESCRIPTION: { useI18n: false, items: [], i18n: {} }
	};
}
