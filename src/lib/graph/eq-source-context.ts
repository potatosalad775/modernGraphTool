import { eqStore } from '#lib/stores/eq-store.svelte.js';
import type { LiveEq } from './curve-label-rows.js';
import type { EqSourceContext } from './curve-traces.js';

/**
 * The `curveTraces` EQ context for one item: set while it is the enabled EQ
 * source, `null` otherwise. Lives apart from `curve-traces.ts` so that module
 * stays free of stores. Reads `eqStore`, so a `$derived` calling it re-runs
 * when the source or the picked run changes.
 */
export function eqSourceContextFor(obj: { uuid: string }): EqSourceContext | null {
	return eqStore.isEnabled && obj.uuid === eqStore.sourcePhoneUUID
		? { sample: eqStore.sourceSample }
		: null;
}

/** The enabled EQ as the legend and the readout pair it with its source; null while it is off. */
export function liveEq(): LiveEq | null {
	const sourceUuid = eqStore.sourcePhoneUUID;
	if (!eqStore.isEnabled || !sourceUuid) return null;
	return { sourceUuid, sample: eqStore.sourceSample, curveUuid: eqStore.eqCurveUUID };
}
