import {
	CHANNELS,
	isTargetType,
	type Channel,
	type FRDataObject,
	type FRDataPoint
} from '#lib/types/data-types.js';
import { curveVariant, variantName, wrapNote } from '#lib/utils/curve-name.js';
import type { EqSourceSample } from '#lib/utils/eq-source.js';
import { sampleKeyParts } from './curve-label.js';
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
 * What the on-graph legend and the pointer readout say about each item on the
 * graph (a target, a phone, an upload). Pure: the caller reads the stores and
 * the config.
 *
 * The Svelte legend (`GraphContainer`) draws one `LegendPill` per item: its
 * name, then a key line with a sample and a word for each curve. The d3 readout
 * (`GraphInspection`) draws one `LegendItem` per item: a header row, then a row
 * per curve, each pointing at the curve whose value it prints. Both use the
 * same words for the same curve.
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

/** A set's min/max band, drawn as a small filled block at the band's opacity. */
export interface BandSample {
	kind: 'band';
	color: string;
	opacity: number;
}

export type RowSample = LineSample | BandSample | null;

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
	/** After a header's name at regular weight (`shownVariant`); null for none, and on every other row. */
	variant: string | null;
	/** Muted text after the name: channels, run count, a short caption, a cut summary. */
	suffix: string | null;
	/** A second, smaller line under the name: an adjustment summary, a long caption. */
	subtext: string | null;
	/** Indented under the item's header, in muted text. */
	child: boolean;
	/** Set on every readout row that prints a value; null on headers. */
	value: RowValue | null;
}

/** One item in the readout: a group of rows. */
export interface LegendItem {
	uuid: string;
	/** The header first, then the children. */
	rows: LegendRow[];
}

/** One curve in a pill's key line: a sample of its line, then the word that names it. */
export interface LegendKey {
	/** Unique within its pill. */
	key: string;
	sample: LineSample | BandSample;
	word: string;
}

/**
 * The curves of one run of a sample set, or of the set's own average: its name,
 * then a key per channel it is drawn for, each worded by that channel.
 */
export interface LegendGroup {
	/** Unique within its pill. */
	key: string;
	name: string;
	keys: LegendKey[];
}

/** One item in the legend: a pill. */
export interface LegendPill {
	/** The item's uuid, or `MORE_KEY`. */
	key: string;
	/** The colour the pill is tinted in; null for a neutral pill (a target, `+N more`). */
	tint: string | null;
	/** A sample after the name, for a pill that is its name alone: a target with no adjustment. */
	lead: LineSample | null;
	/** The device, or the target. */
	name: string;
	/** After the name at regular weight (`shownVariant`); null for none. */
	variant: string | null;
	/** Drawn in muted regular text, not as a name: the `+N more` pill. */
	muted: boolean;
	/** After the name in muted text, or on a line of its own when it does not fit there. */
	caption: string | null;
	/** The key line: one entry per curve, or a target's sample and its adjustment summary. */
	keys: LegendKey[];
	/**
	 * In place of the key line, for a sample set whose curves are drawn for two
	 * channels or more: its average, then each run, with a key per channel.
	 */
	groups: LegendGroup[];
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

/**
 * The runs listed, one per run of the set (the first channel shown stands for
 * it), in the set's order, whatever was picked first.
 */
function runsByIndex(lines: LineTrace[]): RunTrace[] {
	const runs = new Map<number, RunTrace>();
	for (const t of lines) if (t.kind === 'run' && !runs.has(t.index)) runs.set(t.index, t);
	return [...runs.values()].sort((a, b) => a.index - b.index);
}

/** A channel as the key line and the readout name it. */
const CHANNEL_WORD: Record<Channel, string> = { L: 'Left', R: 'Right', AVG: 'AVG' };

/**
 * A set's own average beside its runs, in the legend and the readout, so it is
 * not read as a run. Not `AVG`, nor `Average` alone: that is a channel, the mean
 * of left and right, and this is the mean of the set's runs, in any channel.
 */
const SET_AVERAGE = 'Set average';

/** `Left`, `Right`: the channels the traces span, in words, left, right, average. */
function channelWords(channels: readonly string[]): string[] {
	return CHANNELS.filter((c) => channels.includes(c)).map((c) => CHANNEL_WORD[c]);
}

const joined = (parts: (string | null | undefined)[]): string | null =>
	parts.filter(Boolean).join(' · ') || null;

/**
 * What follows an item's name to tell it from the device's other curves: its
 * variant's suffix as the selection list shows it (with the note of one that
 * repeats), or what the app named the curve (`(EQ)`, `Uploaded`). It is not
 * part of the name, so it is drawn lighter.
 */
const shownVariant = (e: Entry): string | null => variantName(curveVariant(e.obj)) || null;

/**
 * The set caption, while the band it describes is drawn, unless the name already
 * carries it as the variant's note (compared as the name prints them: a note
 * "Deep" already reads "(Deep)" there). As written: parentheses are the author's
 * to add or leave out.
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
		variant: row.variant && collapse(row.variant),
		suffix: row.suffix && collapse(row.suffix),
		subtext: row.subtext && collapse(row.subtext)
	};
}

function tidy(item: LegendItem): LegendItem {
	return { ...item, rows: item.rows.map(tidyRow) };
}

function tidyPill(pill: LegendPill): LegendPill {
	return {
		...pill,
		name: collapse(pill.name),
		variant: pill.variant && collapse(pill.variant),
		caption: pill.caption && collapse(pill.caption),
		keys: pill.keys.map((k) => ({ ...k, word: collapse(k.word) })),
		groups: pill.groups.map((group) => ({ ...group, name: collapse(group.name) }))
	};
}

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
 * The legend: one pill per curve item, targets first. A phone's key line has a
 * sample and a word per curve: `Left` / `Right` for channels, `With EQ` /
 * `Before EQ` for the EQ pair (whose channel then follows the name, as a set's
 * caption does). A sample set that draws runs is keyed run by run (`setKeys`).
 * A target is neutral: its sample follows its name, or its adjustment summary
 * on the key line.
 */
export function legendPills(input: LegendInput): LegendPill[] {
	return entries(input)
		.map((e) => (isTargetType(e.obj) ? targetPill(e, input.style) : phonePill(e, input.style)))
		.map(tidyPill);
}

function targetPill(e: Entry, style: TraceStyle): LegendPill {
	const [trace] = listedTraces(e.traces);
	const sample = lineSample(e, trace, style);
	const summary = e.obj.adjustmentLabel || null;
	return {
		key: e.obj.uuid,
		tint: null,
		lead: summary ? null : sample,
		name: e.obj.identifier,
		variant: shownVariant(e),
		muted: false,
		caption: null,
		keys: summary ? [{ key: 'adjustment', sample, word: summary }] : [],
		groups: []
	};
}

function header(e: Entry, sample: RowSample, suffix: string | null): LegendRow {
	return {
		key: 'item',
		sample,
		name: e.obj.identifier,
		variant: shownVariant(e),
		suffix,
		subtext: null,
		child: false,
		value: null
	};
}

function child(key: string, sample: RowSample, name: string): LegendRow {
	return {
		key,
		sample,
		name,
		variant: null,
		suffix: null,
		subtext: null,
		child: true,
		value: null
	};
}

/** The main trace that stands for an EQ pair's curve: the first channel as the caption lists them. */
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

/** The curves of a set that belong together: its own average, or one run. */
interface SetCurves {
	name: string;
	traces: LineTrace[];
}

/**
 * The listed curves of a sample set that draws runs, as a reader looks for them:
 * by run first, then by channel. The set's own average comes first, then the runs
 * in the set's order, whatever was picked first. The EQ source run that stands in
 * for the average is a run like the others. Null for an item that draws no run.
 */
function setCurves(e: Entry, lines: LineTrace[]): SetCurves[] | null {
	const average: LineTrace[] = [];
	const runs = new Map<number, SetCurves>();
	for (const t of lines) {
		const run = t.kind === 'run' ? t : t.runKey ? sampleKeyParts(e.obj, t.runKey) : null;
		if (!run) {
			average.push(t);
			continue;
		}
		const curves = runs.get(run.index) ?? { name: run.label, traces: [] };
		curves.traces.push(t);
		runs.set(run.index, curves);
	}
	if (runs.size === 0) return null;
	const inOrder = [...runs.entries()].sort(([a], [b]) => a - b).map(([, curves]) => curves);
	return average.length > 0 ? [{ name: SET_AVERAGE, traces: average }, ...inOrder] : inOrder;
}

/**
 * The keys of a sample set that draws runs. Drawn for one channel, the channel
 * follows the name and the key line names each curve: `Set average`, then the
 * runs' labels. Drawn for two or more, each curve needs its own sample (a run
 * takes its channel's colour, so no two look alike), and they are grouped by
 * run: its name, then `Left`, `Right` or `AVG` for each channel it is drawn for.
 * Null for an item that draws no run.
 */
function setKeys(
	e: Entry,
	lines: LineTrace[],
	style: TraceStyle
): (Pick<LegendPill, 'keys' | 'groups'> & { channels: string[] }) | null {
	const sets = setCurves(e, lines);
	if (!sets) return null;
	const key = (t: LineTrace, word: string): LegendKey => ({
		key: t.key,
		sample: lineSample(e, t, style),
		word
	});
	const channels = CHANNELS.filter((c) => lines.some((t) => t.channel === c));
	if (channels.length === 1) {
		const keys = sets.map(({ name, traces }) => key(traces[0], name));
		return { keys, groups: [], channels: channelWords(channels) };
	}
	const groups = sets.map(({ name, traces }) => ({
		key: traces[0].key,
		name,
		keys: channels.flatMap((c) =>
			traces.filter((t) => t.channel === c).map((t) => key(t, CHANNEL_WORD[c]))
		)
	}));
	return { keys: [], groups, channels: [] };
}

/** `With EQ`, then `Before EQ`, for an EQ source drawn with its EQ curve; else nothing. */
function eqPairKeys(e: Entry, style: TraceStyle): LegendKey[] {
	if (!e.withEq) return [];
	const pair: LegendKey[] = [];
	const eqd = firstMain(listedTraces(e.withEq.traces));
	const before = firstMain(beforeTraces(e));
	if (eqd) pair.push({ key: 'with-eq', sample: lineSample(e.withEq, eqd, style), word: 'With EQ' });
	if (before)
		pair.push({ key: 'before-eq', sample: lineSample(e, before, style), word: 'Before EQ' });
	return pair;
}

function phonePill(e: Entry, style: TraceStyle): LegendPill {
	const lines = listedTraces(e.traces);
	const caption = setCaption(e);
	const pill = (
		{ keys, groups }: Pick<LegendPill, 'keys' | 'groups'>,
		notes: (string | null | undefined)[]
	): LegendPill => ({
		key: e.obj.uuid,
		tint: [...keys, ...groups.flatMap((group) => group.keys)].at(0)?.sample.color ?? null,
		lead: null,
		name: e.obj.identifier,
		variant: shownVariant(e),
		muted: false,
		caption: joined([caption, ...notes]),
		keys,
		groups
	});

	// The pair's key line says which curve is which, so its channel and the run
	// the EQ is applied to follow the name. With its EQ curve, an item's own main
	// traces are the "before" curves the pair lists; a run is keyed once, by its label.
	const pair = eqPairKeys(e, style);
	if (pair.length > 0) {
		const runs = runsByIndex(lines).map((t) => ({
			key: `run${t.index}`,
			sample: lineSample(e, t, style),
			word: t.label
		}));
		const channels = lines.length > 0 ? lines.map((t) => t.channel) : e.obj.dispChannel;
		return pill({ keys: [...pair, ...runs], groups: [] }, [
			beforeTraces(e).find((t) => t.fromRun)?.runLabel,
			...channelWords(channels)
		]);
	}

	const set = setKeys(e, lines, style);
	if (set) return pill(set, set.channels);

	// Left before right, whatever order the channels were picked in.
	const keys: LegendKey[] = lines
		.filter((t) => t.kind === 'main')
		.sort((a, b) => CHANNELS.indexOf(a.channel) - CHANNELS.indexOf(b.channel))
		.map((t) => ({ key: t.key, sample: lineSample(e, t, style), word: CHANNEL_WORD[t.channel] }));
	// A set drawing its band alone still gets a key.
	const fill = e.traces.find((t): t is FillTrace => t.kind === 'fill');
	if (keys.length === 0 && fill) {
		keys.push({ key: 'fill', sample: bandSample(e, fill, style), word: 'Range' });
	}
	return pill({ keys, groups: [] }, []);
}

/** The key of the `+N more` pill, and of the readout's `+N more` row. */
export const MORE_KEY = 'more';

/** The neutral pill that ends a legend cut short. */
export function morePill(more: number): LegendPill {
	return {
		key: MORE_KEY,
		tint: null,
		lead: null,
		name: `+${more} more`,
		variant: null,
		muted: true,
		caption: null,
		keys: [],
		groups: []
	};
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

/** Children and the `+N more` line are drawn muted, at weight 500; headers in the label colour. */
export function isMutedRow(row: LegendRow): boolean {
	return row.child || row.key === MORE_KEY;
}

/** The row that ends a readout cut short; it is drawn muted, in the name column. */
export function moreRow(more: number): LegendRow {
	return {
		key: MORE_KEY,
		sample: null,
		name: `+${more} more`,
		variant: null,
		suffix: null,
		subtext: null,
		child: false,
		value: null
	};
}

/** The dash of every line the graph draws: the readout's samples share one width that fits the longest. */
export function drawnDashes(input: LegendInput): string[] {
	const all = entries(input).flatMap((e) => (e.withEq ? [e, e.withEq] : [e]));
	return all.flatMap((e) =>
		listedTraces(e.traces).map((t) => traceStroke(e.obj, t, e, input.style).dash)
	);
}

/** The widest a readout sample gets, in em. */
export const MAX_SAMPLE_EM = 3.5;

/**
 * The width every readout sample shares, in em: 2 while every curve is solid, otherwise
 * the longest dash period on the graph (so each sample shows its whole pattern),
 * up to 3.5. `dashes` are in graph units, as `size` is.
 */
export function sampleWidthEm(dashes: string[], size: number): number {
	const longest = Math.max(0, ...dashes.map(dashPeriod));
	return Math.min(MAX_SAMPLE_EM, Math.max(2, longest / size));
}

// ── Readout ────────────────────────────────────────────────────────────────

/**
 * The pointer readout: the legend's items with every channel and run listed in
 * the legend's words, each on a row of its own that prints its value. A target is one row; a phone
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
			return [{ uuid: e.obj.uuid, rows: [{ ...row, value: valueOf(e, trace) }] }];
		}
		const eqChannel = pairChannel(e);
		const children = readoutChildren(e, eqChannel, style);
		// A set drawing only its band has no line to read a value off.
		if (children.length === 0) return [];
		if (children.length === 1 && !e.withEq) {
			const [only] = children;
			const row = header(e, only.sample, joined([only.name, only.suffix, offset]));
			return [{ uuid: e.obj.uuid, rows: [{ ...row, value: only.value }] }];
		}
		const run = beforeTraces(e).find((t) => t.fromRun)?.runLabel;
		const top = header(e, null, joined([run, eqChannel, ownOffsets(e) ? null : offset]));
		return [{ uuid: e.obj.uuid, rows: [top, ...children] }];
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
	return channels.size === 1 ? CHANNEL_WORD[[...channels][0]] : null;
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
		const channelOf = (t: LineTrace) => (eqChannel ? null : CHANNEL_WORD[t.channel]);
		return [
			...eqd.map((t) => valueRow(withEq, t, 'With EQ', joined([channelOf(t), eqOffset]))),
			...before.map((t) => valueRow(e, t, 'Before EQ', joined([channelOf(t), offset]))),
			...curveRows(e, rest, (t, name, suffix) => valueRow(e, t, name, joined([suffix, offset])))
		];
	}
	return curveRows(e, lines, (t, name, suffix) => valueRow(e, t, name, suffix));
}

/**
 * A row per curve: a run by its label (`Center  Left`); an average by its channel
 * (`Left`), or as `Set average  Left` beside runs, so it is not read as a run's;
 * the EQ source run standing in for the average by that run's label. A set's
 * rows are in the legend's order (`setCurves`): its average, then run by run,
 * each left, right, average.
 */
function curveRows<T>(
	e: Entry,
	lines: LineTrace[],
	row: (trace: LineTrace, name: string, suffix: string | null) => T
): T[] {
	const sets = setCurves(e, lines);
	if (!sets) return lines.map((t) => row(t, CHANNEL_WORD[t.channel], null));
	return sets.flatMap(({ name, traces }) =>
		[...traces]
			.sort((a, b) => CHANNELS.indexOf(a.channel) - CHANNELS.indexOf(b.channel))
			.map((t) => row(t, name, CHANNEL_WORD[t.channel]))
	);
}
