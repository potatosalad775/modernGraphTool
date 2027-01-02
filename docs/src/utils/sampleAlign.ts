/** `SampleAlign` in modernGraphTool's data-types.ts: nowhere, the midrange average, or a frequency. */
export type SampleAlign = 'none' | 'mid' | number;

/** An alignment the app knows, or `undefined`, which it reads as the default. */
export function parseAlign(raw: unknown): SampleAlign | undefined {
	if (raw === 'none' || raw === 'mid') return raw;
	return typeof raw === 'number' && raw >= 20 && raw <= 20000 ? raw : undefined;
}
