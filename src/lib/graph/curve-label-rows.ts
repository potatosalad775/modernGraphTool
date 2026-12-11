import {
	CHANNELS,
	isTargetType,
	type FRDataObject,
	type FRDataPoint
} from '#lib/types/data-types.js';
import { curveName, curveVariant, wrapNote } from '#lib/utils/curve-name.js';
import type { EqSourceSample } from '#lib/utils/eq-source.js';
import {
	curveTraces,
	dashPeriod,
	listedTraces,
	traceStroke,
	type CurveTrace,
	type FillTrace,
	type LineTrace,
	type MainTrace,
	type RunTrace,
	type TraceStyle
} from './curve-traces.js';

/**
 * The rows of the on-graph legend and of the pointer readout: one model, which
 * the Svelte legend (`GraphContainer`) and the d3 readout (`GraphInspection`)
 * both render. Pure: the caller reads the stores and the config.
 *
 * An item (a target, a phone, an upload) is one `LegendItem`: a header row, then
 * child rows where its curves look different. The legend is compact (channels
 * in the suffix, child rows only for set runs and the EQ pair); the readout
 * lists every channel and run, each row pointing at the curve whose value it
 * prints.
 *
 * Text is English on purpose, like every label drawn in the graph SVG: graph
 * screenshots get shared beyond the site's own locale.
 */

/** A short stretch of the curve's own line: its colour, dash from phase 0, width and opacity. */
export interface LineSample {
	kind: 'line';
	color: string;
	/** The `stroke-dasharray` the curve is drawn with. */
	dash: string;
	width: number;
	opacity: number;
}

/** A sample set's runs side by side: one short segment per run colour. */
export interface RampSample {
	kind: 'ramp';
	colors: string[];
}

/** A set's min/max band, drawn as a small filled block at the band's opacity. */
export interface BandSample {
	kind: 'band';
	color: string;
	opacity: number;
}

export type RowSample = LineSample | RampSample | BandSample | null;

/** The curve a readout row prints the value of, and where its dot goes. */
export interface RowValue {
	data: FRDataPoint[];
	color: string;
	/** The item's y-offset: the dot sits on the drawn (shifted) curve, the value is the real level. */
	yOffset: number;
	/** False for the dimmed EQ "before" curve: it gets a value but no dot. */
	dot: boolean;
}

export interface LegendRow {
	/** Unique within its item. */
	key: string;
	sample: RowSample;
	name: string;
	/** Muted text after the name: channels, run count, a short caption, a cut summary. */
	suffix: string | null;
	/** A second, smaller line under the name: an adjustment summary, a long caption. */
	subtext: string | null;
	/** Indented under the item's header, in muted text. */
	child: boolean;
	/** Set on every readout row that prints a value; null on headers and in the legend. */
	value: RowValue | null;
}

/** One item on the graph: one chip in the legend, one group in the readout. */
export interface LegendItem {
	uuid: string;
	/** The header first, then the children. */
	rows: LegendRow[];
	/** The same item folded to one row (`5 runs · L · R`), for a set with run rows; else null. */
	folded: LegendRow[] | null;
}

/** The enabled EQ: the item it is applied to, the run picked, and the item that draws the result. */
export interface LiveEq {
	sourceUuid: string;
	sample: EqSourceSample | null;
	curveUuid: string | null;
}

/** Everything the rows are made from. */
export interface LegendInput {
	/** The curve items, in store order. Hidden ones are skipped. */
	items: FRDataObject[];
	/** Null while the EQ is off. */
	eq: LiveEq | null;
	style: TraceStyle;
}

/** A sample is drawn at least this wide, so a 1-unit target line still shows its dash. */
const MIN_SAMPLE_STROKE = 2;
/** A set caption of more words than this goes on the second line. */
const SHORT_CAPTION_WORDS = 3;

/** One item as the rows see it: what it draws, and the EQ'd curve paired with it. */
interface Entry {
	obj: FRDataObject;
	traces: CurveTrace[];
	eqSource: boolean;
	/**
	 * The EQ curve drawn for this item, when this item is the EQ source and both are
	 * on the graph. The pair reads as one item: `With EQ`, then `Before EQ`.
	 */
	withEq: Entry | null;
}

function entry(obj: FRDataObject, eq: LiveEq | null, withEq: Entry | null = null): Entry {
	const context = eq?.sourceUuid === obj.uuid ? { sample: eq.sample } : null;
	return { obj, traces: curveTraces(obj, context), eqSource: context !== null, withEq };
}

/** The items with something on the graph, targets first, the EQ curve folded into its source. */
function entries({ items, eq }: LegendInput): Entry[] {
	const shown = items.filter((obj) => !obj.hidden);
	const source = eq ? shown.find((obj) => obj.uuid === eq.sourceUuid) : undefined;
	const curve = eq?.curveUuid ? shown.find((obj) => obj.uuid === eq.curveUuid) : undefined;
	const paired = source && curve ? curve : undefined;
	return shown
		.filter((obj) => obj !== paired)
		.map((obj) => entry(obj, eq, paired && obj === source ? entry(paired, eq) : null))
		.filter((e) => e.traces.length > 0 || (e.withEq?.traces.length ?? 0) > 0)
		.sort((a, b) => Number(isTargetType(b.obj)) - Number(isTargetType(a.obj)));
}

function lineSample(e: Entry, trace: LineTrace, style: TraceStyle): LineSample {
	const stroke = traceStroke(e.obj, trace, e, style);
	return {
		kind: 'line',
		color: trace.color,
		dash: stroke.dash,
		width: Math.max(stroke.width, MIN_SAMPLE_STROKE),
		opacity: stroke.opacity
	};
}

function bandSample(e: Entry, fill: FillTrace, style: TraceStyle): BandSample {
	const stroke = traceStroke(e.obj, fill, e, style);
	return { kind: 'band', color: fill.color, opacity: style.fillOpacity * stroke.opacity };
}

/** The runs listed, one per run of the set (the first channel shown stands for it), in order. */
function runsByIndex(lines: LineTrace[]): RunTrace[] {
	const runs = new Map<number, RunTrace>();
	for (const t of lines) if (t.kind === 'run' && !runs.has(t.index)) runs.set(t.index, t);
	return [...runs.values()];
}

/** `L · R`: the channels the traces span, left, right, average. */
function channelList(channels: readonly string[]): string[] {
	return CHANNELS.filter((c) => channels.includes(c));
}

const joined = (parts: (string | null | undefined)[]): string | null =>
	parts.filter(Boolean).join(' · ') || null;

/**
 * The set caption, while the band it describes is drawn, unless the name already
 * carries it as the variant's note (compared as the name prints them: a note
 * "Deep" already reads "(Deep)" there).
 */
function setCaption(e: Entry): string | null {
	const caption = e.obj.sampleDescription;
	if (!caption || !e.traces.some((t) => t.kind === 'fill')) return null;
	const { note } = curveVariant(e.obj);
	return note && wrapNote(note) === wrapNote(caption) ? null : caption;
}

/** Runs of spaces as one, as SVG draws them: `cutLine` counts characters in the text as rendered. */
const collapse = (text: string) => text.replace(/[ \t\r\n]+/g, ' ').trim();

function tidyRow(row: LegendRow): LegendRow {
	return {
		...row,
		name: collapse(row.name),
		suffix: row.suffix && collapse(row.suffix),
		subtext: row.subtext && collapse(row.subtext)
	};
}

function tidy(item: LegendItem): LegendItem {
	return { ...item, rows: item.rows.map(tidyRow), folded: item.folded?.map(tidyRow) ?? null };
}

const isLong = (text: string) => text.trim().split(/\s+/).length > SHORT_CAPTION_WORDS;

/**
 * `offset +2 dB`: the item is drawn shifted by this much, so its dot and value disagree.
 * No offset is no note, or `offset 0 dB` with `zero`, for a row beside one that is shifted.
 */
export function offsetNote(yOffset = 0, zero = false): string | null {
	const magnitude = Number(Math.abs(yOffset).toFixed(2));
	if (!magnitude) return zero ? 'offset 0 dB' : null;
	return `offset ${yOffset > 0 ? '+' : '−'}${magnitude} dB`;
}

/** A level as the readout prints it: `+1.3 dB`, `−3.5 dB`, never `−0.0 dB`. */
export function formatLevel(db: number): string {
	const digits = Math.abs(db).toFixed(1);
	return `${db < 0 && digits !== '0.0' ? '−' : '+'}${digits} dB`;
}

/** A frequency as the readout's first row prints it: `1,300 Hz`. */
export function formatFrequency(hz: number): string {
	return `${Math.round(hz).toLocaleString('en-US')} Hz`;
}

// ── Legend ─────────────────────────────────────────────────────────────────

/**
 * The legend: one item per curve item, targets first. Channels go in the
 * suffix (`HD 600  L · R`); child rows only where the curves look different,
 * the runs of a sample set (under a ramp of their colours) and the EQ pair. A
 * target's adjustment summary, or a long set caption, is the subtext.
 */
export function legendItems(input: LegendInput): LegendItem[] {
	return entries(input)
		.map((e) => {
			if (isTargetType(e.obj)) {
				const [trace] = listedTraces(e.traces);
				const row = header(e, lineSample(e, trace, input.style), null);
				return {
					uuid: e.obj.uuid,
					rows: [{ ...row, subtext: e.obj.adjustmentLabel || null }],
					folded: null
				};
			}
			return phoneItem(e, input.style);
		})
		.map(tidy);
}

function header(e: Entry, sample: RowSample, suffix: string | null): LegendRow {
	return {
		key: 'item',
		sample,
		name: curveName(e.obj),
		suffix,
		subtext: null,
		child: false,
		value: null
	};
}

function child(key: string, sample: RowSample, name: string): LegendRow {
	return { key, sample, name, suffix: null, subtext: null, child: true, value: null };
}

/** The main trace a one-line sample stands for: the first channel as the suffix lists them. */
function firstMain(traces: readonly CurveTrace[]): MainTrace | undefined {
	const mains = traces.filter((t): t is MainTrace => t.kind === 'main');
	return mains.sort((a, b) => CHANNELS.indexOf(a.channel) - CHANNELS.indexOf(b.channel))[0];
}

/**
 * The ghosted "before" curves of an EQ source. From all its traces: `listedTraces`
 * drops a ghost the run rows already list.
 */
function beforeTraces(e: Entry): MainTrace[] {
	return e.traces.filter((t): t is MainTrace => t.kind === 'main' && t.ghost);
}

/** `With EQ`, then `Before EQ`, for an EQ source drawn with its EQ curve; else nothing. */
function eqPair(e: Entry, style: TraceStyle): LegendRow[] {
	if (!e.withEq) return [];
	const pair: LegendRow[] = [];
	const eqd = firstMain(listedTraces(e.withEq.traces));
	const before = firstMain(beforeTraces(e));
	if (eqd) pair.push(child('with-eq', lineSample(e.withEq, eqd, style), 'With EQ'));
	if (before) pair.push(child('before-eq', lineSample(e, before, style), 'Before EQ'));
	return pair;
}

/** The sample of an item drawn as one line (its first channel), or as its band alone. */
function oneSample(e: Entry, lines: LineTrace[], style: TraceStyle): RowSample {
	const main = firstMain(lines);
	if (main) return lineSample(e, main, style);
	const fill = e.traces.find((t): t is FillTrace => t.kind === 'fill');
	return fill ? bandSample(e, fill, style) : null;
}

function phoneItem(e: Entry, style: TraceStyle): LegendItem {
	const lines = listedTraces(e.traces);
	const runs = runsByIndex(lines);
	const caption = setCaption(e);
	const channels = channelList(lines.length > 0 ? lines.map((t) => t.channel) : e.obj.dispChannel);
	const shortCaption = caption && !isLong(caption) ? caption : null;
	const subtext = caption && isLong(caption) ? caption : null;
	// The EQ source run drawn in the average's place: which run it is. Named even
	// when that run is also listed as a run row.
	const standIn = beforeTraces(e).find((t) => t.fromRun)?.runLabel;

	const pair = eqPair(e, style);
	const runRows = runs.map((t) => child(`run${t.index}`, lineSample(e, t, style), t.label));
	const sample: RowSample =
		runs.length > 0
			? { kind: 'ramp', colors: runs.map((t) => t.color) }
			: pair.length > 0
				? null
				: oneSample(e, lines, style);

	const top = { ...header(e, sample, joined([shortCaption, standIn, ...channels])), subtext };
	const folded =
		runs.length > 0
			? [
					{
						...top,
						suffix: joined([
							shortCaption,
							standIn,
							`${runs.length} ${runs.length === 1 ? 'run' : 'runs'}`,
							...channels
						])
					},
					...pair
				]
			: null;
	return { uuid: e.obj.uuid, rows: [top, ...pair, ...runRows], folded };
}

/** How many rows `rows` take against `MAX_ROWS`: a subtext line counts as half. */
export function rowWeight(rows: LegendRow[]): number {
	return rows.reduce((sum, row) => sum + (row.subtext ? 1.5 : 1), 0);
}

export interface FoldedLegend {
	items: LegendItem[];
	/** How many items were left out; a `+N more` line ends the list when this is above 0. */
	more: number;
}

/**
 * Fit `items` in `maxRows`. Sample sets fold to one row first, the last one
 * first, until the list fits. If it still does not, items are left out from
 * the end, keeping one row for the `+N more` line. The first item always
 * stays, even when it alone is over `maxRows`.
 */
export function foldLegend(items: LegendItem[], maxRows: number): FoldedLegend {
	const rows = items.map((item) => item.rows);
	let total = rows.reduce((sum, r) => sum + rowWeight(r), 0);
	for (let i = items.length - 1; i >= 0 && total > maxRows; i--) {
		const folded = items[i].folded;
		if (!folded) continue;
		total += rowWeight(folded) - rowWeight(rows[i]);
		rows[i] = folded;
	}
	const shown = items.map((item, i) => ({ ...item, rows: rows[i] }));
	if (total <= maxRows) return { items: shown, more: 0 };

	let used = 0;
	let kept = 0;
	while (kept < shown.length && (kept === 0 || used + rowWeight(rows[kept]) + 1 <= maxRows)) {
		used += rowWeight(rows[kept]);
		kept++;
	}
	return { items: shown.slice(0, kept), more: shown.length - kept };
}

export interface FoldedReadout {
	rows: LegendRow[];
	/** How many curves were left out; a `+N more` line ends the card when this is above 0. */
	more: number;
}

/**
 * Fit the readout's rows in `maxRows`. Rows are left out from the end, keeping
 * one for the `+N more` line, which counts the curves (the rows with a value)
 * left out. An item too long to fit keeps its header and the rows that do; a
 * header is not left as the last row, and the first curve always stays.
 */
export function foldReadout(items: LegendItem[], maxRows: number): FoldedReadout {
	const rows = items.flatMap((item) => item.rows);
	if (rows.length <= maxRows) return { rows, more: 0 };
	let kept = Math.max(0, maxRows - 1);
	if (kept > 0 && !rows[kept - 1].value) kept--;
	if (kept === 0) kept = rows[0].value ? 1 : 2;
	return { rows: rows.slice(0, kept), more: rows.slice(kept).filter((row) => row.value).length };
}

/** The key of the `+N more` row; it is drawn muted, in the name column. */
export const MORE_KEY = 'more';

/** Children and the `+N more` line are drawn muted, at weight 500; headers in the label colour. */
export function isMutedRow(row: LegendRow): boolean {
	return row.child || row.key === MORE_KEY;
}

/** The line that ends a list `foldLegend` cut short. */
export function moreRow(more: number): LegendRow {
	return {
		key: MORE_KEY,
		sample: null,
		name: `+${more} more`,
		suffix: null,
		subtext: null,
		child: false,
		value: null
	};
}

/** The dash of every line the graph draws: the samples share one width that fits the longest. */
export function drawnDashes(input: LegendInput): string[] {
	const all = entries(input).flatMap((e) => (e.withEq ? [e, e.withEq] : [e]));
	return all.flatMap((e) =>
		listedTraces(e.traces).map((t) => traceStroke(e.obj, t, e, input.style).dash)
	);
}

/** The widest a sample gets, in em. */
export const MAX_SAMPLE_EM = 3.5;

/**
 * The width every sample shares, in em: 2 while every curve is solid, otherwise
 * the longest dash period on the graph (so each sample shows its whole pattern),
 * up to 3.5. `dashes` are in graph units, as `size` is.
 */
export function sampleWidthEm(dashes: string[], size: number): number {
	const longest = Math.max(0, ...dashes.map(dashPeriod));
	return Math.min(MAX_SAMPLE_EM, Math.max(2, longest / size));
}

// ── Readout ────────────────────────────────────────────────────────────────

/**
 * The pointer readout: the legend's items with every channel and run listed,
 * each on a row of its own that prints its value. A target is one row; a phone
 * is a header with one child per curve, unless it draws only one, which then
 * takes the header's place. The adjustment summary and the y-offset note ride in
 * the suffix, cut short rather than wrapped. The dimmed EQ "before" curve gets a
 * value but no dot. An EQ pair's header names the run the EQ is applied to; its
 * offset note moves to each row when the EQ curve is shifted differently.
 */
export function readoutItems(input: LegendInput): LegendItem[] {
	return entries(input).flatMap(readoutItem(input.style)).map(tidy);
}

const readoutItem =
	(style: TraceStyle) =>
	(e: Entry): LegendItem[] => {
		const offset = offsetNote(e.obj.yOffset);
		if (isTargetType(e.obj)) {
			const [trace] = listedTraces(e.traces);
			const row = header(e, lineSample(e, trace, style), joined([offset, e.obj.adjustmentLabel]));
			return [{ uuid: e.obj.uuid, rows: [{ ...row, value: valueOf(e, trace) }], folded: null }];
		}
		const eqChannel = pairChannel(e);
		const children = readoutChildren(e, eqChannel, style);
		// A set drawing only its band has no line to read a value off.
		if (children.length === 0) return [];
		if (children.length === 1 && !e.withEq) {
			const [only] = children;
			const row = header(e, only.sample, joined([only.name, only.suffix, offset]));
			return [{ uuid: e.obj.uuid, rows: [{ ...row, value: only.value }], folded: null }];
		}
		const run = beforeTraces(e).find((t) => t.fromRun)?.runLabel;
		const top = header(e, null, joined([run, eqChannel, ownOffsets(e) ? null : offset]));
		return [{ uuid: e.obj.uuid, rows: [top, ...children], folded: null }];
	};

/** The EQ curve is an item of its own, and is drawn at an offset its source does not share. */
function ownOffsets(e: Entry): boolean {
	return !!e.withEq && offsetNote(e.withEq.obj.yOffset) !== offsetNote(e.obj.yOffset);
}

/**
 * The one channel an EQ source and its EQ curve are both drawn for: it stays on
 * the header, as the legend prints it, rather than on each row of the pair.
 */
function pairChannel(e: Entry): string | null {
	if (!e.withEq) return null;
	const lines = [...listedTraces(e.traces), ...beforeTraces(e), ...listedTraces(e.withEq.traces)];
	const channels = new Set(lines.map((t) => t.channel));
	return channels.size === 1 ? [...channels][0] : null;
}

function valueOf(e: Entry, trace: LineTrace): RowValue {
	return { data: trace.data, color: trace.color, yOffset: e.obj.yOffset ?? 0, dot: !trace.ghost };
}

function readoutChildren(e: Entry, eqChannel: string | null, style: TraceStyle): LegendRow[] {
	const lines = listedTraces(e.traces);
	const valueRow = (
		owner: Entry,
		t: LineTrace,
		name: string,
		suffix: string | null
	): LegendRow => ({
		...child(`${owner === e ? '' : 'eq:'}${t.key}`, lineSample(owner, t, style), name),
		suffix,
		value: valueOf(owner, t)
	});

	const { withEq } = e;
	if (withEq) {
		const eqd = listedTraces(withEq.traces);
		// The run the EQ is applied to is also a row of its own when it is drawn as a run.
		const before: LineTrace[] = beforeTraces(e);
		const rest = lines.filter((t) => !before.includes(t));
		// Offsets that differ are noted on every row, `offset 0 dB` included, not on the header.
		const split = ownOffsets(e);
		const eqOffset = split ? offsetNote(withEq.obj.yOffset, true) : null;
		const offset = split ? offsetNote(e.obj.yOffset, true) : null;
		const channelOf = (t: LineTrace) => (eqChannel ? null : t.channel);
		return [
			...eqd.map((t) => valueRow(withEq, t, 'With EQ', joined([channelOf(t), eqOffset]))),
			...before.map((t) => valueRow(e, t, 'Before EQ', joined([channelOf(t), offset]))),
			...curveRows(rest, (t, name, suffix) => valueRow(e, t, name, joined([suffix, offset])))
		];
	}
	return curveRows(lines, (t, name, suffix) => valueRow(e, t, name, suffix));
}

/**
 * A row per curve: a run by its label (`Center  L`); an average by its channel
 * (`L`), or as `Average  L` beside runs, so it is not read as a run's; the EQ
 * source run standing in for the average by that run's label.
 */
function curveRows<T>(
	lines: LineTrace[],
	row: (trace: LineTrace, name: string, suffix: string | null) => T
): T[] {
	const hasRuns = lines.some((t) => t.kind === 'run');
	return lines.map((t) => {
		if (t.kind === 'run') return row(t, t.label, t.channel);
		if (t.fromRun && t.runLabel) return row(t, t.runLabel, t.channel);
		return hasRuns ? row(t, 'Average', t.channel) : row(t, t.channel, null);
	});
}
