/**
 * phoneBookConverter — parse and serialize phone_book.json for the GUI editor.
 *
 * Matches the actual parser in src/lib/utils/metadata-parser.ts:
 *  - brand key is `name` (not `brand`)
 *  - phone-level `description` (not `notes`)
 *  - sample sets are declared per variant inside `variants[]`
 *
 * Import is permissive: it accepts `brand` as the brand key (legacy docs), and
 * the two pre-unification sample forms — phone-level `samples: N` and `hptfs[]`.
 * Export is canonical: always writes `name`, and a sample-set phone as
 * `variants[]` plus a phone-level `file` / `suffix` naming its first variant and
 * its plain measurements (`fileMirror`), because CrinGraph and squig.link's search
 * read only `file`.
 */

import { parseAlign, type SampleAlign } from './sampleAlign';

// ── Types ───────────────────────────────────────────────────────────────────

export type PhoneKind = 'simple' | 'detailed' | 'variations' | 'prefix' | 'sampleSet';

/** One entry of a phone's `links[]` — an operator-labelled extra link.
 *  A type alias rather than an interface so it satisfies `RowsEditor`'s
 *  `Record<string, string>` constraint (interfaces get no implicit index signature). */
export type PhoneLinkEntry = {
	label: string;
	url: string;
};

export interface SharedPhoneMeta {
	reviewScore?: string;
	reviewLink?: string;
	shopLink?: string;
	price?: string;
	description?: string;
	links?: PhoneLinkEntry[];
}

export interface BrandState {
	id: string;
	name: string;
	suffix?: string;
	phones: PhoneState[];
	/** Keys with no field in the editor (`defaultSamples` among them), preserved round-trip. */
	passthrough?: Record<string, unknown>;
}

/** How a sample set is drawn. A set, not an enum — the three compose. */
export type SampleDisplayMode = 'avg' | 'curves' | 'fill';

/** `SampleFillRange` in modernGraphTool's data-types.ts. */
export type SampleFillRange = 'minmax' | 'percentile';

/**
 * One entry of `variants[]`. A variant is either a plain L/R pair (`file` alone),
 * a numbered sample set (`file` + `count`), or an explicitly-named one (`rows`).
 */
export interface VariantEntry {
	/** Variant suffix shown in the device selector dropdown (e.g. "Leather Pad"). */
	suffix?: string;
	/** Base filename for the main L/R pair, and for the numbered run layout. */
	file: string;
	/** Numbered layout: `{file} L1.txt`…`L{count}.txt`. 0 means no count of its own. */
	count: number;
	/** Imported `samples.count: 0`, which turns a brand's or the site's default count off. */
	zeroCount?: boolean;
	/** Explicit layout: one row per run. Takes precedence over `count` when non-empty. */
	rows: Array<{ file: string; label: string }>;
	/** Run labels for the numbered (`count`) layout, where there are no rows. */
	labels: string[];
	/** Imported `labels` without a count: they name the runs of a brand's or the site's default. */
	countlessLabels?: boolean;
	/** Absent means the brand's or the site's default; `[]` draws no layer. */
	display?: SampleDisplayMode[];
	/** Absent means the brand's or the site's default. */
	fillRange?: SampleFillRange;
	/** Absent means the brand's or the site's default. */
	align?: SampleAlign;
	/** Short set caption (`samples.description`) — also lands on the graph label. */
	sampleDescription?: string;
	/** Plain-text note about the variant itself (`variants[].description`). */
	description?: string;
}

export interface PhoneState extends SharedPhoneMeta {
	id: string;
	kind: PhoneKind;
	simple?: { value: string };
	detailed?: { name: string; file: string; suffix?: string };
	variations?: { name: string; rows: Array<{ file: string; suffix: string }> };
	prefix?: { name: string; prefix: string; files: string[] };
	sampleSet?: {
		/** Device display name (shared across every variant). */
		name: string;
		/** One or more variants, each optionally carrying its own sample set. */
		variants: VariantEntry[];
	};
	/** Unknown keys from the raw JSON, preserved round-trip. */
	passthrough?: Record<string, unknown>;
}

export type PhoneBookState = BrandState[];

export interface ParseResult {
	state: PhoneBookState;
	warnings: string[];
}

// ── ID generation ───────────────────────────────────────────────────────────

let idCounter = 0;
export function makeId(prefix = 'id'): string {
	idCounter += 1;
	return `${prefix}_${Date.now().toString(36)}_${idCounter.toString(36)}`;
}

// ── Defaults ────────────────────────────────────────────────────────────────

export function createEmptyPhone(kind: PhoneKind = 'detailed'): PhoneState {
	const base: PhoneState = { id: makeId('phone'), kind };
	switch (kind) {
		case 'simple':
			base.simple = { value: '' };
			break;
		case 'detailed':
			base.detailed = { name: '', file: '' };
			break;
		case 'variations':
			base.variations = {
				name: '',
				rows: [
					{ file: '', suffix: '' },
					{ file: '', suffix: '' }
				]
			};
			break;
		case 'prefix':
			base.prefix = { name: '', prefix: '', files: ['', ''] };
			break;
		case 'sampleSet':
			base.sampleSet = {
				name: '',
				variants: [{ suffix: '', file: '', count: 3, rows: [], labels: [] }]
			};
			break;
	}
	return base;
}

export function createEmptyBrand(): BrandState {
	return {
		id: makeId('brand'),
		name: '',
		phones: [createEmptyPhone('detailed')]
	};
}

export function createDefaultPhoneBook(): PhoneBookState {
	return [createEmptyBrand()];
}

// ── Kind-preserving type switch ─────────────────────────────────────────────

/** Switch a phone to a new kind while preserving shared metadata. */
export function switchPhoneKind(phone: PhoneState, newKind: PhoneKind): PhoneState {
	const fresh = createEmptyPhone(newKind);
	fresh.id = phone.id;
	fresh.reviewScore = phone.reviewScore;
	fresh.reviewLink = phone.reviewLink;
	fresh.shopLink = phone.shopLink;
	fresh.price = phone.price;
	fresh.description = phone.description;
	fresh.links = phone.links;
	fresh.passthrough = phone.passthrough;

	// Best-effort field migration: carry over the base name where sensible
	const oldName = extractName(phone);
	if (oldName) {
		switch (newKind) {
			case 'detailed':
				fresh.detailed!.name = oldName;
				break;
			case 'variations':
				fresh.variations!.name = oldName;
				break;
			case 'prefix':
				fresh.prefix!.name = oldName;
				break;
			case 'sampleSet':
				fresh.sampleSet!.name = oldName;
				break;
			case 'simple':
				fresh.simple!.value = oldName;
				break;
		}
	}
	return fresh;
}

export function extractName(phone: PhoneState): string {
	switch (phone.kind) {
		case 'simple':
			return phone.simple?.value ?? '';
		case 'detailed':
			return phone.detailed?.name ?? '';
		case 'variations':
			return phone.variations?.name ?? '';
		case 'prefix':
			return phone.prefix?.name ?? '';
		case 'sampleSet':
			return phone.sampleSet?.name ?? '';
	}
}

// ── Parse: JSON text → PhoneBookState ───────────────────────────────────────

const KNOWN_PHONE_KEYS = new Set([
	'name',
	'file',
	'suffix',
	'prefix',
	'variants',
	'samples',
	'hptfs',
	'reviewScore',
	'reviewLink',
	'shopLink',
	'price',
	'description',
	'links'
]);

const KNOWN_BRAND_KEYS = new Set(['name', 'brand', 'suffix', 'phones']);

export function parsePhoneBook(jsonText: string): ParseResult {
	const warnings: string[] = [];
	let raw: unknown;
	try {
		raw = JSON.parse(jsonText);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		throw new Error(`Invalid JSON: ${msg}`, { cause: e });
	}
	if (!Array.isArray(raw)) {
		throw new Error('phone_book.json must be a top-level array of brand objects.');
	}

	const brands: BrandState[] = raw.map((rawBrand, brandIdx) => {
		if (typeof rawBrand !== 'object' || rawBrand == null || Array.isArray(rawBrand)) {
			throw new Error(`Brand at index ${brandIdx} is not an object.`);
		}
		const b = rawBrand as Record<string, unknown>;
		const name =
			typeof b.name === 'string'
				? b.name
				: typeof b.brand === 'string'
					? (warnings.push(`Brand #${brandIdx}: legacy "brand" key converted to "name".`), b.brand)
					: '';
		if (!name) warnings.push(`Brand #${brandIdx}: missing or empty brand name.`);

		const suffix = typeof b.suffix === 'string' ? b.suffix : undefined;

		const passthrough: Record<string, unknown> = {};
		for (const key of Object.keys(b)) {
			if (KNOWN_BRAND_KEYS.has(key)) continue;
			passthrough[key] = b[key];
			if (key !== 'defaultSamples') {
				warnings.push(`Brand "${name || brandIdx}": unknown key "${key}" preserved on export.`);
			}
		}

		const rawPhones = Array.isArray(b.phones) ? b.phones : [];
		if (!Array.isArray(b.phones)) {
			warnings.push(`Brand "${name || brandIdx}": missing "phones" array.`);
		}

		const phones = rawPhones.map((p, phoneIdx) =>
			parsePhone(p, name || String(brandIdx), phoneIdx, warnings)
		);

		return {
			id: makeId('brand'),
			name,
			suffix,
			phones,
			passthrough: Object.keys(passthrough).length ? passthrough : undefined
		};
	});

	return { state: brands, warnings };
}

function parsePhone(
	raw: unknown,
	brandLabel: string,
	phoneIdx: number,
	warnings: string[]
): PhoneState {
	if (typeof raw === 'string') {
		return { id: makeId('phone'), kind: 'simple', simple: { value: raw } };
	}
	if (typeof raw !== 'object' || raw == null || Array.isArray(raw)) {
		warnings.push(
			`Brand "${brandLabel}" phone #${phoneIdx}: not a string or object, coerced to empty.`
		);
		return createEmptyPhone('detailed');
	}

	const p = raw as Record<string, unknown>;

	const passthrough: Record<string, unknown> = {};
	for (const key of Object.keys(p)) {
		if (!KNOWN_PHONE_KEYS.has(key)) {
			passthrough[key] = p[key];
			warnings.push(
				`Brand "${brandLabel}" phone #${phoneIdx}: unknown key "${key}" preserved on export.`
			);
		}
	}

	// Shared metadata (stringify numbers for reviewScore to match UI)
	const shared: SharedPhoneMeta = {};
	if (p.reviewScore != null) shared.reviewScore = String(p.reviewScore);
	if (typeof p.reviewLink === 'string') shared.reviewLink = p.reviewLink;
	if (typeof p.shopLink === 'string') shared.shopLink = p.shopLink;
	if (typeof p.price === 'string') shared.price = p.price;
	if (typeof p.description === 'string') shared.description = p.description;
	if (p.links != null) {
		if (!Array.isArray(p.links)) {
			warnings.push(`Brand "${brandLabel}" phone #${phoneIdx}: "links" is not an array, dropped.`);
		} else {
			// mGT skips malformed entries at load time rather than failing the phone,
			// so the editor keeps whatever is salvageable and reports the rest.
			const links: PhoneLinkEntry[] = [];
			p.links.forEach((entry, linkIdx) => {
				const e = entry as Record<string, unknown> | null;
				const label = typeof e?.label === 'string' ? e.label : '';
				const url = typeof e?.url === 'string' ? e.url : '';
				if (!label || !url) {
					warnings.push(
						`Brand "${brandLabel}" phone #${phoneIdx}: link #${linkIdx} needs a "label" and a "url", dropped.`
					);
					return;
				}
				links.push({ label, url });
			});
			if (links.length) shared.links = links;
		}
	}

	const withShared = (phone: PhoneState): PhoneState => ({
		...phone,
		...shared,
		passthrough: Object.keys(passthrough).length ? passthrough : undefined
	});

	const baseName = extractBaseName(p.name);
	const where = `${brandLabel}" phone "${baseName || phoneIdx}"`;
	const badPrefix = [p.prefix].flat().find((x) => typeof x === 'string' && !isValidPattern(x));
	if (badPrefix !== undefined) {
		warnings.push(
			`Brand "${where}: "prefix" ${JSON.stringify(badPrefix)} is not a valid regular expression, so it names no variant.`
		);
	}

	// Anything that needs `variants[]` to say: the explicit form, or one of the
	// two pre-unification sample forms. The phone-level keys compose with
	// `variants[]` here exactly as they do in modernGraphTool.
	const explicit = Array.isArray(p.variants) ? p.variants : [];
	const hptfs = Array.isArray(p.hptfs) ? p.hptfs : [];
	if (explicit.length > 0 || hptfs.length > 0 || typeof p.samples === 'number') {
		// modernGraphTool names a phone without `file` after itself, unless
		// `hptfs` or `variants` (malformed entries included) declares something.
		const nameFallback = hptfs.length === 0 && !Array.isArray(p.variants);
		const legacy = [
			...fileSuffixPairs(p, baseName, nameFallback).map(({ file, suffix }): VariantEntry => ({
				suffix,
				file,
				count: typeof p.samples === 'number' ? p.samples : 0,
				rows: [],
				labels: []
			})),
			...objectEntries(hptfs, `${where}: hptfs`, warnings).map(parseHptf)
		];
		const variants = uniqueSuffixes(
			mergeVariants(
				legacy,
				objectEntries(explicit, `${where}: variants`, warnings).map(parseVariant),
				baseName
			),
			where,
			warnings
		);
		return withShared({
			id: makeId('phone'),
			kind: 'sampleSet',
			sampleSet: { name: baseName, variants: variants.length ? variants : [emptyVariant()] }
		});
	}

	// prefix → prefix variations, when modernGraphTool names the variants by it:
	// a suffix string, or a suffix array beside a file array, wins over a prefix,
	// and a prefix array (one pattern per file) goes to the variations kind below.
	const readsSuffix =
		typeof p.suffix === 'string' || (Array.isArray(p.suffix) && Array.isArray(p.file));
	if (typeof p.prefix === 'string' && !readsSuffix) {
		const files = Array.isArray(p.file)
			? p.file.map(String)
			: typeof p.file === 'string'
				? [p.file]
				: [];
		return withShared({
			id: makeId('phone'),
			kind: 'prefix',
			prefix: { name: baseName, prefix: p.prefix, files }
		});
	}

	if (Array.isArray(p.file)) {
		const rows = uniqueSuffixes(fileSuffixPairs(p, baseName, true), where, warnings);
		return withShared({
			id: makeId('phone'),
			kind: 'variations',
			variations: { name: baseName, rows }
		});
	}

	return withShared({
		id: makeId('phone'),
		kind: 'detailed',
		detailed: {
			name: baseName,
			file: typeof p.file === 'string' ? p.file : '',
			suffix: typeof p.suffix === 'string' ? p.suffix : undefined
		}
	});
}

export function emptyVariant(): VariantEntry {
	return { suffix: '', file: '', count: 0, rows: [], labels: [] };
}

/**
 * The phone-level variants `_parseLegacyVariants` in metadata-parser.ts builds from
 * `file`: one per string entry, or, with no file and `nameFallback` set, one named
 * after the phone.
 */
function fileSuffixPairs(
	p: Record<string, unknown>,
	baseName: string,
	nameFallback: boolean
): Array<{ file: string; suffix: string }> {
	if (!hasPhoneFile(p.file)) {
		return nameFallback ? [{ file: baseName, suffix: legacySuffix(p, 0) }] : [];
	}
	const files: unknown[] = Array.isArray(p.file) ? p.file : [p.file];
	return files.flatMap((file, i) =>
		typeof file === 'string' ? [{ file, suffix: legacySuffix(p, i) }] : []
	);
}

/** `_hasPhoneFile` in metadata-parser.ts. */
function hasPhoneFile(file: unknown): boolean {
	return Array.isArray(file) ? file.length > 0 : typeof file === 'string' && file.trim() !== '';
}

/**
 * The suffix modernGraphTool gives phone-level variant `i` (`_getSuffix` in
 * metadata-parser.ts), so an import keeps the names the site shows.
 */
function legacySuffix(p: Record<string, unknown>, i: number): string {
	const { file, suffix, prefix } = p;
	if (Array.isArray(file)) {
		if (Array.isArray(suffix)) {
			const entry: unknown = suffix[i];
			return typeof entry === 'string' ? entry.trim() : String(i);
		}
		if (typeof suffix === 'string') return suffix.trim() || String(i);
		if (Array.isArray(prefix)) return stripPrefix(file[i], prefix[i]);
		return typeof prefix === 'string' ? stripPrefix(file[i], prefix) : '';
	}
	const one = typeof file === 'string' ? file : undefined;
	if (typeof suffix === 'string') return suffix.trim() || one?.trim() || '';
	return typeof prefix === 'string' && one ? stripPrefix(one, prefix) : '';
}

/** The object entries of a list: modernGraphTool skips the rest, and so does the editor. */
function objectEntries(
	list: unknown[],
	where: string,
	warnings: string[]
): Record<string, unknown>[] {
	return list.filter((raw, i): raw is Record<string, unknown> => {
		const isObject = typeof raw === 'object' && raw != null && !Array.isArray(raw);
		if (!isObject) warnings.push(`Brand "${where}[${i}] is not an object, dropped.`);
		return isObject;
	});
}

/**
 * Rename repeated suffixes the way `_uniqueSuffixes` in metadata-parser.ts does,
 * so each variant keeps the name the site shows it under: the first keeps its
 * suffix, later ones get a counter (`"2"`, `"Tip 2"`).
 *
 * A repeat the site shows as authored keeps its suffix: there the counter is only
 * the variant's address, and its description tells it apart. That holds when no
 * two variants then read alike, by picker row (suffix over note) or by name. The
 * counter is still used up, so later repeats get the number they get on the site.
 */
function uniqueSuffixes<
	T extends {
		suffix?: string;
		description?: string;
		sampleDescription?: string;
		rows?: unknown[];
		count?: number;
	}
>(entries: T[], where: string, warnings: string[]): T[] {
	const taken = new Set<string>();
	const rows = new Set<string>();
	const names = new Set(entries.map((entry) => entry.suffix ?? ''));
	const row = (suffix: string, note?: string) =>
		JSON.stringify([suffix, note ? wrapNote(note) : null]);
	return entries.map((entry) => {
		const suffix = entry.suffix ?? '';
		// The site keeps a set caption only for a variant that has a set.
		const hasSet = (entry.rows?.length ?? 0) > 0 || (entry.count ?? 0) > 0;
		const caption = (hasSet && entry.sampleDescription) || undefined;
		const note = entry.description?.trim() || caption;
		if (!taken.has(suffix)) {
			taken.add(suffix);
			rows.add(row(suffix, note));
			if (caption) names.add(shownName(suffix, caption));
			return entry;
		}
		const suffixFor = (n: number) => (suffix ? `${suffix} ${n}` : String(n));
		let n = 2;
		while (taken.has(suffixFor(n))) n++;
		const renamed = suffixFor(n);
		taken.add(renamed);
		const name = note ? shownName(suffix, note) : null;
		if (name && !rows.has(row(suffix, note)) && !names.has(name)) {
			rows.add(row(suffix, note));
			names.add(name);
			return entry;
		}
		rows.add(row(renamed, note));
		names.add(renamed);
		warnings.push(`Brand "${where}: repeated suffix "${suffix}" renamed to "${renamed}".`);
		return { ...entry, suffix: renamed };
	});
}

/** A suffix and its note on one line: `variantName` in modernGraphTool's curve-name.ts. */
function shownName(suffix: string, note: string): string {
	const wrapped = wrapNote(note);
	return suffix ? `${suffix} ${wrapped}` : wrapped;
}

/** `note` in parentheses, unless one pair already encloses all of it: `wrapNote` there. */
function wrapNote(note: string): string {
	let enclosed = note.startsWith('(') && note.endsWith(')');
	let depth = 0;
	for (const char of note.slice(0, -1)) {
		if (char === '(') depth++;
		else if (char === ')' && --depth === 0) enclosed = false;
	}
	return enclosed ? note : `(${note})`;
}

/** `file` without a `prefix` pattern; "" for an invalid one, as in modernGraphTool. */
function stripPrefix(file: unknown, prefix: unknown): string {
	if (typeof file !== 'string') return '';
	try {
		return file.replace(new RegExp(typeof prefix === 'string' ? prefix : '', 'i'), '').trim();
	} catch {
		return '';
	}
}

function isValidPattern(pattern: string): boolean {
	try {
		RegExp(pattern, 'i');
		return true;
	} catch {
		return false;
	}
}

/** One legacy `hptfs[]` entry, as the variance set it declared. */
function parseHptf(h: Record<string, unknown>): VariantEntry {
	const files = Array.isArray(h.files) ? h.files.map(String) : [];
	const labels = Array.isArray(h.labels) ? h.labels.map(String) : files;
	const fillOnly = typeof h.fillOnly === 'boolean' ? h.fillOnly : true;
	return {
		suffix: typeof h.suffix === 'string' ? h.suffix : undefined,
		file: '',
		count: 0,
		rows: files.map((file, i) => ({ file, label: labels[i] ?? file })),
		labels: [],
		// `fillOnly` meant "no per-run curve toggles", nothing more.
		display: fillOnly ? ['avg', 'fill'] : ['avg', 'curves', 'fill'],
		sampleDescription: typeof h.description === 'string' ? h.description : undefined
	};
}

/** The runs a variant exports: a blank row has nothing to load, so it is left out. */
function exportedRows(variant: VariantEntry): VariantEntry['rows'] {
	return variant.rows.filter((row) => row.file.trim() !== '');
}

/**
 * The filename modernGraphTool matches the exported variant by: its own, else its
 * first run's, else the phone's name. A blank `file` is not exported, so it
 * falls through, as it does there.
 */
function variantFileName(variant: VariantEntry, baseName: string): string {
	return variant.file || exportedRows(variant)[0]?.file || baseName;
}

/**
 * Fold `variants[]` into the phone-level variants the way `_mergeVariants` in
 * metadata-parser.ts does: an entry naming an already-declared file replaces
 * that variant in place (each at most once), anything else is appended. Once
 * `variants[]` names every phone-level variant, its own order is used instead.
 */
function mergeVariants(
	legacy: VariantEntry[],
	explicit: VariantEntry[],
	baseName: string
): VariantEntry[] {
	const merged = [...legacy];
	const claimed = new Set<number>();
	for (const variant of explicit) {
		const name = variantFileName(variant, baseName);
		const at = legacy.findIndex(
			(existing, i) => !claimed.has(i) && variantFileName(existing, baseName) === name
		);
		if (at === -1) {
			merged.push(variant);
		} else {
			claimed.add(at);
			merged[at] = variant;
		}
	}
	return claimed.size === legacy.length ? explicit : merged;
}

/**
 * The phone-level `file` / `suffix` written beside `variants[]`. CrinGraph and
 * squig.link's search read `file` and nothing else: a phone without one is
 * missing there, and squig.link stops listing the rest of the book at it.
 *
 * It names the first variant (a set that is only a list of runs by its first run),
 * so `file[0]` is the same default curve everywhere, then each later variant with
 * a file of its own, and each filename once: a repeat would be a second entry for
 * one measurement there. `variants[]` still names every mirrored entry, which is
 * when modernGraphTool follows its order.
 */
function fileMirror(variants: VariantEntry[], baseName: string): Record<string, unknown> {
	const files: string[] = [];
	const suffixes: string[] = [];
	variants.forEach((variant, i) => {
		const file = variantFileName(variant, baseName);
		if ((i > 0 && !variant.file) || files.includes(file)) return;
		files.push(file);
		suffixes.push(variant.suffix ?? '');
	});
	if (files.length === 1) {
		return { file: files[0], ...(suffixes[0] && { suffix: suffixes[0] }) };
	}
	return { file: files, ...(suffixes.some(Boolean) && { suffix: suffixes }) };
}

const VALID_MODES: SampleDisplayMode[] = ['avg', 'curves', 'fill'];

/** `normalizeDisplayModes` in modernGraphTool's sample-config.ts. */
function parseDisplay(input: unknown): SampleDisplayMode[] | undefined {
	if (!Array.isArray(input)) return undefined;
	const modes = VALID_MODES.filter((mode) => input.includes(mode));
	return modes.length === 0 && input.length > 0 ? undefined : modes;
}

function parseVariant(v: Record<string, unknown>): VariantEntry {
	// A bare number is shorthand for `{ count: n }` — normalize at the boundary
	// so only one shape flows through the editor.
	const set: Record<string, unknown> =
		typeof v.samples === 'number'
			? { count: v.samples }
			: typeof v.samples === 'object' && v.samples != null && !Array.isArray(v.samples)
				? (v.samples as Record<string, unknown>)
				: {};

	const files = Array.isArray(set.files) ? set.files.map(String) : [];
	const labels = Array.isArray(set.labels) ? set.labels.map(String) : files;
	const display = parseDisplay(set.display);

	return {
		// Trimmed as modernGraphTool trims it, before `uniqueSuffixes` numbers repeats.
		suffix: typeof v.suffix === 'string' ? v.suffix.trim() : '',
		file: typeof v.file === 'string' ? v.file : '',
		count: typeof set.count === 'number' ? set.count : 0,
		// The bare `samples: 0` reads as no set at all.
		zeroCount: typeof v.samples === 'object' && set.count === 0 ? true : undefined,
		rows: files.map((file, i) => ({ file, label: labels[i] ?? file })),
		labels: files.length === 0 && Array.isArray(set.labels) ? set.labels.map(String) : [],
		countlessLabels:
			files.length === 0 && Array.isArray(set.labels) && !set.count ? true : undefined,
		display,
		fillRange:
			set.fillRange === 'minmax' || set.fillRange === 'percentile' ? set.fillRange : undefined,
		align: parseAlign(set.align),
		sampleDescription: typeof set.description === 'string' ? set.description : undefined,
		description: typeof v.description === 'string' ? v.description : undefined
	};
}

/**
 * Emit one `variants[]` entry. A variant that says nothing about its runs writes
 * no `samples` key, and one that only needs a count writes the number shorthand —
 * the object form appears only when labels, an explicit file list, a declared
 * display, a fill range, an alignment or a description actually need saying. Without a count or runs, those
 * apply to the set a brand's or the site's default count makes.
 */
function serializeVariant(entry: VariantEntry): Record<string, unknown> {
	const out: Record<string, unknown> = {};
	if (entry.suffix) out.suffix = entry.suffix;
	if (entry.file) out.file = entry.file;
	if (entry.description) out.description = entry.description;

	const rows = exportedRows(entry);
	const hasRows = rows.length > 0;
	const hasCount = !hasRows && entry.count > 0;
	const rowsLabelled = rows.some((r) => r.label && r.label !== r.file);
	const countLabelled = entry.labels.some((l) => l);

	const plain = !entry.display && !entry.fillRange && !entry.align && !entry.sampleDescription;
	if (hasCount && plain && !countLabelled) {
		out.samples = entry.count;
		return out;
	}

	const set: Record<string, unknown> = {};
	if (hasRows) {
		set.files = rows.map((r) => r.file);
		if (rowsLabelled) set.labels = rows.map((r) => r.label);
	} else {
		if (hasCount || entry.zeroCount) set.count = entry.count;
		if (countLabelled && (hasCount || entry.countlessLabels)) set.labels = entry.labels;
	}
	if (entry.display) set.display = entry.display;
	if (entry.fillRange) set.fillRange = entry.fillRange;
	if (entry.align) set.align = entry.align;
	if (entry.sampleDescription) set.description = entry.sampleDescription;
	if (Object.keys(set).length > 0) out.samples = set;
	return out;
}

function extractBaseName(raw: unknown): string {
	if (typeof raw === 'string') return raw;
	if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'string') return raw[0];
	return '';
}

// ── Serialize: PhoneBookState → JSON text ───────────────────────────────────

export function serializePhoneBook(state: PhoneBookState): string {
	const out = state.map((brand) => {
		const obj: Record<string, unknown> = { name: brand.name };
		if (brand.suffix) obj.suffix = brand.suffix;
		Object.assign(obj, brand.passthrough);
		obj.phones = brand.phones.map(serializePhone);
		return obj;
	});
	return JSON.stringify(out, null, 2);
}

function serializePhone(phone: PhoneState): unknown {
	if (phone.kind === 'simple') {
		return phone.simple?.value ?? '';
	}

	const obj: Record<string, unknown> = {};

	switch (phone.kind) {
		case 'detailed': {
			const d = phone.detailed!;
			obj.name = d.name;
			obj.file = d.file;
			if (d.suffix) obj.suffix = d.suffix;
			break;
		}
		case 'variations': {
			const v = phone.variations!;
			obj.name = [v.name];
			obj.file = v.rows.map((r) => r.file);
			obj.suffix = v.rows.map((r) => r.suffix);
			break;
		}
		case 'prefix': {
			const pr = phone.prefix!;
			obj.name = [pr.name];
			obj.file = pr.files;
			obj.prefix = pr.prefix;
			break;
		}
		case 'sampleSet': {
			const set = phone.sampleSet!;
			obj.name = [set.name];
			Object.assign(obj, fileMirror(set.variants, set.name));
			obj.variants = set.variants.map(serializeVariant);
			break;
		}
	}

	if (phone.reviewScore) obj.reviewScore = phone.reviewScore;
	if (phone.reviewLink) obj.reviewLink = phone.reviewLink;
	if (phone.shopLink) obj.shopLink = phone.shopLink;
	if (phone.price) obj.price = phone.price;
	if (phone.description) obj.description = phone.description;
	if (phone.links?.length) {
		const links = phone.links.filter((l) => l.label.trim() && l.url.trim());
		if (links.length) {
			obj.links = links.map((l) => ({ label: l.label.trim(), url: l.url.trim() }));
		}
	}

	if (phone.passthrough) {
		for (const [k, v] of Object.entries(phone.passthrough)) {
			if (!(k in obj)) obj[k] = v;
		}
	}

	return obj;
}
