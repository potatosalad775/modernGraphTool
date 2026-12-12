/**
 * Type definitions for modernGraphTool data structures.
 * Converted from JSDoc typedefs (data-types.js).
 */

// ── Core FR data ──────────────────────────────────────────────────────────────

/** Frequency response data point [frequency_hz, amplitude_db] */
export type FRDataPoint = [number, number];

/** A main channel of a curve item. */
export type Channel = 'L' | 'R' | 'AVG';

/** Every main channel in canonical order: left, right, average. */
export const CHANNELS = ['L', 'R', 'AVG'] as const satisfies readonly Channel[];

/** Channel data containing frequency response measurements */
export interface ChannelData {
	data: FRDataPoint[];
	metadata: {
		weights?: number[];
		minFreq: number;
		maxFreq: number;
		/** Smoothing already applied (`'1/6'`, `'Var'`, …); absent on raw data. Set by `FRSmoother`. */
		smoothing?: string;
	};
}

/** Raw frequency response data structure from parser */
export interface ParsedFRData {
	L?: ChannelData;
	R?: ChannelData;
	AVG?: ChannelData;
}

/** Cached raw FR data (parsed + interpolated, NOT smoothed or normalized).
 *  Used by reSmoothAll() to avoid re-fetching from the network. */
export interface RawFRCache {
	channels: ParsedFRData;
	samples?: SampleData[];
	sampleLabels?: string[];
	sampleDisplay?: SampleDisplayMode[];
	sampleDescription?: string;
}

// ── Sample sets ───────────────────────────────────────────────────────────────

/**
 * One measurement run inside a sample set. `label` is optional curator metadata;
 * `AVG` is derived from L and R by the processing pipeline, not fetched.
 */
export interface SampleData {
	label?: string;
	L?: ChannelData;
	R?: ChannelData;
	AVG?: ChannelData;
}

/** Min/max envelope computed across every run in a sample set */
export interface SampleEnvelope {
	upper: FRDataPoint[];
	lower: FRDataPoint[];
}

/**
 * How a sample set is drawn. A set, not an enum — `['avg','fill']` is an
 * averaged line with a variance band around it.
 *
 *  - `avg`    — draw the averaged main channels
 *  - `curves` — expose per-run curves (seeds `dispSamples`)
 *  - `fill`   — draw the min/max envelope as a filled band
 */
export type SampleDisplayMode = 'avg' | 'curves' | 'fill';

/** Display key for one run's curve, e.g. "sample0_AVG", "sample1_L".
 *  Zero-based to match the keys already present in legacy `?state=` URLs. */
export type SampleDisplayKey = `sample${number}_${Channel}`;

/** Color scheme for frequency response traces */
export interface FRColors {
	L?: string;
	R?: string;
	AVG: string;
}

/** FR data type discriminant */
export type FRDataType =
	'phone' | 'target' | 'eq' | 'inserted-phone' | 'inserted-target' | 'inserted-eq';

/** A target curve, whether from the target manifest or uploaded by the user. */
export function isTargetType(item: { type: FRDataType }): boolean {
	return item.type === 'target' || item.type === 'inserted-target';
}

/** Complete frequency response data object stored in DataProvider */
export interface FRDataObject {
	uuid: string;
	type: FRDataType;
	identifier: string;
	channels: ParsedFRData;
	dispChannel: Channel[];
	dispSuffix?: string | null;
	/** Short summary of TargetCustomizer adjustments, e.g. "Tilt −0.8 dB/oct · Bass +6.0 dB". */
	adjustmentLabel?: string | null;
	/**
	 * A target's channels before the user's target adjustments; what the _without adjustment_
	 * baseline mode subtracts. Present exactly on targets (`isTargetType`), absent on everything else.
	 */
	unadjustedChannels?: ParsedFRData;
	colors: FRColors;
	dash: string;
	meta?: PhoneMetadata | TargetMetadata;
	hidden?: boolean;
	yOffset?: number;
	/** Sample set. If present, `channels` holds the computed averages across runs. */
	samples?: SampleData[];
	/** Which individual sample curves to display (independent of dispChannel). */
	dispSamples?: SampleDisplayKey[];
	/** Whether the averaged main channels are drawn. Absent means "yes" (plain curve). */
	showAvg?: boolean;
	/** Whether the min/max envelope fill is drawn. */
	showFill?: boolean;
	/** Min/max envelope across the set, per channel. Present when the set can be filled. */
	envelope?: Record<Channel, SampleEnvelope>;
	/** Curator caption describing what the set's deviation represents. */
	sampleDescription?: string;
	/** Cached raw (unsmoothed, unnormalized) data for re-smoothing without re-fetching. */
	_rawData?: RawFRCache;
}

/** Input metadata for adding FR data */
export interface FRInputMetadata {
	dispSuffix?: string;
	dispChannel?: Channel[];
}

/** Event data for FR-related events */
export interface FREventData {
	uuid: string;
	identifier: string;
	type?: FRDataType;
}

// ── Metadata ──────────────────────────────────────────────────────────────────

/** File reference for phone measurements (L/R channel filenames) */
export interface PhoneFileReference {
	L: string;
	R: string;
	/** Fallback L/R files to try if the primary pair 404s.
	 *  Used by sample-1 of multi-sample variants to fall back to unnumbered
	 *  "Foo L.txt"/"Foo R.txt" when "Foo L1.txt"/"Foo R1.txt" don't exist. */
	fallback?: { L: string; R: string };
}

/** File variant for phones with multiple measurement variants */
export interface PhoneFileVariant {
	/** What addresses the variant: share links, the loader and the picker key on it. Unique per
	 *  phone, so a repeated suffix carries a counter here ("Foam 2"). */
	suffix: string;
	/** The suffix as authored, present when `suffix` carries a counter the UI does not show: the
	 *  variant's note (`description ?? sampleDescription`) tells it apart instead. */
	label?: string;
	fullName: string;
	/** Main L/R pair. Absent on variants that are a sample set with no `file` of
	 *  their own — the averaged runs are the main curve there. */
	files?: PhoneFileReference;
	fileName: string;
	/** Per-run file references. Present only when this variant is a sample set. */
	sampleFiles?: PhoneFileReference[];
	/** Human-readable label per run, same length as sampleFiles. */
	sampleLabels?: string[];
	/** How the set is drawn. Seeds the runtime toggles; the user can change them. */
	sampleDisplay?: SampleDisplayMode[];
	/** Curator caption shown with the set (e.g. "(Positional Variance)"). */
	sampleDescription?: string;
	/** Plain-text note about the variant itself, shown in the variant picker. */
	description?: string;
}

/**
 * A sample set declared inside `variants[]`. A bare number is shorthand for
 * `{ count: n }` and is normalized at the parser's entry point.
 */
export interface RawSampleSet {
	/** Numbered-file convention: `{file} L1.txt`…`L{count}.txt`. */
	count?: number;
	/** Explicit base filenames, one per run (L/R derived by appending " L.txt"/" R.txt"). */
	files?: string[];
	/** Human-readable labels per run. Defaults to `files`, else "Sample {n}". */
	labels?: string[];
	/** Which of avg / curves / fill to draw. Defaults resolve through the config chain. */
	display?: SampleDisplayMode[];
	/** Curator caption shown under the device name (e.g. "(Positional Variance)"). */
	description?: string;
}

/** One entry of the `variants[]` form — the explicit, per-variant schema. */
export interface RawVariant {
	/** Variant suffix shown in the device selector dropdown. */
	suffix?: string;
	/** Base filename for the main L/R pair. Optional when `samples.files` is given. */
	file?: string;
	/** Sample set for this variant. A number is shorthand for `{ count: n }`. */
	samples?: number | RawSampleSet;
	/**
	 * Plain-text note about the variant, shown under its suffix in the variant
	 * picker. Distinct from `samples.description`, the short set caption that also
	 * lands on the graph label — the picker falls back to that one when this is absent.
	 */
	description?: string;
}

/** Single HpTF measurement set declared in phone_book.json (legacy schema) */
export interface RawHpTFEntry {
	/** Variant suffix shown in the device selector dropdown (e.g. "Leather Pad"). */
	suffix?: string;
	/** Base filenames for each HpTF sample (L/R derived by appending " L.txt"/" R.txt"). */
	files: string[];
	/** Human-readable labels per sample, same length as files. Defaults to files. */
	labels?: string[];
	/** When true, only the deviation fill envelope is shown — no individual curve toggles. Default: true. */
	fillOnly?: boolean;
	/** Curator caption shown under the device name (e.g. "(Positional Variance)"). */
	description?: string;
}

/**
 * An operator-authored link shown on an expanded device row, alongside the
 * built-in Review / Shop links. Free-form so a database can list several shops,
 * a manufacturer page, a measurement note — whatever it has.
 */
export interface PhoneLink {
	/** Link text. Plain text — markup is stripped before it is rendered. */
	label: string;
	/** Destination. Only http / https / mailto / tel and relative URLs survive parsing. */
	url: string;
}

/**
 * An element of a list in `phone_book.json` before the parser has checked it. The file is
 * hand-edited, so an element can be any JSON value, and the parser skips what it can't read.
 */
export type Unchecked<T> = T | string | number | boolean | null | unknown[];

/** Raw phone data from phone_book.json before processing */
export interface RawPhoneData {
	name: string | string[];
	file?: string | string[];
	suffix?: string | string[];
	prefix?: string | string[];
	reviewScore?: number;
	reviewLink?: string;
	shopLink?: string;
	price?: string;
	/**
	 * Free-form note shown under the device name. A small inline HTML subset is
	 * allowed (`<a>`, `<b>`, `<em>`, `<br>`, …) and everything else is stripped —
	 * see [html-sanitizer.ts](../utils/html-sanitizer.ts).
	 */
	description?: string;
	/** Extra links shown on the expanded row. Invalid entries are dropped at parse time. */
	links?: PhoneLink[];
	/**
	 * Explicit per-variant declarations. These **compose** with the CrinGraph-dialect
	 * `file` / `suffix` / `prefix` / `samples` / `hptfs` keys rather than replacing
	 * them: an entry naming an already-declared file upgrades that variant in place,
	 * anything else is appended. Once the entries name every declared file, the
	 * list follows their order instead. Lets one phone stay readable by CrinGraph —
	 * which only knows `file` — while carrying sample sets here.
	 */
	variants?: Unchecked<RawVariant>[];
	/** Legacy: number of measurement samples (e.g. 3 for L1/L2/L3/R1/R2/R3 files) */
	samples?: number;
	/**
	 * Legacy: HpTF measurement sets. Each entry becomes its own variant in the selector.
	 * @deprecated Read only by the legacy path in metadata-parser. Superseded by `variants[]`.
	 */
	hptfs?: Unchecked<RawHpTFEntry>[];
}

/** Raw brand data from phone_book.json before processing */
export interface RawBrandData {
	name: string;
	suffix?: string;
	/**
	 * Per-brand defaults for variants that declare no sample set of their own.
	 *
	 * A bare number is shorthand for `{ count: n }`. Only `count` and `display`
	 * are honored (`_resolveSampleDefaults`) — `files`, `labels` and `description`
	 * describe one specific set and are ignored at brand level.
	 */
	defaultSamples?: number | Pick<RawSampleSet, 'count' | 'display'>;
	phones: Unchecked<string | RawPhoneData>[];
}

/** Phone metadata from phone_book.json */
export interface PhoneMetadata {
	brand: string;
	name: string;
	identifier: string;
	files: PhoneFileVariant[];
	reviewScore?: number | string;
	reviewLink?: string;
	shopLink?: string;
	price?: string;
	/** Raw, unsanitized note as authored. Sanitized at render time, not here. */
	description?: string;
	/** Validated operator links — label non-empty, URL scheme already checked. */
	links?: PhoneLink[];
	dispSuffix?: string;
	extensionData?: unknown;
}

/** Target metadata structure */
export interface TargetMetadata {
	identifier: string;
	files: { files: string }[];
	extensionData?: unknown;
}

/** Brand metadata from phone_book.json */
export interface BrandMetadata {
	brand: string;
	phones: PhoneMetadata[];
}

/** Target manifest entry from config */
export interface TargetManifestEntry {
	type: string;
	files: string[];
}

// ── Validation & Processing ───────────────────────────────────────────────────

/** Validation result for data parsing */
export interface ValidationResult {
	isValid: boolean;
	errors: string[];
	warnings: string[];
}

/** Configuration for FR data processing */
export interface FRProcessingConfig {
	enableSmoothing: boolean;
	smoothingFactor: number;
	enableNormalization: boolean;
	normalizationFreq: number;
}

// ── App Config ────────────────────────────────────────────────────────────────

/** Internationalized configuration value with language variants */
export interface I18nConfigValue {
	default: unknown;
	i18n: Record<string, unknown>;
}

/** Label position fine-tuning */
export interface LabelPositionConfig {
	LEFT: string;
	RIGHT: string;
	UP: string;
	DOWN: string;
}

/** Label configuration for phone/target/baseline labels */
export interface LabelConfig {
	LOCATION: 'BOTTOM_LEFT' | 'BOTTOM_RIGHT' | 'TOP_LEFT' | 'TOP_RIGHT';
	POSITION: LabelPositionConfig;
	TEXT_SIZE: string;
	TEXT_WEIGHT: string;
}

/** The legend's label config: the shared one, plus how many lines it lists. */
export interface LegendLabelConfig extends LabelConfig {
	/** Lines the legend lists, every line of every pill counted, before it ends on `+N more`; the first pill always stays. */
	MAX_ROWS: number;
	/** How opaque a pill's background is, from 0 (clear) to 1 (solid). */
	BACKGROUND_OPACITY: number;
	/** Draw the pills' text larger on a graph under 600px wide, at least 9px on screen. Off by default: a phone's legend then has a desktop's proportions. */
	ENLARGE_ON_PHONE: boolean;
}

/** Normalization configuration */
export interface NormalizationConfig {
	TYPE: 'Hz' | 'Avg';
	HZ_VALUE: number;
}

/** Visualization configuration */
export interface VisualizationConfig {
	DEFAULT_Y_SCALE: 30 | 40 | 50 | 60 | 80;
	LABEL: LegendLabelConfig;
	BASELINE_LABEL: LabelConfig;
	RIG_DESCRIPTION: string;
}

/** Target interface configuration */
export interface TargetInterfaceConfig {
	ALLOW_MULTIPLE_LINE_PER_TYPE: boolean;
	OMIT_TARGET_SUFFIX: boolean;
	/** One value for every device, or one per layout (mobile = the `< 1000px` UI). */
	COLLAPSE_TARGET_LIST_ON_INITIAL: boolean | { DESKTOP?: boolean; MOBILE?: boolean };
}

/** Interface configuration */
export interface InterfaceConfig {
	PREFERRED_DARK_MODE_THEME: 'light' | 'dark' | 'system';
	ALLOW_REMOVING_PHONE_FROM_SELECTOR: boolean;
	SWITCH_PHONE_PANEL_ON_BRAND_CLICK: boolean;
	TARGET: TargetInterfaceConfig;
	HIDE_DEV_DONATE_BUTTON: boolean;
}

/** URL configuration */
export interface URLConfig {
	AUTO_UPDATE_URL: boolean;
	COMPRESS_URL: boolean;
}

/** Language configuration */
export interface LanguageConfig {
	LANGUAGE_LIST: [string, string][];
	ENABLE_I18N: boolean;
	ENABLE_SYSTEM_LANG_DETECTION: boolean;
}

/** Path configuration */
export interface PathConfig {
	PHONE_MEASUREMENT: string;
	TARGET_MEASUREMENT: string;
	PHONE_BOOK: string;
}

/** Watermark configuration item */
export interface WatermarkConfig {
	TYPE: 'TEXT' | 'IMAGE';
	CONTENT: string | string[];
	LOCATION: 'BOTTOM_LEFT' | 'BOTTOM_RIGHT' | 'TOP_LEFT' | 'TOP_RIGHT';
	SIZE: string;
	FONT_FAMILY?: string;
	FONT_WEIGHT?: string;
	COLOR?: string;
	OPACITY: string;
	POSITION?: LabelPositionConfig;
}

/** Topbar title configuration */
export interface TopbarTitleConfig {
	TYPE: 'TEXT' | 'IMAGE' | 'HTML';
	CONTENT: string;
	/** The site's name as text, for an IMAGE or HTML title. May be i18n-wrapped. */
	ALT?: string | I18nConfigValue;
}

/** Topbar link configuration */
export interface TopbarLinkConfig {
	TITLE: string;
	URL: string;
}

/** Topbar configuration */
export interface TopbarConfig {
	TITLE: TopbarTitleConfig;
	LINK_LIST: TopbarLinkConfig[] | I18nConfigValue;
}

/** Description configuration item */
export interface DescriptionConfig {
	TYPE: 'TEXT' | 'HTML' | 'IMAGE';
	CONTENT: string;
}

/** Sample-set configuration */
export interface SamplesConfig {
	/** Site-wide default run count when a variant declares no sample set. */
	DEFAULT_COUNT?: number;
	/** Site-wide default display set when a sample set declares none. */
	DEFAULT_DISPLAY?: SampleDisplayMode[];
	/** Opacity of the deviation fill area (0-1) */
	FILL_OPACITY?: number;
}

/** The `MULTI_SAMPLE` section, which `SAMPLES` superseded. */
export interface MultiSampleConfig {
	/** Default display mode: 'average' shows only averaged trace, 'all' shows all samples */
	DEFAULT_DISPLAY: 'average' | 'all';
}

/** The `HPTF` section, which `SAMPLES` superseded. */
export interface HpTFConfig {
	/** Default display mode for HpTF items */
	DEFAULT_DISPLAY: 'fill' | 'fill+curves' | 'curves' | 'none';
	/** Opacity of the deviation fill area (0-1) */
	FILL_OPACITY: number;
}

/** Per-curve download button configuration */
export interface DownloadConfig {
	ENABLED: boolean;
}

/** Trace styling configuration */
export interface TraceStylingConfig {
	PHONE_TRACE_THICKNESS: number;
	TARGET_TRACE_THICKNESS: number;
	TARGET_TRACE_DASH: { name: string; dash: string }[];
	/** A target's starting color, by name: `#hex`, `oklch(L C H)`, `rgb()`, `hsl()` or a color name. */
	TARGET_TRACE_COLOR?: { name: string; color: string }[];
}

/**
 * One step of a rank scale, best first.
 *
 * Mirrors squigRanking's `RankScaleEntry`, which is the schema an operator
 * already authors when they run a ranking page — a deploy pointing at one via
 * `RANKING.CONFIG_URL` never writes this out by hand.
 */
export interface RankScaleEntry {
	/** Cell value as written in the sheet, e.g. `'S'`, `'4.5'`, `'8'`. An operator may write a bare number. */
	value: string | number;
	/** Numeric worth of this step. Only used to render a star row. */
	score?: number;
	/** Badge background. Any CSS color; a hex value also gets a contrast-checked text color. */
	color?: string;
	/** Badge text color. Defaults to whichever of black/white contrasts better with `color`. */
	textColor?: string;
	/** Badge text. Defaults to `value`. */
	label?: string | { default?: string; i18n?: Record<string, string> };
}

/**
 * A ranking sheet declared inline, for deploys with no squigRanking page.
 *
 * Everything here is optional apart from the URL: the column names default to
 * the ones squigRanking's own templates ship with, and a sheet with no `SCALE`
 * still renders — as stars when the cells are numeric, as plain text otherwise.
 */
export interface RankingSourceConfig {
	/** Published CSV URL. A Google Sheet "publish to web" CSV link, or any CSV endpoint. */
	CSV_URL: string;
	/** Header carrying the rank. Default `'Rank'`. */
	RANK_COLUMN?: string;
	/** Header carrying the brand. Default `'Brand'`. */
	BRAND_COLUMN?: string;
	/** Header carrying the model. Default `'Model'`. */
	MODEL_COLUMN?: string;
	/** Ordered rank steps, best first. Supplies badge colors and labels. */
	SCALE?: RankScaleEntry[];
	/** Keep only rows whose `FIELD` cell equals one of `VALUES` (case-insensitive). */
	ROW_FILTER?: { FIELD: string; VALUES: string[] };
}

/**
 * Ranking display in the device list, and the link out to a ranking page.
 *
 * Two independent halves, and the smaller one is the common case: `URL` alone
 * turns the score already in `phone_book.json` into a link to wherever the
 * operator keeps their rankings — a spreadsheet, a blog, anything. Reading the
 * ranks *from* a published sheet is the opt-in half, and needs either
 * `CONFIG_URL` (squigRanking) or `SOURCE` (any CSV).
 */
export interface RankingConfig {
	/**
	 * Link template for the rank indicator. Placeholders: `{type}`, `{brand}`,
	 * `{model}`, `{slug}`, `{fullName}`. A template with no placeholder is used
	 * verbatim. Empty or unset leaves the rank display-only.
	 */
	URL?: string;
	/**
	 * Which squigRanking `types` entry this deploy measures — `'earphone'`,
	 * `'headphone'`, whatever the ranking config declares. Selects the sheet when
	 * the ranking config has several, and fills `{type}` in `URL`.
	 */
	TYPE?: string;
	/**
	 * URL of a squigRanking `ranking-config.js`. Loaded as a plain script, exactly
	 * as the ranking page loads it, and read for the sheet URL, the rank column
	 * and its scale — so grades are defined once, on the ranking page.
	 */
	CONFIG_URL?: string;
	/** A ranking sheet declared inline instead. Ignored when `CONFIG_URL` resolves. */
	SOURCE?: RankingSourceConfig;
	/**
	 * How a rank renders. `'auto'` picks a badge when the scale describes the
	 * value, stars for a bare 0-5 number, and plain text otherwise.
	 */
	DISPLAY?: 'auto' | 'badge' | 'stars' | 'text';
	/**
	 * Row matching strictness. `'strict'` (default) accepts only an exact brand
	 * and model match, before and after punctuation is stripped. `'loose'` adds
	 * substring passes, which match more devices and mismatch more of them.
	 */
	MATCH?: 'strict' | 'loose';
	/** Seconds a fetched sheet is reused before it is refetched. Default 900. */
	CACHE_TTL?: number;
}

/** Main application configuration (window.GRAPHTOOL_CONFIG) */
export interface AppConfig {
	SQUIGLINK?: import('./squiglink-types').SquiglinkConfig;
	INITIAL_PHONES: string[];
	INITIAL_TARGETS: string[];
	INITIAL_PANEL: 'phone' | 'graph' | 'misc';
	NORMALIZATION: NormalizationConfig;
	VISUALIZATION: VisualizationConfig;
	INTERFACE: InterfaceConfig;
	URL: URLConfig;
	RANKING?: RankingConfig;
	/** @deprecated Read as a fallback for `RANKING.URL`. */
	RANKING_URL?: string;
	LANGUAGE: LanguageConfig;
	PATH: PathConfig;
	WATERMARK: WatermarkConfig[];
	TARGET_MANIFEST: TargetManifestEntry[] | I18nConfigValue;
	TRACE_STYLING: TraceStylingConfig;
	SAMPLES?: SamplesConfig;
	DOWNLOAD?: DownloadConfig;
	/** @deprecated Read as a fallback for `SAMPLES.DEFAULT_DISPLAY`. */
	MULTI_SAMPLE?: MultiSampleConfig;
	/** @deprecated Read as a fallback for `SAMPLES.DEFAULT_DISPLAY` / `SAMPLES.FILL_OPACITY`. */
	HPTF?: HpTFConfig;
	TOPBAR: TopbarConfig;
	DESCRIPTION: DescriptionConfig[] | I18nConfigValue;
}

/** How the baseline curve is subtracted from the others. */
export type BaselineMode = 'off' | 'withoutAdjustment' | 'withAdjustment';
