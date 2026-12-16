/**
 * Shared helpers for the i18n scripts (check-, apply- and tidy-translations.js).
 */

import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { format, resolveConfig } from 'prettier';

export const MESSAGES_DIR = join(import.meta.dirname, '..', 'messages');
export const BASE_LOCALE = 'en';
export const MISSING_PREFIX = '_missing_translations_';
export const INFO_KEY = '@@info';

export const missingFileName = (locale) => `${MISSING_PREFIX}${locale}.json`;

export const readJson = (fileName) =>
	JSON.parse(readFileSync(join(MESSAGES_DIR, fileName), 'utf-8'));

/**
 * Formatted through Prettier with the repo config, so the output passes `npm run lint` as
 * written: `JSON.stringify` alone breaks every array across lines (plural `selectors`), which
 * Prettier collapses. The input stays indented because Prettier keeps an object expanded only
 * when its source already was.
 */
export const formatJson = async (fileName, obj) => {
	const path = join(MESSAGES_DIR, fileName);
	const options = { ...(await resolveConfig(path)), filepath: path };
	return format(JSON.stringify(obj, null, '\t'), options);
};

export const writeJson = async (fileName, obj) =>
	writeFileSync(join(MESSAGES_DIR, fileName), await formatJson(fileName, obj));

/** Message keys only — drops `$schema` and `@@info` metadata. */
export const messageKeys = (obj) =>
	Object.keys(obj).filter((k) => !k.startsWith('$') && !k.startsWith('@@'));

/**
 * Locales that Paraglide actually compiles — i.e. `messages/<locale>.json`, excluding the
 * `_missing_translations_*.json` staging files (Paraglide ignores those; it only reads the
 * locales listed in project.inlang/settings.json).
 */
export const listLocales = () =>
	readdirSync(MESSAGES_DIR)
		.filter((f) => f.endsWith('.json') && !f.startsWith(MISSING_PREFIX))
		.map((f) => f.replace(/\.json$/, ''));

export const listMissingFiles = () =>
	readdirSync(MESSAGES_DIR).filter((f) => f.startsWith(MISSING_PREFIX) && f.endsWith('.json'));

export const has = (obj, key) => Object.hasOwn(obj, key);

export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Top-level entries of a JSON object in source order, duplicates included — the one thing
 * JSON.parse can't show. Each entry is { key, line, value }. Assumes valid JSON (it's re-parsed
 * per value, so malformed input still throws).
 */
const scanEntries = (text) => {
	const entries = [];
	let depth = 0;
	let line = 1;
	let state = 'key'; // at depth 1: 'key' → 'colon' → 'value' → (',' →) 'key'
	let current = null;
	let valueStart = -1;

	const close = (end) => {
		current.value = JSON.parse(text.slice(valueStart, end));
		entries.push(current);
		current = null;
		state = 'key';
	};

	for (let i = 0; i < text.length; i++) {
		const c = text[i];
		if (c === '\n') line++;
		else if (c === '"') {
			const start = i;
			for (i++; text[i] !== '"'; i++) if (text[i] === '\\') i++;
			if (depth === 1 && state === 'key') {
				current = { key: JSON.parse(text.slice(start, i + 1)), line };
				state = 'colon';
			}
		} else if (depth === 1 && c === ':' && state === 'colon') {
			state = 'value';
			valueStart = i + 1;
		} else if (depth === 1 && c === ',' && state === 'value') close(i);
		else if (c === '{' || c === '[') depth++;
		else if (c === '}' || c === ']') {
			if (depth === 1 && state === 'value') close(i);
			depth--;
		}
	}
	return entries;
};

/**
 * Every key of `reference` and `keys`, in `reference` order. Keys only `keys` has stay right after
 * the key that preceded them there, so a block of new keys keeps its place and its internal order.
 */
export const unionOrder = (keys, reference) => {
	const known = new Set(reference);
	const out = [...reference];
	keys.forEach((key, i) => {
		if (known.has(key)) return;
		out.splice(i === 0 ? 0 : out.indexOf(keys[i - 1]) + 1, 0, key);
	});
	return out;
};

/** `keys` reordered to follow `reference`, as {@link unionOrder} places them. */
export const orderLike = (keys, reference) => {
	const present = new Set(keys);
	return unionOrder(keys, reference).filter((k) => present.has(k));
};

/**
 * Parses a messages file and collapses its duplicate keys. Returns { text, obj, duplicates,
 * conflicts }, where `obj` keeps each key's first position. A conflict is a duplicate whose copies
 * differ.
 */
export const parseMessages = (text) => {
	// Null prototype: a key named `__proto__` or `constructor` is just a key here.
	const obj = Object.create(null);
	const firstLine = Object.create(null);
	const duplicates = [];
	const conflicts = [];
	for (const { key, line, value } of scanEntries(text)) {
		if (!has(obj, key)) {
			obj[key] = value;
			firstLine[key] = line;
			continue;
		}
		duplicates.push({ key, line, firstLine: firstLine[key] });
		if (!same(obj[key], value)) conflicts.push({ key, line, firstLine: firstLine[key] });
	}
	return { text, obj, duplicates, conflicts };
};

/** `obj` rebuilt with its metadata keys first, then the message keys in `order`. */
export const rebuild = (obj, order) => {
	const messages = new Set(messageKeys(obj));
	const next = Object.create(null);
	for (const key of Object.keys(obj)) if (!messages.has(key)) next[key] = obj[key];
	for (const key of order) next[key] = obj[key];
	return next;
};
