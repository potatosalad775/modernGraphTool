// ── Core FR data ──────────────────────────────────────────────────────────────

/** Frequency response data point [frequency_hz, amplitude_db] */
export type FRDataPoint = [number, number];

/** A main channel of a curve item. */
export type Channel = 'L' | 'R' | 'AVG';

/** Every main channel in canonical order: left, right, average. */
export const CHANNELS = ['L', 'R', 'AVG'] as const satisfies readonly Channel[];

export interface ChannelData {
	data: FRDataPoint[];
	metadata: {
		minFreq: number;
		maxFreq: number;
		/** Smoothing already applied (`'1/6'`, `'Var'`, …); absent on raw data. Set by `FRSmoother`. */
		smoothing?: string;
	};
}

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
	sampleFillRange?: SampleFillRange;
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

/** Where a sample set's runs lie at each frequency, over the range `SampleFillRange` names. */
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
 *  - `fill`   — draw the envelope as a filled band
 */
export type SampleDisplayMode = 'avg' | 'curves' | 'fill';

/**
 * How much of a set the deviation fill covers at each frequency: every run
 * (`minmax`), or the 5th to 95th percentile (`percentile`).
 */
export type SampleFillRange = 'minmax' | 'percentile';

/**
 * Where a set's runs are brought to one level as they load: nowhere (`none`), their
 * 300 Hz to 3 kHz average (`mid`), or one frequency in Hz.
 */
export type SampleAlign = 'none' | 'mid' | number;

/** Display key for one run's curve, e.g. "sample0_AVG", "sample1_L".
 *  Zero-based to match the keys already present in legacy `?state=` URLs. */
export type SampleDisplayKey = `sample${number}_${Channel}`;

export interface FRColors {
	L?: string;
	R?: string;
	AVG: string;
}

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
	/** The device name to show where it is not `identifier` (see `PhoneMetadata.dispName`). */
	dispName?: string;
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
	/** Whether the envelope fill is drawn. */
	showFill?: boolean;
	/** Envelope across the set, per channel. Present when the set can be filled. */
	envelope?: Record<Channel, SampleEnvelope>;
	/** Curator caption describing what the set's deviation represents. */
	sampleDescription?: string;
	/** Cached raw (unsmoothed, unnormalized) data for re-smoothing without re-fetching. */
	_rawData?: RawFRCache;
}

export interface FRInputMetadata {
	dispName?: string;
	dispSuffix?: string;
	dispChannel?: Channel[];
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
	/** How much of the set the fill covers. */
	sampleFillRange?: SampleFillRange;
	/** Where the runs are brought to one level. */
	sampleAlign?: SampleAlign;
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
	/** How much of the set the fill covers. Defaults resolve through the config chain. */
	fillRange?: SampleFillRange;
	/** Where the runs are brought to one level. Defaults resolve through the config chain. */
	align?: SampleAlign;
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
	 * A bare number is shorthand for `{ count: n }`. Only `count`, `display`,
	 * `fillRange` and `align` are honored (`_resolveSampleDefaults`) — `files`, `labels` and `description`
	 * describe one specific set and are ignored at brand level.
	 */
	defaultSamples?: number | Pick<RawSampleSet, 'count' | 'display' | 'fillRange' | 'align'>;
	phones: Unchecked<string | RawPhoneData>[];
}

/** Phone metadata from phone_book.json */
export interface PhoneMetadata {
	brand: string;
	name: string;
	/** Brand, brand suffix and name. What share links, bookmarks and loading go by. */
	identifier: string;
	/**
	 * The device name without the brand's `suffix`. Set only when the brand has one and
	 * `INTERFACE.SHOW_BRAND_SUFFIX_IN_DEVICE_NAME` is off; read it through `deviceName`.
	 */
	dispName?: string;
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
}

export interface TargetMetadata {
	identifier: string;
	files: { files: string }[];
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

/** Description configuration item */
export interface DescriptionConfig {
	TYPE: 'TEXT' | 'HTML' | 'IMAGE';
	CONTENT: string;
}

/** How the baseline curve is subtracted from the others. */
export type BaselineMode = 'off' | 'withoutAdjustment' | 'withAdjustment';
