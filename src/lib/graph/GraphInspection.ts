import * as d3 from 'd3';
import type { FRDataPoint } from '#lib/types/data-types.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import type { GraphEngine } from './GraphEngine.svelte.js';
import { baseline, compensateAt } from './baseline.js';
import { lookupFRValueAtFreq } from '#lib/utils/fr-lookup.js';
import {
	drawnDashes,
	foldReadout,
	formatFrequency,
	formatLevel,
	isMutedRow,
	moreRow,
	readoutItems,
	sampleWidthEm,
	type LegendInput,
	type LegendRow
} from './curve-label-rows.js';
import { liveEq } from './eq-source-context.js';
import { readLegendConfig, type LegendConfig } from './legend-config.js';
import {
	layoutReadout,
	legendScale,
	readoutMaxRows,
	readoutNameCap,
	readoutSize,
	REGULAR_WEIGHT,
	type SampleShape
} from './legend-layout.js';
import {
	beforeSuffix,
	cutLine,
	fitText,
	SUFFIX_GAP,
	VARIANT_GAP,
	type LineText,
	type TextFit
} from './svg-text-fit.js';

/** How far the mouse tracker extends past the plot edges, in viewBox units.
 *  There are 15 units of margin on each side, so this stays inside the SVG. */
const TRACKER_OVERHANG = 4;

/** `--color-line`, which Tailwind keeps out of the runtime variables. */
const LINE_COLOR = 'color-mix(in oklab, var(--color-base-content) 15%, transparent)';
const LABEL = 'var(--color-graph-label)';
const MUTED = 'var(--color-graph-label-muted)';
/** A level the curve has no data for (outside its measured range). */
const NO_VALUE = '—';

type Selection<E extends Element> = d3.Selection<E, unknown, null, undefined>;

interface ReadoutRowNodes {
	group: Selection<SVGGElement>;
	sample: Selection<SVGGElement>;
	name: Selection<SVGTextElement>;
	value: Selection<SVGTextElement>;
	/** What the name was written from (text, size, cap); an unchanged row is not rewritten or re-measured. */
	nameKey: string;
	/** The name's measured fit; null until measured. */
	fit: TextFit | null;
	/** What the sample was drawn from, so it is redrawn only when it changes. */
	sampleKey: string;
}

/**
 * The pointer readout: a vertical line at the pointer, a dot where it crosses
 * each curve, and a card beside it listing the frequency and every curve's
 * level there. The rows are `readoutItems`, the legend's model with every
 * channel and run listed; the geometry is `layoutReadout`.
 */
class GraphInspection {
	graphEngine: GraphEngine;
	isEnabled: boolean;
	verticalLine!: Selection<SVGLineElement>;
	inspectionGroup!: Selection<SVGGElement>;
	dotGroup!: Selection<SVGGElement>;
	card!: Selection<SVGGElement>;
	cardRect!: Selection<SVGRectElement>;
	frequencyText!: Selection<SVGTextElement>;
	/** A hidden ellipsis in the readout's font: what a cut name adds. */
	ellipsisProbe!: Selection<SVGTextElement>;
	rowGroup!: Selection<SVGGElement>;
	bisector: (array: ArrayLike<FRDataPoint>, x: number, lo?: number, hi?: number) => number;
	mouseTracker: Selection<SVGRectElement> | null;
	/** The readout rows, kept between renders and reused rather than rebuilt. */
	private _rows: ReadoutRowNodes[] = [];
	private _frame: number | null = null;
	private _pendingEvent: MouseEvent | null = null;
	private _config: LegendConfig;
	/**
	 * A web font that finishes loading changes every width: the names are written
	 * out whole and measured again on the next render, as the legend's are.
	 */
	private _onFontsLoaded = () => {
		for (const row of this._rows) row.nameKey = '';
	};

	constructor(graphEngine: GraphEngine) {
		this.graphEngine = graphEngine;
		this.isEnabled = false;
		this.mouseTracker = null;
		this._config = readLegendConfig();
		const byFrequency = d3.bisector<FRDataPoint, number>((d) => d[0]);
		this.bisector = (array, x, lo, hi) => byFrequency.left(array, x, lo, hi);

		this._setupInspectionElements();
		document.fonts.addEventListener('loadingdone', this._onFontsLoaded);
	}

	_setupInspectionElements() {
		this.inspectionGroup = this.graphEngine.svg
			.append('g')
			.attr('class', 'fr-graph-inspection')
			.style('pointer-events', 'none')
			.style('display', 'none');

		this.verticalLine = this.inspectionGroup
			.append('line')
			.attr('class', 'inspection-line')
			.attr('y1', this.graphEngine.graphGeometry.yTop)
			.attr('y2', this.graphEngine.graphGeometry.yBottom)
			.attr('stroke', 'var(--color-base-content)')
			.attr('stroke-width', 1)
			.attr('stroke-dasharray', '2 3')
			.attr('stroke-opacity', 0.55);

		this.dotGroup = this.inspectionGroup.append('g').attr('class', 'inspection-dots');

		this.card = this.inspectionGroup.append('g').attr('class', 'inspection-values');
		this.cardRect = this.card
			.append('rect')
			.attr('class', 'inspection-card')
			.attr('fill', 'var(--color-base-100)')
			.attr('fill-opacity', 0.94)
			.attr('stroke', LINE_COLOR)
			.attr('stroke-width', 1)
			.attr('vector-effect', 'non-scaling-stroke');
		this.frequencyText = this.card
			.append('text')
			.attr('class', 'inspection-frequency')
			.attr('font-weight', 600)
			.attr('fill', LABEL);
		this.ellipsisProbe = this.card
			.append('text')
			.attr('class', 'inspection-probe')
			.attr('visibility', 'hidden')
			.attr('font-weight', this._config.weight)
			.text('…');
		this.rowGroup = this.card.append('g').attr('class', 'inspection-rows');
	}

	/** Called by GraphPanel component to toggle inspection mode */
	setEnabled(enabled: boolean) {
		this.isEnabled = enabled;

		if (enabled) {
			this._enableMouseTracking();
			this._hideLabels();
			this.inspectionGroup.style('display', 'block');
		} else {
			this._disableMouseTracking();
			this._showLabels();
			this.inspectionGroup.style('display', 'none');
		}
	}

	_enableMouseTracking() {
		// Re-enabling without disabling first would orphan the previous rect: it
		// keeps `pointer-events: all` and its mousemove handler, stacked over the
		// plot, and `_disableMouseTracking` only ever removes the newest one.
		this._disableMouseTracking();

		// Overhang past the plot edges, into the margin. A pointer position is an
		// integer CSS pixel, so a rect ending exactly on `xEnd` leaves the final
		// pixel column unreachable — and on a log axis that one pixel is a constant
		// ~0.65% of the *frequency*, i.e. ~130 Hz at the 20 kHz end. Without this the
		// axis tops out around 19870 Hz. `_onMouseMove` clamps back into the domain.
		const g = this.graphEngine.graphGeometry;
		this.mouseTracker = this.graphEngine.svg
			.append('rect')
			.attr('class', 'mouse-tracker')
			.attr('x', g.xStart - TRACKER_OVERHANG)
			.attr('y', g.yTop)
			.attr('width', g.xEnd - g.xStart + TRACKER_OVERHANG * 2)
			.attr('height', g.yBottom - g.yTop)
			.attr('fill', 'none')
			.attr('pointer-events', 'all')
			.style('cursor', 'crosshair');

		this.mouseTracker
			.on('mousemove', (event) => this._onMouseMove(event))
			.on('mouseleave', () => this._onMouseLeave());
	}

	_disableMouseTracking() {
		this._cancelFrame();
		if (this.mouseTracker) {
			this.mouseTracker.remove();
			this.mouseTracker = null;
		}
	}

	/**
	 * A mousemove only records the latest event; the readout is rendered at most once
	 * per animation frame. A mouse reports faster than the display refreshes, and each
	 * render rewrites the values and measures them.
	 */
	_onMouseMove(event: MouseEvent) {
		this._pendingEvent = event;
		if (this._frame !== null) return;
		this._frame = requestAnimationFrame(() => {
			this._frame = null;
			const pending = this._pendingEvent;
			this._pendingEvent = null;
			if (pending) this._renderAt(pending);
		});
	}

	_renderAt(event: MouseEvent) {
		// The tracker is named explicitly: `currentTarget` is null once dispatch has
		// finished, and this runs a frame later.
		const [rawX] = d3.pointer(event, this.mouseTracker?.node() ?? undefined);
		const g = this.graphEngine.graphGeometry;
		// Clamp the overhang back onto the plot so the readout stays inside the
		// 20 Hz–20 kHz domain and `_interpolateSPL` never extrapolates.
		const mouseX = Math.min(Math.max(rawX, g.xStart), g.xEnd);
		const frequency = this.graphEngine.xScale.invert(mouseX);

		this._updateReadout(frequency, mouseX);
		this.verticalLine.attr('x1', mouseX).attr('x2', mouseX);
	}

	_onMouseLeave() {
		// Drop the frame still waiting: it would paint a position the pointer has
		// already left, after the readout dimmed.
		this._cancelFrame();
		this.inspectionGroup.style('opacity', 0.7);
	}

	_cancelFrame() {
		if (this._frame !== null) {
			cancelAnimationFrame(this._frame);
			this._frame = null;
		}
		this._pendingEvent = null;
	}

	/**
	 * Render the card and the dots at `frequency`. Every text is written first,
	 * then every width is read, then everything else is written: a write between
	 * two reads would force one layout per row.
	 */
	_updateReadout(frequency: number, mouseX: number) {
		const engine = this.graphEngine;
		const g = engine.graphGeometry;
		const legend = legendScale(
			this._config.readoutTextSize,
			engine.renderedWidth,
			engine.viewBoxWidth
		);
		const { narrow } = legend;
		const size = readoutSize(legend.size, g.xEnd - g.xStart);
		const input: LegendInput = {
			items: Array.from(frStore.entries.values()),
			eq: liveEq(),
			style: engine.traceStyle()
		};
		const maxRows = readoutMaxRows(g.yBottom - g.yTop, size, narrow);
		const { rows, more } = foldReadout(readoutItems(input), maxRows);
		if (more > 0) rows.push(moreRow(more));
		const levels = rows.map((row) => (row.value ? this._levelAt(row.value.data, frequency) : null));
		const sampleWidth = sampleWidthEm(drawnDashes(input), size) * size;
		const cap = readoutNameCap(g.xEnd - g.xStart, size, sampleWidth);

		// Write: the texts.
		this.frequencyText.attr('font-size', size).text(formatFrequency(frequency));
		this.ellipsisProbe.attr('font-size', size);
		const nodes = this._syncRows(rows.length);
		rows.forEach((row, i) => {
			const node = nodes[i];
			const nameKey = [size, cap, isMutedRow(row), row.name, row.variant, row.suffix].join('␟');
			if (node.nameKey !== nameKey) {
				node.nameKey = nameKey;
				node.fit = null;
				writeName(node.name, row, row, size, this._config.weight);
			}
			const level = levels[i];
			node.value
				.attr('font-size', size)
				.text(row.value ? (level === null ? NO_VALUE : formatLevel(level)) : '');
		});

		// Read: every width.
		const ellipsis = (this.ellipsisProbe.node() as SVGTextElement).getComputedTextLength();
		const frequencyWidth = (this.frequencyText.node() as SVGTextElement).getComputedTextLength();
		const cut: number[] = [];
		for (const [i, node] of nodes.entries()) {
			if (node.fit) continue;
			// A curve's row is told from its neighbours by its suffix (its channel): cut its name instead.
			const row = rows[i];
			const tailFrom = row.child && row.suffix ? beforeSuffix(row) : undefined;
			node.fit = fitText(node.name.node() as SVGTextElement, cap, ellipsis, tailFrom);
			if (node.fit.kept !== null) cut.push(i);
		}
		const valueWidths = nodes.map((node) =>
			(node.value.node() as SVGTextElement).getComputedTextLength()
		);

		// Write: the cut names, then the layout.
		for (const i of cut) {
			const fit = nodes[i].fit;
			const line = cutLine(rows[i], fit?.kept ?? null, fit?.keepSuffix);
			writeName(nodes[i].name, rows[i], line, size, this._config.weight);
		}
		const layout = layoutReadout({
			rows,
			size,
			sampleWidth,
			pointerX: mouseX,
			plot: g,
			frequencyWidth,
			nameWidths: nodes.map((node) => node.fit?.width ?? 0),
			valueWidths
		});
		const { card } = layout;
		this.card.attr('transform', `translate(${card.x}, ${card.y})`);
		this.cardRect
			.attr('width', card.width)
			.attr('height', card.height)
			.attr('rx', size / 2);
		this.frequencyText.attr('x', layout.frequency.x).attr('y', layout.frequency.baseline);
		layout.rows.forEach((place, i) => {
			const node = nodes[i];
			node.name.attr('x', place.nameX).attr('y', place.baseline);
			node.value.attr('x', place.valueX).attr('y', place.baseline);
			const sampleKey = JSON.stringify(place.shapes);
			if (node.sampleKey !== sampleKey) {
				node.sampleKey = sampleKey;
				drawShapes(node.sample, place.shapes);
			}
		});
		this._updateDots(rows, levels, frequency, mouseX, size);

		this.inspectionGroup.style('opacity', 1);
	}

	/**
	 * A dot where the pointer line crosses each listed curve, on the curve as drawn
	 * (offset and all). None past the ends of a curve's data: the value is held
	 * there, but no line is drawn for the dot to sit on.
	 */
	private _updateDots(
		rows: LegendRow[],
		levels: (number | null)[],
		frequency: number,
		x: number,
		size: number
	) {
		const g = this.graphEngine.graphGeometry;
		const k = size / 12;
		const dots = rows.flatMap((row, i) => {
			const level = levels[i];
			if (!row.value?.dot || level === null || !spans(row.value.data, frequency)) return [];
			const y = this.graphEngine.yScale(level + row.value.yOffset);
			return y >= g.yTop && y <= g.yBottom ? [{ y, color: row.value.color }] : [];
		});
		this.dotGroup
			.selectAll('circle')
			.data(dots)
			.join('circle')
			.attr('class', 'inspection-dot')
			.attr('cx', x)
			.attr('cy', (d) => d.y)
			.attr('r', 2.6 * k)
			.attr('fill', (d) => d.color)
			.attr('stroke', 'var(--color-base-100)')
			.attr('stroke-width', 1.3 * k);
	}

	/** Grow or trim the kept row nodes to `count`, returning them. */
	private _syncRows(count: number): ReadoutRowNodes[] {
		for (const row of this._rows.splice(count)) row.group.remove();
		while (this._rows.length < count) {
			const group = this.rowGroup.append('g').attr('class', 'inspection-row');
			const sample = group.append('g').attr('class', 'inspection-sample');
			const name = group.append('text').attr('class', 'inspection-name');
			const value = group
				.append('text')
				.attr('class', 'inspection-value')
				.attr('text-anchor', 'end')
				.attr('font-weight', 500)
				.attr('fill', LABEL)
				.style('font-variant-numeric', 'tabular-nums');
			this._rows.push({ group, sample, name, value, nameKey: '', fit: null, sampleKey: '' });
		}
		return this._rows;
	}

	/** The level `data` reads at `frequency`, against the baseline in effect; null outside its data. */
	private _levelAt(data: FRDataPoint[], frequency: number): number | null {
		const spl = this._interpolateSPL(data, frequency);
		return spl === null ? null : this._applyBaselineCompensation(spl, frequency);
	}

	_interpolateSPL(channelData: [number, number][], frequency: number): number | null {
		return lookupFRValueAtFreq(channelData, frequency);
	}

	_applyBaselineCompensation(splValue: number, frequency: number): number {
		return compensateAt(splValue, frequency, baseline.channelData);
	}

	/**
	 * With `visibility`, not `display: none`: the legend measures its text while
	 * hidden, and text that is not rendered measures 0 wide.
	 */
	_hideLabels() {
		this.graphEngine.svg.selectAll('.fr-graph-label').style('visibility', 'hidden');
	}

	_showLabels() {
		this.graphEngine.svg.selectAll('.fr-graph-label').style('visibility', null);
	}

	onLabelsUpdated() {
		if (this.isEnabled) {
			this._hideLabels();
		}
	}

	destroy() {
		this._disableMouseTracking();
		document.fonts.removeEventListener('loadingdone', this._onFontsLoaded);
		this.inspectionGroup.remove();
	}
}

/**
 * Whether `data` (sorted by frequency) has a curve at `frequency`, both ends
 * included. The pointer's frequency comes off a log scale, hence the tolerance.
 */
function spans(data: FRDataPoint[], frequency: number): boolean {
	const TOLERANCE = 1e-6;
	const first = data[0][0];
	const last = data[data.length - 1][0];
	return frequency >= first * (1 - TOLERANCE) && frequency <= last * (1 + TOLERANCE);
}

/** A row's name, its variant and its muted suffix, as the legend draws them: `line` is the row's, or what a cut kept of it. */
function writeName(
	text: Selection<SVGTextElement>,
	row: LegendRow,
	{ name, variant, suffix }: LineText,
	size: number,
	weight: string
) {
	const muted = isMutedRow(row);
	text
		.attr('font-size', size)
		.attr('font-weight', muted ? 500 : weight)
		.attr('fill', muted ? MUTED : LABEL)
		.text(name);
	if (variant) {
		text
			.append('tspan')
			.attr('class', 'inspection-variant')
			.attr('font-weight', REGULAR_WEIGHT)
			.text(VARIANT_GAP + variant);
	}
	if (suffix) {
		text
			.append('tspan')
			.attr('class', 'inspection-suffix')
			.attr('fill', MUTED)
			.attr('font-weight', 500)
			.text(SUFFIX_GAP + suffix);
	}
}

function drawShapes(group: Selection<SVGGElement>, shapes: SampleShape[]) {
	group.selectAll('*').remove();
	for (const shape of shapes) {
		if (shape.kind === 'line') {
			group
				.append('line')
				.attr('x1', shape.x1)
				.attr('x2', shape.x2)
				.attr('y1', shape.y)
				.attr('y2', shape.y)
				.attr('stroke', shape.color)
				.attr('stroke-width', shape.width)
				.attr('stroke-dasharray', shape.dash)
				.attr('opacity', shape.opacity === 1 ? null : shape.opacity);
		} else {
			group
				.append('rect')
				.attr('x', shape.x)
				.attr('y', shape.y)
				.attr('width', shape.width)
				.attr('height', shape.height)
				.attr('fill', shape.color)
				.attr('opacity', shape.opacity);
		}
	}
}

export default GraphInspection;
