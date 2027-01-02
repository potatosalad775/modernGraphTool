import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resolveI18nValue, getNestedValue, uniqueBy, foldTargetManifest } from './config.js';

describe('uniqueBy', () => {
	let warnSpy: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
	});
	afterEach(() => warnSpy.mockRestore());

	it('keeps the first entry for each key, in order', () => {
		const links = [
			{ URL: 'a', TITLE: 'A' },
			{ URL: 'b', TITLE: 'B' },
			{ URL: 'a', TITLE: 'A again' }
		];
		expect(uniqueBy(links, (link) => link.URL, 'link')).toEqual(links.slice(0, 2));
		expect(warnSpy).toHaveBeenCalledOnce();
	});

	it('passes a list without repeats through silently', () => {
		expect(uniqueBy([1, 2, 3], (n) => n, 'n')).toEqual([1, 2, 3]);
		expect(warnSpy).not.toHaveBeenCalled();
	});
});

describe('foldTargetManifest', () => {
	let warnSpy: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
	});
	afterEach(() => warnSpy.mockRestore());

	it('folds groups sharing a type into the first one', () => {
		expect(
			foldTargetManifest([
				{ type: 'IEM', files: ['A'] },
				{ type: 'Headphone', files: ['B'] },
				{ type: 'IEM', files: ['C'] }
			])
		).toEqual([
			{ type: 'IEM', files: ['A', 'C'] },
			{ type: 'Headphone', files: ['B'] }
		]);
	});

	it('drops a repeated file, counting "X" and "X Target" as one', () => {
		expect(foldTargetManifest([{ type: 'IEM', files: ['Harman', 'A', 'Harman Target'] }])).toEqual([
			{ type: 'IEM', files: ['Harman', 'A'] }
		]);
		expect(warnSpy).toHaveBeenCalledOnce();
	});

	it('skips a group without a files array, and a non-array manifest', () => {
		expect(foldTargetManifest([{ type: 'IEM' }, { type: 'HP', files: ['A'] }])).toEqual([
			{ type: 'HP', files: ['A'] }
		]);
		expect(foldTargetManifest(undefined)).toEqual([]);
	});
});

describe('resolveI18nValue', () => {
	it('returns plain string as-is', () => {
		expect(resolveI18nValue('hello', 'en')).toBe('hello');
	});

	it('returns plain array as-is', () => {
		const arr = [1, 2, 3];
		expect(resolveI18nValue(arr, 'en')).toEqual([1, 2, 3]);
	});

	it('returns default when i18n has no matching lang', () => {
		const value = { default: 'English', i18n: { ko: '한국어' } };
		expect(resolveI18nValue(value, 'ja')).toBe('English');
	});

	it('returns localized value when lang matches', () => {
		const value = { default: 'English', i18n: { ko: '한국어' } };
		expect(resolveI18nValue(value, 'ko')).toBe('한국어');
	});

	it('returns default when the translation is null, blank or another kind of value', () => {
		const text = { default: 'English', i18n: { ko: null, ja: ' ', ru: 42 } } as never;
		for (const lang of ['ko', 'ja', 'ru']) expect(resolveI18nValue(text, lang)).toBe('English');
		const list = { default: [{ name: 'A' }], i18n: { ko: null, ja: 'A', ru: {} } } as never;
		for (const lang of ['ko', 'ja', 'ru']) {
			expect(resolveI18nValue(list, lang)).toEqual([{ name: 'A' }]);
		}
		expect(resolveI18nValue({ default: 'English', i18n: null } as never, 'ko')).toBe('English');
	});

	it('keeps an empty translated list', () => {
		expect(resolveI18nValue({ default: [1], i18n: { ko: [] } }, 'ko')).toEqual([]);
	});

	it('merges array items by index when both default and localized are arrays of objects', () => {
		const value = {
			default: [
				{ name: 'Item A', files: ['a.txt'] },
				{ name: 'Item B', files: ['b.txt'] }
			],
			i18n: {
				ko: [{ name: '항목 A' }, { name: '항목 B' }]
			}
		};
		const result = resolveI18nValue(value, 'ko') as Array<{ name: string; files?: string[] }>;
		expect(result[0].name).toBe('항목 A');
		expect(result[0].files).toEqual(['a.txt']); // preserved from default
		expect(result[1].name).toBe('항목 B');
		expect(result[1].files).toEqual(['b.txt']); // preserved from default
	});

	// A reader that parses a list once per value tells an unchanged one by identity.
	it('gives the same merged array each time a localized list is resolved', () => {
		const value = { default: [{ name: 'A', q: 1 }], i18n: { ko: [{ name: '가' }] } };
		expect(resolveI18nValue(value, 'ko')).toBe(resolveI18nValue(value, 'ko'));
	});

	it('merges one localized list with each default it is paired with', () => {
		const ko: { name: string; q?: number }[] = [{ name: '가' }];
		const first = resolveI18nValue({ default: [{ name: 'A', q: 1 }], i18n: { ko } }, 'ko');
		const second = resolveI18nValue({ default: [{ name: 'B', q: 2 }], i18n: { ko } }, 'ko');
		expect(first).toEqual([{ name: '가', q: 1 }]);
		expect(second).toEqual([{ name: '가', q: 2 }]);
	});

	it('localized array item completely overrides non-object entries', () => {
		const value = {
			default: ['alpha', 'beta'],
			i18n: { ko: ['가', '나'] }
		};
		const result = resolveI18nValue(value, 'ko');
		expect(result).toEqual(['가', '나']);
	});

	it('handles shorter localized array than default', () => {
		const value = {
			default: [
				{ name: 'A', files: ['a.txt'] },
				{ name: 'B', files: ['b.txt'] }
			],
			i18n: {
				ko: [{ name: '가' }]
			}
		};
		const result = resolveI18nValue(value, 'ko') as Array<{ name: string; files?: string[] }>;
		expect(result).toHaveLength(1);
		expect(result[0].name).toBe('가');
		expect(result[0].files).toEqual(['a.txt']);
	});

	it('returns null as plain value', () => {
		expect(resolveI18nValue(null, 'en')).toBeNull();
	});
});

describe('getNestedValue', () => {
	it('resolves multi-level path', () => {
		expect(getNestedValue({ a: { b: { c: 42 } } }, 'a.b.c')).toBe(42);
	});

	it('returns undefined for empty object', () => {
		expect(getNestedValue({}, 'a.b')).toBeUndefined();
	});

	it('handles path through null intermediate', () => {
		expect(getNestedValue({ a: null }, 'a.b')).toBeUndefined();
	});
});
