/**
 * The plural shorthand of `scripts/i18n-plural.js`, which `i18n:apply` writes into the locale
 * files.
 */
import { describe, expect, it } from 'vitest';

// Not a static import: the script is plain JS outside the app's type-checked sources.
const { toVariant } = await import(
	/* @vite-ignore */ new URL('../../scripts/i18n-plural.js', import.meta.url).href
);

describe('a whole-sentence plural object', () => {
	it('is rejected when a form holds an inline fragment', () => {
		const form = '{count} z {total, plural, one {# shody} other {# shod}}';
		const { value, errors } = toVariant({ one: form, other: form }, 'cs');

		expect(errors).toEqual([`plural fragments can't be nested`]);
		expect(value).toBeUndefined();
	});
});
