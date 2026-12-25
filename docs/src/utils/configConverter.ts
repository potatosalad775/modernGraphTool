/**
 * Config Converter Utilities
 *
 * Parses v1 and CrinGraph config formats and converts them to the v2 format.
 * Also provides v2 parsing + form-state conversion for the Config Editor.
 * All functions are pure — no DOM dependencies.
 */

import {
	createAppFallbackConfig,
	createDefaultConfig,
	DEFAULT_LABEL,
	type ConfigFormState,
	type LegendLabelFormState,
	type I18nArrayFormState,
	type TargetManifestEntryForm,
	type TopbarLinkForm,
	type DescriptionItemForm,
	type WatermarkFormState,
	type FilterForm,
	type FilterPresetForm,
	type InitialTargetFilterForm,
	type PreferenceBoundForm,
	type OmittedSetting
} from './configDefaults';

// ── Types ────────────────────────────────────────────────────────────────────

export interface ConversionResult {
	output: string;
	warnings: string[];
}

// ── Parsers ──────────────────────────────────────────────────────────────────

/**
 * Parse v1 config.js — expects `const CONFIG = {...}; window.GRAPHTOOL_CONFIG = CONFIG;`
 */
export function parseV1Config(source: string): Record<string, any> {
	try {
		const fn = new Function(`
      const window = {};
      ${source}
      return window.GRAPHTOOL_CONFIG || (typeof CONFIG !== 'undefined' ? CONFIG : undefined);
    `);
		const result = fn();
		if (!result || typeof result !== 'object') {
			throw new Error('Could not extract CONFIG object from config.js');
		}
		return result;
	} catch (e) {
		if (e instanceof SyntaxError) {
			throw new Error(`Syntax error in config.js: ${e.message}`, { cause: e });
		}
		throw e;
	}
}

/**
 * Parse v1 extensions.config.js — expects `export const EXTENSION_CONFIG = [...]`
 */
export function parseV1Extensions(source: string): any[] {
	try {
		// Strip ESM export keyword since Function constructor doesn't support it
		const cleaned = source.replace(/export\s+/g, '');
		const fn = new Function(`
      ${cleaned}
      return typeof EXTENSION_CONFIG !== 'undefined' ? EXTENSION_CONFIG : undefined;
    `);
		const result = fn();
		if (!Array.isArray(result)) {
			throw new Error('Could not extract EXTENSION_CONFIG array from extensions.config.js');
		}
		return result;
	} catch (e) {
		if (e instanceof SyntaxError) {
			throw new Error(`Syntax error in extensions.config.js: ${e.message}`, { cause: e });
		}
		throw e;
	}
}

/**
 * Parse CrinGraph config.js — flat global variable declarations + function definitions.
 * Strips DOM-dependent functions before evaluation.
 */
export function parseCrinGraphConfig(source: string): Record<string, any> {
	try {
		// Strip function definitions and DOM-dependent code to avoid ReferenceErrors.
		// Remove: function watermark(...){...}, function tsvParse(...){...},
		//         function setLayout(...){...}, setLayout(); calls,
		//         and everything after "Functions to support config options"
		let cleaned = source;

		// Remove everything after the "Functions to support" comment (helper code, DOM stuff)
		const funcCommentIdx = cleaned.indexOf('Functions to support config options');
		if (funcCommentIdx !== -1) {
			// Find the line start before the comment
			const lineStart = cleaned.lastIndexOf('\n', funcCommentIdx);
			cleaned = cleaned.substring(0, lineStart > 0 ? lineStart : funcCommentIdx);
		}

		// Also strip any remaining `let whichXToUse = ...` assignments that reference DOM/undefined vars
		cleaned = cleaned.replace(/let\s+which\w+ToUse\s*=\s*[^;]+;/g, '');

		// Known variable names to extract
		const knownVars = [
			'init_phones',
			'DIR',
			'default_channels',
			'default_normalization',
			'default_norm_db',
			'default_norm_hz',
			'max_channel_imbalance',
			'alt_layout',
			'alt_sticky_graph',
			'alt_animated',
			'alt_header',
			'alt_tutorial',
			'site_url',
			'share_url',
			'watermark_text',
			'watermark_image_url',
			'page_title',
			'page_description',
			'accessories',
			'externalLinksBar',
			'expandable',
			'expandableOnly',
			'headerHeight',
			'darkModeButton',
			'targetDashed',
			'targetColorCustom',
			'labelsPosition',
			'stickyLabels',
			'analyticsEnabled',
			'extraEnabled',
			'extraUploadEnabled',
			'extraEQEnabled',
			'extraEQBands',
			'extraEQBandsMax',
			'targets',
			'preference_bounds_name',
			'preference_bounds_dir',
			'preference_bounds_startup',
			'allowSquigDownload',
			'PHONE_BOOK',
			'default_y_scale',
			'default_DF_name',
			'dfBaseline',
			'default_bass_shelf',
			'default_tilt',
			'default_ear',
			'default_treble',
			'tiltableTargets',
			'compTargets',
			'compensateMeasurementByDefault',
			'default_comp_target',
			'showCustomDFAdjustmentButton',
			'showCustomDFAdjustmentButtonOnDesktop',
			'allowCreatorSupport',
			'enableNonConfidenceIntervalTutorial',
			'allowLanguageSelector',
			'availableLanguages',
			'defaultLanguage',
			'useBrowserLangAsDefault',
			'translateHeader',
			'translateTutorial',
			'translateAccessories',
			'translateTargetTypes',
			'translateAlertMessages',
			'allowMultipleTargets',
			'harmanFilters',
			'headerLogoText',
			'headerLogoImgUrl',
			'headerLinks',
			'tutorialDefinitions'
		];

		const returnExpr = knownVars
			.map((v) => `${v}: typeof ${v} !== 'undefined' ? ${v} : undefined`)
			.join(',\n      ');

		const fn = new Function(`
      ${cleaned}
      return { ${returnExpr} };
    `);
		return fn();
	} catch (e) {
		if (e instanceof SyntaxError) {
			throw new Error(`Syntax error in CrinGraph config.js: ${e.message}`, { cause: e });
		}
		throw e;
	}
}

// ── v1 → v2 Conversion ──────────────────────────────────────────────────────

export function convertV1ToV2(
	v1Config: Record<string, any>,
	extensions: any[] | null
): ConversionResult {
	const warnings: string[] = [];
	const v2: Record<string, any> = {};

	// Direct copy sections
	v2.INITIAL_PHONES = v1Config.INITIAL_PHONES ?? [];
	v2.INITIAL_TARGETS = v1Config.INITIAL_TARGETS ?? [];
	v2.INITIAL_PANEL = v1Config.INITIAL_PANEL ?? 'graph';
	v2.NORMALIZATION = v1Config.NORMALIZATION ?? { TYPE: 'Hz', HZ_VALUE: 500 };

	// VISUALIZATION — add ASPECT_RATIO, validate Y_SCALE
	const vis = { ...(v1Config.VISUALIZATION || {}) };
	if (!vis.ASPECT_RATIO) {
		vis.ASPECT_RATIO = 'CrinGraph';
	}
	const validYScales = [30, 40, 50, 60, 80];
	if (vis.DEFAULT_Y_SCALE && !validYScales.includes(vis.DEFAULT_Y_SCALE)) {
		warnings.push(
			`DEFAULT_Y_SCALE ${vis.DEFAULT_Y_SCALE} is not valid in v2 (valid: ${validYScales.join(', ')}). Mapped to 80.`
		);
		vis.DEFAULT_Y_SCALE = 80;
	}
	v2.VISUALIZATION = vis;

	v2.INTERFACE = v1Config.INTERFACE ?? {
		PREFERRED_DARK_MODE_THEME: 'light',
		ALLOW_REMOVING_PHONE_FROM_SELECTOR: true,
		SWITCH_PHONE_PANEL_ON_BRAND_CLICK: true,
		SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD: false,
		TARGET: {
			ALLOW_MULTIPLE_LINE_PER_TYPE: true,
			OMIT_TARGET_SUFFIX: true,
			COLLAPSE_TARGET_LIST_ON_INITIAL: { DESKTOP: false, MOBILE: true }
		},
		HIDE_DEV_DONATE_BUTTON: false
	};

	v2.URL = v1Config.URL ?? { AUTO_UPDATE_URL: true, COMPRESS_URL: true };
	v2.LANGUAGE = v1Config.LANGUAGE ?? {
		LANGUAGE_LIST: [['en', 'English']],
		ENABLE_I18N: false,
		ENABLE_SYSTEM_LANG_DETECTION: false
	};
	v2.PATH = v1Config.PATH ?? {
		PHONE_MEASUREMENT: './data/phones',
		TARGET_MEASUREMENT: './data/target',
		PHONE_BOOK: './data/phone_book.json'
	};

	// WATERMARK — copy as-is (COLOR and OPACITY are supported in v2)
	v2.WATERMARK = v1Config.WATERMARK ?? [];

	v2.TARGET_MANIFEST = v1Config.TARGET_MANIFEST ?? { default: [], i18n: {} };

	// New v2 sections
	v2.SAMPLES = { DEFAULT_COUNT: 1, DEFAULT_DISPLAY: ['avg'], FILL_OPACITY: 0.3 };

	v2.TRACE_STYLING = v1Config.TRACE_STYLING ?? {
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
		CURVE_COLOR_PALETTE_RANDOMIZE: true,
		TARGET_TRACE_DASH: [],
		TARGET_TRACE_COLOR: []
	};

	v2.TOPBAR = v1Config.TOPBAR ?? {
		TITLE: { TYPE: 'TEXT', CONTENT: 'modernGraphTool' },
		LINK_LIST: []
	};

	// Extension configs → v2 sections
	if (extensions && extensions.length > 0) {
		const extMap = new Map<string, any>(extensions.map((e) => [e.NAME, e]));

		// PREFERENCE_BOUND from preference-bound extension
		const pb = extMap.get('preference-bound');
		if (pb?.ENABLED && pb.CONFIG) {
			v2.PREFERENCE_BOUND = {
				ENABLE_BOUND_ON_INITIAL_LOAD: pb.CONFIG.ENABLE_BOUND_ON_INITIAL_LOAD ?? false,
				BOUND_LIST: [{ target: pb.CONFIG.BASE_DF_TARGET_FILE ?? 'KEMAR DF (KB006x)' }],
				COLOR_FILL: pb.CONFIG.COLOR_FILL ?? 'rgba(180,180,180,0.2)',
				COLOR_BORDER: pb.CONFIG.COLOR_BORDER ?? 'rgba(120,120,120,0.5)'
			};
		}

		// TARGET_CUSTOMIZER from target-customizer extension
		const tc = extMap.get('target-customizer');
		if (tc?.ENABLED && tc.CONFIG) {
			v2.TARGET_CUSTOMIZER = {
				CUSTOMIZABLE_TARGETS: tc.CONFIG.CUSTOMIZABLE_TARGETS ?? [],
				FILTERS: (tc.CONFIG.FILTERS ?? []).map((f: any) => ({
					id: f.id,
					name: f.name,
					type: f.type,
					freq: f.freq,
					q: f.q,
					...(f.description ? { description: f.description } : {})
				})),
				FILTER_PRESET: tc.CONFIG.FILTER_PRESET ?? [],
				INITIAL_TARGET_FILTERS: tc.CONFIG.INITIAL_TARGET_FILTERS ?? []
			};
		}

		// SQUIGLINK from squiglink-integration extension
		const sq = extMap.get('squiglink-integration');
		if (sq?.ENABLED && sq.CONFIG) {
			v2.SQUIGLINK = {
				ENABLED: true,
				DEBUG: false,
				ANALYTICS_MEASUREMENT_IDS: sq.CONFIG.ANALYTICS_GTM_ID ? [sq.CONFIG.ANALYTICS_GTM_ID] : [],
				ANALYTICS_SITE: sq.CONFIG.ANALYTICS_SITE ?? '',
				LOG_ANALYTICS: sq.CONFIG.LOG_ANALYTICS ?? true,
				ENABLE_ANALYTICS: sq.CONFIG.ENABLE_ANALYTICS ?? true,
				ENABLE_CROSS_SITE_SEARCH: true,
				ENABLE_SPONSOR: true
			};
		}
	}

	v2.DESCRIPTION = v1Config.DESCRIPTION ?? {
		default: [],
		i18n: {}
	};

	return { output: generateV2ConfigString(v2), warnings };
}

// ── CrinGraph → v2 Conversion ────────────────────────────────────────────────

function parseYScale(val: any): number {
	if (typeof val === 'number') {
		const valid = [30, 40, 50, 60, 80];
		return valid.includes(val) ? val : 50;
	}
	if (typeof val === 'string') {
		if (val === 'crin') return 50;
		const num = parseInt(val.replace(/[^0-9]/g, ''), 10);
		if (!isNaN(num) && [30, 40, 50, 60, 80].includes(num)) return num;
	}
	return 50;
}

function mapLabelPosition(val: any): string {
	const mapping: Record<string, string> = {
		'bottom-left': 'BOTTOM_LEFT',
		'bottom-right': 'BOTTOM_RIGHT',
		'top-left': 'TOP_LEFT',
		'top-right': 'TOP_RIGHT',
		default: 'BOTTOM_LEFT'
	};
	return mapping[String(val ?? '').toLowerCase()] || 'BOTTOM_LEFT';
}

const LANG_NAMES: Record<string, string> = {
	en: 'English',
	ko: '한국어',
	ja: '日本語',
	zh: '中文',
	es: 'Español',
	fr: 'Français',
	de: 'Deutsch',
	pt: 'Português',
	it: 'Italiano',
	ru: 'Русский',
	ar: 'العربية',
	hi: 'हिन्दी',
	th: 'ไทย',
	vi: 'Tiếng Việt',
	id: 'Bahasa Indonesia'
};

export function convertCrinGraphToV2(crin: Record<string, any>): ConversionResult {
	const warnings: string[] = [];
	const v2: Record<string, any> = {};

	// INITIAL_PHONES
	v2.INITIAL_PHONES = crin.init_phones ?? [];
	v2.INITIAL_TARGETS = [];
	v2.INITIAL_PANEL = 'graph';

	// NORMALIZATION
	const normType = crin.default_normalization;
	if (normType === 'dB') {
		v2.NORMALIZATION = {
			TYPE: 'Hz',
			HZ_VALUE: crin.default_norm_hz ?? 500
		};
		warnings.push(
			'CrinGraph "dB" normalization mapped to v2 "Hz" normalization. You may need to adjust the HZ_VALUE.'
		);
	} else {
		v2.NORMALIZATION = {
			TYPE: 'Hz',
			HZ_VALUE: crin.default_norm_hz ?? 500
		};
	}

	// VISUALIZATION
	v2.VISUALIZATION = {
		ASPECT_RATIO: 'CrinGraph',
		DEFAULT_Y_SCALE: parseYScale(crin.default_y_scale),
		// No POSITION: left out, the legend sits at its default inset from the corner.
		LABEL: legendLabelOut({ ...DEFAULT_LABEL, LOCATION: mapLabelPosition(crin.labelsPosition) }),
		BASELINE_LABEL: {
			LOCATION: 'TOP_LEFT',
			POSITION: { LEFT: '0', RIGHT: '0', UP: '0', DOWN: '0' },
			TEXT_SIZE: '14px',
			TEXT_WEIGHT: '500'
		},
		RIG_DESCRIPTION: 'Measured with IEC 60318-4 (711)'
	};

	// INTERFACE
	v2.INTERFACE = {
		PREFERRED_DARK_MODE_THEME: crin.darkModeButton === true ? 'system' : 'light',
		ALLOW_REMOVING_PHONE_FROM_SELECTOR: true,
		SWITCH_PHONE_PANEL_ON_BRAND_CLICK: true,
		SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD: false,
		TARGET: {
			ALLOW_MULTIPLE_LINE_PER_TYPE: true,
			OMIT_TARGET_SUFFIX: true,
			COLLAPSE_TARGET_LIST_ON_INITIAL: { DESKTOP: false, MOBILE: true }
		},
		HIDE_DEV_DONATE_BUTTON: false
	};

	// URL
	v2.URL = {
		AUTO_UPDATE_URL: crin.share_url ?? true,
		COMPRESS_URL: true
	};

	// LANGUAGE
	const langCodes: string[] = crin.availableLanguages ?? ['en'];
	v2.LANGUAGE = {
		LANGUAGE_LIST: langCodes.map((code: string) => [code, LANG_NAMES[code] || code]),
		ENABLE_I18N: crin.allowLanguageSelector ?? false,
		ENABLE_SYSTEM_LANG_DETECTION: crin.useBrowserLangAsDefault ?? false
	};

	// PATH — CrinGraph uses a single DIR; v2 splits phones/targets
	v2.PATH = {
		PHONE_MEASUREMENT: './data/phones',
		TARGET_MEASUREMENT: './data/target',
		PHONE_BOOK: './data/phone_book.json'
	};
	if (crin.DIR && crin.DIR !== 'data/') {
		warnings.push(
			`CrinGraph DIR="${crin.DIR}" detected. v2 uses separate phone/target paths. You may need to reorganize your data directory.`
		);
	}

	// WATERMARK
	const watermarks: any[] = [];
	if (crin.watermark_text) {
		watermarks.push({
			TYPE: 'TEXT',
			CONTENT: crin.watermark_text,
			LOCATION: 'BOTTOM_RIGHT',
			SIZE: '14px',
			FONT_FAMILY: 'sans-serif',
			FONT_WEIGHT: '600'
		});
	}
	if (crin.watermark_image_url) {
		watermarks.push({
			TYPE: 'IMAGE',
			CONTENT: crin.watermark_image_url,
			LOCATION: 'TOP_RIGHT',
			SIZE: '50px',
			OPACITY: '0.2'
		});
	}
	v2.WATERMARK = watermarks;

	// TARGET_MANIFEST
	const targets = crin.targets ?? [];
	v2.TARGET_MANIFEST = {
		default: targets.map((t: any) => ({
			type: t.type ?? t.name ?? '',
			files: t.files ?? []
		})),
		i18n: {}
	};

	// SAMPLES (new v2 feature)
	v2.SAMPLES = { DEFAULT_COUNT: 1, DEFAULT_DISPLAY: ['avg'], FILL_OPACITY: 0.3 };

	// TRACE_STYLING
	v2.TRACE_STYLING = {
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
		TARGET_TRACE_DASH: crin.targetDashed ? [] : [],
		TARGET_TRACE_COLOR: []
	};

	// TOPBAR
	v2.TOPBAR = {
		TITLE: {
			TYPE: 'TEXT',
			CONTENT: crin.page_title || crin.headerLogoText || 'Graph Tool'
		},
		LINK_LIST: (crin.headerLinks ?? []).map((link: any) => ({
			TITLE: link.name ?? '',
			URL: link.url ?? ''
		}))
	};

	// PREFERENCE_BOUND — only emit if relevant fields present
	if (crin.preference_bounds_startup !== undefined || crin.default_DF_name) {
		const dfName = crin.default_DF_name || 'KEMAR DF (KB006x)';
		v2.PREFERENCE_BOUND = {
			ENABLE_BOUND_ON_INITIAL_LOAD: crin.preference_bounds_startup ?? false,
			BOUND_LIST: [{ target: dfName }],
			COLOR_FILL: 'rgba(180,180,180,0.2)',
			COLOR_BORDER: 'rgba(120,120,120,0.5)'
		};
	}

	// TARGET_CUSTOMIZER — only emit if tiltableTargets present
	if (crin.tiltableTargets && crin.tiltableTargets.length > 0) {
		const customizableTargets = crin.tiltableTargets.map((t: string) =>
			t.endsWith(' Target') ? t : t + ' Target'
		);

		// Map harmanFilters presets
		const filterPreset = (crin.harmanFilters ?? []).map((hf: any) => {
			const filter: Record<string, number> = {};
			if (hf.tilt !== undefined && hf.tilt !== 0) filter.tilt = hf.tilt;
			if (hf.bass_shelf !== undefined && hf.bass_shelf !== 0) filter.bass = hf.bass_shelf;
			if (hf.treble !== undefined && hf.treble !== 0) filter.treble = hf.treble;
			if (hf.ear !== undefined && hf.ear !== 0) filter.ear = hf.ear;
			return { name: hf.name ?? '', filter };
		});

		// Build initial target filters from CrinGraph defaults
		const initialFilter: Record<string, number> = {};
		if (crin.default_tilt !== undefined && crin.default_tilt !== 0)
			initialFilter.tilt = crin.default_tilt;
		if (crin.default_bass_shelf !== undefined && crin.default_bass_shelf !== 0)
			initialFilter.bass = crin.default_bass_shelf;
		if (crin.default_treble !== undefined && crin.default_treble !== 0)
			initialFilter.treble = crin.default_treble;
		if (crin.default_ear !== undefined && crin.default_ear !== 0)
			initialFilter.ear = crin.default_ear;

		const initialTargetFilters = crin.tiltableTargets.map((t: string) => ({
			name: t,
			filter: { ...initialFilter }
		}));

		v2.TARGET_CUSTOMIZER = {
			CUSTOMIZABLE_TARGETS: customizableTargets,
			FILTERS: [
				{ id: 'tilt', name: 'Tilt', type: 'TILT', freq: 0, q: 0 },
				{ id: 'bass', name: 'Bass', type: 'LSQ', freq: 105, q: 0.707 },
				{ id: 'treble', name: 'Treble', type: 'HSQ', freq: 2500, q: 0.42 },
				{ id: 'ear', name: 'Ear', type: 'PK', freq: 2750, q: 1 }
			],
			FILTER_PRESET: filterPreset,
			INITIAL_TARGET_FILTERS: initialTargetFilters
		};
	}

	// SQUIGLINK — only emit if analytics enabled
	if (crin.analyticsEnabled === true) {
		v2.SQUIGLINK = {
			ENABLED: true,
			DEBUG: false,
			ANALYTICS_MEASUREMENT_IDS: [],
			ANALYTICS_SITE: '',
			LOG_ANALYTICS: true,
			ENABLE_ANALYTICS: true,
			ENABLE_CROSS_SITE_SEARCH: true,
			ENABLE_SPONSOR: true
		};
	}

	// DESCRIPTION
	v2.DESCRIPTION = {
		default: crin.page_description
			? [{ TYPE: 'HTML', CONTENT: `<p>${crin.page_description}</p>` }]
			: [],
		i18n: {}
	};

	return { output: generateV2ConfigString(v2), warnings };
}

// ── Output Generation ────────────────────────────────────────────────────────

/**
 * U+2028 / U+2029. Legal inside a JSON string but illegal in a JS string literal
 * before ES2019, and config.js is loaded as a plain <script>. Built via RegExp so
 * the separators never appear literally in this file.
 */
const LINE_SEPARATORS = new RegExp('[\\u2028\\u2029]', 'g');

/**
 * Pretty-print a JS value with proper indentation.
 * Produces JS-style output (unquoted keys, double-quoted strings).
 *
 * Keys whose value is `undefined` are omitted rather than emitted as `null`, so
 * an unset optional field round-trips back as unset — and the generated file
 * does not carry rows of `COLOR: null` noise for operators to read past.
 */
export function prettyPrint(value: any, indent: number): string {
	const pad = '  '.repeat(indent);
	const innerPad = '  '.repeat(indent + 1);

	if (value === null || value === undefined) return 'null';
	if (typeof value === 'boolean' || typeof value === 'number') return String(value);
	if (typeof value === 'string') {
		// JSON.stringify covers quotes, backslashes and control characters — hand-rolled
		// escaping of just \ and " let a newline or tab through verbatim, which closed
		// the string literal early and made the emitted config.js a syntax error.
		// U+2028/U+2029 are legal in JSON but were illegal in JS string literals before
		// ES2019, and config.js is loaded as a plain <script>.
		return JSON.stringify(value).replace(
			LINE_SEPARATORS,
			(c) => '\\u' + c.charCodeAt(0).toString(16)
		);
	}

	if (Array.isArray(value)) {
		if (value.length === 0) return '[]';
		// Check if it's a simple array (all primitives, short enough for one line)
		const isSimple = value.every(
			(v) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
		);
		if (isSimple && JSON.stringify(value).length < 80) {
			return '[' + value.map((v) => prettyPrint(v, 0)).join(', ') + ']';
		}
		// Check if it's an array of [code, name] pairs (language list)
		const isLangPairs = value.every(
			(v) => Array.isArray(v) && v.length === 2 && typeof v[0] === 'string'
		);
		if (isLangPairs) {
			const items = value.map(
				(v) => `${innerPad}[${prettyPrint(v[0], 0)}, ${prettyPrint(v[1], 0)}]`
			);
			return '[\n' + items.join(',\n') + '\n' + pad + ']';
		}
		// Complex array
		const items = value.map((v) => `${innerPad}${prettyPrint(v, indent + 1)}`);
		return '[\n' + items.join(',\n') + '\n' + pad + ']';
	}

	if (typeof value === 'object') {
		// Undefined-valued keys are dropped, matching JSON.stringify. Array elements
		// still print as `null` above, since omitting one would shift every index.
		const entries = Object.entries(value).filter(([, v]) => v !== undefined);
		if (entries.length === 0) return '{}';
		// Check for short inline objects
		const jsonLen = JSON.stringify(value).length;
		if (jsonLen < 60 && !entries.some(([, v]) => typeof v === 'object' && v !== null)) {
			const items = entries.map(([k, v]) => `${formatKey(k)}: ${prettyPrint(v, 0)}`);
			return '{ ' + items.join(', ') + ' }';
		}
		const items = entries.map(
			([k, v]) => `${innerPad}${formatKey(k)}: ${prettyPrint(v, indent + 1)}`
		);
		return '{\n' + items.join(',\n') + ',\n' + pad + '}';
	}

	return String(value);
}

/** Format object key — unquoted if valid identifier, quoted otherwise */
export function formatKey(key: string): string {
	return /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : `"${key}"`;
}

/**
 * Generate a complete v2 config.js string with section comments.
 */
export function generateV2ConfigString(config: Record<string, any>): string {
	const sections: string[] = [];

	sections.push(`/**
 * modernGraphTool Configuration
 * Generated by Config Editor
 */
const CONFIG = {`);

	const add = (key: string, comment: string) => {
		if (config[key] === undefined) return;
		sections.push(`  // ${comment}\n  ${key}: ${prettyPrint(config[key], 1)},`);
	};

	add('INITIAL_PHONES', 'Phone & Targets to display on initial load.');
	add('INITIAL_TARGETS', 'Targets to display on initial load.');
	add('INITIAL_PANEL', 'Panel to display on initial load.');
	add('NORMALIZATION', 'Default Normalization Type and Value.');
	add('VISUALIZATION', 'Default Visualization Settings.');
	add('INTERFACE', 'User Interface Settings');
	add('URL', 'URL Settings');
	add('LANGUAGE', 'Language Settings');
	add('PATH', 'File Path Settings');
	add('WATERMARK', 'Watermark Settings');
	add('TARGET_MANIFEST', 'Target configuration');
	add('SAMPLES', 'Sample Set Settings');
	add('MULTI_SAMPLE', 'Deprecated, still read for legacy phone_book entries');
	add('HPTF', 'Deprecated, still read for legacy phone_book entries');
	add('TRACE_STYLING', 'Graph Trace Styling');
	add('TOPBAR', 'Topbar Link List');
	add('PREFERENCE_BOUND', 'Preference Bound Settings');
	add('TARGET_CUSTOMIZER', 'Target Customizer Settings');
	add('CROSS_SITE_SEARCH', 'Cross-Site Search Settings');
	add('SITE_SELECTOR', 'Site Selector Settings');
	add('RANKING', 'Ranking Settings');
	add('DOWNLOAD', 'Per-Curve Download Button');
	add('EQUALIZER', 'Equalizer Settings');
	add('UNIPEQ_LINK', 'Link with uniPEQ');
	add('SQUIGLINK', 'squig.link Integration Settings');
	add('CDN_MODE', 'CDN Deployment Settings');
	add('DESCRIPTION', 'Misc Panel Description');

	sections.push(`};

window.GRAPHTOOL_CONFIG = CONFIG;`);

	return sections.join('\n');
}

// ── v2 Parsing & Form-State Conversion ──────────────────────────────────────

/**
 * Parse v2 config.js — same format as v1: `const CONFIG = {...}; window.GRAPHTOOL_CONFIG = CONFIG;`
 */
export function parseV2Config(source: string): Record<string, any> {
	try {
		const fn = new Function(`
      const window = {};
      ${source}
      return window.GRAPHTOOL_CONFIG || (typeof CONFIG !== 'undefined' ? CONFIG : undefined);
    `);
		const result = fn();
		if (!result || typeof result !== 'object') {
			throw new Error('Could not extract CONFIG object from config.js');
		}
		return result;
	} catch (e) {
		if (e instanceof SyntaxError) {
			throw new Error(`Syntax error in config.js: ${e.message}`, { cause: e });
		}
		throw e;
	}
}

/** Detect if a value uses the i18n wrapper pattern { default: [...], i18n: {...} } */
function isI18nWrapped(val: any): val is { default: any[]; i18n: Record<string, any[]> } {
	return val && typeof val === 'object' && !Array.isArray(val) && 'default' in val;
}

/**
 * TOPBAR.TITLE.ALT as the form's plain string. The key also accepts the
 * { default, i18n } wrapper in config.js; the form has no editor for that, so
 * an imported wrapper keeps its `default` text (the per-language texts are
 * dropped on re-export and have to be re-added by hand).
 */
function toAltText(val: any): string {
	if (typeof val === 'string') return val;
	if (val && typeof val === 'object' && typeof val.default === 'string') return val.default;
	return '';
}

/** Convert a raw config i18n-capable field to I18nArrayFormState */
function toI18nArrayState<T>(val: any): I18nArrayFormState<T> {
	if (isI18nWrapped(val)) {
		return {
			useI18n: true,
			items: val.default ?? [],
			i18n: val.i18n ?? {}
		};
	}
	if (Array.isArray(val)) {
		return { useI18n: false, items: val, i18n: {} };
	}
	return { useI18n: false, items: [], i18n: {} };
}

/**
 * Convert a parsed v2 config object into ConfigFormState for the editor.
 */
/** As the app's `defaultSampleDisplay` reads it; `HPTF.DEFAULT_DISPLAY` sets no site-wide default. */
function legacyDisplayModes(raw: Record<string, any>): string[] | null {
	return raw.MULTI_SAMPLE?.DEFAULT_DISPLAY === 'all' ? ['avg', 'curves'] : null;
}

export function configToFormState(raw: Record<string, any>): ConfigFormState {
	const defaults = createAppFallbackConfig();
	// A section the config lacks starts, once switched on, as it does in a new file.
	if (!raw.TARGET_CUSTOMIZER) defaults.TARGET_CUSTOMIZER = createDefaultConfig().TARGET_CUSTOMIZER;
	if (!raw.DOWNLOAD) defaults.DOWNLOAD = createDefaultConfig().DOWNLOAD;

	const state: ConfigFormState = {
		INITIAL_PHONES: raw.INITIAL_PHONES ?? defaults.INITIAL_PHONES,
		INITIAL_TARGETS: raw.INITIAL_TARGETS ?? defaults.INITIAL_TARGETS,
		INITIAL_PANEL: raw.INITIAL_PANEL ?? defaults.INITIAL_PANEL,
		NORMALIZATION: {
			TYPE: raw.NORMALIZATION?.TYPE ?? defaults.NORMALIZATION.TYPE,
			HZ_VALUE: raw.NORMALIZATION?.HZ_VALUE ?? defaults.NORMALIZATION.HZ_VALUE
		},
		VISUALIZATION: {
			ASPECT_RATIO: raw.VISUALIZATION?.ASPECT_RATIO ?? defaults.VISUALIZATION.ASPECT_RATIO,
			DEFAULT_Y_SCALE: raw.VISUALIZATION?.DEFAULT_Y_SCALE ?? defaults.VISUALIZATION.DEFAULT_Y_SCALE,
			LABEL: raw.VISUALIZATION?.LABEL
				? {
						...defaults.VISUALIZATION.LABEL,
						...raw.VISUALIZATION.LABEL,
						POSITION: {
							...defaults.VISUALIZATION.LABEL.POSITION,
							...(raw.VISUALIZATION.LABEL?.POSITION ?? {})
						},
						MAX_ROWS:
							Number(raw.VISUALIZATION.LABEL.MAX_ROWS) || defaults.VISUALIZATION.LABEL.MAX_ROWS,
						BACKGROUND_OPACITY: isOpacity(raw.VISUALIZATION.LABEL.BACKGROUND_OPACITY)
							? Number(raw.VISUALIZATION.LABEL.BACKGROUND_OPACITY)
							: defaults.VISUALIZATION.LABEL.BACKGROUND_OPACITY,
						ENLARGE_ON_PHONE: raw.VISUALIZATION.LABEL.ENLARGE_ON_PHONE === true
					}
				: { ...defaults.VISUALIZATION.LABEL },
			BASELINE_LABEL: raw.VISUALIZATION?.BASELINE_LABEL
				? {
						...defaults.VISUALIZATION.BASELINE_LABEL,
						...raw.VISUALIZATION.BASELINE_LABEL,
						POSITION: {
							...defaults.VISUALIZATION.BASELINE_LABEL.POSITION,
							...(raw.VISUALIZATION.BASELINE_LABEL?.POSITION ?? {})
						}
					}
				: { ...defaults.VISUALIZATION.BASELINE_LABEL },
			RIG_DESCRIPTION: raw.VISUALIZATION?.RIG_DESCRIPTION ?? defaults.VISUALIZATION.RIG_DESCRIPTION
		},
		INTERFACE: {
			PREFERRED_DARK_MODE_THEME:
				raw.INTERFACE?.PREFERRED_DARK_MODE_THEME ?? defaults.INTERFACE.PREFERRED_DARK_MODE_THEME,
			PANEL_POSITION: raw.INTERFACE?.PANEL_POSITION ?? defaults.INTERFACE.PANEL_POSITION,
			ALLOW_REMOVING_PHONE_FROM_SELECTOR:
				raw.INTERFACE?.ALLOW_REMOVING_PHONE_FROM_SELECTOR ??
				defaults.INTERFACE.ALLOW_REMOVING_PHONE_FROM_SELECTOR,
			SWITCH_PHONE_PANEL_ON_BRAND_CLICK:
				raw.INTERFACE?.SWITCH_PHONE_PANEL_ON_BRAND_CLICK ??
				defaults.INTERFACE.SWITCH_PHONE_PANEL_ON_BRAND_CLICK,
			SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD:
				raw.INTERFACE?.SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD ??
				defaults.INTERFACE.SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD,
			TARGET: {
				ALLOW_MULTIPLE_LINE_PER_TYPE:
					raw.INTERFACE?.TARGET?.ALLOW_MULTIPLE_LINE_PER_TYPE ??
					defaults.INTERFACE.TARGET.ALLOW_MULTIPLE_LINE_PER_TYPE,
				OMIT_TARGET_SUFFIX:
					raw.INTERFACE?.TARGET?.OMIT_TARGET_SUFFIX ?? defaults.INTERFACE.TARGET.OMIT_TARGET_SUFFIX,
				COLLAPSE_TARGET_LIST_ON_INITIAL: toCollapseForm(
					raw.INTERFACE?.TARGET?.COLLAPSE_TARGET_LIST_ON_INITIAL,
					defaults.INTERFACE.TARGET.COLLAPSE_TARGET_LIST_ON_INITIAL
				)
			},
			HIDE_DEV_DONATE_BUTTON:
				raw.INTERFACE?.HIDE_DEV_DONATE_BUTTON ?? defaults.INTERFACE.HIDE_DEV_DONATE_BUTTON
		},
		URL: {
			AUTO_UPDATE_URL: raw.URL?.AUTO_UPDATE_URL ?? defaults.URL.AUTO_UPDATE_URL,
			COMPRESS_URL: raw.URL?.COMPRESS_URL ?? defaults.URL.COMPRESS_URL
		},
		CDN_MODE_ENABLED: !!raw.CDN_MODE,
		CDN_MODE: {
			MAJOR_VERSION: raw.CDN_MODE?.MAJOR_VERSION ?? defaults.CDN_MODE.MAJOR_VERSION,
			BASE: raw.CDN_MODE?.BASE ?? defaults.CDN_MODE.BASE,
			BASE_PATH: raw.CDN_MODE?.BASE_PATH ?? defaults.CDN_MODE.BASE_PATH,
			VERSIONS_URL: raw.CDN_MODE?.VERSIONS_URL ?? defaults.CDN_MODE.VERSIONS_URL,
			VERSION: raw.CDN_MODE?.VERSION ?? defaults.CDN_MODE.VERSION,
			BOOT_INTEGRITY: raw.CDN_MODE?.BOOT_INTEGRITY ?? defaults.CDN_MODE.BOOT_INTEGRITY
		},
		LANGUAGE: {
			LANGUAGE_LIST: raw.LANGUAGE?.LANGUAGE_LIST ?? defaults.LANGUAGE.LANGUAGE_LIST,
			ENABLE_I18N: raw.LANGUAGE?.ENABLE_I18N ?? defaults.LANGUAGE.ENABLE_I18N,
			ENABLE_SYSTEM_LANG_DETECTION:
				raw.LANGUAGE?.ENABLE_SYSTEM_LANG_DETECTION ?? defaults.LANGUAGE.ENABLE_SYSTEM_LANG_DETECTION
		},
		PATH: {
			PHONE_MEASUREMENT: raw.PATH?.PHONE_MEASUREMENT ?? defaults.PATH.PHONE_MEASUREMENT,
			TARGET_MEASUREMENT: raw.PATH?.TARGET_MEASUREMENT ?? defaults.PATH.TARGET_MEASUREMENT,
			PHONE_BOOK: raw.PATH?.PHONE_BOOK ?? defaults.PATH.PHONE_BOOK
		},
		WATERMARK: (raw.WATERMARK ?? defaults.WATERMARK).map((w: any): WatermarkFormState => ({
			TYPE: w.TYPE ?? 'TEXT',
			CONTENT: w.CONTENT ?? '',
			LOCATION: w.LOCATION ?? '',
			SIZE: w.SIZE ?? '',
			FONT_FAMILY: w.FONT_FAMILY,
			FONT_WEIGHT: w.FONT_WEIGHT,
			COLOR: w.COLOR,
			OPACITY: w.OPACITY,
			POSITION: w.POSITION
		})),
		TARGET_MANIFEST: toI18nArrayState<TargetManifestEntryForm>(
			raw.TARGET_MANIFEST ?? defaults.TARGET_MANIFEST
		),
		SAMPLES: {
			DEFAULT_COUNT: raw.SAMPLES?.DEFAULT_COUNT ?? defaults.SAMPLES.DEFAULT_COUNT,
			DEFAULT_DISPLAY:
				raw.SAMPLES?.DEFAULT_DISPLAY ?? legacyDisplayModes(raw) ?? defaults.SAMPLES.DEFAULT_DISPLAY,
			FILL_OPACITY:
				raw.SAMPLES?.FILL_OPACITY ?? raw.HPTF?.FILL_OPACITY ?? defaults.SAMPLES.FILL_OPACITY
		},
		...(raw.MULTI_SAMPLE ? { MULTI_SAMPLE: raw.MULTI_SAMPLE } : {}),
		...(raw.HPTF ? { HPTF: raw.HPTF } : {}),
		TRACE_STYLING: {
			PHONE_TRACE_THICKNESS:
				raw.TRACE_STYLING?.PHONE_TRACE_THICKNESS ?? defaults.TRACE_STYLING.PHONE_TRACE_THICKNESS,
			TARGET_TRACE_THICKNESS:
				raw.TRACE_STYLING?.TARGET_TRACE_THICKNESS ?? defaults.TRACE_STYLING.TARGET_TRACE_THICKNESS,
			CURVE_COLOR_PALETTE:
				raw.TRACE_STYLING?.CURVE_COLOR_PALETTE ?? defaults.TRACE_STYLING.CURVE_COLOR_PALETTE,
			CURVE_COLOR_PALETTE_RANDOMIZE:
				raw.TRACE_STYLING?.CURVE_COLOR_PALETTE_RANDOMIZE ??
				defaults.TRACE_STYLING.CURVE_COLOR_PALETTE_RANDOMIZE,
			TARGET_TRACE_DASH:
				raw.TRACE_STYLING?.TARGET_TRACE_DASH ?? defaults.TRACE_STYLING.TARGET_TRACE_DASH,
			TARGET_TRACE_COLOR:
				raw.TRACE_STYLING?.TARGET_TRACE_COLOR ?? defaults.TRACE_STYLING.TARGET_TRACE_COLOR
		},
		TOPBAR: {
			TITLE: {
				TYPE: raw.TOPBAR?.TITLE?.TYPE ?? defaults.TOPBAR.TITLE.TYPE,
				CONTENT: raw.TOPBAR?.TITLE?.CONTENT ?? defaults.TOPBAR.TITLE.CONTENT,
				ALT: toAltText(raw.TOPBAR?.TITLE?.ALT)
			},
			LINK_LIST: toI18nArrayState<TopbarLinkForm>(
				raw.TOPBAR?.LINK_LIST ?? defaults.TOPBAR.LINK_LIST
			)
		},
		PREFERENCE_BOUND_ENABLED: !!raw.PREFERENCE_BOUND,
		PREFERENCE_BOUND: {
			ENABLE_BOUND_ON_INITIAL_LOAD:
				raw.PREFERENCE_BOUND?.ENABLE_BOUND_ON_INITIAL_LOAD ??
				defaults.PREFERENCE_BOUND.ENABLE_BOUND_ON_INITIAL_LOAD,
			BOUND_LIST: toBoundListForm(raw.PREFERENCE_BOUND, defaults.PREFERENCE_BOUND.BOUND_LIST),
			COLOR_FILL: raw.PREFERENCE_BOUND?.COLOR_FILL ?? defaults.PREFERENCE_BOUND.COLOR_FILL,
			COLOR_BORDER: raw.PREFERENCE_BOUND?.COLOR_BORDER ?? defaults.PREFERENCE_BOUND.COLOR_BORDER
		},
		TARGET_CUSTOMIZER_ENABLED: !!raw.TARGET_CUSTOMIZER,
		TARGET_CUSTOMIZER: {
			CUSTOMIZABLE_TARGETS:
				raw.TARGET_CUSTOMIZER?.CUSTOMIZABLE_TARGETS ??
				defaults.TARGET_CUSTOMIZER.CUSTOMIZABLE_TARGETS,
			FILTERS: (raw.TARGET_CUSTOMIZER?.FILTERS ?? defaults.TARGET_CUSTOMIZER.FILTERS).map(
				toFilterForm
			),
			FILTER_PRESET: (
				raw.TARGET_CUSTOMIZER?.FILTER_PRESET ?? defaults.TARGET_CUSTOMIZER.FILTER_PRESET
			).map((p: any): FilterPresetForm => ({
				name: p.name ?? '',
				filter: p.filter ?? {}
			})),
			INITIAL_TARGET_FILTERS: (
				raw.TARGET_CUSTOMIZER?.INITIAL_TARGET_FILTERS ??
				defaults.TARGET_CUSTOMIZER.INITIAL_TARGET_FILTERS
			).map((t: any): InitialTargetFilterForm => ({
				name: t.name ?? '',
				filter: t.filter ?? {}
			}))
		},
		CROSS_SITE_SEARCH: {
			// Configs predating this section fall back to the deprecated squig.link toggle.
			ENABLED:
				raw.CROSS_SITE_SEARCH?.ENABLED ??
				raw.SQUIGLINK?.ENABLE_CROSS_SITE_SEARCH ??
				defaults.CROSS_SITE_SEARCH.ENABLED,
			INDEX_URLS: raw.CROSS_SITE_SEARCH?.INDEX_URLS ?? defaults.CROSS_SITE_SEARCH.INDEX_URLS
		},
		SITE_SELECTOR: {
			ENABLED: raw.SITE_SELECTOR?.ENABLED ?? defaults.SITE_SELECTOR.ENABLED,
			INDEX_URLS: raw.SITE_SELECTOR?.INDEX_URLS ?? defaults.SITE_SELECTOR.INDEX_URLS
		},
		// The deprecated flat RANKING_URL is a valid way to have configured this,
		// so importing such a config must light the section up rather than drop it.
		RANKING_ENABLED: !!raw.RANKING || !!raw.RANKING_URL,
		RANKING: {
			URL: raw.RANKING?.URL ?? raw.RANKING_URL ?? defaults.RANKING.URL,
			TYPE: raw.RANKING?.TYPE ?? defaults.RANKING.TYPE,
			CONFIG_URL: raw.RANKING?.CONFIG_URL ?? defaults.RANKING.CONFIG_URL,
			DISPLAY: raw.RANKING?.DISPLAY ?? defaults.RANKING.DISPLAY,
			MATCH: raw.RANKING?.MATCH ?? defaults.RANKING.MATCH,
			CACHE_TTL: raw.RANKING?.CACHE_TTL ?? defaults.RANKING.CACHE_TTL,
			...(raw.RANKING?.SOURCE ? { SOURCE: raw.RANKING.SOURCE } : {})
		},
		DOWNLOAD_ENABLED: !!raw.DOWNLOAD,
		DOWNLOAD: {
			ENABLED: raw.DOWNLOAD?.ENABLED ?? defaults.DOWNLOAD.ENABLED
		},
		EQUALIZER_ENABLED: !!raw.EQUALIZER,
		EQUALIZER: {
			AUTOEQ_DEFAULT_BAND_COUNT:
				raw.EQUALIZER?.AUTOEQ_DEFAULT_BAND_COUNT ?? defaults.EQUALIZER.AUTOEQ_DEFAULT_BAND_COUNT,
			EQCAPS_URL: raw.EQUALIZER?.EQCAPS_URL ?? defaults.EQUALIZER.EQCAPS_URL,
			FILTERS: (raw.EQUALIZER?.FILTERS ?? defaults.EQUALIZER.FILTERS).map(toFilterForm)
		},
		UNIPEQ_LINK_ENABLED: !!raw.UNIPEQ_LINK,
		UNIPEQ_LINK: {
			ENABLE: raw.UNIPEQ_LINK?.ENABLE ?? defaults.UNIPEQ_LINK.ENABLE,
			SERVER: raw.UNIPEQ_LINK?.SERVER ?? defaults.UNIPEQ_LINK.SERVER
		},
		SQUIGLINK_ENABLED: !!raw.SQUIGLINK,
		SQUIGLINK: {
			ENABLED: raw.SQUIGLINK?.ENABLED ?? defaults.SQUIGLINK.ENABLED,
			DEBUG: raw.SQUIGLINK?.DEBUG ?? defaults.SQUIGLINK.DEBUG,
			ANALYTICS_MEASUREMENT_IDS:
				raw.SQUIGLINK?.ANALYTICS_MEASUREMENT_IDS ?? defaults.SQUIGLINK.ANALYTICS_MEASUREMENT_IDS,
			ANALYTICS_SITE: raw.SQUIGLINK?.ANALYTICS_SITE ?? defaults.SQUIGLINK.ANALYTICS_SITE,
			LOG_ANALYTICS: raw.SQUIGLINK?.LOG_ANALYTICS ?? defaults.SQUIGLINK.LOG_ANALYTICS,
			ENABLE_ANALYTICS: raw.SQUIGLINK?.ENABLE_ANALYTICS ?? defaults.SQUIGLINK.ENABLE_ANALYTICS,
			ANALYTICS_CONSENT:
				raw.SQUIGLINK?.ANALYTICS_CONSENT === 'denied'
					? 'denied'
					: defaults.SQUIGLINK.ANALYTICS_CONSENT,
			ENABLE_CROSS_SITE_SEARCH:
				raw.SQUIGLINK?.ENABLE_CROSS_SITE_SEARCH ?? defaults.SQUIGLINK.ENABLE_CROSS_SITE_SEARCH,
			ENABLE_SPONSOR: raw.SQUIGLINK?.ENABLE_SPONSOR ?? defaults.SQUIGLINK.ENABLE_SPONSOR
		},
		DESCRIPTION: toI18nArrayState<DescriptionItemForm>(raw.DESCRIPTION ?? defaults.DESCRIPTION)
	};

	const omitted = findOmitted(buildConfig(state), withLegacyKeysMoved(raw)).filter(
		// The app has no working fallback for an absent `PATH` key, so the export supplies it.
		({ path }) => path[0] !== 'PATH'
	);
	if (omitted.length > 0) state.OMITTED = omitted;

	return state;
}

/** `raw` with deprecated keys also where the form writes them, so the export keeps their values. */
function withLegacyKeysMoved(raw: Record<string, any>): Record<string, any> {
	const moved = { ...raw };
	if (raw.RANKING_URL) moved.RANKING = { URL: raw.RANKING_URL, ...raw.RANKING };
	const base = raw.PREFERENCE_BOUND?.BASE_DF_TARGET_FILE;
	if (base) moved.PREFERENCE_BOUND = { BOUND_LIST: [base], ...raw.PREFERENCE_BOUND };
	return moved;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The keys of `config` that `source` lacks, children before their parent. */
function findOmitted(
	config: Record<string, unknown>,
	source: Record<string, unknown> | undefined,
	parent: string[] = []
): OmittedSetting[] {
	return Object.entries(config).flatMap(([key, value]) => {
		const path = [...parent, key];
		const present = source !== undefined && key in source;
		const given = present ? source[key] : undefined;
		if (!isPlainObject(value)) return present ? [] : [{ path, value: structuredClone(value) }];
		if (present && !isPlainObject(given)) return [];
		const children = findOmitted(value, given as Record<string, unknown> | undefined, path);
		return present ? children : [...children, { path, value: {} }];
	});
}

function copyObjects(value: unknown): unknown {
	if (!isPlainObject(value)) return value;
	return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, copyObjects(v)]));
}

/** `config` without the keys that still hold what `findOmitted` recorded for them. */
function dropOmitted(
	config: Record<string, unknown>,
	omitted: OmittedSetting[]
): Record<string, unknown> {
	const out = copyObjects(config) as Record<string, unknown>;
	for (const { path, value } of omitted) {
		const holder = path
			.slice(0, -1)
			.reduce<unknown>((node, key) => (isPlainObject(node) ? node[key] : undefined), out);
		const key = path[path.length - 1];
		if (isPlainObject(holder) && JSON.stringify(holder[key]) === JSON.stringify(value)) {
			delete holder[key];
		}
	}
	return out;
}

/**
 * A `TARGET_CUSTOMIZER.FILTERS` or `EQUALIZER.FILTERS` entry → a form row. A copy, so a list
 * shared between the two in config.js is edited apart here.
 */
function toFilterForm(f: any): FilterForm {
	const [min, max, step] = [f.min, f.max, f.step].map(quotedNumber);
	return {
		id: f.id ?? '',
		name: f.name ?? '',
		type: f.type ?? 'PK',
		freq: quotedNumber(f.freq) ?? 0,
		q: quotedNumber(f.q) ?? 0,
		...(f.description ? { description: f.description } : {}),
		...(Number.isFinite(min) ? { min } : {}),
		...(Number.isFinite(max) ? { max } : {}),
		...(Number.isFinite(step) ? { step } : {})
	};
}

/** A number written as text (`"105"`) as the number, as the app reads a filter's; the rest as it is. */
function quotedNumber(value: any): any {
	return typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
}

/** Convert I18nArrayFormState back to raw config format (plain array or i18n wrapper) */
/**
 * `PREFERENCE_BOUND` → form rows. `BOUND_LIST` wins; a legacy `BASE_DF_TARGET_FILE` becomes a
 * single row, matching how the app reads it. An i18n-wrapped name keeps only its default.
 */
/** A single boolean applies to both layouts; the form always edits the per-layout pair. */
function toCollapseForm(
	raw: any,
	fallback: { DESKTOP: boolean; MOBILE: boolean }
): { DESKTOP: boolean; MOBILE: boolean } {
	if (typeof raw === 'boolean') return { DESKTOP: raw, MOBILE: raw };
	if (raw && typeof raw === 'object') {
		return { DESKTOP: raw.DESKTOP ?? false, MOBILE: raw.MOBILE ?? false };
	}
	return { ...fallback };
}

function toBoundListForm(raw: any, fallback: PreferenceBoundForm[]): PreferenceBoundForm[] {
	let list: any[] = [];
	if (!raw) list = fallback;
	else if (Array.isArray(raw.BOUND_LIST)) list = raw.BOUND_LIST;
	else if (raw.BASE_DF_TARGET_FILE) list = [{ target: raw.BASE_DF_TARGET_FILE }];
	return list.map((e: any) => ({
		name: (typeof e?.name === 'object' ? e?.name?.default : e?.name) ?? '',
		target: e?.target ?? '',
		upper: e?.upper ?? '',
		lower: e?.lower ?? ''
	}));
}

/** Form row → config entry, leaving out the optional fields left blank. */
function fromBoundForm(row: PreferenceBoundForm): Record<string, string> {
	const entry: Record<string, string> = {};
	if (row.name) entry.name = row.name;
	entry.target = row.target;
	if (row.upper) entry.upper = row.upper;
	if (row.lower) entry.lower = row.lower;
	return entry;
}

function fromI18nArrayState<T>(state: I18nArrayFormState<T>): any {
	if (!state.useI18n) return state.items;
	return { default: state.items, i18n: state.i18n };
}

/**
 * The legend's `LABEL` as config.js holds it: a `POSITION` key left empty is left
 * out, so it keeps the default inset (45 in, 21 up or down); a key set, `'0'`
 * included, is kept. An empty `TEXT_SIZE` is left out, so the legend and the
 * pointer readout each keep their own default.
 * A cleared `MAX_ROWS` (a blank number field) is left out too: the default applies.
 * So is a `BACKGROUND_OPACITY` that is cleared or not from 0 to 1.
 */
function legendLabelOut(label: LegendLabelFormState): Record<string, unknown> {
	const { LOCATION, POSITION, TEXT_SIZE, MAX_ROWS, BACKGROUND_OPACITY, ...rest } = label;
	const set = Object.entries(POSITION).filter(([, value]) => String(value).trim() !== '');
	return {
		LOCATION,
		...(set.length > 0 ? { POSITION: Object.fromEntries(set) } : {}),
		...(String(TEXT_SIZE).trim() !== '' ? { TEXT_SIZE } : {}),
		...rest,
		...(Number(MAX_ROWS) > 0 ? { MAX_ROWS } : {}),
		...(isOpacity(BACKGROUND_OPACITY) ? { BACKGROUND_OPACITY: Number(BACKGROUND_OPACITY) } : {})
	};
}

/** A number from 0 to 1, written as a number or as text; a blank field is not one. */
function isOpacity(value: unknown): boolean {
	if (typeof value !== 'number' && (typeof value !== 'string' || value.trim() === '')) return false;
	const n = Number(value);
	return Number.isFinite(n) && n >= 0 && n <= 1;
}

/**
 * Convert ConfigFormState back to a v2 config.js string.
 */
export function formStateToConfigString(state: ConfigFormState): string {
	return generateV2ConfigString(dropOmitted(buildConfig(state), state.OMITTED ?? []));
}

/** The config the form describes, every key of it written out. */
function buildConfig(state: ConfigFormState): Record<string, unknown> {
	const config: Record<string, any> = {};

	config.INITIAL_PHONES = state.INITIAL_PHONES;
	config.INITIAL_TARGETS = state.INITIAL_TARGETS;
	config.INITIAL_PANEL = state.INITIAL_PANEL;
	config.NORMALIZATION = state.NORMALIZATION;
	config.VISUALIZATION = {
		...state.VISUALIZATION,
		LABEL: legendLabelOut(state.VISUALIZATION.LABEL)
	};
	config.INTERFACE = state.INTERFACE;
	config.URL = state.URL;

	if (state.CDN_MODE_ENABLED) {
		const cdn: Record<string, any> = { MAJOR_VERSION: state.CDN_MODE.MAJOR_VERSION };
		if (state.CDN_MODE.BASE) cdn.BASE = state.CDN_MODE.BASE;
		if (state.CDN_MODE.BASE_PATH) cdn.BASE_PATH = state.CDN_MODE.BASE_PATH;
		if (state.CDN_MODE.VERSIONS_URL) cdn.VERSIONS_URL = state.CDN_MODE.VERSIONS_URL;
		// The loader rejects BOOT_INTEGRITY without VERSION, so never emit it alone.
		const version = (state.CDN_MODE.VERSION ?? '').trim();
		const bootIntegrity = (state.CDN_MODE.BOOT_INTEGRITY ?? '').trim();
		if (version) {
			cdn.VERSION = version;
			if (bootIntegrity) cdn.BOOT_INTEGRITY = bootIntegrity;
		}
		config.CDN_MODE = cdn;
	}

	config.LANGUAGE = state.LANGUAGE;
	config.PATH = state.PATH;
	// Left empty, `LOCATION` and `SIZE` are left out: the app then centres the mark at its own size.
	config.WATERMARK = state.WATERMARK.map(({ LOCATION, SIZE, ...rest }) => ({
		...rest,
		...(LOCATION ? { LOCATION } : {}),
		...(SIZE ? { SIZE } : {})
	}));
	config.TARGET_MANIFEST = fromI18nArrayState(state.TARGET_MANIFEST);
	config.SAMPLES = state.SAMPLES;
	if (state.MULTI_SAMPLE) config.MULTI_SAMPLE = state.MULTI_SAMPLE;
	if (state.HPTF) config.HPTF = state.HPTF;
	config.TRACE_STYLING = state.TRACE_STYLING;
	const { ALT: titleAlt, ...titleRest } = state.TOPBAR.TITLE;
	const altText = (titleAlt ?? '').trim();
	config.TOPBAR = {
		TITLE: altText ? { ...titleRest, ALT: altText } : titleRest,
		LINK_LIST: fromI18nArrayState(state.TOPBAR.LINK_LIST)
	};
	config.CROSS_SITE_SEARCH = state.CROSS_SITE_SEARCH;
	config.SITE_SELECTOR = state.SITE_SELECTOR;

	if (state.PREFERENCE_BOUND_ENABLED) {
		config.PREFERENCE_BOUND = {
			...state.PREFERENCE_BOUND,
			BOUND_LIST: state.PREFERENCE_BOUND.BOUND_LIST.map(fromBoundForm)
		};
	}
	if (state.TARGET_CUSTOMIZER_ENABLED) {
		config.TARGET_CUSTOMIZER = state.TARGET_CUSTOMIZER;
	}
	if (state.RANKING_ENABLED) {
		config.RANKING = state.RANKING;
	}
	if (state.DOWNLOAD_ENABLED) {
		config.DOWNLOAD = state.DOWNLOAD;
	}
	if (state.EQUALIZER_ENABLED) {
		// An empty mirror URL means "the official channel", and an empty list no site filters:
		// leave those keys out.
		const { AUTOEQ_DEFAULT_BAND_COUNT, EQCAPS_URL, FILTERS } = state.EQUALIZER;
		const mirror = EQCAPS_URL.trim();
		config.EQUALIZER = {
			AUTOEQ_DEFAULT_BAND_COUNT,
			...(mirror ? { EQCAPS_URL: mirror } : {}),
			...(FILTERS.length > 0 ? { FILTERS } : {})
		};
	}
	if (state.UNIPEQ_LINK_ENABLED) {
		// An empty server means uniPEQ's own: leave the key out.
		const server = state.UNIPEQ_LINK.SERVER.trim();
		config.UNIPEQ_LINK = {
			ENABLE: state.UNIPEQ_LINK.ENABLE,
			...(server ? { SERVER: server } : {})
		};
	}
	if (state.SQUIGLINK_ENABLED) {
		config.SQUIGLINK = state.SQUIGLINK;
	}

	config.DESCRIPTION = fromI18nArrayState(state.DESCRIPTION);

	return config;
}
