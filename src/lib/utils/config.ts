import { browser } from '$app/env';
import { getLocale } from '#lib/paraglide/runtime.js';
// Decides the locale, so it has to run before the first config value is read.
import './site-locale.js';
import { isRecord } from './type-guards.js';

type I18nValue<T> = T | { default: T; i18n: Record<string, T> };

/**
 * A localised list merged with its default, by the localised array and then the default one.
 * Merged once, so a reader that parses a list once per value (`siteFilterDefs`) can tell an
 * unchanged one by identity.
 */
const mergedLists = new WeakMap<object, WeakMap<object, unknown[]>>();

/**
 * The translation for `lang` in an `{ default, i18n }` value, or `undefined` where the default
 * stands in: there is none, it is null or blank, or it is another kind of value than `fallback`.
 */
export function translationFor<T>(i18n: unknown, lang: string, fallback: T): T | undefined {
	const text = isRecord(i18n) ? i18n[lang] : undefined;
	if (text == null || (typeof text === 'string' && !text.trim())) return undefined;
	const sameKind =
		typeof text === typeof fallback && Array.isArray(text) === Array.isArray(fallback);
	return fallback == null || sameKind ? (text as T) : undefined;
}

/** Resolves an operator config value that may be plain or i18n-wrapped.
 *  When both default and i18n values are arrays of objects, each entry is
 *  merged by index so omitted fields (e.g. `files` in TARGET_MANIFEST) fall
 *  back to the default entry rather than disappearing entirely.
 */
export function resolveI18nValue<T>(value: I18nValue<T>, lang: string): T {
	if (typeof value === 'object' && value !== null && 'default' in value && 'i18n' in value) {
		const localized = translationFor(value.i18n, lang, value.default);
		if (localized === undefined) return value.default;
		if (Array.isArray(value.default) && Array.isArray(localized)) {
			let byDefault = mergedLists.get(localized);
			if (!byDefault) mergedLists.set(localized, (byDefault = new WeakMap()));
			const cached = byDefault.get(value.default);
			if (cached) return cached as T;
			const merged = (localized as unknown[]).map((item, i) => {
				const def = (value.default as unknown[])[i];
				if (typeof item === 'object' && item !== null && typeof def === 'object' && def !== null) {
					return { ...def, ...item };
				}
				return item;
			});
			byDefault.set(value.default, merged);
			return merged as T;
		}
		return localized;
	}
	return value;
}

/**
 * Drops later entries whose key repeats an earlier one, warning once per drop.
 *
 * For operator lists the UI renders with a keyed `{#each}`: a repeated key throws
 * during render and takes the whole app down, so a copy-pasted entry has to be
 * caught where the config is read. The first entry wins.
 */
export function uniqueBy<T>(items: T[], keyOf: (item: T) => unknown, what: string): T[] {
	const seen = new Set<unknown>();
	return items.filter((item) => {
		const key = keyOf(item);
		if (seen.has(key)) {
			console.warn(`[modernGraphTool] config.js: skipping duplicate ${what} "${String(key)}"`);
			return false;
		}
		seen.add(key);
		return true;
	});
}

/** A target's identifier: its manifest name, ending in " Target" unless it already has it. */
export function withTargetSuffix(name: string): string {
	return name.includes(' Target') ? name : `${name} Target`;
}

/**
 * `TARGET_MANIFEST` as the target list renders it. Groups sharing a `type` fold into the
 * first one, and a file listed twice — `"Harman"` beside `"Harman Target"` counts — keeps
 * its first spelling, since both rows and groups are keyed. A group without a `files`
 * array is skipped.
 */
export function foldTargetManifest(raw: unknown): { type: string; files: string[] }[] {
	if (!Array.isArray(raw)) return [];
	const byType = new Map<string, string[]>();
	for (const group of raw as ({ type: string; files?: unknown } | null | undefined)[]) {
		if (!Array.isArray(group?.files)) continue;
		const files = byType.get(group.type) ?? [];
		byType.set(group.type, [...files, ...(group.files as string[])]);
	}
	return [...byType].map(([type, files]) => ({
		type,
		files: uniqueBy(files, withTargetSuffix, `TARGET_MANIFEST file in "${type}"`)
	}));
}

export function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
	return path
		.split('.')
		.reduce<unknown>((acc, key) => (acc as Record<string, unknown> | null | undefined)?.[key], obj);
}

export function getConfigValue(path: string): unknown {
	if (!browser) return undefined;
	const cfg = window.GRAPHTOOL_CONFIG ?? {};
	const raw = getNestedValue(cfg, path);
	return resolveI18nValue(raw, getLocale());
}
