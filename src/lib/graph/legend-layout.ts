import { hsl } from 'd3';
import {
	MAX_SAMPLE_EM,
	type LegendPill,
	type LegendRow,
	type RowSample
} from './curve-label-rows.js';
import { wholeDashLength } from './curve-traces.js';
import { cutLine, VARIANT_GAP, type TextFit } from './svg-text-fit.js';

/**
 * Where the legend pills and the readout card put things, in graph (viewBox)
 * units. Pure: text widths come in measured, so the numbers can be checked
 * against the design without a browser. Everything scales with the text size:
 * the pill sizes are the GraphLegend card's, in em.
 */

/** Below this rendered width the graph is a phone's: the readout, and the legend with `ENLARGE_ON_PHONE`, switch to their phone sizes. */
export const NARROW_WIDTH = 600;
/** On a phone, text never renders smaller than this many CSS pixels. */
const PHONE_MIN_PX = 9;

export interface LegendScale {
	/** The text size, in graph units. */
	size: number;
	narrow: boolean;
}

/**
 * The text size in graph units. On a graph rendered under 600px wide it is at
 * least 9px on screen: an 11-unit label on a 360px graph would render at 5px.
 * `renderedWidth` 0 means not measured yet, read as wide.
 */
export function legendScale(
	textSize: number,
	renderedWidth: number,
	viewBoxWidth: number
): LegendScale {
	const narrow = renderedWidth > 0 && renderedWidth < NARROW_WIDTH;
	const scale = renderedWidth / viewBoxWidth;
	return { size: narrow ? Math.max(textSize, PHONE_MIN_PX / scale) : textSize, narrow };
}

/** On a phone the readout lists at most this many rows under the frequency. */
export const NARROW_READOUT_ROWS = 7;

/** Room kept for the value column when sizing names: `−12.3 dB` in tabular figures is about 4em. */
const READOUT_VALUE_EM = 5;

/** A readout name always has this much room, in em: `readoutSize` shrinks the text to keep it. */
const READOUT_MIN_NAME_EM = 4;

/** What a readout row takes beside its name and its sample: padding, indent, gaps and the value. */
function readoutFixed(size: number): number {
	const m = rowMetrics(size);
	return 2 * m.readoutPadX + m.indent + m.sampleGap + 2 * m.readoutGap + READOUT_VALUE_EM * size;
}

/**
 * The readout's text size: the legend's, or less where a row with the widest
 * sample and a 4em name would not fit in half the plot (a large `TEXT_SIZE`, a
 * very narrow phone). The legend keeps its own size.
 */
export function readoutSize(legendSize: number, plotWidth: number): number {
	const rowEm = readoutFixed(1) + MAX_SAMPLE_EM + READOUT_MIN_NAME_EM;
	return Math.min(legendSize, plotWidth / 2 / rowEm);
}

/**
 * How wide a readout name may get, suffix included, so the value column stays
 * put: 20em, or less where the card would otherwise be wider than half the
 * plot. A card that fits in half the plot always has room on one side of the
 * pointer, so it never covers the pointer line (it did on a phone, where the
 * text is large against the plot). At a `readoutSize` that leaves 4em or more.
 */
export function readoutNameCap(plotWidth: number, size: number, sampleWidth: number): number {
	const room = plotWidth / 2 - readoutFixed(size) - sampleWidth;
	return Math.max(0, Math.min(20 * size, room));
}

/** How many rows the readout lists under the frequency: as many as the plot holds, 7 on a phone. */
export function readoutMaxRows(plotHeight: number, size: number, narrow: boolean): number {
	const m = rowMetrics(size);
	const fit = Math.floor((plotHeight - 2 * m.readoutTop - size) / m.readoutPitch) - 1;
	return Math.max(1, narrow ? Math.min(NARROW_READOUT_ROWS, fit) : fit);
}

/** The sizes of one readout row, from the text size. */
export function rowMetrics(size: number) {
	const k = size / 12;
	return {
		size,
		sampleGap: 6 * k,
		indent: 0.9 * size,
		/** Readout rows are further apart than legend rows: values need the air. */
		readoutPitch: 1.5 * size,
		readoutPadX: 7 * k,
		readoutGap: 12 * k,
		/** The readout card hangs this far below the top of the plot. */
		readoutTop: 10 * k
	};
}

/** The baseline of text centred in a line box `top`..`top + height` (Pretendard metrics). */
const baselineIn = (top: number, height: number, fontSize: number) =>
	top + height / 2 + 0.315 * fontSize;
/** Where a sample sits for text on `baseline`: through the middle of the lowercase letters. */
const sampleYFor = (baseline: number, size: number) => baseline - 0.34 * size;

export type SampleShape =
	| {
			kind: 'line';
			x1: number;
			x2: number;
			y: number;
			color: string;
			width: number;
			/** `stroke-dasharray`; null draws solid. */
			dash: string | null;
			opacity: number;
	  }
	| {
			kind: 'rect';
			x: number;
			y: number;
			width: number;
			height: number;
			color: string;
			opacity: number;
	  };

/** A row's sample as shapes, `width` long from `x`, on `y`. */
export function sampleShapes(
	sample: RowSample,
	x: number,
	width: number,
	y: number,
	size: number
): SampleShape[] {
	if (!sample) return [];
	if (sample.kind === 'line') {
		const { color, width: stroke, dash, opacity } = sample;
		return [{ kind: 'line', x1: x, x2: x + width, y, color, width: stroke, dash, opacity }];
	}
	const height = 0.5 * size;
	const { color, opacity } = sample;
	return [{ kind: 'rect', x, y: y - height / 2, width, height, color, opacity }];
}

// ── Legend pills ───────────────────────────────────────────────────────────

/** The sizes of a pill, from the text size. */
export function pillMetrics(size: number) {
	const subSize = SUBTEXT_SCALE * size;
	return {
		size,
		padX: 0.7 * size,
		padY: 0.25 * size,
		lineHeight: LINE_HEIGHT * size,
		subSize,
		subLineHeight: LINE_HEIGHT * subSize,
		/** Between two pills. */
		gap: 0.3 * size,
		radius: 0.5 * size,
		/** A sample is drawn at least this thick, so a thin target line still shows its dash. */
		sampleStroke: Math.max(2.2, 0.2 * size),
		sampleGap: 0.36 * size,
		/** Between a sample and the next curve's word on a key line: wide, so a sample reads with the word before it. */
		keyGap: 1.2 * size,
		/** Between a group's name and its first key. */
		headGap: 0.7 * size,
		/** Between two groups on one line: wider than `keyGap`, so a name reads with the keys after it. */
		groupGap: 2 * size,
		captionGap: 0.55 * size
	};
}

/** The lines under the name (a caption that moved there, the key line) are this size against it: 10 for 11. */
export const SUBTEXT_SCALE = 10 / 11;
const LINE_HEIGHT = 1.32;
/** The key line, captions and a name's variant: regular weight, whatever `TEXT_WEIGHT` makes the names. */
export const REGULAR_WEIGHT = '400';
/**
 * A group's name: as small as the keys after it, but heavier and in the names'
 * colour, so it reads as their label and not as one more curve.
 */
export const HEAD_WEIGHT = '600';
/**
 * The weight a group's name is drawn at: `HEAD_WEIGHT`, or the names' own
 * `weight` where that is lighter, so a light `TEXT_WEIGHT` does not leave the
 * labels under an item's name bolder than the name.
 */
export function headWeight(weight: string): string {
	const own = Number(weight);
	return own > 0 && own < Number(HEAD_WEIGHT) ? weight : HEAD_WEIGHT;
}
/** A group's name is cut past this share of the pill's inner width, so its keys always have room. */
const HEAD_SHARE = 0.4;
/** Groups stack one to a line up to this many; more go side by side, in as many columns as keep to it. */
const GROUP_ROWS = 3;

/** How many groups share a line, the pill's width allowing: 1 for up to three groups, 2 for up to six. */
export const groupColumns = (count: number) => Math.max(1, Math.ceil(count / GROUP_ROWS));

/** A solid sample is this wide, in em, and a dashed one at least. */
const SAMPLE_EM = 1.6;

/**
 * How wide a legend sample is. A solid line or a band is 1.6em. A dashed line
 * is as long as its own pattern needs to end on a whole repeat (`wholeDashLength`),
 * as the sample draws it (`dashScale`), from 1.6em up to 3.5em: a sample does not
 * depend on what else is on the graph.
 */
export function pillSampleWidth(
	sample: NonNullable<RowSample>,
	size: number,
	dashScale: number
): number {
	const min = SAMPLE_EM * size;
	if (sample.kind !== 'line') return min;
	return wholeDashLength(scaleDash(sample.dash, dashScale), min, MAX_SAMPLE_EM * size);
}

/** A pill is at most this wide: 60% of the plot. */
export const pillMaxWidth = (plotWidth: number) => 0.6 * plotWidth;

/**
 * How much the dash patterns of the samples grow: with the text, where a phone
 * scaled it up from `TEXT_SIZE`, so a pattern stays readable. Never under 1.
 */
export const dashScale = (size: number, textSize: number) => Math.max(1, size / textSize);

/** `dash` (a `stroke-dasharray`) with every length multiplied by `k`. */
export function scaleDash(dash: string, k: number): string {
	if (k === 1) return dash;
	return dash.replace(/\d*\.?\d+/g, (n) => String(Number((Number(n) * k).toFixed(2))));
}

/** A pale tint is darkened to this HSL lightness: `#F0E442` at 10% is not a tint anyone sees. */
const MAX_TINT_LIGHTNESS = 0.58;
const BACKGROUND = 'var(--color-base-100)';
const NEUTRAL_PILL = {
	fill: BACKGROUND,
	stroke: `color-mix(in srgb, #7d828c 45%, ${BACKGROUND})`
};

/** `color`, no lighter than `MAX_TINT_LIGHTNESS`. A colour d3 cannot read (`var()`, `oklch()`) is kept. */
export function tintColor(color: string): string {
	const parsed = hsl(color);
	if (Number.isNaN(parsed.l) || parsed.l <= MAX_TINT_LIGHTNESS) return color;
	parsed.l = MAX_TINT_LIGHTNESS;
	return parsed.formatHex();
}

/**
 * A pill's fill and border. Tinted: the item's colour over the background, 10%
 * for the fill and 62% for the border in the light theme, 18% and 55% in the
 * dark one. The amounts are theme variables (`layout.css`), so the PNG export,
 * which renders with the light palette, gets the light amounts. Neutral
 * (`tint` null): the background, with a grey border.
 */
export function pillColors(tint: string | null): { fill: string; stroke: string } {
	if (tint === null) return NEUTRAL_PILL;
	const color = tintColor(tint);
	return {
		fill: `color-mix(in srgb, ${color} var(--color-graph-pill-tint, 10%), ${BACKGROUND})`,
		stroke: `color-mix(in srgb, ${color} var(--color-graph-pill-border, 62%), ${BACKGROUND})`
	};
}

/** What ends a text at a weight of its own, drawn in the same `<text>`: a name's variant, with the gap before it. */
export interface TextTail {
	text: string;
	weight: string;
}

/** One text the legend needs measured: as drawn, and cut at `cap` when it is wider (null: never cut). */
export interface TextProbe {
	text: string;
	size: number;
	weight: string;
	cap: number | null;
	/** Measured with `text`, as one line. */
	tail?: TextTail;
}

/** What a probe's measurement is kept under: everything its width depends on. */
export const probeKey = (probe: TextProbe) =>
	[
		probe.size,
		probe.weight,
		probe.cap ?? '',
		probe.text,
		probe.tail?.weight,
		probe.tail?.text
	].join('␟');

export interface PillOptions {
	/** The text size, in graph units. */
	size: number;
	/** The widest a pill gets, padding included. */
	maxWidth: number;
	/** The names' `font-weight`. */
	weight: string;
	/** What the samples' dash patterns are multiplied by (`dashScale`). */
	dashScale: number;
}

/** The texts of one pill, as `layoutPill` needs them measured. */
export interface PillProbes {
	name: TextProbe;
	/** The caption after the name: measured whole, to see whether it fits there. */
	caption: TextProbe | null;
	/** The caption on a line of its own, where it is cut at the pill's width. */
	subtext: TextProbe | null;
	/** The word of each key, in order. */
	words: TextProbe[];
	/** Each group, in order: its name, then the word of each of its keys. */
	groups: { head: TextProbe; words: TextProbe[] }[];
}

/** A name's variant as its text draws it. */
const variantTail = (variant: string | null): TextTail | undefined =>
	variant ? { text: VARIANT_GAP + variant, weight: REGULAR_WEIGHT } : undefined;

export function pillProbes(pill: LegendPill, opts: PillOptions): PillProbes {
	const m = pillMetrics(opts.size);
	const inner = opts.maxWidth - 2 * m.padX;
	const after = (sample: NonNullable<RowSample>) =>
		inner - pillSampleWidth(sample, opts.size, opts.dashScale) - m.sampleGap;
	const { caption } = pill;
	return {
		name: {
			text: pill.name,
			size: m.size,
			weight: pill.muted ? REGULAR_WEIGHT : opts.weight,
			cap: pill.lead ? after(pill.lead) : inner,
			tail: variantTail(pill.variant)
		},
		caption:
			caption === null ? null : { text: caption, size: m.size, weight: REGULAR_WEIGHT, cap: null },
		subtext:
			caption === null
				? null
				: { text: caption, size: m.subSize, weight: REGULAR_WEIGHT, cap: inner },
		words: pill.keys.map((k) => ({
			text: k.word,
			size: m.subSize,
			weight: REGULAR_WEIGHT,
			cap: after(k.sample)
		})),
		// A key is cut as if its group's name were as wide as a name gets: a
		// probe's cap cannot wait for the names to be measured.
		groups: pill.groups.map((group) => ({
			head: {
				text: group.name,
				size: m.subSize,
				weight: headWeight(opts.weight),
				cap: HEAD_SHARE * inner
			},
			words: group.keys.map((k) => ({
				text: k.word,
				size: m.subSize,
				weight: REGULAR_WEIGHT,
				cap: after(k.sample) - HEAD_SHARE * inner - m.headGap
			}))
		}))
	};
}

/** Every probe of `probes`, flat. */
export function probeList(probes: PillProbes): TextProbe[] {
	const groups = probes.groups.flatMap((group) => [group.head, ...group.words]);
	return [probes.name, probes.caption, probes.subtext, ...probes.words, ...groups].filter(
		(p) => p !== null
	);
}

/**
 * How many lines a pill not yet measured is counted as: its name, a key line if
 * it has keys, and its groups in the columns they take when those fit.
 */
export function estimatedLines(pill: LegendPill): number {
	const groups = pill.groups.length;
	return 1 + (pill.keys.length > 0 ? 1 : 0) + Math.ceil(groups / groupColumns(groups));
}

export interface PillText {
	role: 'name' | 'caption' | 'subtext' | 'head' | 'word';
	x: number;
	/** The baseline. */
	y: number;
	/** As drawn: cut with an ellipsis where it was measured too wide. */
	text: string;
	/** After `text` in the same `<text>`, in its colour. */
	tail?: TextTail;
	size: number;
	weight: string;
	muted: boolean;
}

/** A pill laid out; `texts` and `samples` are relative to its top-left corner. */
export interface PillLayout {
	key: string;
	tint: string | null;
	width: number;
	height: number;
	/** The lines it takes against `MAX_ROWS`: name, subtext, key lines and lines of groups. */
	lines: number;
	texts: PillText[];
	samples: SampleShape[];
}

const drawn = (probe: TextProbe, fit: TextFit) =>
	cutLine({ name: probe.text, variant: null, suffix: null }, fit.kept).name;

/**
 * Lay one pill out: the name line, with the caption beside the name when it
 * fits, else on a smaller line under it, and the item's sample (if it leads
 * one) closing the name line; then the key line, as small, each word and the
 * sample after it kept together and wrapped like words at the pill's width.
 * A sample always follows its text, so every text starts at the padding.
 * Groups come last, as a table (`layoutGroups`). A name and its variant are one
 * text, measured and cut as one, from the end: the variant is shortened before
 * the name is.
 * Null until every text is measured.
 */
export function layoutPill(
	pill: LegendPill,
	opts: PillOptions,
	fit: (probe: TextProbe) => TextFit | undefined
): PillLayout | null {
	const m = pillMetrics(opts.size);
	const probes = pillProbes(pill, opts);
	const fits = new Map<TextProbe, TextFit>();
	for (const probe of probeList(probes)) {
		const measured = fit(probe);
		if (!measured) return null;
		fits.set(probe, measured);
	}
	const of = (probe: TextProbe) => fits.get(probe) as TextFit;
	const right = opts.maxWidth - m.padX;
	const texts: PillText[] = [];
	const samples: SampleShape[] = [];
	const widthOf = (sample: NonNullable<RowSample>) =>
		pillSampleWidth(sample, opts.size, opts.dashScale);
	/** Draws `sample` from `x`; returns where it ends. */
	const sampleAt = (
		sample: NonNullable<RowSample>,
		x: number,
		baseline: number,
		textSize: number
	) => {
		const scaled =
			sample.kind === 'line'
				? {
						...sample,
						width: Math.max(sample.width, m.sampleStroke),
						dash: scaleDash(sample.dash, opts.dashScale)
					}
				: sample;
		const width = widthOf(sample);
		samples.push(...sampleShapes(scaled, x, width, sampleYFor(baseline, textSize), m.size));
		return x + width;
	};

	let top = m.padY;
	let lines = 1;
	let widest = 0;

	// The name line: the name, a caption that fits beside it, then the sample.
	let baseline = baselineIn(top, m.lineHeight, m.size);
	const nameX = m.padX;
	const leadRoom = pill.lead ? m.sampleGap + widthOf(pill.lead) : 0;
	const name = of(probes.name);
	const nameLine = cutLine({ name: pill.name, variant: pill.variant, suffix: null }, name.kept);
	texts.push({
		role: 'name',
		x: nameX,
		y: baseline,
		text: nameLine.name,
		tail: variantTail(nameLine.variant),
		size: m.size,
		weight: probes.name.weight,
		muted: pill.muted
	});
	let end = nameX + name.width;
	top += m.lineHeight;
	if (probes.caption && probes.subtext) {
		const beside = end + m.captionGap;
		const whole = of(probes.caption);
		if (name.kept === null && beside + whole.width + leadRoom <= right) {
			const { text, size, weight } = probes.caption;
			texts.push({ role: 'caption', x: beside, y: baseline, text, size, weight, muted: true });
			end = beside + whole.width;
		} else {
			const sub = of(probes.subtext);
			texts.push({
				role: 'subtext',
				x: m.padX,
				y: baselineIn(top, m.subLineHeight, m.subSize),
				text: drawn(probes.subtext, sub),
				size: m.subSize,
				weight: REGULAR_WEIGHT,
				muted: true
			});
			widest = m.padX + sub.width;
			top += m.subLineHeight;
			lines++;
		}
	}
	if (pill.lead) end = sampleAt(pill.lead, end + m.sampleGap, baseline, m.size);
	widest = Math.max(widest, end);

	// The key line: a word and the sample after it wrap together.
	let x = m.padX;
	pill.keys.forEach((key, i) => {
		const probe = probes.words[i];
		const word = of(probe);
		const width = word.width + m.sampleGap + widthOf(key.sample);
		if (i === 0 || x + width > right) {
			if (i > 0) top += m.subLineHeight;
			baseline = baselineIn(top, m.subLineHeight, m.subSize);
			x = m.padX;
			lines++;
		}
		sampleAt(key.sample, x + word.width + m.sampleGap, baseline, m.subSize);
		texts.push({
			role: 'word',
			x,
			y: baseline,
			text: drawn(probe, word),
			size: m.subSize,
			weight: REGULAR_WEIGHT,
			muted: true
		});
		widest = Math.max(widest, x + width);
		x += width + m.keyGap;
	});
	if (pill.keys.length > 0) top += m.subLineHeight;

	// The groups: a line each, or side by side in columns.
	const groups = layoutGroups(
		pill.groups.map((group, n) => {
			const { head, words } = probes.groups[n];
			const keys = group.keys.map((key, i) => ({
				sample: key.sample,
				text: drawn(words[i], of(words[i])),
				textWidth: of(words[i]).width,
				width: of(words[i]).width + m.sampleGap + widthOf(key.sample)
			}));
			return { text: drawn(head, of(head)), headWidth: of(head).width, keys };
		}),
		right - m.padX,
		m
	);
	for (const item of groups.items) {
		const y = baselineIn(top + item.line * m.subLineHeight, m.subLineHeight, m.subSize);
		const x = m.padX + item.x;
		if (item.sample) sampleAt(item.sample, x + item.textWidth + m.sampleGap, y, m.subSize);
		texts.push({
			role: item.sample ? 'word' : 'head',
			x,
			y,
			text: item.text,
			size: m.subSize,
			weight: item.sample ? REGULAR_WEIGHT : headWeight(opts.weight),
			muted: item.sample !== null
		});
	}
	top += groups.lines * m.subLineHeight;
	lines += groups.lines;
	widest = Math.max(widest, m.padX + groups.width);

	return {
		key: pill.key,
		tint: pill.tint,
		width: widest + m.padX,
		height: top + m.padY,
		lines,
		texts,
		samples
	};
}

/** One group as `layoutGroups` takes it: measured, its texts as drawn. */
interface MeasuredGroup {
	text: string;
	headWidth: number;
	/** `width` is the word, the gap and the sample after it. */
	keys: { sample: NonNullable<RowSample>; text: string; textWidth: number; width: number }[];
}

/** A text of the groups: `x` from the pill's padding, on line `line` of the groups; a name has no sample. */
interface GroupItem {
	text: string;
	textWidth: number;
	sample: NonNullable<RowSample> | null;
	x: number;
	line: number;
}

/**
 * Lay the groups out as a table, `inner` wide at most. Up to three stand one to
 * a line; more go side by side, read across and then down, in as many columns as
 * keep it to three lines (`groupColumns`), or in fewer where those do not fit.
 * The names of a column line up, and so do the first keys after them. In one
 * column a group whose keys pass `inner` wraps them under its first key; side by
 * side nothing wraps, since the columns were chosen to fit.
 */
function layoutGroups(
	groups: MeasuredGroup[],
	inner: number,
	m: ReturnType<typeof pillMetrics>
): { items: GroupItem[]; lines: number; width: number } {
	const run = (keys: MeasuredGroup['keys']) =>
		keys.reduce((sum, key) => sum + key.width, 0) + m.keyGap * Math.max(0, keys.length - 1);
	/** Each column of a table `count` wide: how wide its names are, and the column itself. */
	const columns = (count: number) =>
		Array.from({ length: count }, (_, column) => {
			const own = groups.filter((_, i) => i % count === column);
			const head = Math.max(0, ...own.map((group) => group.headWidth));
			return {
				head,
				width: head + m.headGap + Math.max(0, ...own.map((group) => run(group.keys)))
			};
		});
	const span = (count: number) =>
		columns(count).reduce((sum, column) => sum + column.width, 0) + m.groupGap * (count - 1);
	let count = Math.min(groups.length, groupColumns(groups.length));
	while (count > 1 && span(count) > inner) count--;

	const table = columns(count);
	const starts = table.map((_, column) =>
		table.slice(0, column).reduce((x, before) => x + before.width + m.groupGap, 0)
	);
	const items: GroupItem[] = [];
	let line = -1;
	let width = 0;
	groups.forEach((group, i) => {
		const column = i % count;
		if (column === 0) line++;
		const first = starts[column] + table[column].head + m.headGap;
		items.push({
			text: group.text,
			textWidth: group.headWidth,
			sample: null,
			x: starts[column],
			line
		});
		let x = first;
		group.keys.forEach((key, k) => {
			if (count === 1 && k > 0 && x + key.width > inner) {
				line++;
				x = first;
			}
			items.push({ text: key.text, textWidth: key.textWidth, sample: key.sample, x, line });
			width = Math.max(width, x + key.width);
			x += key.width + m.keyGap;
		});
	});
	return { items, lines: line + 1, width };
}

/** How tall `count` stacked pills of `lines` lines in all are, at most: every line counted as a full one. */
function stackHeight(count: number, lines: number, size: number): number {
	const m = pillMetrics(size);
	return count * (2 * m.padY + m.gap) - m.gap + lines * m.lineHeight;
}

/**
 * Fit pills in `maxRows` lines, `lines[i]` being what pill `i` takes, and in
 * `room.height` when given: on a phone the text is large against the plot, and
 * `maxRows` one-line pills stack taller than it. Whole pills are kept or left
 * out, from the end, keeping one line for the `+N more` pill. The first pill
 * always stays, even when it alone is over either limit.
 */
export function foldPills(
	lines: number[],
	maxRows: number,
	room?: { height: number; size: number }
): { kept: number; more: number } {
	const fits = (count: number, used: number) =>
		used <= maxRows && (!room || stackHeight(count, used, room.size) <= room.height);
	const total = lines.reduce((sum, n) => sum + n, 0);
	if (fits(lines.length, total)) return { kept: lines.length, more: 0 };
	let used = 0;
	let kept = 0;
	// One more pill, and the `+N more` pill with its line.
	while (kept < lines.length && (kept === 0 || fits(kept + 2, used + lines[kept] + 1))) {
		used += lines[kept];
		kept++;
	}
	return { kept, more: lines.length - kept };
}

/**
 * The corner the legend hangs from. For a left corner `x` is the pills' left
 * edge, for a right corner their right edge; for a bottom corner `y` is the
 * bottom of the last pill, for a top corner the top of the first.
 */
export interface LegendCorner {
	x: number;
	y: number;
	align: 'start' | 'end' | 'middle';
	growUp: boolean;
}

/**
 * How far the legend sits in from the plot corner, unless `POSITION` says
 * otherwise. `y` puts a bottom legend's lower edge under the −20 dB line of the
 * default scale, 7 units below the baseline of the shipped watermark (`UP: 28`
 * in `defaults/config.js`).
 */
export const DEFAULT_INSET = { x: 45, y: 21 };

/** The operator's `POSITION` offsets; a key left out of the config is undefined. */
export interface LegendOffsets {
	left?: number;
	right?: number;
	up?: number;
	down?: number;
}

/**
 * Where the legend hangs from: the plot corner moved by `x + RIGHT - LEFT` and
 * `y + DOWN - UP`, as `POSITION` always applied. A key the operator left out
 * moves the legend `DEFAULT_INSET` into the plot, from whichever corner it is
 * in, and 0 otherwise. The old defaults (`RIGHT: 44`, `UP: 43`) held for the
 * bottom-left corner only, and put a right-hand legend off the plot.
 */
export function legendCorner(
	anchor: { x: number; y: number; anchor: string; growUp: boolean },
	offsets: LegendOffsets
): LegendCorner {
	const align = anchor.anchor === 'end' ? 'end' : anchor.anchor === 'middle' ? 'middle' : 'start';
	const inset = align === 'middle' ? { x: 0, y: 0 } : DEFAULT_INSET;
	const right = offsets.right ?? (align === 'start' ? inset.x : 0);
	const left = offsets.left ?? (align === 'end' ? inset.x : 0);
	const up = offsets.up ?? (anchor.growUp ? inset.y : 0);
	const down = offsets.down ?? (anchor.growUp ? 0 : inset.y);
	return { x: anchor.x + right - left, y: anchor.y + down - up, align, growUp: anchor.growUp };
}

/**
 * How tall the legend may stack from `corner` before it leaves the plot: up to
 * the plot's top for a legend that grows up, down to its bottom otherwise.
 */
export function legendRoom(corner: LegendCorner, plot: { yTop: number; yBottom: number }): number {
	return corner.growUp ? corner.y - plot.yTop : plot.yBottom - corner.y;
}

export type PlacedPill = PillLayout & { x: number; y: number };

/**
 * Stack the pills from `corner`, one under the other. In a left corner their
 * left edges line up; in a right corner their right edges do, the text inside
 * still left-aligned. A centred legend is a left-aligned block around `corner.x`.
 */
export function stackPills(pills: PillLayout[], corner: LegendCorner, size: number): PlacedPill[] {
	const { gap } = pillMetrics(size);
	const widest = Math.max(0, ...pills.map((pill) => pill.width));
	const total = pills.reduce((h, pill) => h + pill.height, 0) + gap * Math.max(0, pills.length - 1);
	let top = corner.growUp ? corner.y - total : corner.y;
	return pills.map((pill) => {
		const x =
			corner.align === 'end'
				? corner.x - pill.width
				: corner.align === 'middle'
					? corner.x - widest / 2
					: corner.x;
		const placed = { ...pill, x, y: top };
		top += pill.height + gap;
		return placed;
	});
}

// ── Readout card ───────────────────────────────────────────────────────────

export interface ReadoutRowLayout {
	shapes: SampleShape[];
	nameX: number;
	valueX: number;
	baseline: number;
}

export interface ReadoutLayout {
	card: { x: number; y: number; width: number; height: number };
	frequency: { x: number; baseline: number };
	rows: ReadoutRowLayout[];
}

/**
 * The readout card: the frequency on top, then one line per row, values
 * right-aligned in one column. It sits beside the pointer, flips to its left
 * when it would cross the plot edge, and is clamped to the plot. Row `i` is
 * `rows[i]`; a row with no sample (a header, the `+N more` line) still puts its
 * name in the name column. `card` is in graph units; everything inside it is
 * relative to its top-left corner, so moving the card moves nothing else.
 */
export function layoutReadout(opts: {
	rows: LegendRow[];
	size: number;
	sampleWidth: number;
	pointerX: number;
	plot: { xStart: number; xEnd: number; yTop: number; yBottom: number };
	/** Measured (already fitted) widths. */
	frequencyWidth: number;
	nameWidths: number[];
	valueWidths: number[];
}): ReadoutLayout {
	const { rows, size, sampleWidth, pointerX, plot } = opts;
	const m = rowMetrics(size);
	const nameOffset = (row: LegendRow) => (row.child ? m.indent : 0) + sampleWidth + m.sampleGap;
	// The samples share a column; a dashed one stops on the last whole repeat that fits in it.
	const drawn = (sample: RowSample) =>
		sample?.kind === 'line' ? wholeDashLength(sample.dash, sampleWidth, sampleWidth) : sampleWidth;
	const names = Math.max(0, ...rows.map((row, i) => nameOffset(row) + opts.nameWidths[i]));
	const values = Math.max(0, ...opts.valueWidths);
	const width =
		2 * m.readoutPadX +
		Math.max(opts.frequencyWidth, names + (values > 0 ? m.readoutGap + values : 0));
	const height = m.readoutPitch * (rows.length + 1) + size;

	const after = pointerX + m.readoutGap;
	const beside = after + width > plot.xEnd ? pointerX - m.readoutGap - width : after;
	const x = Math.max(plot.xStart, Math.min(beside, plot.xEnd - width));
	const y = plot.yTop + m.readoutTop;
	const left = m.readoutPadX;

	return {
		card: { x, y, width, height },
		frequency: { x: left, baseline: m.readoutPitch },
		rows: rows.map((row, i) => {
			const baseline = m.readoutPitch * (i + 2);
			const sampleX = left + (row.child ? m.indent : 0);
			return {
				shapes: sampleShapes(
					row.sample,
					sampleX,
					drawn(row.sample),
					sampleYFor(baseline, size),
					size
				),
				nameX: left + nameOffset(row),
				valueX: width - m.readoutPadX,
				baseline
			};
		})
	};
}
