import { browser } from '$app/env';
import {
	baseLocale,
	locales,
	localStorageKey,
	overwriteGetLocale,
	toLocale,
	type Locale
} from '#lib/paraglide/runtime.js';

/**
 * The operator's `LANGUAGE` section. Read straight off the window: `getConfigValue` asks for the
 * locale this module decides.
 */
function languageConfig(): Record<string, unknown> {
	const config = window.GRAPHTOOL_CONFIG;
	return (config?.LANGUAGE ?? {}) as Record<string, unknown>;
}

/** The locale's own name for itself (ko → 한국어). */
function endonym(locale: Locale): string {
	try {
		return new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
	} catch {
		return locale;
	}
}

/**
 * The languages this site offers: those of `LANGUAGE.LANGUAGE_LIST` the build has, in its order
 * and under its names, or every one of the build when it lists none.
 */
export function siteLanguages(): { value: Locale; label: string }[] {
	const list = languageConfig().LANGUAGE_LIST;
	const listed = new Map<Locale, string>();
	for (const entry of Array.isArray(list) ? (list as unknown[]) : []) {
		if (!Array.isArray(entry)) continue;
		const [code, name] = entry as unknown[];
		const locale = toLocale(code);
		if (locale) listed.set(locale, typeof name === 'string' && name ? name : endonym(locale));
	}
	if (listed.size > 0) return [...listed].map(([value, label]) => ({ value, label }));
	return locales.map((value) => ({ value, label: endonym(value) }));
}

/**
 * The language to show: the visitor's saved choice, else the first of their browser's languages,
 * else English. A language the site does not offer is passed over.
 */
function resolveSiteLocale(stored: string | null, preferred: readonly string[]): Locale {
	const config = languageConfig();
	if (config.ENABLE_I18N === false) return baseLocale;
	const offered = siteLanguages().map((language) => language.value);
	const candidates = [stored];
	if (config.ENABLE_SYSTEM_LANG_DETECTION !== false) {
		candidates.push(...preferred.flatMap((tag) => [tag, tag.split('-')[0]]));
	}
	candidates.push(baseLocale);
	for (const candidate of candidates) {
		const locale = toLocale(candidate);
		if (locale && offered.includes(locale)) return locale;
	}
	return offered[0];
}

/**
 * Have Paraglide use the site's language, not its own order of saved choice, browser and English.
 * Decided once: a language switch reloads the page.
 */
export function applySiteLocale(): void {
	let stored: string | null = null;
	try {
		stored = localStorage.getItem(localStorageKey);
	} catch {
		// Storage is blocked: there is no saved choice.
	}
	const locale = resolveSiteLocale(stored, navigator.languages);
	overwriteGetLocale(() => locale);
}

// While the module loads, and `config.ts` imports it: `GraphEngine` reads the config as early as
// that, and Paraglide's own first answer would be saved as if the visitor had chosen it.
if (browser) applySiteLocale();
