/** `SampleAlign` in modernGraphTool's data-types.ts: nowhere, the midrange average, or a frequency. */
export type SampleAlign = 'none' | 'mid' | number;

/** An alignment the app knows, or `undefined`, which it reads as the default.
 *  A quoted frequency counts, and is exported as a number. */
export function parseAlign(raw: unknown): SampleAlign | undefined {
	if (raw === 'none' || raw === 'mid') return raw;
	const hz = typeof raw === 'string' ? Number(raw) : raw;
	return typeof hz === 'number' && hz >= 20 && hz <= 20000 ? hz : undefined;
}
