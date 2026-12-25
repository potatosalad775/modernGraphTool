import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getLocale, locales, localStorageKey, overwriteGetLocale } from '#lib/paraglide/runtime.js';
import { applySiteLocale, siteLanguages } from './site-locale.js';

const originalGetLocale = getLocale;
const savedLocale = localStorage.getItem(localStorageKey);

/** The language a visitor gets under the operator's `LANGUAGE` section. */
function localeWith(LANGUAGE: Record<string, unknown> | undefined, saved?: string) {
	window.GRAPHTOOL_CONFIG = { LANGUAGE };
	localStorage.removeItem(localStorageKey);
	if (saved) localStorage.setItem(localStorageKey, saved);
	applySiteLocale();
	return getLocale();
}

describe('site locale', () => {
	beforeEach(() => {
		vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['fr-FR', 'ko-KR', 'en-US']);
	});

	afterEach(() => {
		vi.restoreAllMocks();
		overwriteGetLocale(originalGetLocale);
		delete window.GRAPHTOOL_CONFIG;
	});

	afterAll(() => {
		if (savedLocale) localStorage.setItem(localStorageKey, savedLocale);
	});

	it("follows the saved choice, then the browser's languages", () => {
		expect(localeWith(undefined)).toBe('ko');
		expect(localeWith({ ENABLE_I18N: true }, 'ru')).toBe('ru');
	});

	it('is English with ENABLE_I18N off, whatever was saved', () => {
		expect(localeWith({ ENABLE_I18N: false }, 'ru')).toBe('en');
	});

	it('leaves the browser out with ENABLE_SYSTEM_LANG_DETECTION off', () => {
		expect(localeWith({ ENABLE_SYSTEM_LANG_DETECTION: false })).toBe('en');
		expect(localeWith({ ENABLE_SYSTEM_LANG_DETECTION: false }, 'ko')).toBe('ko');
	});

	it('passes over a language LANGUAGE_LIST leaves out', () => {
		expect(localeWith({ LANGUAGE_LIST: [['en', 'English']] }, 'ko')).toBe('en');
		expect(localeWith({ LANGUAGE_LIST: [['ru', 'Русский']] })).toBe('ru');
	});

	it('offers the listed languages the build has, or all of them', () => {
		window.GRAPHTOOL_CONFIG = {
			LANGUAGE: { LANGUAGE_LIST: [['ko', '한국말'], ['en'], ['fr', 'Français'], null] }
		};
		expect(siteLanguages()).toEqual([
			{ value: 'ko', label: '한국말' },
			{ value: 'en', label: 'English' }
		]);
		window.GRAPHTOOL_CONFIG = {};
		expect(siteLanguages().map((language) => language.value)).toEqual([...locales]);
	});
});
