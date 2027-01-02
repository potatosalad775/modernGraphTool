import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import MetadataParser from './metadata-parser.js';
import { getConfigValue } from './config.js';
import type { BrandMetadata, TargetManifestEntry, RawPhoneData } from '#lib/types/data-types.js';

vi.mock(import('./config.js'), async (importOriginal) => ({
	...(await importOriginal()),
	getConfigValue: vi.fn()
}));

// ── Mock data factories ──────────────────────────────────────────────────────

function makeMockBrandData(): BrandMetadata[] {
	return [
		{
			brand: 'Sennheiser',
			phones: [
				{
					brand: 'Sennheiser',
					name: 'HD 600',
					identifier: 'Sennheiser HD 600',
					files: [
						{
							suffix: '',
							fullName: 'Sennheiser HD 600',
							files: { L: 'HD 600 L.txt', R: 'HD 600 R.txt' },
							fileName: 'HD 600'
						}
					]
				},
				{
					brand: 'Sennheiser',
					name: 'HD 800 S',
					identifier: 'Sennheiser HD 800 S',
					files: [
						{
							suffix: 'Stock',
							fullName: 'Sennheiser HD 800 S Stock',
							files: { L: 'HD 800 S Stock L.txt', R: 'HD 800 S Stock R.txt' },
							fileName: 'HD 800 S Stock'
						},
						{
							suffix: 'Modded',
							fullName: 'Sennheiser HD 800 S Modded',
							files: { L: 'HD 800 S Modded L.txt', R: 'HD 800 S Modded R.txt' },
							fileName: 'HD 800 S Modded'
						}
					]
				}
			]
		}
	];
}

function makeMockTargetData(): TargetManifestEntry[] {
	return [
		{ type: 'IEM', files: ['IEM Neutral Target', 'Harman IE 2019 Target'] },
		{ type: 'Headphone', files: ['Diffuse Field Target'] }
	];
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe('MetadataParser', () => {
	let warnSpy: ReturnType<typeof vi.spyOn>;
	const mockFetch = (book: unknown) => {
		vi.stubGlobal('fetch', async () => Response.json(book));
	};

	beforeEach(() => {
		warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
	});

	afterEach(() => {
		MetadataParser.phoneMetadata = null;
		MetadataParser.targetMetadata = null;
		vi.unstubAllGlobals();
		warnSpy.mockRestore();
	});

	// ── _generateSampleFiles ──────────────────────────────────────────────

	describe('_generateSampleFiles', () => {
		it('generates correct file references for 3 samples', () => {
			const result = MetadataParser._generateSampleFiles('Dunu Zen', 3);
			expect(result).toEqual([
				{
					L: 'Dunu Zen L1.txt',
					R: 'Dunu Zen R1.txt',
					fallback: { L: 'Dunu Zen L.txt', R: 'Dunu Zen R.txt' }
				},
				{ L: 'Dunu Zen L2.txt', R: 'Dunu Zen R2.txt' },
				{ L: 'Dunu Zen L3.txt', R: 'Dunu Zen R3.txt' }
			]);
		});
	});

	// ── _normalizeSampleSet ───────────────────────────────────────────────

	describe('_normalizeSampleSet', () => {
		it('rejects nonsense — null, zero, negatives, arrays', () => {
			expect(MetadataParser._normalizeSampleSet(undefined)).toBeNull();
			expect(MetadataParser._normalizeSampleSet(null)).toBeNull();
			expect(MetadataParser._normalizeSampleSet(0)).toBeNull();
			expect(MetadataParser._normalizeSampleSet(-3)).toBeNull();
			expect(MetadataParser._normalizeSampleSet([] as unknown as number)).toBeNull();
		});
	});

	// ── _getSuffix ────────────────────────────────────────────────────────

	describe('_getSuffix', () => {
		it('returns suffix at index from array suffix', () => {
			const phone: RawPhoneData = {
				name: 'Test',
				file: ['File A', 'File B'],
				suffix: ['Stock', 'Modded']
			};
			expect(MetadataParser._getSuffix(phone, 0)).toBe('Stock');
			expect(MetadataParser._getSuffix(phone, 1)).toBe('Modded');
		});

		it('returns empty string when suffix array entry is explicitly empty', () => {
			const phone: RawPhoneData = {
				name: 'Test',
				file: ['File A', 'File B'],
				suffix: ['', '']
			};
			expect(MetadataParser._getSuffix(phone, 0)).toBe('');
			expect(MetadataParser._getSuffix(phone, 1)).toBe('');
		});

		it('returns String(index) when suffix array entry is missing (undefined)', () => {
			const phone: RawPhoneData = {
				name: 'Test',
				file: ['File A', 'File B'],
				suffix: []
			};
			expect(MetadataParser._getSuffix(phone, 0)).toBe('0');
			expect(MetadataParser._getSuffix(phone, 1)).toBe('1');
		});

		it('returns trimmed string suffix for array file', () => {
			const phone: RawPhoneData = {
				name: 'Test',
				file: ['File A', 'File B'],
				suffix: ' Stock '
			};
			expect(MetadataParser._getSuffix(phone, 0)).toBe('Stock');
		});

		it('returns String(index) when string suffix is empty for array file', () => {
			const phone: RawPhoneData = {
				name: 'Test',
				file: ['File A', 'File B'],
				suffix: ''
			};
			expect(MetadataParser._getSuffix(phone, 0)).toBe('0');
		});

		it('strips array prefix from file name at given index', () => {
			const phone: RawPhoneData = {
				name: 'Test',
				file: ['Brand Test v1', 'Brand Test v2'],
				prefix: ['Brand Test ', 'Brand Test ']
			};
			expect(MetadataParser._getSuffix(phone, 0)).toBe('v1');
			expect(MetadataParser._getSuffix(phone, 1)).toBe('v2');
		});

		it('strips string prefix from file at index', () => {
			const phone: RawPhoneData = {
				name: 'Test',
				file: ['Brand Test v1', 'Brand Test v2'],
				prefix: 'Brand Test '
			};
			expect(MetadataParser._getSuffix(phone, 0)).toBe('v1');
			expect(MetadataParser._getSuffix(phone, 1)).toBe('v2');
		});

		it('returns empty string when no suffix or prefix for array file', () => {
			const phone: RawPhoneData = {
				name: 'Test',
				file: ['File A', 'File B']
			};
			expect(MetadataParser._getSuffix(phone, 0)).toBe('');
		});

		it('returns trimmed suffix for single-file phone', () => {
			const phone: RawPhoneData = {
				name: 'Test',
				file: 'Test File',
				suffix: ' Stock '
			};
			expect(MetadataParser._getSuffix(phone, 0)).toBe('Stock');
		});

		it('returns file as suffix when suffix is empty string for single file', () => {
			const phone: RawPhoneData = {
				name: 'Test',
				file: 'Test File',
				suffix: ''
			};
			expect(MetadataParser._getSuffix(phone, 0)).toBe('Test File');
		});

		it('strips string prefix from single file', () => {
			const phone: RawPhoneData = {
				name: 'Test',
				file: 'Brand Test v1',
				prefix: 'Brand Test '
			};
			expect(MetadataParser._getSuffix(phone, 0)).toBe('v1');
		});

		it('returns empty string for single file with no suffix/prefix', () => {
			const phone: RawPhoneData = {
				name: 'Test',
				file: 'Test File'
			};
			expect(MetadataParser._getSuffix(phone, 0)).toBe('');
		});
	});

	// ── searchFRInfoWithFullName ──────────────────────────────────────────

	describe('searchFRInfoWithFullName', () => {
		beforeEach(() => {
			MetadataParser.phoneMetadata = makeMockBrandData();
		});

		it('throws when phoneMetadata is null', () => {
			MetadataParser.phoneMetadata = null;
			expect(() => MetadataParser.searchFRInfoWithFullName('anything')).toThrow(
				'Phone metadata not loaded'
			);
		});

		it('matches by fullName case-insensitively', () => {
			const result = MetadataParser.searchFRInfoWithFullName('sennheiser hd 600');
			expect(result.identifier).toBe('Sennheiser HD 600');
		});

		it('matches by fileName case-insensitively', () => {
			const result = MetadataParser.searchFRInfoWithFullName('hd 600');
			expect(result.identifier).toBe('Sennheiser HD 600');
		});

		it('matches fileName with underscore normalization', () => {
			const result = MetadataParser.searchFRInfoWithFullName('HD_600');
			expect(result.identifier).toBe('Sennheiser HD 600');
		});

		it('falls back to identifier match', () => {
			const result = MetadataParser.searchFRInfoWithFullName('Sennheiser HD 800 S');
			expect(result.identifier).toBe('Sennheiser HD 800 S');
		});

		it('returns dispSuffix from matching file variant', () => {
			const result = MetadataParser.searchFRInfoWithFullName('Sennheiser HD 800 S Stock');
			expect(result.dispSuffix).toBe('Stock');
		});

		it('throws when no match found', () => {
			expect(() => MetadataParser.searchFRInfoWithFullName('NonExistent')).toThrow(
				'No such data found: NonExistent'
			);
		});
	});

	// ── searchTargetInfoWithFullName ──────────────────────────────────────

	describe('searchTargetInfoWithFullName', () => {
		beforeEach(() => {
			MetadataParser.targetMetadata = makeMockTargetData();
		});

		it('throws when targetMetadata is null', () => {
			MetadataParser.targetMetadata = null;
			expect(() => MetadataParser.searchTargetInfoWithFullName('anything')).toThrow(
				'Target metadata not loaded'
			);
		});

		it('finds target by normalized name', () => {
			const result = MetadataParser.searchTargetInfoWithFullName('IEM Neutral Target');
			expect(result.identifier).toBe('IEM Neutral Target');
		});

		it('auto-appends " Target" when missing', () => {
			const result = MetadataParser.searchTargetInfoWithFullName('IEM Neutral');
			expect(result.identifier).toBe('IEM Neutral Target');
		});

		it('does not stop at a target whose name ends the one asked for', () => {
			MetadataParser.targetMetadata = [
				{ type: 'Neutral', files: ['DF Target', 'ISO 11904-2 DF Target'] }
			];
			expect(MetadataParser.searchTargetInfoWithFullName('ISO 11904-2 DF').identifier).toBe(
				'ISO 11904-2 DF Target'
			);
			expect(() => MetadataParser.searchTargetInfoWithFullName('Brand Phone DF')).toThrow();
		});

		it('throws when target not found', () => {
			expect(() => MetadataParser.searchTargetInfoWithFullName('NonExistent')).toThrow(
				'No such target data found: NonExistent'
			);
		});
	});

	// ── getFRMetadata ─────────────────────────────────────────────────────

	describe('getFRMetadata', () => {
		beforeEach(() => {
			MetadataParser.phoneMetadata = makeMockBrandData();
		});

		it('returns phone metadata by identifier', () => {
			const result = MetadataParser.getFRMetadata('phone', 'Sennheiser HD 600');
			expect(result).toHaveProperty('identifier', 'Sennheiser HD 600');
			expect(result).toHaveProperty('brand', 'Sennheiser');
		});

		it('falls back to fullName search when identifier is a fullName', () => {
			const result = MetadataParser.getFRMetadata('phone', 'Sennheiser HD 800 S Stock');
			expect(result).toHaveProperty('identifier', 'Sennheiser HD 800 S');
		});

		it('returns target metadata structure for target type', () => {
			const result = MetadataParser.getFRMetadata('target', 'Harman IE 2019');
			expect(result).toEqual({
				identifier: 'Harman IE 2019',
				files: [{ files: 'Harman IE 2019.txt' }]
			});
		});

		it('throws when phone not found at all', () => {
			expect(() => MetadataParser.getFRMetadata('phone', 'NonExistent')).toThrow();
		});
	});

	// ── Sample sets: variants[] and the legacy forms ──────────────────────
	//
	// The two authoring forms must produce the SAME PhoneFileVariant[], because
	// everything downstream — fetch, process, render — reads only that.

	describe('sample sets', () => {
		const parse = async (book: unknown) => {
			mockFetch(book);
			return MetadataParser._fetchBookObject();
		};

		it('parses variants[] with a per-variant sample set', async () => {
			const result = await parse([
				{
					name: 'Sennheiser',
					phones: [
						{
							name: ['HD 600'],
							variants: [
								{ suffix: 'Stock', file: 'HD600 Stock' },
								{
									suffix: 'Leather Pad',
									file: 'HD600 Leather',
									samples: {
										count: 3,
										labels: ['Center', 'Front', 'Back'],
										display: ['avg', 'fill'],
										description: '(Positional Variance)'
									}
								}
							]
						}
					]
				}
			]);

			const [stock, leather] = result[0].phones[0].files;

			expect(stock.suffix).toBe('Stock');
			expect(stock.files).toEqual({ L: 'HD600 Stock L.txt', R: 'HD600 Stock R.txt' });
			expect(stock.sampleFiles).toBeUndefined();

			expect(leather.fullName).toBe('Sennheiser HD 600 Leather Pad');
			expect(leather.sampleFiles).toHaveLength(3);
			expect(leather.sampleFiles![0]).toEqual({
				L: 'HD600 Leather L1.txt',
				R: 'HD600 Leather R1.txt',
				fallback: { L: 'HD600 Leather L.txt', R: 'HD600 Leather R.txt' }
			});
			expect(leather.sampleLabels).toEqual(['Center', 'Front', 'Back']);
			expect(leather.sampleDisplay).toEqual(['avg', 'fill']);
			expect(leather.sampleDescription).toBe('(Positional Variance)');
		});

		it('expands the number shorthand inside a variant', async () => {
			const result = await parse([
				{
					name: 'Demo',
					phones: [{ name: ['X'], variants: [{ suffix: 'M', file: 'X Mod', samples: 4 }] }]
				}
			]);
			const variant = result[0].phones[0].files[0];
			expect(variant.sampleFiles).toHaveLength(4);
			expect(variant.sampleFiles![3]).toEqual({ L: 'X Mod L4.txt', R: 'X Mod R4.txt' });
			// No `display` declared → the config chain's default.
			expect(variant.sampleDisplay).toEqual(['avg']);
		});

		it('uses samples.files with no `file`, and then has no main L/R pair', async () => {
			const result = await parse([
				{
					name: 'Demo',
					phones: [
						{
							name: ['X'],
							variants: [
								{
									suffix: 'Suede',
									samples: { files: ['Suede Center', 'Suede Front'], display: ['fill'] }
								}
							]
						}
					]
				}
			]);
			const variant = result[0].phones[0].files[0];
			expect(variant.files).toBeUndefined();
			expect(variant.sampleFiles).toEqual([
				{ L: 'Suede Center L.txt', R: 'Suede Center R.txt' },
				{ L: 'Suede Front L.txt', R: 'Suede Front R.txt' }
			]);
			// Labels default to the filenames when none are given.
			expect(variant.sampleLabels).toEqual(['Suede Center', 'Suede Front']);
			expect(variant.sampleDisplay).toEqual(['fill']);
		});

		it('falls back to brand.defaultSamples for count and display', async () => {
			const result = await parse([
				{
					name: 'Demo',
					defaultSamples: { count: 5, display: ['avg', 'curves'] },
					phones: [{ name: ['X'], variants: [{ suffix: 'A', file: 'X A' }] }]
				}
			]);
			const variant = result[0].phones[0].files[0];
			expect(variant.sampleFiles).toHaveLength(5);
			expect(variant.sampleDisplay).toEqual(['avg', 'curves']);
		});

		it('takes the fill range from the variant, else the brand, else min/max', async () => {
			const variants = [
				{ suffix: 'A', file: 'X A', samples: { count: 2, fillRange: 'minmax' } },
				{ suffix: 'B', file: 'X B', samples: { count: 2, fillRange: 'widest' } },
				{ suffix: 'C', file: 'X C', samples: 2 }
			];
			const phones = [
				{ name: ['X'], variants },
				{ name: ['Y'], samples: 2 }
			];
			const ranges = async (defaultSamples?: object) => {
				const [brand] = await parse([{ name: 'Demo', defaultSamples, phones }]);
				return brand.phones.flatMap((phone) => phone.files.map((file) => file.sampleFillRange));
			};
			expect(await ranges({ fillRange: 'percentile' })).toEqual([
				'minmax',
				'percentile',
				'percentile',
				'percentile'
			]);
			expect(await ranges()).toEqual(['minmax', 'minmax', 'minmax', 'minmax']);
		});

		it('takes the alignment from the variant, else the brand, else none', async () => {
			const variants = [
				{ suffix: 'A', file: 'X A', samples: { count: 2, align: 'none' } },
				{ suffix: 'B', file: 'X B', samples: { count: 2, align: 1000 } },
				{ suffix: 'C', file: 'X C', samples: { count: 2, align: 5 } },
				{ suffix: 'D', file: 'X D', samples: { count: 2, align: '500' } }
			];
			const phones = [
				{ name: ['X'], variants },
				{ name: ['Y'], samples: 2 },
				{ name: ['Z'], hptfs: [{ files: ['Z 1', 'Z 2'] }] }
			];
			const aligns = async (defaultSamples?: object) => {
				const [brand] = await parse([{ name: 'Demo', defaultSamples, phones }]);
				return brand.phones.flatMap((phone) => phone.files.map((file) => file.sampleAlign));
			};
			expect(await aligns({ align: 'mid' })).toEqual(['none', 1000, 'mid', 500, 'mid', 'mid']);
			expect(await aligns()).toEqual(['none', 1000, 'none', 500, 'none', 'none']);
		});

		it('lets a variant override the brand default', async () => {
			const result = await parse([
				{
					name: 'Demo',
					defaultSamples: 5,
					phones: [{ name: ['X'], variants: [{ suffix: 'A', file: 'X A', samples: { count: 2 } }] }]
				}
			]);
			expect(result[0].phones[0].files[0].sampleFiles).toHaveLength(2);
		});

		it('treats a default count of 1 as "no sample set"', async () => {
			const result = await parse([
				{
					name: 'Demo',
					defaultSamples: 1,
					phones: [{ name: ['X'], variants: [{ suffix: 'A', file: 'X A' }] }]
				}
			]);
			expect(result[0].phones[0].files[0].sampleFiles).toBeUndefined();
		});

		it('honours an explicit count of 1 as the numbered layout', async () => {
			const result = await parse([
				{
					name: 'Demo',
					phones: [{ name: ['X'], variants: [{ suffix: 'A', file: 'X A', samples: 1 }] }]
				}
			]);
			expect(result[0].phones[0].files[0].sampleFiles).toEqual([
				{ L: 'X A L1.txt', R: 'X A R1.txt', fallback: { L: 'X A L.txt', R: 'X A R.txt' } }
			]);
		});

		it('appends a variants[] entry that names no already-declared file', async () => {
			// Three eartip variants in the CrinGraph dialect plus one sample set added through
			// variants[]: all four belong in the selector.
			const result = await parse([
				{
					name: 'Letshuoer',
					phones: [
						{
							name: ['Soloist'],
							file: [
								'Letshuoer Soloist s1 Stock white',
								'Letshuoer Soloist s1 KZ Starline IO',
								'Letshuoer Soloist s1 SpinFit CP145'
							],
							prefix: 'Letshuoer Soloist s1',
							variants: [
								{
									suffix: 'Insertion Depth Variance',
									samples: {
										files: [
											'Letshuoer Soloist s1 KZ Starline IO 7k',
											'Letshuoer Soloist s1 KZ Starline IO',
											'Letshuoer Soloist s1 KZ Starline IO 9k'
										],
										labels: ['7 kHz', '8 kHz', '9 kHz'],
										display: ['avg', 'fill']
									}
								}
							]
						}
					]
				}
			]);

			const files = result[0].phones[0].files;
			expect(files.map((f) => f.suffix)).toEqual([
				'Stock white',
				'KZ Starline IO',
				'SpinFit CP145',
				'Insertion Depth Variance'
			]);
			// The eartip variants keep their plain L/R pairs and gain no runs.
			expect(files[0].files).toEqual({
				L: 'Letshuoer Soloist s1 Stock white L.txt',
				R: 'Letshuoer Soloist s1 Stock white R.txt'
			});
			expect(files[0].sampleFiles).toBeUndefined();
			expect(files[3].sampleFiles).toHaveLength(3);
			expect(files[3].sampleLabels).toEqual(['7 kHz', '8 kHz', '9 kHz']);
			expect(files[3].sampleDisplay).toEqual(['avg', 'fill']);
		});

		it('replaces a legacy variant in place when a variants[] entry names its file', async () => {
			const result = await parse([
				{
					name: 'Demo',
					phones: [
						{
							name: ['X'],
							file: ['X Stock', 'X Mod'],
							suffix: ['Stock', 'Mod'],
							variants: [{ suffix: 'Stock', file: 'X Stock', samples: 3 }]
						}
					]
				}
			]);

			// Upgraded rather than duplicated, and still at index 0 — so the phone's
			// default curve doesn't move when a sample set is added to it.
			const files = result[0].phones[0].files;
			expect(files).toHaveLength(2);
			expect(files.map((f) => f.suffix)).toEqual(['Stock', 'Mod']);
			expect(files[0].sampleFiles).toHaveLength(3);
			expect(files[1].sampleFiles).toBeUndefined();
		});

		it('keeps variants[] entries that share a first sample file', async () => {
			// Both sets derive fileName from samples.files[0]; the second must not
			// overwrite the first.
			const result = await parse([
				{
					name: 'Demo',
					phones: [
						{
							name: ['X'],
							variants: [
								{ suffix: 'Pads', samples: { files: ['Center', 'Front', 'Back'] } },
								{ suffix: 'Pads (Curves)', samples: { files: ['Center', 'Front'] } }
							]
						}
					]
				}
			]);
			expect(result[0].phones[0].files.map((f) => f.suffix)).toEqual(['Pads', 'Pads (Curves)']);
		});

		it('lets each legacy variant be replaced only once', async () => {
			const result = await parse([
				{
					name: 'Demo',
					phones: [
						{
							name: ['X'],
							file: ['X Stock'],
							suffix: ['Stock'],
							variants: [
								{ suffix: 'Stock', file: 'X Stock', samples: 3 },
								{ suffix: 'Stock Again', file: 'X Stock' }
							]
						}
					]
				}
			]);
			const files = result[0].phones[0].files;
			expect(files.map((f) => f.suffix)).toEqual(['Stock', 'Stock Again']);
			expect(files[0].sampleFiles).toHaveLength(3);
		});

		it('keeps a variant description apart from the set caption', async () => {
			const result = await parse([
				{
					name: 'Demo',
					phones: [
						{
							name: ['X'],
							file: ['X Stock', 'X Mod'],
							suffix: ['Stock', 'Mod'],
							variants: [
								{
									suffix: 'Stock',
									file: 'X Stock',
									description: '  Foam tips, deep insertion  ',
									samples: { count: 3, description: '(Insertion Depth)' }
								},
								{ suffix: 'Bass Port Taped', file: 'X Taped', description: 'Port fully sealed' },
								{ suffix: 'Blank', file: 'X Blank', description: '   ' }
							]
						}
					]
				}
			]);

			const [stock, mod, taped, blank] = result[0].phones[0].files;
			// The in-place upgrade carries the description along with the set.
			expect(stock.description).toBe('Foam tips, deep insertion');
			expect(stock.sampleDescription).toBe('(Insertion Depth)');
			expect(mod.description).toBeUndefined();
			// A plain pair has no set caption but can still describe itself.
			expect(taped.description).toBe('Port fully sealed');
			expect(taped.sampleDescription).toBeUndefined();
			expect(blank.description).toBeUndefined();
		});

		it('composes variants[] with hptfs[] entries too', async () => {
			const result = await parse([
				{
					name: 'Demo',
					phones: [
						{
							name: ['X'],
							file: ['X Main'],
							suffix: ['Main'],
							hptfs: [{ suffix: 'Leather Pad', files: ['Center', 'Front'] }],
							variants: [{ suffix: 'Suede Pad', samples: { files: ['Suede A', 'Suede B'] } }]
						}
					]
				}
			]);
			expect(result[0].phones[0].files.map((f) => f.suffix)).toEqual([
				'Main',
				'Leather Pad',
				'Suede Pad'
			]);
		});

		describe('an object phone without a phone-level file', () => {
			const book = (phone: Record<string, unknown>) => [{ name: 'Demo', phones: [phone] }];

			it('warns once, naming the phone, and still loads it', async () => {
				const result = await parse(book({ name: ['X'], variants: [{ suffix: 'A', file: 'X A' }] }));
				expect(warnSpy).toHaveBeenCalledTimes(1);
				expect(warnSpy.mock.calls[0][0]).toContain('"Demo X"');
				expect(warnSpy.mock.calls[0][0]).toContain('"file"');
				expect(result[0].phones[0].files.map((f) => f.suffix)).toEqual(['A']);
			});

			it('warns for an empty file string or array too', async () => {
				const variants = [{ suffix: 'A', file: 'X A' }];
				await parse(book({ name: ['X'], file: '', variants }));
				await parse(book({ name: ['X'], file: [], variants }));
				expect(warnSpy).toHaveBeenCalledTimes(2);
			});

			it('treats a file that is neither a string nor an array, or is blank, as missing', async () => {
				for (const file of [42, '   ']) {
					const result = await parse(
						book({ name: ['X'], file, variants: [{ suffix: 'A', file: 'X A' }] })
					);
					expect(result[0].phones[0].files.map((f) => f.fileName)).toEqual(['X A']);
				}
				expect(warnSpy).toHaveBeenCalledTimes(2);
				expect(warnSpy.mock.calls[0][0]).toContain('without a phone-level "file"');
			});

			it('skips a file[] entry that is not a string, keeping the suffixes aligned', async () => {
				const result = await parse(
					book({ name: ['X'], file: ['X A', 42, 'X C'], suffix: ['A', 'B', 'C'] })
				);
				expect(result[0].phones[0].files.map((f) => [f.suffix, f.fileName])).toEqual([
					['A', 'X A'],
					['C', 'X C']
				]);
			});

			it('warns for any object phone without one, hptfs-only or name-only', async () => {
				await parse(book({ name: ['X'], hptfs: [{ suffix: 'Pads', files: ['P1', 'P2'] }] }));
				await parse(book({ name: 'X', reviewScore: 4 }));
				expect(warnSpy).toHaveBeenCalledTimes(2);
			});

			it('does not warn when the phone has both file and variants[]', async () => {
				await parse(
					book({ name: ['X'], file: ['X A'], variants: [{ suffix: 'A', file: 'X A', samples: 3 }] })
				);
				expect(warnSpy).not.toHaveBeenCalled();
			});

			// The phone_book.json Editor exports this mirror (`fileMirror` in
			// docs/src/utils/phoneBookConverter.ts) and relies on it being a no-op here.
			it('parses a mirrored phone exactly like the same phone without the mirror', async () => {
				const variants = [
					{ suffix: 'Pads', samples: { files: ['Pad A', 'Pad B'] } },
					{ suffix: 'Stock', file: 'X' },
					{ suffix: 'Runs', file: 'X', samples: 3 },
					{ suffix: 'More Pads', samples: { files: ['Pad A', 'Pad C'] } }
				];
				const bare = await parse(book({ name: ['X'], variants }));
				const mirrored = await parse(
					book({ name: ['X'], file: ['Pad A', 'X'], suffix: ['Pads', 'Stock'], variants })
				);
				expect(mirrored[0].phones[0].files).toEqual(bare[0].phones[0].files);
			});
		});

		describe('the order of variants[] against file', () => {
			const book = (phone: Record<string, unknown>) => [{ name: 'Demo', phones: [phone] }];
			const variants = [
				{ suffix: 'Pads', samples: { files: ['Pad 1', 'Pad 2'] } },
				{ suffix: 'A', file: 'X A' },
				{ suffix: 'B', file: 'X B' }
			];
			const order = (result: Awaited<ReturnType<typeof parse>>) =>
				result[0].phones[0].files.map((f) => f.suffix);

			it('follows variants[] once it names every file', async () => {
				const result = await parse(book({ name: ['X'], file: ['X B', 'X A'], variants }));
				expect(order(result)).toEqual(['Pads', 'A', 'B']);
			});

			it('keeps the file order while variants[] leaves a file out', async () => {
				const result = await parse(
					book({
						name: ['X'],
						file: ['X A', 'X B'],
						suffix: ['A', 'B'],
						variants: variants.slice(0, 2)
					})
				);
				expect(order(result)).toEqual(['A', 'B', 'Pads']);
				expect(warnSpy).not.toHaveBeenCalled();
			});

			it('warns when the default curve is not the first file', async () => {
				await parse(book({ name: ['X'], file: ['X A', 'X B'], variants }));
				expect(warnSpy).toHaveBeenCalledTimes(1);
				expect(warnSpy.mock.calls[0][0]).toContain('"Demo X"');
				expect(warnSpy.mock.calls[0][0]).toContain('"Pad 1"');
				expect(warnSpy.mock.calls[0][0]).toContain('"X A"');
			});

			it('does not warn once file starts with the first variant', async () => {
				const result = await parse(book({ name: ['X'], file: ['Pad 1', 'X A', 'X B'], variants }));
				expect(warnSpy).not.toHaveBeenCalled();
				expect(order(result)).toEqual(['Pads', 'A', 'B']);
			});
		});

		it('normalizes legacy phone-level samples to the same shape as variants[]', async () => {
			const legacy = await parse([
				{ name: 'Demo', phones: [{ name: ['X'], file: ['X A'], suffix: ['A'], samples: 3 }] }
			]);
			const modern = await parse([
				{
					name: 'Demo',
					phones: [{ name: ['X'], variants: [{ suffix: 'A', file: 'X A', samples: 3 }] }]
				}
			]);
			expect(legacy[0].phones[0].files).toEqual(modern[0].phones[0].files);
		});

		it('draws legacy phone-level samples as the site and the brand ask', async () => {
			vi.mocked(getConfigValue).mockImplementation((path) =>
				path === 'SAMPLES.DEFAULT_DISPLAY' ? ['avg', 'curves'] : undefined
			);
			const phones = [{ name: ['X'], file: ['X A'], suffix: ['A'], samples: 3 }];
			const result = await parse([
				{ name: 'Site default', phones },
				{ name: 'Brand default', phones, defaultSamples: { display: ['fill'] } }
			]);
			vi.mocked(getConfigValue).mockReset();

			expect(result.map((brand) => brand.phones[0].files[0].sampleDisplay)).toEqual([
				['avg', 'curves'],
				['fill']
			]);
		});

		it('reads a variant suffix that is not a string', async () => {
			const result = await parse([
				{
					name: 'Demo',
					phones: [
						{ name: 'X', file: 'X', variants: [{ suffix: 2, file: 'X 2' }] },
						{ name: 'Y', file: 'Y', variants: [{ suffix: {}, file: 'Y' }] }
					]
				}
			]);
			expect(result[0].phones.map((phone) => phone.files.map((f) => f.suffix))).toEqual([
				['', '2'],
				['']
			]);
		});

		it('normalizes each legacy hptfs entry into its own variant', async () => {
			const result = await parse([
				{
					name: 'Demo',
					phones: [
						{
							name: ['X'],
							file: ['X Main'],
							suffix: ['Main'],
							hptfs: [
								{
									suffix: 'Leather Pad',
									files: ['Center', 'Front'],
									labels: ['C', 'F'],
									description: '(Positional Variance)'
								},
								{ suffix: 'With Curves', files: ['Up', 'Down'], fillOnly: false }
							]
						}
					]
				}
			]);

			const files = result[0].phones[0].files;
			expect(files.map((f) => f.suffix)).toEqual(['Main', 'Leather Pad', 'With Curves']);

			const leather = files[1];
			expect(leather.files).toBeUndefined();
			expect(leather.sampleFiles).toEqual([
				{ L: 'Center L.txt', R: 'Center R.txt' },
				{ L: 'Front L.txt', R: 'Front R.txt' }
			]);
			expect(leather.sampleLabels).toEqual(['C', 'F']);
			expect(leather.sampleDescription).toBe('(Positional Variance)');
			// fillOnly defaults true → average + fill, no per-run curves.
			expect(leather.sampleDisplay).toEqual(['avg', 'fill']);

			// fillOnly: false additionally exposes the per-run curves.
			expect(files[2].sampleDisplay).toEqual(['avg', 'curves', 'fill']);
			expect(files[2].sampleLabels).toEqual(['Up', 'Down']);
		});
	});

	describe("a brand's suffix", () => {
		const load = async (book: unknown, show?: boolean) => {
			vi.mocked(getConfigValue).mockImplementation((path) =>
				path === 'INTERFACE.SHOW_BRAND_SUFFIX_IN_DEVICE_NAME' ? show : undefined
			);
			mockFetch(book);
			MetadataParser.phoneMetadata = await MetadataParser._fetchBookObject();
			return MetadataParser.phoneMetadata;
		};
		const book = [
			{
				name: 'Sivga',
				suffix: 'Audio',
				phones: ['Luan', { name: 'Oriole', file: ['A', 'B'], suffix: ['', 'Foam'] }]
			},
			{ name: 'Grell', phones: ['OAE2'] }
		];

		afterEach(() => {
			MetadataParser.phoneMetadata = null;
			vi.mocked(getConfigValue).mockReset();
		});

		it('is in the brand and the identifier, and left out of the shown name by default', async () => {
			const [sivga, grell] = await load(book);
			expect(sivga.brand).toBe('Sivga Audio');
			expect(sivga.phones[0]).toMatchObject({
				identifier: 'Sivga Audio Luan',
				dispName: 'Sivga Luan'
			});
			expect(grell.phones[0]).not.toHaveProperty('dispName');
		});

		it('stays in the shown name with SHOW_BRAND_SUFFIX_IN_DEVICE_NAME', async () => {
			const [sivga] = await load(book, true);
			expect(sivga.phones[0].identifier).toBe('Sivga Audio Luan');
			expect(sivga.phones[0]).not.toHaveProperty('dispName');
		});

		it.each([
			['Sivga Audio Oriole', ''],
			['Sivga Audio Oriole Foam', 'Foam'],
			['sivga oriole', ''],
			['Sivga Oriole Foam', 'Foam']
		])('finds a device by "%s"', async (name, dispSuffix) => {
			await load(book);
			expect(MetadataParser.searchFRInfoWithFullName(name)).toMatchObject({
				identifier: 'Sivga Audio Oriole',
				dispSuffix
			});
		});

		it('prefers a full name over another device shown by that name', async () => {
			await load([...book, { name: 'Sivga', phones: ['Luan'] }]);
			expect(MetadataParser.searchFRInfoWithFullName('Sivga Luan').identifier).toBe('Sivga Luan');
		});
	});

	// ── _fetchBookObject — invalid entry tolerance ────────────────────────

	describe('_fetchBookObject — invalid entry tolerance', () => {
		it('skips a brand whose "phones" is null and keeps remaining brands', async () => {
			mockFetch([
				{ name: 'brand', phones: null },
				{ name: 'Sennheiser', phones: ['HD 600'] }
			]);

			const result = await MetadataParser._fetchBookObject();

			// Bad brand becomes an empty-phones brand entry; good brand still loads.
			expect(result).toHaveLength(2);
			expect(result[0]).toEqual({ brand: 'brand', phones: [] });
			expect(result[1].brand).toBe('Sennheiser');
			expect(result[1].phones).toHaveLength(1);
			expect(result[1].phones[0].identifier).toBe('Sennheiser HD 600');
			expect(warnSpy).toHaveBeenCalled();
		});

		it('returns [] when the top-level JSON is not an array', async () => {
			mockFetch({ not: 'an array' });

			const result = await MetadataParser._fetchBookObject();

			expect(result).toEqual([]);
			expect(warnSpy).toHaveBeenCalled();
		});

		it('skips brand entries that are null or non-object', async () => {
			mockFetch([null, 'not an object', { name: 'Moondrop', phones: ['Blessing 3'] }]);

			const result = await MetadataParser._fetchBookObject();

			expect(result).toHaveLength(1);
			expect(result[0].brand).toBe('Moondrop');
			expect(warnSpy).toHaveBeenCalledTimes(2);
		});

		it('skips brand entries with no name', async () => {
			mockFetch([{ phones: ['Orphan'] }, { name: 'Sennheiser', phones: ['HD 600'] }]);

			const result = await MetadataParser._fetchBookObject();

			expect(result).toHaveLength(1);
			expect(result[0].brand).toBe('Sennheiser');
		});

		it('loads the book past a prefix that is not a valid regular expression', async () => {
			mockFetch([
				{
					name: 'Moondrop',
					phones: [{ name: ['Chu 2'], file: ['Chu (2 Foam'], prefix: 'Chu (2' }, 'Aria']
				}
			]);

			const result = await MetadataParser._fetchBookObject();

			expect(result[0].phones.map((p) => p.identifier)).toEqual([
				'Moondrop Chu 2',
				'Moondrop Aria'
			]);
			expect(result[0].phones[0].files[0].suffix).toBe('');
			expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('"Chu (2"'));
		});

		it('skips invalid phone entries within a brand and keeps the rest', async () => {
			mockFetch([
				{
					name: 'Sennheiser',
					phones: [null, 'HD 600', 42, { name: 'HD 800 S', file: 'HD 800 S' }]
				}
			]);

			const result = await MetadataParser._fetchBookObject();

			expect(result).toHaveLength(1);
			const phones = result[0].phones;
			// null and 42 are skipped → 2 valid entries remain.
			expect(phones).toHaveLength(2);
			expect(phones[0].identifier).toBe('Sennheiser HD 600');
			expect(phones[1].identifier).toBe('Sennheiser HD 800 S');
		});
	});

	// ── phone-level `links` ───────────────────────────────────────────────

	describe('_fetchBookObject — links', () => {
		const parsePhone = async (phone: unknown) => {
			mockFetch([{ name: 'Sennheiser', phones: [phone] }]);
			const result = await MetadataParser._fetchBookObject();
			return result[0].phones[0];
		};

		it('keeps a list of labelled links in order', async () => {
			const phone = await parsePhone({
				name: 'HD 600',
				file: 'HD 600',
				links: [
					{ label: 'Amazon', url: 'https://amazon.example/hd600' },
					{ label: 'Local Shop', url: 'https://shop.example/hd600' }
				]
			});

			expect(phone.links).toEqual([
				{ label: 'Amazon', url: 'https://amazon.example/hd600' },
				{ label: 'Local Shop', url: 'https://shop.example/hd600' }
			]);
		});

		it('drops individual malformed entries but keeps the valid ones', async () => {
			const phone = await parsePhone({
				name: 'HD 600',
				file: 'HD 600',
				links: [
					{ label: 'Good', url: 'https://a.example' },
					{ label: 'No URL' },
					{ url: 'https://b.example' },
					'not an object',
					{ label: 'Unsafe', url: 'javascript:alert(1)' }
				]
			});

			expect(phone.links).toEqual([{ label: 'Good', url: 'https://a.example' }]);
			expect(warnSpy).toHaveBeenCalled();
		});

		it('flattens markup in a label to plain text', async () => {
			const phone = await parsePhone({
				name: 'HD 600',
				file: 'HD 600',
				links: [{ label: '<b>Shop</b> <script>alert(1)</script>now', url: 'https://a.example' }]
			});

			expect(phone.links).toEqual([{ label: 'Shop now', url: 'https://a.example' }]);
		});

		it('leaves links undefined when absent, empty, or not an array', async () => {
			expect((await parsePhone({ name: 'A', file: 'A' })).links).toBeUndefined();
			expect((await parsePhone({ name: 'B', file: 'B', links: [] })).links).toBeUndefined();
			expect(
				(await parsePhone({ name: 'C', file: 'C', links: 'https://a.example' })).links
			).toBeUndefined();
			expect(warnSpy).toHaveBeenCalled();
		});

		it('keeps safe reviewLink / shopLink, relative ones included (same policy as links[])', async () => {
			const phone = await parsePhone({
				name: 'HD 600',
				file: 'HD 600',
				reviewLink: 'https://review.example/hd600',
				shopLink: '/shop/hd600'
			});

			expect(phone.reviewLink).toBe('https://review.example/hd600');
			expect(phone.shopLink).toBe('/shop/hd600');
		});

		it('leaves a query string alone: a link is a JSON value, not HTML', async () => {
			const url = 'https://shop.example/item?ref=squig&tab=reviews&lt=5&amp=1&colon=2';
			const phone = await parsePhone({
				name: 'HD 600',
				file: 'HD 600',
				reviewLink: url,
				shopLink: url,
				links: [{ label: 'Shop', url }]
			});

			expect(phone.reviewLink).toBe(url);
			expect(phone.shopLink).toBe(url);
			expect(phone.links).toEqual([{ label: 'Shop', url }]);
		});

		it('drops an unsafe reviewLink / shopLink but keeps the entry and its other fields', async () => {
			for (const bad of ['javascript:alert(1)', 'java\nscript:alert(1)']) {
				const phone = await parsePhone({
					name: 'HD 600',
					file: 'HD 600',
					reviewLink: bad,
					shopLink: bad,
					price: '$400',
					reviewScore: 4
				});

				expect(phone.reviewLink, bad).toBeUndefined();
				expect(phone.shopLink, bad).toBeUndefined();
				expect(phone.name).toBe('HD 600');
				expect(phone.price).toBe('$400');
				expect(phone.reviewScore).toBe(4);
			}
		});

		it('drops a non-string reviewLink / shopLink', async () => {
			const phone = await parsePhone({
				name: 'HD 600',
				file: 'HD 600',
				reviewLink: { href: 'https://a.example' },
				shopLink: ['https://a.example']
			});

			expect(phone.reviewLink).toBeUndefined();
			expect(phone.shopLink).toBeUndefined();
		});

		it('keeps only a string or finite number for price and reviewScore', async () => {
			const ok = await parsePhone({
				name: 'A',
				file: 'A',
				price: '$99',
				reviewScore: 'A+'
			});
			expect(ok.price).toBe('$99');
			expect(ok.reviewScore).toBe('A+');

			const numeric = await parsePhone({ name: 'B', file: 'B', price: 99, reviewScore: 4.5 });
			expect(numeric.price).toBe('99');
			expect(numeric.reviewScore).toBe(4.5);

			for (const bad of [{ x: 1 }, ['a'], true, null, NaN, Infinity, '']) {
				const phone = await parsePhone({ name: 'C', file: 'C', price: bad, reviewScore: bad });
				expect(phone.price).toBeUndefined();
				expect(phone.reviewScore).toBeUndefined();
			}
		});

		it('leaves description untouched — sanitizing is a render-time concern', async () => {
			const phone = await parsePhone({
				name: 'HD 600',
				file: 'HD 600',
				description: 'B&K5128 unit available <a href="https://x.example">here</a>'
			});

			expect(phone.description).toBe('B&K5128 unit available <a href="https://x.example">here</a>');
		});
	});

	describe('_fetchBookObject — repeated suffixes', () => {
		const parseBook = async (phone: unknown) => {
			mockFetch([{ name: 'Sennheiser', phones: [phone] }]);
			return MetadataParser._fetchBookObject();
		};
		const parseVariants = async (phone: unknown) =>
			(await parseBook(phone))[0].phones[0].files.map((v) => [v.suffix, v.fullName, v.fileName]);

		it('numbers a file[] with neither suffix nor prefix, keeping the first as is', async () => {
			expect(await parseVariants({ name: 'HD 600', file: ['A', 'B', 'C'] })).toEqual([
				['', 'Sennheiser HD 600', 'A'],
				['2', 'Sennheiser HD 600 2', 'B'],
				['3', 'Sennheiser HD 600 3', 'C']
			]);
			expect(warnSpy).toHaveBeenCalledTimes(2);
		});

		it('appends the counter to a repeated non-empty suffix', async () => {
			expect(
				await parseVariants({
					name: 'HD 600',
					file: ['A', 'B'],
					suffix: ['Foam', 'Foam']
				})
			).toEqual([
				['Foam', 'Sennheiser HD 600 Foam', 'A'],
				['Foam 2', 'Sennheiser HD 600 Foam 2', 'B']
			]);
		});

		it('skips a counter another variant already uses', async () => {
			const suffixes = (
				await parseVariants({ name: 'HD 600', file: ['A', 'B', 'C'], suffix: ['', '2', ''] })
			).map(([suffix]) => suffix);
			expect(suffixes).toEqual(['', '2', '3']);
		});

		it('covers variants[] entries without a suffix', async () => {
			const suffixes = (
				await parseVariants({ name: 'HD 600', variants: [{ file: 'A' }, { file: 'B' }] })
			).map(([suffix]) => suffix);
			expect(suffixes).toEqual(['', '2']);
		});

		it('leaves distinct suffixes untouched', async () => {
			await parseVariants({ name: 'HD 600', file: ['A', 'B'], suffix: ['Stock', 'Modded'] });
			expect(warnSpy).not.toHaveBeenCalled();
		});

		describe('a repeat told apart by its note', () => {
			const book = (variants: unknown[]) => parseBook({ name: 'HD 600', file: 'A', variants });
			const parsePhone = async (variants: unknown[]) => (await book(variants))[0].phones[0];
			const shape = (files: { suffix: string; label?: string }[]) =>
				files.map(({ suffix, label }) => ({ suffix, label }));

			it('keeps the counter as its address and the authored suffix as its label', async () => {
				const phone = await parsePhone([
					{ suffix: 'Foam', file: 'A' },
					{ suffix: 'Foam', file: 'B', samples: { count: 3, description: 'insertion depth' } }
				]);
				expect(shape(phone.files)).toEqual([
					{ suffix: 'Foam', label: undefined },
					{ suffix: 'Foam 2', label: 'Foam' }
				]);
				expect(phone.files[1].fullName).toBe('Sennheiser HD 600 Foam 2');
				expect(warnSpy).toHaveBeenCalledWith(
					expect.stringContaining('showing it as "Foam (insertion depth)", addressed as "Foam 2"')
				);
			});

			it('still resolves a share link to the counter', async () => {
				MetadataParser.phoneMetadata = await book([
					{ suffix: 'Foam', file: 'A' },
					{ suffix: 'Foam', file: 'B', description: 'Deep insertion' }
				]);
				const found = MetadataParser.searchFRInfoWithFullName('Sennheiser HD 600 Foam 2');
				expect(found.dispSuffix).toBe('Foam 2');
			});

			it('shows the counter for a repeat with no note', async () => {
				const phone = await parsePhone([
					{ suffix: 'Foam', file: 'A', description: 'Shallow' },
					{ suffix: 'Foam', file: 'B' }
				]);
				expect(shape(phone.files)).toEqual([
					{ suffix: 'Foam', label: undefined },
					{ suffix: 'Foam 2', label: undefined }
				]);
				expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('showing it as "Foam 2".'));
			});

			it('shows the counter for a note another variant of the suffix already shows', async () => {
				const phone = await parsePhone([
					{ suffix: 'Foam', file: 'A', description: 'Deep' },
					{ suffix: 'Foam', file: 'B', description: 'Deep' },
					{ suffix: 'Foam', file: 'C', description: 'Shallow' },
					{ suffix: 'Foam', file: 'D', description: 'Shallow' }
				]);
				expect(shape(phone.files)).toEqual([
					{ suffix: 'Foam', label: undefined },
					{ suffix: 'Foam 2', label: undefined },
					{ suffix: 'Foam 3', label: 'Foam' },
					{ suffix: 'Foam 4', label: undefined }
				]);
			});

			it('shows the counter when the name it would show is already a suffix', async () => {
				const phone = await parsePhone([
					{ suffix: 'Foam', file: 'A' },
					{ suffix: 'Foam', file: 'B', description: 'Deep' },
					{ suffix: 'Foam (Deep)', file: 'C' }
				]);
				expect(shape(phone.files)).toEqual([
					{ suffix: 'Foam', label: undefined },
					{ suffix: 'Foam 2', label: undefined },
					{ suffix: 'Foam (Deep)', label: undefined }
				]);
			});

			it("shows the counter when the name is the first holder's suffix and set caption", async () => {
				const phone = await parsePhone([
					{
						suffix: 'Foam',
						file: 'A',
						description: 'Long text',
						samples: { count: 3, description: '(deep)' }
					},
					{ suffix: 'Foam', file: 'B', description: 'deep' }
				]);
				expect(shape(phone.files)).toEqual([
					{ suffix: 'Foam', label: undefined },
					{ suffix: 'Foam 2', label: undefined }
				]);
			});

			it('reads a note with and without parentheses as the same note', async () => {
				const phone = await parsePhone([
					{ suffix: 'Foam', file: 'A', description: 'deep' },
					{ suffix: 'Foam', file: 'B', description: '(deep)' }
				]);
				expect(shape(phone.files)[1]).toEqual({ suffix: 'Foam 2', label: undefined });
			});
		});
	});
});
