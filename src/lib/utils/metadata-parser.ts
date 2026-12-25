import type {
	FRDataType,
	PhoneMetadata,
	BrandMetadata,
	TargetMetadata,
	TargetManifestEntry,
	RawBrandData,
	RawHpTFEntry,
	RawPhoneData,
	RawSampleSet,
	RawVariant,
	Unchecked,
	PhoneFileReference,
	PhoneFileVariant,
	PhoneLink,
	SampleDisplayMode
} from '#lib/types/data-types.js';
import { foldTargetManifest, getConfigValue } from './config.js';
import { variantName, variantNote, wrapNote } from './curve-name.js';
import { sanitizeUrl, stripHtml } from './html-sanitizer.js';
import {
	defaultSampleCount,
	defaultSampleDisplay,
	legacyHptfDisplay,
	normalizeDisplayModes
} from './sample-config.js';

/**
 * Metadata Parser for phone and target data
 * Handles parsing and management of device metadata from phone_book.json and config files
 */
const MetadataParser = {
	phoneMetadata: null as BrandMetadata[] | null,
	targetMetadata: null as TargetManifestEntry[] | null,

	/** Initialize metadata parser and load data */
	async init(): Promise<void> {
		this.phoneMetadata ??= await this._fetchBookObject();
		this.targetMetadata ??= this._fetchTargetObject();
	},

	/** Check if Phone object is included in phoneMetadata (phone_book.json). */
	isPhoneAvailable(identifier: string): boolean {
		if (!this.phoneMetadata) return false;

		return (
			this.phoneMetadata.some((brand) =>
				brand.phones.some((phone) => phone.identifier === identifier)
			) || // Try Full-Name search if it doesn't exist
			this.phoneMetadata.some((brand) =>
				brand.phones.some((phone) => {
					// Handle both array and single file cases
					return phone.files.some((file) => {
						// If it's an object with fullName property
						if (file.fullName) return file.fullName === identifier;
						// If it's a string, construct the full name
						const baseName = typeof phone.name === 'string' ? phone.name : phone.name[0];
						const fullName = `${brand.brand} ${baseName} ${file.suffix}`;
						return fullName === identifier;
					});
				})
			)
		);
	},

	/** Check if Target object is included in targetMetadata (config.js). */
	isTargetAvailable(identifier: string): boolean {
		if (!this.targetMetadata) return false;

		return this.targetMetadata.some((obj) =>
			obj.files.some(
				(file) =>
					(file.includes(' Target') ? file : `${file} Target`) ===
					(identifier.includes(' Target') ? identifier : `${identifier} Target`)
			)
		);
	},

	/** Get Frequency Response Metadata from phone_book.json if available. */
	getFRMetadata(sourceType: FRDataType, identifier: string): PhoneMetadata | TargetMetadata {
		if (sourceType === 'phone') {
			if (!this.phoneMetadata) {
				throw new Error('Phone metadata not loaded');
			}

			// Find matching phone in transformed metadata
			for (const brand of this.phoneMetadata) {
				const phone = brand.phones.find((p) => p.identifier === identifier);
				if (phone) {
					return phone;
				}
			}
			// If it fails, try searching fullName
			return this.searchFRInfoWithFullName(identifier);
		} else if (sourceType === 'target') {
			return {
				identifier: identifier,
				files: [
					{
						files: `${identifier}.txt`
					}
				]
			};
		} else {
			const fallback: TargetMetadata = {
				identifier: identifier,
				files: [{ files: `${identifier}.txt` }]
			};
			return fallback;
		}
	},

	/** Search Frequency Response Metadata from phone_book.json with fullName. */
	searchFRInfoWithFullName(inputStr: string): PhoneMetadata {
		if (!this.phoneMetadata) {
			throw new Error('Phone metadata not loaded');
		}

		// Search through all brands and phones
		for (const brand of this.phoneMetadata) {
			for (const phone of brand.phones) {
				// Check all file variations
				for (const file of phone.files) {
					if (
						file.fullName.toLowerCase() === inputStr.toLowerCase() ||
						file.fileName.toLowerCase() === inputStr.toLowerCase() ||
						file.fileName.replace(' ', '_').toLowerCase() === inputStr.toLowerCase()
					) {
						return {
							...phone,
							dispSuffix: file.suffix || '' // Return matching suffix as well
						};
					}
				}
				// Check identifier if fullName does not match
				if (phone.identifier.toLowerCase() === inputStr.toLowerCase()) {
					return {
						...phone,
						dispSuffix: phone.files[0].suffix
					};
				}
			}
		}
		throw new Error(`No such data found: ${inputStr}`);
	},

	/** Search Target data from config.js with fullName. */
	searchTargetInfoWithFullName(inputStr: string): TargetMetadata {
		if (!this.targetMetadata) {
			throw new Error('Target metadata not loaded');
		}

		const normalizedInput = inputStr.includes(' Target') ? inputStr : `${inputStr} Target`;

		for (const obj of this.targetMetadata) {
			for (const file of obj.files) {
				const normalizedFile = file.includes(' Target') ? file : `${file} Target`;
				if (normalizedInput === normalizedFile) {
					return {
						identifier: normalizedFile,
						files: [{ files: `${normalizedFile}.txt` }]
					};
				}
			}
		}

		throw new Error(`No such target data found: ${inputStr}`);
	},

	/** Fetch phone_book metadata from (phone_book.json). */
	async _fetchBookObject(): Promise<BrandMetadata[]> {
		// The three HTML shells preload this same URL (path and fallback) from an inline script,
		// and this plain fetch() picks that response up. Change the path there too, and keep the
		// request a default one: other headers, credentials or a cache mode would miss the preload.
		const phonebookPath =
			(getConfigValue('PATH.PHONE_BOOK') as string) || '../../../data/phone_book.json';
		const rawData: unknown = await fetch(phonebookPath).then((r) => r.json());

		if (!Array.isArray(rawData)) {
			console.warn('[modernGraphTool] phone_book.json is not an array — ignoring entire file.');
			return [];
		}

		const out: BrandMetadata[] = [];

		rawData.forEach((brand, brandIdx) => {
			// Skip entries that aren't plain objects (e.g. null, arrays, primitives).
			if (typeof brand !== 'object' || brand === null || Array.isArray(brand)) {
				console.warn(
					`[modernGraphTool] phone_book.json: brand #${brandIdx} is not an object — skipping.`
				);
				return;
			}

			const b = brand as Partial<RawBrandData>;
			const brandName = [b.name, b.suffix].filter(Boolean).join(' ');
			const brandDefaults = this._normalizeSampleSet(b.defaultSamples);

			if (!brandName) {
				console.warn(
					`[modernGraphTool] phone_book.json: brand #${brandIdx} has no name — skipping.`
				);
				return;
			}

			// Tolerate missing/null/non-array `phones` — treat as no phones rather
			// than crashing the whole fetch.
			if (!Array.isArray(b.phones)) {
				console.warn(
					`[modernGraphTool] phone_book.json: brand "${brandName}" has invalid "phones" (expected array) — skipping its phones.`
				);
				out.push({ brand: brandName, phones: [] });
				return;
			}

			const phoneEntries: PhoneMetadata[] = [];
			b.phones.forEach((phone, phoneIdx) => {
				const entry = this._parsePhone(brandName, brandDefaults, phone, phoneIdx);
				if (entry) phoneEntries.push(entry);
			});

			out.push({
				brand: brandName,
				phones: phoneEntries
			});
		});

		return out;
	},

	/** One `phones[]` entry: a bare name or an object. Anything else is skipped with a warning. */
	_parsePhone(
		brandName: string,
		brandDefaults: RawSampleSet | null,
		phone: RawBrandData['phones'][number],
		phoneIdx: number
	): PhoneMetadata | null {
		// If phone is a string, it's a single phone
		if (typeof phone === 'string') {
			return {
				brand: brandName,
				name: phone,
				identifier: brandName + ' ' + phone,
				files: [
					{
						suffix: this._getSuffix(phone, 0),
						fullName: (brandName + ' ' + phone + ' ' + this._getSuffix(phone, 0)).trim(),
						files: { L: phone + ' L.txt', R: phone + ' R.txt' },
						fileName: phone
					}
				]
			};
		}

		// Skip phone entries that aren't a string or plain object.
		if (typeof phone !== 'object' || phone === null || Array.isArray(phone)) {
			console.warn(
				`[modernGraphTool] phone_book.json: brand "${brandName}" phone #${phoneIdx} is not a string or object — skipping.`
			);
			return null;
		}

		const rowFields = this._phoneRowFields(brandName, phone, phoneIdx);

		// If phone is an object, it has multiple phones
		const baseName = Array.isArray(phone.name) ? phone.name[0] : phone.name;
		const identifier = brandName + ' ' + baseName;

		// `variants[]` composes with the terse phone-level form rather than
		// replacing it, so one phone can declare its plain measurements the way
		// every CrinGraph-derived tool reads them and still carry sample sets
		// here. Both paths emit the same PhoneFileVariant[], so nothing
		// downstream can tell which form was authored.
		const explicit = Array.isArray(phone.variants) ? phone.variants : null;
		this._warnMissingFile(brandName, baseName, phone);
		this._warnInvalidPrefix(brandName, baseName, phone);
		const legacy = this._parseLegacyVariants(
			brandName,
			baseName,
			phone,
			brandDefaults,
			explicit === null
		);
		let merged = legacy;
		if (explicit) {
			const parsed = this._parseVariants(brandName, baseName, explicit, brandDefaults);
			merged = this._mergeVariants(legacy, parsed);
			this._warnSplitDefault(brandName, baseName, phone, merged);
		}
		const files = this._uniqueSuffixes(brandName, baseName, merged);

		return { ...rowFields, name: baseName, identifier, files };
	},

	/** Whether a phone declares a usable phone-level `file`. */
	_hasPhoneFile(phone: RawPhoneData): boolean {
		// Hand-authored, so `file` may be any JSON value despite its type.
		const file: unknown = phone.file;
		if (Array.isArray(file)) return file.length > 0;
		return typeof file === 'string' && file.trim() !== '';
	},

	/** Warn about an object phone without `file`: squig.link search reads nothing else. */
	_warnMissingFile(brandName: string, baseName: string, phone: RawPhoneData) {
		if (this._hasPhoneFile(phone)) return;
		console.warn(
			`[modernGraphTool] phone_book.json: "${brandName} ${baseName}" is listed without a phone-level "file" — squig.link search reads only "file", so add one (the first variant's file, or a set's first run) to keep this phone and the ones after it listed there.`
		);
	},

	/** Warn about a `prefix` that is not a valid regular expression: it names no variant. */
	_warnInvalidPrefix(brandName: string, baseName: string, phone: RawPhoneData) {
		const patterns: unknown[] = Array.isArray(phone.prefix) ? phone.prefix : [phone.prefix];
		const invalid = patterns.find(
			(p): p is string => typeof p === 'string' && !this._isValidPattern(p)
		);
		if (invalid === undefined) return;
		console.warn(
			`[modernGraphTool] phone_book.json: "${brandName} ${baseName}" has a "prefix" that is not a valid regular expression ("${invalid}") — its variants get no suffix from it.`
		);
	},

	_isValidPattern(pattern: string): boolean {
		try {
			RegExp(pattern, 'i');
			return true;
		} catch {
			return false;
		}
	},

	/** Warn when the default curve is not the one squig.link search and CrinGraph open. */
	_warnSplitDefault(
		brandName: string,
		baseName: string,
		phone: RawPhoneData,
		merged: PhoneFileVariant[]
	) {
		if (!this._hasPhoneFile(phone) || merged.length === 0) return;
		const first = Array.isArray(phone.file) ? phone.file[0] : phone.file;
		const shown = merged[0].fileName;
		if (shown === first) return;
		console.warn(
			`[modernGraphTool] phone_book.json: "${brandName} ${baseName}" opens on "${shown}", the first of its "variants", but squig.link search and CrinGraph open "${first}", the first "file" — put "${shown}" first in "file" (and its suffix first in "suffix") to make them agree.`
		);
	},

	/** What an object phone puts on its list row, besides its name and measurements. */
	_phoneRowFields(brandName: string, phone: RawPhoneData, phoneIdx: number) {
		const links = this._parseLinks(phone.links, `brand "${brandName}" phone #${phoneIdx}`);

		// These four go straight into the row UI, and `PATH.PHONE_BOOK` may point
		// at a remote book — so each is checked here, dropping the field and
		// never the entry. The links follow the `links[]` policy (`sanitizeUrl`:
		// relative URLs stay readable, a dangerous scheme does not).
		const reviewScore = this._parseScalar(phone.reviewScore);
		const price = this._parseScalar(phone.price);
		const reviewLink = this._parseHref(phone.reviewLink);
		const shopLink = this._parseHref(phone.shopLink);

		return {
			brand: brandName,
			...(reviewScore !== null && { reviewScore }),
			...(reviewLink && { reviewLink }),
			...(shopLink && { shopLink }),
			...(price !== null && { price: String(price) }),
			...(typeof phone.description === 'string' &&
				phone.description && { description: phone.description }),
			...(links && { links })
		};
	},

	/**
	 * A display scalar (`reviewScore`, `price`): a non-empty string or a finite,
	 * non-zero number survives, anything else (object, array, boolean, NaN, null)
	 * is dropped. Empty / zero stay dropped, as they were when this was a plain
	 * truthiness check.
	 */
	_parseScalar(raw: unknown): string | number | null {
		if (typeof raw === 'string') return raw.trim() ? raw : null;
		if (typeof raw === 'number') return Number.isFinite(raw) && raw !== 0 ? raw : null;
		return null;
	},

	/**
	 * A link target from phone_book.json, phone-level or in `links[]`. It is a JSON string,
	 * not HTML, so entities are left alone: decoding them corrupts `?a=1&tab=2`.
	 */
	_parseHref(raw: unknown): string | null {
		return typeof raw === 'string' ? sanitizeUrl(raw, { entities: false }) : null;
	},

	/**
	 * Validate a phone's operator-authored `links` array.
	 *
	 * Entries are dropped individually rather than rejecting the whole list — one
	 * typo in a hand-edited phone_book.json shouldn't cost an operator the other
	 * links on that device. Labels are flattened to text and URLs go through
	 * `sanitizeUrl`, so nothing downstream has to re-check either.
	 */
	_parseLinks(raw: unknown, context: string): PhoneLink[] | undefined {
		if (raw == null) return undefined;
		if (!Array.isArray(raw)) {
			console.warn(
				`[modernGraphTool] phone_book.json: ${context} has invalid "links" (expected array) — ignoring.`
			);
			return undefined;
		}

		const out: PhoneLink[] = [];
		raw.forEach((entry, i) => {
			if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
				console.warn(
					`[modernGraphTool] phone_book.json: ${context} link #${i} is not an object — skipping.`
				);
				return;
			}
			const { label, url } = entry as { label?: unknown; url?: unknown };
			const cleanLabel = typeof label === 'string' ? stripHtml(label) : '';
			const cleanUrl = this._parseHref(url);
			if (!cleanLabel || !cleanUrl) {
				console.warn(
					`[modernGraphTool] phone_book.json: ${context} link #${i} needs a "label" and a safe "url" — skipping.`
				);
				return;
			}
			out.push({ label: cleanLabel, url: cleanUrl });
		});

		return out.length ? out : undefined;
	},

	/** Fetch target_manifest metadata from (config.js). */
	_fetchTargetObject(): TargetManifestEntry[] {
		return foldTargetManifest(getConfigValue('TARGET_MANIFEST')).map((obj) => {
			return {
				type: obj.type,
				files: obj.files.map((identifier) => {
					return identifier.includes(' Target') ? identifier : `${identifier} Target`;
				})
			};
		});
	},

	// ── Variant parsing ───────────────────────────────────────────────────────

	/** Normalize the number shorthand so only one shape flows onward. */
	_normalizeSampleSet(raw: number | RawSampleSet | undefined | null): RawSampleSet | null {
		if (raw == null) return null;
		if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? { count: raw } : null;
		if (typeof raw !== 'object' || Array.isArray(raw)) return null;
		return raw;
	},

	/**
	 * Resolve a variant's run count and display set.
	 *
	 * Count:   `variant.samples.count` → `brand.defaultSamples` → `SAMPLES.DEFAULT_COUNT` → 1
	 * Display: `variant.samples.display` → `brand.defaultSamples.display` → `SAMPLES.DEFAULT_DISPLAY`
	 */
	_resolveSampleDefaults(
		raw: RawSampleSet | null,
		brandDefaults: RawSampleSet | null
	): { count: number; display: SampleDisplayMode[] } {
		const count =
			raw?.count ?? brandDefaults?.count ?? (raw?.files ? raw.files.length : defaultSampleCount());
		const display =
			normalizeDisplayModes(raw?.display) ??
			normalizeDisplayModes(brandDefaults?.display) ??
			defaultSampleDisplay();
		return { count, display };
	},

	/**
	 * Build variants from the explicit `variants[]` form.
	 *
	 * A variant is a sample set when it declares `samples.files`, or when the
	 * resolved run count is above 1. Anything else is an ordinary L/R pair.
	 */
	_parseVariants(
		brandName: string,
		baseName: string,
		variants: Unchecked<RawVariant>[],
		brandDefaults: RawSampleSet | null
	): PhoneFileVariant[] {
		return variants
			.filter((v): v is RawVariant => typeof v === 'object' && v !== null && !Array.isArray(v))
			.map((entry) => this._parseVariant(brandName, baseName, entry, brandDefaults));
	},

	/** A hand-authored `suffix`, which may be any JSON value: `2` reads as "2", an object as none. */
	_suffixText(suffix: unknown): string {
		return typeof suffix === 'string' || typeof suffix === 'number' ? String(suffix).trim() : '';
	},

	_parseVariant(
		brandName: string,
		baseName: string,
		entry: RawVariant,
		brandDefaults: RawSampleSet | null
	): PhoneFileVariant {
		const suffix = this._suffixText(entry.suffix);
		const raw = this._normalizeSampleSet(entry.samples);
		const explicitFiles = Array.isArray(raw?.files) ? raw.files : null;
		const fileName = entry.file ?? explicitFiles?.[0] ?? baseName;

		const variant: PhoneFileVariant = {
			suffix,
			fullName: (brandName + ' ' + baseName + ' ' + suffix).trim(),
			fileName
		};

		// The main L/R pair only exists when the operator named a file. A set
		// declared purely through `samples.files` has no unnumbered pair to
		// fetch — its main curve is the average across runs.
		if (entry.file || !explicitFiles) {
			variant.files = { L: `${fileName} L.txt`, R: `${fileName} R.txt` };
		}

		this._addSampleSet(variant, raw, explicitFiles, brandDefaults);

		const description = typeof entry.description === 'string' ? entry.description.trim() : '';
		if (description) variant.description = description;

		return variant;
	},

	/** Fill in a variant's sample-set fields, when it declares a set. */
	_addSampleSet(
		variant: PhoneFileVariant,
		raw: RawSampleSet | null,
		explicitFiles: string[] | null,
		brandDefaults: RawSampleSet | null
	): void {
		const { count, display } = this._resolveSampleDefaults(raw, brandDefaults);

		if (explicitFiles) {
			variant.sampleFiles = this._generateExplicitSampleFiles(explicitFiles);
			variant.sampleLabels = raw?.labels ?? explicitFiles;
		} else if (count > 1 || (raw?.count ?? 0) > 0) {
			// An explicit `count` — even `1` — declares the numbered-file layout.
			// A count of 1 arriving only from a default is just "no sample set".
			variant.sampleFiles = this._generateSampleFiles(variant.fileName, count);
			if (raw?.labels) variant.sampleLabels = raw.labels;
		}

		if (variant.sampleFiles) {
			variant.sampleDisplay = display;
			if (raw?.description) variant.sampleDescription = raw.description;
		}
	},

	/**
	 * Fold the explicit `variants[]` entries into the ones derived from the terse
	 * `file`/`suffix`/`prefix`/`samples`/`hptfs` form.
	 *
	 * Matching is by `fileName`. An entry naming a measurement the phone already
	 * declared **replaces it in place**, so in a partial listing (see below)
	 * enriching a variant with a sample set never moves it — `files[0]` stays the phone's default curve, which
	 * `fr-parser` loads when no suffix is requested and `searchFRInfoWithFullName`
	 * reports as `dispSuffix`. Anything else appends after the legacy entries,
	 * matching how `hptfs[]` — the key `variants[]` supersedes — has always
	 * combined with `file[]`.
	 *
	 * That order is for a partial listing, where `variants[]` says nothing about
	 * the entries it leaves out. Once it names every legacy entry it is a full
	 * order the operator wrote, and the list follows it as written.
	 *
	 * Only legacy entries are matched, and each at most once. Explicit entries
	 * never replace each other: two sample sets drawn from the same first file
	 * share a `fileName`, and both belong in the selector.
	 *
	 * The point is dual-hosting: `variants[]` is modernGraphTool's own key, so a
	 * phone that declared its measurements only there is invisible to CrinGraph,
	 * which reads `file` and nothing else. Composing lets both keys coexist on one
	 * entry without the plain variants showing up twice.
	 */
	_mergeVariants(legacy: PhoneFileVariant[], explicit: PhoneFileVariant[]): PhoneFileVariant[] {
		const merged = [...legacy];
		const claimed = new Set<number>();
		explicit.forEach((variant) => {
			const at = legacy.findIndex(
				(existing, i) => !claimed.has(i) && existing.fileName === variant.fileName
			);
			if (at === -1) {
				merged.push(variant);
			} else {
				claimed.add(at);
				merged[at] = variant;
			}
		});
		return claimed.size === legacy.length ? explicit : merged;
	},

	/**
	 * Make every variant's suffix distinct within its phone.
	 *
	 * The suffix is how a variant is addressed — `fr-parser` looks it up by suffix and
	 * the variant picker keys its rows on it — and a repeat is easy to author: `file[]`
	 * with no `suffix` or `prefix` leaves every entry at `""`, as does a `variants[]`
	 * list without suffixes. A repeat used to crash the picker and was unloadable
	 * anyway, so renaming it breaks nothing that worked: the first keeps its suffix,
	 * later ones get a counter (`"2"`, `"Foam 2"`).
	 *
	 * The counter is the address, not always what the UI shows. A repeat whose note
	 * (`variantNote`) tells it apart keeps its suffix as `label`, and reads as
	 * "Foam (deep insertion)". It does only if no two variants then read alike, by
	 * picker row (suffix over note) or by name. Otherwise the counter shows.
	 */
	_uniqueSuffixes(
		brandName: string,
		baseName: string,
		variants: PhoneFileVariant[]
	): PhoneFileVariant[] {
		const taken = new Set<string>();
		// How each variant reads. The first holder of a suffix keeps it, so every
		// authored suffix is already some variant's name.
		const rows = new Set<string>();
		const names = new Set(variants.map((v) => v.suffix));
		// Notes are compared as a name prints them, so "deep" and "(deep)" are one note.
		const row = (suffix: string, note?: string) =>
			JSON.stringify([suffix, note ? wrapNote(note) : null]);
		return variants.map((variant) => {
			const note = variantNote(variant);
			if (!taken.has(variant.suffix)) {
				taken.add(variant.suffix);
				rows.add(row(variant.suffix, note));
				// With its fill shown, the graph names it by its suffix and set caption.
				names.add(variantName({ suffix: variant.suffix, note: variant.sampleDescription }));
				return variant;
			}
			const suffix = this._counterSuffix(variant.suffix, taken);
			taken.add(suffix);
			const renamed = {
				...variant,
				suffix,
				fullName: (brandName + ' ' + baseName + ' ' + suffix).trim()
			};
			const where = `[modernGraphTool] phone_book.json: "${brandName} ${baseName}" repeats suffix "${variant.suffix}"`;
			const asAuthored = row(variant.suffix, note);
			const name = note ? variantName({ suffix: variant.suffix, note }) : null;
			if (name && !rows.has(asAuthored) && !names.has(name)) {
				rows.add(asAuthored);
				names.add(name);
				console.warn(`${where} — showing it as "${name}", addressed as "${suffix}".`);
				return { ...renamed, label: variant.suffix };
			}
			rows.add(row(suffix, note));
			names.add(suffix);
			console.warn(`${where} — showing it as "${suffix}".`);
			return renamed;
		});
	},

	/** `suffix` with the lowest counter from 2 that `taken` has not used: "Foam 2", or "2" for "". */
	_counterSuffix(suffix: string, taken: Set<string>): string {
		const suffixFor = (i: number) => (suffix ? `${suffix} ${i}` : String(i));
		let n = 2;
		while (taken.has(suffixFor(n))) n++;
		return suffixFor(n);
	},

	/**
	 * Build variants from the terse legacy form: `file[]`/`suffix[]`/`prefix` with
	 * an optional phone-level `samples: N`, plus one variant per `hptfs[]` entry.
	 *
	 * Read permanently, not just for migration — operators hand-author
	 * `phone_book.json` and most existing databases only speak this dialect.
	 * (Cross-site search isn't the reason: the squig.link crawl reads names out of
	 * a foreign book directly and never comes through here.)
	 *
	 * `allowNameFallback` is off when `variants[]` is also present: the name-derived
	 * variant below exists so a phone with no `file` still has something to load,
	 * and a phone declaring `variants[]` already does.
	 */
	_parseLegacyVariants(
		brandName: string,
		baseName: string,
		phone: RawPhoneData,
		brandDefaults: RawSampleSet | null,
		allowNameFallback: boolean
	): PhoneFileVariant[] {
		const sampleCount = phone.samples;
		const { display } = this._resolveSampleDefaults(null, brandDefaults);

		const buildFileVariant = (file: string, index: number): PhoneFileVariant => {
			const suffix = this._getSuffix(phone, index);
			const variant: PhoneFileVariant = {
				suffix,
				fullName: (brandName + ' ' + baseName + ' ' + suffix).trim(),
				files: { L: `${file} L.txt`, R: `${file} R.txt` },
				fileName: file
			};
			if (sampleCount && sampleCount > 0) {
				variant.sampleFiles = this._generateSampleFiles(file, sampleCount);
				variant.sampleDisplay = display;
			}
			return variant;
		};

		// eslint-disable-next-line @typescript-eslint/no-deprecated -- the legacy read path
		const hptfEntries = Array.isArray(phone.hptfs) ? phone.hptfs : [];

		// An object phone with no `file` falls back to its own name, the same way a
		// string phone does — otherwise it would produce no variant at all and
		// `getFRDataFromMetadata` would have no `files[0]` to load. A phone whose
		// only measurements are `hptfs[]` or `variants[]` entries keeps an empty
		// file list, so the fallback doesn't add a phantom variant beside them.
		// `file` is hand-authored, so an entry that is not a string is skipped, keeping
		// the others' indices for their suffixes.
		const files: unknown[] = Array.isArray(phone.file) ? phone.file : [phone.file];
		const fileVariants: PhoneFileVariant[] = this._hasPhoneFile(phone)
			? files.flatMap((file, i) => (typeof file === 'string' ? [buildFileVariant(file, i)] : []))
			: hptfEntries.length > 0 || !allowNameFallback
				? []
				: [buildFileVariant(baseName, 0)];

		// Each hptfs[] entry becomes its own variant alongside the file variants.
		// Entries are operator-authored, so a malformed one is skipped rather than
		// allowed to abort the whole phone book.
		const hptfVariants: PhoneFileVariant[] = hptfEntries
			.filter(
				(entry): entry is RawHpTFEntry =>
					typeof entry === 'object' && entry !== null && !Array.isArray(entry)
			)
			.map((entry) => {
				const suffix = this._suffixText(entry.suffix);
				const files = Array.isArray(entry.files) ? entry.files : [];
				return {
					suffix,
					fullName: (brandName + ' ' + baseName + ' ' + suffix).trim(),
					fileName: files[0] ?? baseName,
					sampleFiles: this._generateExplicitSampleFiles(files),
					sampleLabels: entry.labels ?? files,
					sampleDisplay: legacyHptfDisplay(entry.fillOnly ?? true),
					...(entry.description && { sampleDescription: entry.description })
				};
			});

		return [...fileVariants, ...hptfVariants];
	},

	/** Sample file references from explicit base filenames */
	_generateExplicitSampleFiles(fileNames: string[]): PhoneFileReference[] {
		return fileNames.map((f) => ({
			L: `${f} L.txt`,
			R: `${f} R.txt`
		}));
	},

	/** Generate sample file references for multi-sample measurements */
	_generateSampleFiles(fileName: string, sampleCount: number): PhoneFileReference[] {
		return Array.from({ length: sampleCount }, (_, i) => ({
			L: `${fileName} L${i + 1}.txt`,
			R: `${fileName} R${i + 1}.txt`,
			...(i === 0 && {
				fallback: { L: `${fileName} L.txt`, R: `${fileName} R.txt` }
			})
		}));
	},

	/** Get suffix for phone variants */
	_getSuffix(phone: RawPhoneData | string, index: number | null = null): string {
		if (typeof phone === 'string') {
			return '';
		}
		return Array.isArray(phone.file)
			? this._suffixInFileList(phone, phone.file, index)
			: this._suffixOfOneFile(phone, phone.file);
	},

	/** The suffix of entry `index` when `file` is an array. */
	_suffixInFileList(phone: RawPhoneData, files: string[], index: number | null): string {
		if (Array.isArray(phone.suffix) && index !== null) {
			// Distinguish "suffix explicitly empty" from "suffix missing".
			// An explicit "" is a valid "no suffix" intent — don't fall back to the
			// index (which would stringify to "0" and show up as a stray label).
			const entry = phone.suffix[index];
			return typeof entry === 'string' ? entry.trim() : String(index);
		} else if (typeof phone.suffix === 'string') {
			return phone.suffix.trim() || String(index);
		} else if (Array.isArray(phone.prefix) && index !== null) {
			return this._stripPrefix(files[index], phone.prefix[index]);
		} else if (typeof phone.prefix === 'string' && index !== null) {
			return this._stripPrefix(files[index], phone.prefix);
		} else {
			return '';
		}
	},

	/** The suffix when `file` is a single name, or missing. */
	_suffixOfOneFile(phone: RawPhoneData, file: string | undefined): string {
		if (typeof phone.suffix === 'string') {
			return phone.suffix.trim() || file?.trim() || '';
		} else if (typeof phone.prefix === 'string' && file) {
			return this._stripPrefix(file, phone.prefix);
		} else {
			return '';
		}
	},

	/**
	 * `file` without the operator's `prefix` pattern. An invalid pattern strips
	 * everything (`_warnInvalidPrefix` reports it) rather than throwing, which
	 * would stop the whole phone book from loading.
	 */
	_stripPrefix(file: string | undefined, pattern: string | undefined): string {
		try {
			return file?.replace(new RegExp(pattern ?? '', 'i'), '').trim() ?? '';
		} catch {
			return '';
		}
	}
};

export default MetadataParser;
