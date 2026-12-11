import type { Channel, FRDataObject } from '#lib/types/data-types.js';
import { parseSampleKey } from '#lib/utils/sample-key.js';

/**
 * Resolve a `sample{n}_{ch}` display key against an item's sample set.
 *
 * Returns the run's curator label when it has one, and its channel. A run with
 * no label falls back to a 1-based ordinal — keys are 0-based internally, but
 * "Sample 1" is what the operator numbered the file.
 */
export function sampleKeyParts(
	obj: FRDataObject,
	key: string
): { label: string; channel: Channel; index: number } | null {
	const parsed = parseSampleKey(key);
	if (!parsed) return null;
	const { index, channel } = parsed;
	const label = obj.samples?.[index]?.label ?? `Sample ${index + 1}`;
	return { label, channel, index };
}
