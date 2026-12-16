import {
	isTargetType,
	type Channel,
	type FRDataObject,
	type FRDataPoint,
	type SampleEnvelope
} from '#lib/types/data-types.js';
import { runShade } from '#lib/utils/curve-palette.js';
import { eqSourceChannels, eqSourceRun, type EqSourceSample } from '#lib/utils/eq-source.js';
import { sampleKey } from '#lib/utils/sample-key.js';
import { sampleKeyParts } from './curve-label.js';

/**
 * What a curve item puts on the graph, and how each trace is stroked.
 *
 * The engine (paths), the legend (rows) and the hover readout (rows) all need
 * the same answer to "which traces does this item draw?", and each used to work
 * it out on its own — and had drifted: the hover listed an average that was not
 * drawn, a ghosted run drawn with the average off got no label, and the engine
 * and the readers disagreed on what counts as a target. They all call
 * `curveTraces` now, and `traceStroke` for the line itself, so a legend sample
 * is the stroke the engine draws. Pure on purpose (no stores, no d3): callers
 * derive the EQ context and read the `TRACE_STYLING` config, and keep `yOffset`,
 * baseline compensation, `hidden` and sort order.
 */

/**
 * Passed when the item is the enabled EQ source (`eqStore.isEnabled` and its
 * `sourcePhoneUUID`), `null` otherwise. `sample` is `eqStore.sourceSample`:
 * null means the average is the source, a pick means one run of the set.
 */
export interface EqSourceContext {
	sample: EqSourceSample | null;
}

interface TraceBase {
	/** Unique within the item: `'fill'`, a run key (`sample1_L`), or a main channel. */
	key: string;
	color: string;
	/** Drawn dimmed as the EQ's "before" curve. */
	ghost: boolean;
}

/** The min/max band of a sample set. */
export interface FillTrace extends TraceBase {
	kind: 'fill';
	/** A band spans channels, so it has none of its own. */
	channel: null;
	/** Already picked and combined by `dispChannel`; never empty. */
	envelope: SampleEnvelope;
}

/** One run of a sample set. */
export interface RunTrace extends TraceBase {
	kind: 'run';
	channel: Channel;
	data: FRDataPoint[];
	/** The run's 0-based position in the set. */
	index: number;
	/** The curator's label, or "Sample n" (1-based) for a run with none. */
	label: string;
}

/** An averaged channel, a target's curve, or the EQ source run standing in for the average. */
export interface MainTrace extends TraceBase {
	kind: 'main';
	channel: Channel;
	data: FRDataPoint[];
	/** This is the EQ source run, not the item's own channel. */
	fromRun: boolean;
	/** The run key (`sample1_L`) this trace stands for; null unless `fromRun`. */
	runKey: string | null;
	/** That run's label, as `RunTrace.label`; null unless `fromRun`. */
	runLabel: string | null;
}

export type CurveTrace = FillTrace | RunTrace | MainTrace;

/** A trace that has a value at each frequency: everything but the fill. */
export type LineTrace = RunTrace | MainTrace;

const FALLBACK_COLOR = 'var(--color-base-content)';

/** The `TRACE_STYLING` thicknesses and the `SAMPLES` fill opacity, as the caller read them. */
export interface TraceStyle {
	phoneThickness: number;
	targetThickness: number;
	fillOpacity: number;
}

/** How a trace's line is drawn: what the engine writes on the path, and a legend sample copies. */
export interface TraceStroke {
	width: number;
	/** The `stroke-dasharray`, as written. `'1 0'` draws solid. */
	dash: string;
	/** The path's `opacity`. */
	opacity: number;
}

/** The EQ's "before" curve sits at this opacity behind the EQ'd one. */
export const GHOST_OPACITY = 0.35;

/**
 * The stroke of one trace of `obj`. `traces` is everything the item draws and
 * `eqSource` whether it is the enabled EQ source, both as `curveTraces` got them:
 * a run's opacity depends on whether the item's average is drawn next to it.
 *
 * - A **main** trace takes the target or phone thickness, the item's dash (a
 *   target without one draws `4 4`), and the ghost opacity as the EQ source.
 * - A **run** is thinner, at 60% of the phone thickness. Runs sit behind the
 *   item's average at half strength; with the average off they are what the item
 *   shows, so they draw solid, since half strength also washes out the shades that
 *   tell them apart. As the EQ source they stay back, behind the EQ curve.
 * - The **fill** outlines its band at half the phone thickness. Its own fill and
 *   stroke transparency is `style.fillOpacity`, on top of this opacity.
 */
export function traceStroke(
	obj: FRDataObject,
	trace: CurveTrace,
	item: { traces: CurveTrace[]; eqSource: boolean },
	style: TraceStyle
): TraceStroke {
	const ghost = trace.ghost ? GHOST_OPACITY : 1;
	if (trace.kind === 'fill')
		return { width: style.phoneThickness / 2, dash: '1 0', opacity: ghost };
	const dash = itemDash(obj);
	if (trace.kind === 'run') {
		const behind = item.eqSource || item.traces.some((t) => t.kind === 'main');
		return { width: style.phoneThickness * 0.6, dash, opacity: behind ? 0.5 : 1 };
	}
	const width = isTargetType(obj) ? style.targetThickness : style.phoneThickness;
	return { width, dash, opacity: ghost };
}

/** The dash an item's own curves are drawn with: its `dash`, or the default of its type. */
export function itemDash(obj: FRDataObject): string {
	return obj.dash || (obj.type === 'target' ? '4 4' : '1 0');
}

/** Whether two `stroke-dasharray` values draw the same line, however each is written. */
export function sameDash(a: string, b: string): boolean {
	const normal = (dash: string) => {
		// A length in `%` or `em` cannot be read here, so such a pattern only matches itself.
		const raw = dash.trim();
		if (raw !== 'none' && raw.split(/[\s,]+/).some((part) => Number.isNaN(parseLength(part))))
			return raw;
		if (dashPeriod(dash) === 0) return 'solid';
		const parts = dashParts(dash);
		const even = parts.length % 2 === 1 ? [...parts, ...parts] : parts;
		// `8 6 8 6` draws what `8 6` does: keep the shortest unit the list repeats.
		for (let size = 2; size < even.length; size += 2) {
			if (even.length % size === 0 && even.every((part, i) => part === even[i % size]))
				return even.slice(0, size).join(' ');
		}
		return even.join(' ');
	};
	return normal(a) === normal(b);
}

/**
 * The length of one repeat of a `stroke-dasharray`, in the same units; 0 for a
 * solid line (no gap, as `'1 0'`, or nothing to parse). An odd-length list
 * repeats twice before it starts over, as SVG draws it. A `px` length is a user
 * unit; other units are not converted.
 */
export function dashPeriod(dash: string): number {
	const parts = dashParts(dash);
	const gaps = parts.filter((_, i) => i % 2 === 1);
	if (parts.length === 0 || (parts.length % 2 === 0 && gaps.every((g) => g === 0))) return 0;
	const sum = parts.reduce((a, b) => a + b, 0);
	return parts.length % 2 === 1 ? sum * 2 : sum;
}

function dashParts(dash: string): number[] {
	return dash
		.trim()
		.split(/[\s,]+/)
		.map(parseLength)
		.filter((n) => Number.isFinite(n) && n >= 0);
}

function parseLength(part: string): number {
	return Number(part.replace(/px$/i, ''));
}

/**
 * How long a sample of a line with `dash` is drawn, so the pattern is never cut
 * part-way: whole repeats, less the gap the last one ends on. The fewest repeats
 * that reach `min`; where those pass `max`, the most that fit in it. A solid
 * line is `min` long, and a pattern with a repeat longer than `max` is cut at `max`.
 */
export function wholeDashLength(dash: string, min: number, max: number): number {
	const period = dashPeriod(dash);
	if (period === 0) return min;
	// The last length written is a gap, in an odd list too: it is read twice over.
	const trailing = dashParts(dash).at(-1) ?? 0;
	const EPSILON = 1e-6;
	const fewest = Math.max(1, Math.ceil((min + trailing - EPSILON) / period));
	if (fewest * period - trailing <= max + EPSILON) return fewest * period - trailing;
	const most = Math.floor((max + trailing + EPSILON) / period);
	return most >= 1 ? most * period - trailing : max;
}

/**
 * Merge several per-channel envelopes into one by taking the widest spread at
 * each frequency index, so a fill over L+R reflects every run's extremes.
 */
export function combineEnvelopes(envelopes: SampleEnvelope[]): SampleEnvelope {
	const valid = envelopes.filter((e) => e.upper.length && e.lower.length);
	if (valid.length === 0) return { upper: [], lower: [] };
	if (valid.length === 1) return valid[0];
	const base = valid[0];
	const upper: FRDataPoint[] = base.upper.map(([freq], i) => {
		let max = -Infinity;
		for (const e of valid) {
			const v = e.upper.at(i)?.[1];
			if (v !== undefined && v > max) max = v;
		}
		return [freq, max] as FRDataPoint;
	});
	const lower: FRDataPoint[] = base.lower.map(([freq], i) => {
		let min = Infinity;
		for (const e of valid) {
			const v = e.lower.at(i)?.[1];
			if (v !== undefined && v < min) min = v;
		}
		return [freq, min] as FRDataPoint;
	});
	return { upper, lower };
}

/**
 * The envelope a fill draws, chosen by `dispChannel`. Empty when there is none.
 *
 *   dispChannel = ['L']         → envelope.L only
 *   dispChannel = ['R']         → envelope.R only
 *   dispChannel = ['AVG']       → combined L+R envelope (NOT envelope.AVG — that hides true spread)
 *   dispChannel = ['L','R'] etc → combined L+R envelope
 */
export function selectEnvelope(obj: FRDataObject): SampleEnvelope {
	const envelope = obj.envelope;
	if (!envelope) return { upper: [], lower: [] };
	let pick: Channel[];
	const single = obj.dispChannel.length === 1 ? obj.dispChannel[0] : null;
	if (single === 'L') {
		pick = ['L'];
	} else if (single === 'R') {
		pick = ['R'];
	} else {
		const available: ('L' | 'R')[] = [];
		if (envelope.L.upper.length) available.push('L');
		if (envelope.R.upper.length) available.push('R');
		pick = available.length > 0 ? available : envelope.AVG.upper.length ? ['AVG'] : [];
	}
	return combineEnvelopes(pick.map((c) => envelope[c]));
}

/**
 * The traces an item draws, in draw order: fill, then runs, then main traces
 * (so the main curves sit on top). Hidden items are not filtered here.
 *
 * - **Targets** (`target` and uploaded `inserted-target`): one AVG main trace,
 *   whatever `dispChannel` says.
 * - **Everything else** follows the phone rule: a fill when `showFill` and there
 *   is an envelope to draw; one run per `dispSamples` key that parses and whose
 *   run has that channel; main traces when `showAvg !== false` or the EQ source
 *   is a run, one per `dispChannel` entry with data in the main channels.
 * - **Main channels** are the EQ source run's when `eqSource` picks a run, else
 *   `obj.channels`. That run is the "before" curve, so those traces are named
 *   by the run, like the item's other runs, not "(AVG)".
 * - **Ghost** marks the fill and main traces of the EQ source. Only for device
 *   items, `phone` and `inserted-phone` (uploads, averages, frozen EQ curves);
 *   a target is never ghosted.
 *
 * A trace for something that has no data is simply absent.
 */
export function curveTraces(obj: FRDataObject, eqSource: EqSourceContext | null): CurveTrace[] {
	if (isTargetType(obj)) return targetTraces(obj);

	const ghost = eqSource !== null && (obj.type === 'phone' || obj.type === 'inserted-phone');
	// EQ'ing one run of a set makes that run the "before" curve, drawn in place
	// of the average — even with the average toggled off.
	const runSample = eqSource?.sample && eqSourceRun(obj, eqSource.sample) ? eqSource.sample : null;

	return [...fillTraces(obj, ghost), ...runTraces(obj), ...mainTraces(obj, runSample, ghost)];
}

function targetTraces(obj: FRDataObject): MainTrace[] {
	const data = obj.channels.AVG?.data;
	if (!data) return [];
	return [
		{
			kind: 'main',
			key: 'AVG',
			channel: 'AVG',
			data,
			color: obj.colors.AVG || FALLBACK_COLOR,
			ghost: false,
			fromRun: false,
			runKey: null,
			runLabel: null
		}
	];
}

function fillTraces(obj: FRDataObject, ghost: boolean): FillTrace[] {
	if (!obj.showFill || !obj.envelope) return [];
	const envelope = selectEnvelope(obj);
	if (!envelope.upper.length) return [];
	return [
		{
			kind: 'fill',
			key: 'fill',
			channel: null,
			envelope,
			color: obj.colors.AVG || FALLBACK_COLOR,
			ghost
		}
	];
}

function runTraces(obj: FRDataObject): RunTrace[] {
	const traces: RunTrace[] = [];
	// A key a share link carries twice draws one curve: every reader keys by it.
	// The key is the canonical one, so an alias (`sample00_L`) is the same curve
	// too, and matches the EQ source run's `runKey` in `listedTraces`.
	const seen = new Set<string>();
	for (const listed of obj.dispSamples ?? []) {
		const parts = sampleKeyParts(obj, listed);
		if (!parts) continue;
		const key = sampleKey(parts.index, parts.channel);
		if (seen.has(key)) continue;
		seen.add(key);
		const channel = obj.samples?.[parts.index]?.[parts.channel];
		if (!channel) continue;
		traces.push({
			kind: 'run',
			key,
			channel: parts.channel,
			data: channel.data,
			color: runColor(obj, parts.channel, parts.index),
			ghost: false,
			index: parts.index,
			label: parts.label
		});
	}
	return traces;
}

/**
 * A run takes its channel's color, shaded by its position in the set so the
 * runs can be told apart. Derived here, not stored on the item: a stored copy
 * kept the old color when the user recolored the curve.
 */
function runColor(obj: FRDataObject, channel: Channel, index: number): string {
	const base = obj.colors[channel] || obj.colors.AVG;
	return base ? runShade(base, index, obj.samples?.length ?? 0) : FALLBACK_COLOR;
}

function mainTraces(
	obj: FRDataObject,
	runSample: EqSourceSample | null,
	ghost: boolean
): MainTrace[] {
	if (obj.showAvg === false && !runSample) return [];
	const mainChannels = runSample ? eqSourceChannels(obj, runSample) : obj.channels;
	const traces: MainTrace[] = [];
	for (const channel of obj.dispChannel) {
		const data = mainChannels[channel]?.data;
		if (!data) continue;
		const runKey = runSample ? sampleKey(runSample.index, channel) : null;
		const runLabel = runKey ? (sampleKeyParts(obj, runKey)?.label ?? null) : null;
		traces.push({
			kind: 'main',
			key: channel,
			channel,
			data,
			color: obj.colors[channel] || obj.colors.AVG || FALLBACK_COLOR,
			ghost,
			fromRun: !!runSample,
			runKey,
			runLabel
		});
	}
	return traces;
}

/**
 * The traces that get a row — in a list or a hover readout — in the order those
 * lists read: main traces, then runs. The fill never gets a row of its own, and
 * neither does the ghosted EQ source run when that same run is also drawn as a
 * run trace: both are drawn, but listing them would repeat one name.
 */
export function listedTraces(traces: CurveTrace[]): LineTrace[] {
	const runs = traces.filter((t): t is RunTrace => t.kind === 'run');
	const runKeys = new Set(runs.map((t) => t.key));
	const mains = traces.filter(
		(t): t is MainTrace => t.kind === 'main' && !(t.runKey && runKeys.has(t.runKey))
	);
	return [...mains, ...runs];
}
