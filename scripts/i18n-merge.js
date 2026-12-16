/**
 * Three-way merge of messages/*.json by key instead of by line. Pure functions; the git side is in
 * merge-translations.js.
 */

import {
	BASE_LOCALE,
	MISSING_PREFIX,
	has,
	messageKeys,
	orderLike,
	rebuild,
	same,
	unionOrder
} from './i18n-shared.js';
import { toShorthand } from './i18n-plural.js';

const empty = () => Object.create(null);
const changed = (from, to, key) =>
	has(from, key) !== has(to, key) || (has(to, key) && !same(from[key], to[key]));

/**
 * Merges one file. `base`, `main` and `pr` are parsed files ({} for one that side lacks).
 *
 * A side that left a key as it was in `base` gives way to the side that changed it. When both
 * changed it, differently:
 *  - metadata (`$schema`, `@@info`) is generated, so main's is kept;
 *  - a staging entry keeps the PR's text, if it has any: i18n:tidy decides whether it is still needed;
 *  - anything else is a conflict.
 * `retired` holds the keys main removed from en.json. A PR's text for one has nowhere to show, so
 * it is dropped and listed.
 */
export const mergeMessages = ({ base, main, pr, staging = false, retired = new Set() }) => {
	const merged = empty();
	const conflicts = [];
	const dropped = [];
	const metadata = (key) => key.startsWith('$') || key.startsWith('@@');

	for (const key of new Set([...Object.keys(main), ...Object.keys(pr)])) {
		let from = main;
		if (changed(base, pr, key) && changed(main, pr, key)) {
			if (retired.has(key)) {
				if (has(pr, key)) dropped.push(key);
			} else if (!changed(base, main, key)) from = pr;
			else if (metadata(key)) from = main;
			else if (staging) from = has(pr, key) ? pr : main;
			else conflicts.push(key);
		}
		if (has(from, key)) merged[key] = from[key];
	}

	const order = orderLike(messageKeys(merged), unionOrder(messageKeys(pr), messageKeys(main)));
	return { merged: rebuild(merged, order), conflicts, dropped };
};

/**
 * Gives each untranslated staging entry its current English. i18n:apply and i18n:tidy tell an
 * untranslated entry by its being the English text, so one left in the old wording after `main`
 * changed it would pass for a translation.
 */
const refreshStubs = (stub, oldEnglish, english) => {
	for (const key of messageKeys(stub)) {
		if (!has(english, key)) continue;
		const untouched = oldEnglish.some(
			(en) => has(en, key) && (same(stub[key], en[key]) || same(stub[key], toShorthand(en[key])))
		);
		if (untouched) stub[key] = toShorthand(english[key]) ?? english[key];
	}
};

/**
 * Merges every file. `base`, `main` and `pr` map a file name to its parsed content. Returns a map
 * of file name to { merged, conflicts, dropped }, with `merged` null for a file that should go.
 */
export const mergeAll = ({ base, main, pr }) => {
	const en = `${BASE_LOCALE}.json`;
	const retired = new Set(
		messageKeys(base[en] ?? {}).filter((key) => main[en] && !has(main[en], key))
	);
	const result = new Map();
	// en.json first: the staging files need the merged English.
	for (const name of new Set([en, ...Object.keys(main), ...Object.keys(pr)])) {
		const file = mergeMessages({
			base: base[name] ?? {},
			main: main[name] ?? {},
			pr: pr[name] ?? {},
			staging: name.startsWith(MISSING_PREFIX),
			// en.json itself still conflicts: rewording a key main removed needs a person.
			retired: name === en ? undefined : retired
		});
		// Only where the PR edited the file: i18n:apply reads no other, and main's are main's.
		if (name.startsWith(MISSING_PREFIX) && pr[name] && !same(base[name], pr[name])) {
			refreshStubs(file.merged, [base[en] ?? {}, pr[en] ?? {}], result.get(en)?.merged ?? {});
		}
		const gone = (!main[name] || !pr[name]) && messageKeys(file.merged).length === 0;
		result.set(name, gone ? { ...file, merged: null } : file);
	}
	return result;
};
