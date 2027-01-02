/**
 * modernGraphTool Configuration
 *
 * This file holds the settings most deployments change. Everything else has a
 * sensible built-in default and is listed further down as a commented stub —
 * uncomment a stub to start using that feature.
 *
 * Full reference for every option, with examples:
 *   https://potatosalad775.github.io/modernGraphTool/docs/guide-for-admins/customize-page
 *
 * Prefer not to hand-edit? Build this file visually, or import an existing one:
 *   https://potatosalad775.github.io/modernGraphTool/docs/config-generator
 */
const CONFIG = {
	// Phone & Targets to display on initial load.
	// Note that this will be overridden by URL if it's present.
	INITIAL_PHONES: ['Demo Variations var2'],
	INITIAL_TARGETS: ['KEMAR DF (KB006x)'],
	INITIAL_PANEL: 'graph', // (phone, graph, misc)

	// Default Normalization Type and Value.
	NORMALIZATION: {
		TYPE: 'Hz', // ("Hz" or "Avg" - 300~3000Hz Midrange Average Normalization)
		HZ_VALUE: 500 // This will be ignored if NORMALIZATION.TYPE is "Avg"
	},

	// Default Visualization Settings.
	VISUALIZATION: {
		ASPECT_RATIO: '16:9', // ("16:9" or "CrinGraph") — 16:9 = 800×450, CrinGraph = 800×346
		DEFAULT_Y_SCALE: 50, // (30, 40, 50, 60, 80)
		RIG_DESCRIPTION: 'Measured with IEC 60318-4 (711)' // Please don't leave this line empty, pretty please?
		// Add LABEL / BASELINE_LABEL here to move the on-graph labels. LOCATION is
		// the anchor corner (BOTTOM_LEFT, BOTTOM_RIGHT, TOP_LEFT, TOP_RIGHT) and
		// POSITION nudges it from there (the legend sits 45 units in from its corner, 21 up or down).
		// LABEL.MAX_ROWS caps the legend's lines: 10 by default.
		// LABEL.BACKGROUND_OPACITY (0 to 1, 0.8 by default) is how solid the legend's pills are.
		// LABEL.ENLARGE_ON_PHONE: true draws the legend's text larger on a phone; by default it keeps its size.
		// → docs: VISUALIZATION
	},

	// User Interface Settings
	INTERFACE: {
		PREFERRED_DARK_MODE_THEME: 'light', // ("light", "dark", "system")
		PANEL_POSITION: 'left', // ("left" or "right") — which side the menu+panel column sits on in desktop UI. Mobile UI is unaffected.
		ALLOW_REMOVING_PHONE_FROM_SELECTOR: true, // Setting it to false will prevent user from removing phone from selector.
		SWITCH_PHONE_PANEL_ON_BRAND_CLICK: true, // Switch to phone list when brand button is clicked (in mobile UI)
		SHOW_BRAND_SUFFIX_IN_DEVICE_NAME: false, // Show a brand's `suffix` from phone_book.json in device names too, not only in the brand list.
		HIDE_DEV_DONATE_BUTTON: false, // This option determines whether to hide "Donate" button on Misc Panel or not.
		// SHOW_FREQUENCY_TUTORIAL_ON_INITIAL_LOAD: false, // Show the Frequency Tutorial strip to first-time visitors
		TARGET: {
			ALLOW_MULTIPLE_LINE_PER_TYPE: true, // Display targets in multiple lines by 'type'. Adds a collapse button.
			OMIT_TARGET_SUFFIX: true, // Omit the 'Target' suffix to save some space.
			COLLAPSE_TARGET_LIST_ON_INITIAL: { DESKTOP: false, MOBILE: true } // Whether the target list starts collapsed. A single true/false applies to both.
		}
	},

	// File Path Settings
	PATH: {
		PHONE_MEASUREMENT: './data/phones',
		TARGET_MEASUREMENT: './data/target',
		PHONE_BOOK: './data/phone_book.json' // Changing this value is HIGHLY NOT RECOMMENDED, since it WOULD break squig.link integrations.
	},

	// Target list, grouped by type. Supports i18n — see docs → TARGET_MANIFEST.
	TARGET_MANIFEST: [
		{ type: 'Harman', files: ['Harman IE 2019v2', 'Harman IE 2017v2'] },
		{ type: 'Neutral', files: ['KEMAR DF (KB006x)', 'ISO 11904-2 DF', 'IEF Neutral 2023'] },
		{ type: 'Reviewer', files: ['Banbeucmas', 'HBB', 'Precogvision', 'Super 22 Adjusted'] },
		{ type: 'Preference', files: ['AutoEQ', 'Rtings', 'Sonarworks'] },
		{ type: 'Δ', files: ['Universal ∆'] }
	],

	// Per-target Tilt / Bass / Treble / Ear sliders. Those four filters and the
	// Harman 2013/2015/2018 presets are built in; list which targets get the
	// sliders, and optionally the adjustment each starts at.
	// → docs: TARGET_CUSTOMIZER
	TARGET_CUSTOMIZER: {
		CUSTOMIZABLE_TARGETS: ['KEMAR DF (KB006x) Target', 'ISO 11904-2 DF'],
		// FILTER_PRESET replaces the built-in Harman 2013/2015/2018 presets.
		// FILTERS replaces the built-in filter list — it does not extend it, so
		// keep the ones you want. These are the four defaults plus the Harman 2025
		// MoA set. A filter may narrow its slider with min / max / step (default
		// -20 to 20 dB in 0.5 steps; the range has to include 0).
		FILTERS: [
			{ id: 'tilt', name: 'Tilt (dB/oct)', type: 'TILT', freq: 0, q: 0 },
			{ id: 'bass', name: 'Bass (dB)', type: 'LSQ', freq: 105, q: 0.707 },
			{ id: 'treble', name: 'Treble (dB)', type: 'HSQ', freq: 2500, q: 0.42 },
			{ id: 'ear', name: 'Ear (dB)', type: 'PK', freq: 2750, q: 1, min: -6, max: 6, step: 0.1 },
			{
				id: 'harman_moa_2025_bass',
				name: 'Harman MoA 2025 Bass (dB)',
				type: 'LSQ',
				freq: 164,
				q: 0.4,
				description: 'Based on Harman 2025 MoA Research.'
			},
			{
				id: 'harman_moa_2025_treble',
				name: 'Harman MoA 2025 Treble (dB)',
				type: 'HSQ',
				freq: 4304,
				q: 0.41,
				description: 'Based on Harman 2025 MoA Research.'
			},
			{
				id: 'harman_moa_2025_ear',
				name: 'Harman MoA 2025 Ear (dB)',
				type: 'PK',
				freq: 3000,
				q: 2,
				description: 'Based on Harman 2025 MoA Research.'
			}
		],
		INITIAL_TARGET_FILTERS: [
			{ name: 'KEMAR DF (KB006x)', filter: { tilt: -0.8, bass: 6 } },
			{ name: 'ISO 11904-2 DF', filter: { tilt: -0.8, bass: 6 } }
		]
	},

	// Shaded upper/lower preference-range overlay, picked from a row in the target
	// list. Each BOUND_LIST entry is a base target from your target folder, with an
	// optional `name` and `upper` / `lower` bound files in data/ (default
	// 'Bounds U.txt' / 'Bounds D.txt'). An empty list disables the feature.
	// → docs: PREFERENCE_BOUND
	PREFERENCE_BOUND: {
		ENABLE_BOUND_ON_INITIAL_LOAD: false, // Select the first bound on page load
		BOUND_LIST: [
			{ target: 'KEMAR DF (KB006x)' },
			{ target: 'ISO 11904-2 DF', upper: 'Bounds U.txt', lower: 'Bounds D.txt' }
		],
		COLOR_FILL: 'rgba(180,180,180,0.2)',
		COLOR_BORDER: 'rgba(120,120,120,0.5)'
	},

	// Language selector on the Misc panel. ENABLE_I18N must be true for it to
	// appear at all. LANGUAGE_LIST restricts which of the build's locales are
	// offered — omit it to offer all of them. → docs: LANGUAGE
	LANGUAGE: {
		ENABLE_I18N: true,
		ENABLE_SYSTEM_LANG_DETECTION: true,
		LANGUAGE_LIST: [
			['cs', 'Čeština'],
			['en', 'English'],
			['ko', '한국어'],
			['ru', 'Русский'],
			['uk', 'Українська']
		]
	},

	// Topbar title. 'TEXT', 'HTML' and 'IMAGE' types are supported. Do not use heading tags
	// (<h1>–<h6>) in an HTML title: the page already has its own headings.
	// LINK_LIST adds links next to it, and supports i18n — see docs → TOPBAR.
	TOPBAR: {
		TITLE: {
			// ALT: 'modernGraphTool', // Its name as text, for an IMAGE or HTML title
			TYPE: 'HTML',
			CONTENT: '<span>modernGraphTool</span>'
		},
		LINK_LIST: [
			{ TITLE: 'Github', URL: 'https://www.github.com' },
			{ TITLE: 'Docs', URL: 'https://potatosalad775.github.io/modernGraphTool/docs' }
		]
	},

	// URL Settings
	URL: {
		AUTO_UPDATE_URL: true, // Update the URL when phone/target selection changes.
		COMPRESS_URL: true // Compresses URL with Base62 encoding
	},

	// ─────────────────────────────────────────────────────────────────────────
	// Optional features — each falls back to a built-in default while commented
	// out. To switch one on, uncomment it and edit the values; the trailing
	// commas are already in place, so nothing else needs changing.
	// Full option lists live in the docs section named after each one.
	// ─────────────────────────────────────────────────────────────────────────

	// Watermark — text and/or images drawn over the graph; every entry is shown. If an
	// entry's CONTENT is an array, one item is picked at random per page load. → docs: WATERMARK
	WATERMARK: [
		{
			TYPE: 'TEXT',
			CONTENT: '© 2025 modernGraphTool',
			LOCATION: 'BOTTOM_RIGHT',
			POSITION: { UP: '28', DOWN: '0', LEFT: '32', RIGHT: '0' },
			OPACITY: '0.3',
			SIZE: '14px',
			FONT_FAMILY: 'sans-serif',
			FONT_WEIGHT: '600'
		}
	],

	// Curve thickness, color palette and per-target dash patterns and colors.
	// Defaults to the colorblind-safe Okabe-Ito palette, and to a muted shade
	// per target. → docs: TRACE_STYLING
	// TRACE_STYLING: {
	//   PHONE_TRACE_THICKNESS: 2,
	//   TARGET_TRACE_THICKNESS: 1,
	//   CURVE_COLOR_PALETTE: ['#0072B2', '#E69F00', '#009E73', '#CC79A7'],
	//   CURVE_COLOR_PALETTE_RANDOMIZE: true,
	//   TARGET_TRACE_DASH: [{ name: 'KEMAR DF (KB006x)', dash: '10 10' }],
	//   TARGET_TRACE_COLOR: [{ name: 'KEMAR DF (KB006x)', color: '#7a8ea8' }],
	// },

	// Sample sets — variants measured more than once (repeat runs, pad swaps,
	// seating positions). Configured per variant in phone_book.json; this only
	// sets the defaults. → docs: SAMPLES
	// SAMPLES: {
	//   DEFAULT_COUNT: 1,               // Runs per variant when the phone book declares none
	//   DEFAULT_DISPLAY: ['avg'],       // Any of 'avg', 'curves' (per-run), 'fill' (shaded band)
	//   FILL_OPACITY: 0.3,
	//   FILL_RANGE: 'minmax',           // Band covers every run; 'percentile' = 5th to 95th
	//   ALIGN: 'none',                  // 'mid' or a frequency in Hz levels the runs with each other
	// },

	// Search other measurement databases from the device search box. On by
	// default, using the shared GraphAggregator index. → docs: CROSS_SITE_SEARCH
	CROSS_SITE_SEARCH: {
		ENABLED: true,
		INDEX_URLS: [] // Empty = official index + its mirror
	},

	// Top-bar dropdown for switching between measurement databases across sites,
	// using the shared GAA site index. 'auto' shows it only when this deployment
	// is listed in that index (register at graphaggregator.harutohiroki.com) or is
	// hosted on squig.link. → docs: SITE_SELECTOR
	SITE_SELECTOR: {
		ENABLED: true, // 'auto' | true | false
		INDEX_URLS: [] // Empty = official GAA index
	},

	// Device ranks in the phone list. Two independent halves — URL alone links the
	// rank already in phone_book.json to wherever you keep your rankings (a
	// spreadsheet, a blog, a squigRanking page); CONFIG_URL or SOURCE additionally
	// *reads* the ranks from a published CSV, so the sheet is the source of truth
	// and a device with no row falls back to its phone_book score. → docs: RANKING
	// RANKING: {
	//   URL: '/ranking/?type={type}#{slug}',    // {type} {brand} {model} {slug} {fullName}
	//   TYPE: 'earphone',                       // which squigRanking `types` key this deploy is
	//   CONFIG_URL: '/ranking/ranking-config.js', // squigRanking: sheet + grade scale, defined once
	//   DISPLAY: 'auto',                        // 'auto' | 'badge' | 'stars' | 'text'
	//   MATCH: 'strict',                        // 'loose' also matches partial device names
	//   CACHE_TTL: 900,                         // seconds before an edited sheet is re-read
	//   // Only for a plain CSV with no squigRanking page — ignored when CONFIG_URL is set:
	//   SOURCE: { CSV_URL: '', RANK_COLUMN: 'Rank', SCALE: [{ value: 'S', color: '#6c63ff' }] },
	// },
	// Deprecated: read as a fallback for RANKING.URL.
	// RANKING_URL: '',

	// Per-curve download button in the selection list. Exports the curve exactly
	// as displayed — smoothing, normalization, target adjustments and EQ are
	// baked in — as CrinGraph-style "Frequency dB" .txt files (several go out as one
	// .zip). On a sample set it offers every run alongside the average. Off by default.
	// → docs: DOWNLOAD
	// DOWNLOAD: {
	//   ENABLED: true,
	// },

	// Equalizer defaults. AUTOEQ_DEFAULT_BAND_COUNT is how many bands "Run AutoEQ"
	// generates when the filter list is empty (default 8). Users who want a
	// different count still just add or remove bands before running — a non-empty
	// list always wins. EQCAPS_URL points Hardware EQ and the constraint picker at a
	// mirror of the eqcaps EQ database (default: the official /v1/ channel).
	// FILTERS are site filters: named shelves and peaks a visitor adds to the EQ from
	// the menu beside Add; only their gain changes, within min/max. Remove FILTERS to
	// offer none. Entries are shaped like TARGET_CUSTOMIZER.FILTERS. A TILT is a low and
	// a high shelf moved together by one slider. A description takes inline HTML, \n for
	// a new paragraph. A name and a description take { default, i18n } for translations;
	// the graph always shows a name's default.
	// To use one list in both, declare it above `const CONFIG` (const SITE_FILTERS = [...];) and set FILTERS: SITE_FILTERS in each.
	// → docs: EQUALIZER
	EQUALIZER: {
		// AUTOEQ_DEFAULT_BAND_COUNT: 8,
		// EQCAPS_URL: 'https://potatosalad775.github.io/eqcaps/v1/',
		FILTERS: [
			{
				id: 'tilt',
				name: 'Tilt',
				type: 'TILT',
				description: 'Slope across the whole curve, in dB per octave.'
			},
			{
				id: 'bass',
				name: 'Bass',
				type: 'LSQ',
				freq: 105,
				q: 0.707,
				min: -6,
				max: 12,
				description: {
					default: 'Low shelf at <b>105 Hz</b>.\nRaise it for more bass, lower it for less.',
					i18n: { ko: '<b>105 Hz</b> 로우 쉘프.\n올리면 저음이 늘고, 내리면 줄어듭니다.' }
				}
			},
			{ id: 'ear', name: 'Ear gain', type: 'PK', freq: 2750, q: 1, min: -6, max: 6, step: 0.1 },
			{ id: 'treble', name: 'Treble', type: 'HSQ', freq: 2500, q: 0.42, min: -6, max: 6 }
		]
	},

	// "Link with uniPEQ" in the Equalizer panel: edit the EQ live with the uniPEQ
	// app, which writes it to the device connected there. On by default, through
	// uniPEQ's own server. → docs: UNIPEQ_LINK
	// UNIPEQ_LINK: {
	//   ENABLE: true,
	//   SERVER: 'https://link.unipeq.com',
	// },

	// Only active on *.squig.link domains: analytics, sponsor banner, shop links.
	// → docs: SQUIGLINK
	// SQUIGLINK: {
	//   ENABLED: true,
	//   ANALYTICS_SITE: '',              // your site's name in squig.link's statistics
	//   ANALYTICS_MEASUREMENT_IDS: [],   // optional, your own: ['G-XXXXXXX'] or ['GTM-XXXXXXX']
	//   ENABLE_ANALYTICS: true,
	//   ANALYTICS_CONSENT: 'granted',    // 'denied': no analytics cookie until a visitor opts in
	//   ENABLE_SPONSOR: true,
	// },

	// CDN deployment only — for the thin cdn-index.html. Leave commented out
	// when deploying the full dist/ folder. → docs: CDN_MODE
	// CDN_MODE: {
	//   MAJOR_VERSION: 2,        // Auto-updates within this major version
	//   // BASE: 'https://cdn.jsdelivr.net/gh/potatosalad775/modernGraphTool@cdn',
	//   // BASE_PATH: '/cdn',    // Only when served from a subdirectory
	//   // VERSION: '2.3.4',     // One exact release, no auto-update → docs: Pinning a release
	// },

	// Deprecated, still read so existing files keep working. Migrate to SAMPLES.
	// MULTI_SAMPLE.DEFAULT_DISPLAY: 'average' -> ['avg'], 'all' -> ['avg','curves']
	// HPTF.FILL_OPACITY -> SAMPLES.FILL_OPACITY
	// MULTI_SAMPLE: { DEFAULT_DISPLAY: 'average' },
	// HPTF: { DEFAULT_DISPLAY: 'fill+curves', FILL_OPACITY: 0.3 },

	// ─────────────────────────────────────────────────────────────────────────

	// Information about your database, shown on the Misc panel.
	// 'TEXT', 'HTML' and 'IMAGE' types are supported, and it accepts i18n.
	// Kept last on purpose: it closes the object, so every stub above can be
	// uncommented as-is without leaving a trailing comma dangling.
	DESCRIPTION: [
		{
			TYPE: 'HTML',
			CONTENT: '<p>Every measurements are done by using IEC 60318-4 (711) Ear Simulator.</p>'
		}
	]
};

window.GRAPHTOOL_CONFIG = CONFIG;
