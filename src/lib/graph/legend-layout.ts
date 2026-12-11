import { MAX_SAMPLE_EM, type LegendRow, type RowSample } from './curve-label-rows.js';

/**
 * Where the legend chips and the readout card put things, in graph (viewBox)
 * units. Pure: text widths come in measured, so the numbers can be checked
 * against the design without a browser. At the default text size of 12 they are
 * the GraphLegend card's: rows 16 high, 6 units of chip padding, a 2-unit gap
 * between chips, child names 0.9em in; readout rows 18 apart. Everything scales
 * with the text size.
 */

/** Below this rendered width the graph is a phone's, and the legend switches to its phone sizes. */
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
 * least 9px on screen: a 12-unit label on a 360px graph would render at 5px.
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

/** On a phone the legend lists at most this many rows, whatever `MAX_ROWS` says. */
export const NARROW_MAX_ROWS = 5;
/** On a phone the readout lists at most this many rows under the frequency. */
export const NARROW_READOUT_ROWS = 7;

export function legendMaxRows(configured: number, narrow: boolean): number {
	return narrow ? Math.min(configured, NARROW_MAX_ROWS) : configured;
}

/**
 * How wide a legend row's text may get before it is cut with an ellipsis: the
 * whole row, sample and indent included, takes at most 60% of the plot.
 */
export function legendTextCap(
	plotWidth: number,
	size: number,
	sampleWidth: number,
	child: boolean
): number {
	const m = rowMetrics(size);
	return 0.6 * plotWidth - sampleWidth - m.sampleGap - (child ? m.indent : 0);
}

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

/** The sizes of one row, from the text size. */
export function rowMetrics(size: number) {
	const k = size / 12;
	const subSize = size * SUBTEXT_SCALE;
	return {
		size,
		rowHeight: size + 4,
		subSize,
		subLineHeight: subSize + 3,
		padX: 6 * k,
		padY: 1 * k,
		chipGap: 2 * k,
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

/** The subtext's size against the name's. */
export const SUBTEXT_SCALE = 0.84;

/** The baseline of text centred in a line box `top`..`top + height` (Pretendard metrics). */
const baselineIn = (top: number, height: number, fontSize: number) =>
	top + height / 2 + 0.4 * fontSize;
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

/** Ramp segments are this thick, a little heavier than a line, so each shade reads. */
const RAMP_STROKE = 2.5;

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
	if (sample.kind === 'band') {
		const height = 0.5 * size;
		const { color, opacity } = sample;
		return [{ kind: 'rect', x, y: y - height / 2, width, height, color, opacity }];
	}
	const pitch = width / sample.colors.length;
	const gap = Math.min(1.5 * (size / 12), pitch / 2);
	return sample.colors.map((color, i) => ({
		kind: 'line',
		x1: x + i * pitch,
		x2: x + i * pitch + pitch - gap,
		y,
		color,
		width: RAMP_STROKE,
		dash: null,
		opacity: 1
	}));
}

// ── Legend chips ───────────────────────────────────────────────────────────

/**
 * The corner the legend hangs from. For a left corner `x` is where the samples
 * start, for a right corner where they end; for a bottom corner `y` is the
 * bottom of the last chip, for a top corner the top of the first.
 */
export interface LegendCorner {
	x: number;
	y: number;
	align: 'start' | 'end' | 'middle';
	growUp: boolean;
}

/** How far the legend sits in from the plot corner, unless `POSITION` says otherwise. */
export const DEFAULT_INSET = 30;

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
	const inset = align === 'middle' ? 0 : DEFAULT_INSET;
	const right = offsets.right ?? (align === 'start' ? inset : 0);
	const left = offsets.left ?? (align === 'end' ? inset : 0);
	const up = offsets.up ?? (anchor.growUp ? inset : 0);
	const down = offsets.down ?? (anchor.growUp ? 0 : inset);
	return { x: anchor.x + right - left, y: anchor.y + down - up, align, growUp: anchor.growUp };
}

export interface ChipRow {
	row: LegendRow;
	shapes: SampleShape[];
	textX: number;
	baseline: number;
	anchor: 'start' | 'end';
	/** The subtext's baseline, or null with no subtext. */
	subBaseline: number | null;
}

export interface Chip {
	key: string;
	x: number;
	y: number;
	width: number;
	height: number;
	rows: ChipRow[];
}

export interface ChipInput {
	key: string;
	rows: LegendRow[];
}

/** Measured text widths: the name line (name and suffix) and the subtext of a row. */
export type RowWidths = (chip: string, row: LegendRow) => { line: number; subtext: number };

/**
 * Lay the chips out from `corner`, one under the other. The samples form a
 * column on the corner's side; names follow them on the left, and come before
 * them, right-aligned, on the right. A child's name is indented, its sample
 * stays in the column.
 */
export function layoutLegend(
	chips: ChipInput[],
	opts: { corner: LegendCorner; size: number; sampleWidth: number; widths: RowWidths }
): Chip[] {
	const { corner, size, sampleWidth, widths } = opts;
	const m = rowMetrics(size);
	const textOffset = sampleWidth + m.sampleGap;
	const indentOf = (row: LegendRow) => (row.child ? m.indent : 0);
	const contentWidth = (chip: ChipInput) =>
		Math.max(
			0,
			...chip.rows.map((row) => {
				const { line, subtext } = widths(chip.key, row);
				return textOffset + indentOf(row) + Math.max(line, subtext);
			})
		);
	const heightOf = (chip: ChipInput) =>
		2 * m.padY + chip.rows.reduce((h, r) => h + m.rowHeight + (r.subtext ? m.subLineHeight : 0), 0);

	const widest = Math.max(0, ...chips.map(contentWidth));
	const total =
		chips.reduce((h, chip) => h + heightOf(chip), 0) + m.chipGap * Math.max(0, chips.length - 1);
	let top = corner.growUp ? corner.y - total : corner.y;

	return chips.map((chip) => {
		const content = contentWidth(chip);
		const height = heightOf(chip);
		const right = corner.align === 'end';
		// The edge the samples hang from: left for left and centred legends, right for right ones.
		const edge = corner.align === 'middle' ? corner.x - widest / 2 : corner.x;
		const x = right ? edge + m.padX - (content + 2 * m.padX) : edge - m.padX;

		let rowTop = top + m.padY;
		const rows = chip.rows.map((row): ChipRow => {
			const baseline = baselineIn(rowTop, m.rowHeight, size);
			const sampleX = right ? edge - sampleWidth : edge;
			const textX = right
				? sampleX - m.sampleGap - indentOf(row)
				: edge + textOffset + indentOf(row);
			const subBaseline = row.subtext
				? baselineIn(rowTop + m.rowHeight, m.subLineHeight, m.subSize)
				: null;
			rowTop += m.rowHeight + (row.subtext ? m.subLineHeight : 0);
			return {
				row,
				shapes: sampleShapes(row.sample, sampleX, sampleWidth, sampleYFor(baseline, size), size),
				textX,
				baseline,
				anchor: right ? 'end' : 'start',
				subBaseline
			};
		});
		const placed = { key: chip.key, x, y: top, width: content + 2 * m.padX, height, rows };
		top += height + m.chipGap;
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
				shapes: sampleShapes(row.sample, sampleX, sampleWidth, sampleYFor(baseline, size), size),
				nameX: left + nameOffset(row),
				valueX: width - m.readoutPadX,
				baseline
			};
		})
	};
}
