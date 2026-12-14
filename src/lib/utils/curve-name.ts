import type { FRDataObject, PhoneFileVariant } from '#lib/types/data-types.js';

/**
 * Two names for a curve item, and they must not be swapped.
 *
 * - `curveAddress` is identity: `shareKey`, so share links, `state=` keys and the baseline
 *   restore. It is the variant's `suffix`, which is unique per phone, so a repeated suffix
 *   carries its counter there ("HD600 Foam 2").
 * - `curveName` is what a person reads: graph labels, the selection list, the EQ pickers and
 *   download file names. A repeated suffix reads as authored, with the note that tells the
 *   variant apart ("HD600 Foam (deep insertion)").
 *
 * Both append the suffix conditionally rather than interpolating it: `dispSuffix` is an empty
 * string for any device with no variants (and `null`/`undefined` on a few `updateFRData` paths),
 * so interpolating it unconditionally leaves a trailing space, a double space before the channel
 * tag, or a literal "undefined" in the label.
 */

/** A variant as the UI shows it. `note` is set only when `suffix` alone repeats another variant's. */
export interface VariantText {
	suffix: string;
	note?: string;
}

/** What tells a variant apart in words: its own description, else its set caption. */
export function variantNote(variant: PhoneFileVariant): string | undefined {
	return variant.description ?? variant.sampleDescription;
}

export function variantText(variant: PhoneFileVariant): VariantText {
	return variant.label === undefined
		? { suffix: variant.suffix }
		: { suffix: variant.label, note: variantNote(variant) };
}

/** `VariantText` on one line. A note already in parentheses, as captions often are, keeps them. */
export function variantName({ suffix, note }: VariantText): string {
	if (!note) return suffix;
	const wrapped = wrapNote(note);
	return suffix ? `${suffix} ${wrapped}` : wrapped;
}

/** `note` in parentheses, unless one pair already encloses all of it: "(L) and (R)" is wrapped. */
export function wrapNote(note: string): string {
	return isEnclosed(note) ? note : `(${note})`;
}

/** `note` without the one pair of parentheses that encloses all of it, if there is one. */
export function unwrapNote(note: string): string {
	return isEnclosed(note) ? note.slice(1, -1).trim() : note;
}

function isEnclosed(note: string): boolean {
	if (!note.startsWith('(') || !note.endsWith(')')) return false;
	let depth = 0;
	for (const char of note.slice(0, -1)) {
		if (char === '(') depth++;
		else if (char === ')' && --depth === 0) return false;
	}
	return true;
}

/**
 * `variantText` of the variant `item` shows, found in its phone's metadata by `dispSuffix`. A
 * target or an inserted curve has no such variant and shows its `dispSuffix` as it is.
 */
export function curveVariant(item: Pick<FRDataObject, 'dispSuffix' | 'meta'>): VariantText {
	const suffix = item.dispSuffix ?? '';
	const files: readonly (PhoneFileVariant | { files: string })[] = item.meta?.files ?? [];
	const variant = files.find((f): f is PhoneFileVariant => 'suffix' in f && f.suffix === suffix);
	return variant ? variantText(variant) : { suffix };
}

/** `identifier` plus the variant's address, "HD600 Foam 2". */
export function curveAddress(item: Pick<FRDataObject, 'identifier' | 'dispSuffix'>): string {
	return item.dispSuffix ? `${item.identifier} ${item.dispSuffix}` : item.identifier;
}

/** `identifier` plus the variant as the UI shows it, "HD600 Foam (deep insertion)". */
export function curveName(item: Pick<FRDataObject, 'identifier' | 'dispSuffix' | 'meta'>): string {
	const shown = variantName(curveVariant(item));
	return shown ? `${item.identifier} ${shown}` : item.identifier;
}
