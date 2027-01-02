import * as d3 from 'd3';
import type { GraphEngine } from './GraphEngine.svelte.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { linkStore } from '#lib/stores/link-store.svelte.js';
import { eqCommands, type SiteTilt } from '#lib/services/eq-commands.js';
import { filterGainRange, filterGraphName, formatFilterGain } from '#lib/utils/filter-range.js';

/** Which end of the lever: -1 the bass grip, 1 the treble grip. */
type Side = -1 | 1;

interface TiltDatum extends SiteTilt {
	/** Flat index of the tilt's first band, which stands for the whole filter in a command. */
	index: number;
	/** How many other levers sit outside this one. */
	order: number;
}

interface GripDatum {
	tilt: TiltDatum;
	side: Side;
}

/** The band selection, which the overlay keeps for its nodes and the levers alike. */
interface TiltSelection {
	get(): number | null;
	toggle(index: number): void;
}

interface TiltDrag {
	id: string;
	startX: number;
	startY: number;
	startSlope: number;
	/** The pointer went past the click threshold. */
	moved: boolean;
}

type GripDragEvent = d3.D3DragEvent<SVGGElement, GripDatum, unknown>;

const INK = 'var(--color-base-content)';
const PAPER = 'var(--color-base-100)';
const GRIP = { width: 18, height: 28 };
/** The y-axis handle's radius grows on a small screen, and the grips with it. */
const MOBILE_SCALE = 1.75;
/** Between a grip and the y-axis handle, and between the grips of two levers. */
const GAP = 5;
/** Reach of a grip's hit area around its centre; toward the plot edge it stops short of the handle. */
const HIT = { inward: 32, outward: 12, y: 24 };
/** Between the names of two levers. */
const NAME_LINE = 13;

/**
 * A site `TILT` on the graph: one lever in place of its two shelves' nodes.
 *
 * The line has the tilt's slope and turns on the frequency the slope leaves alone, marked by a
 * fulcrum. A grip at each end follows the pointer up and down; the frequencies are not the
 * visitor's to move. The grips stop short of the plot edge because the y-axis handle on the right
 * one follows the 0 dB line, where they would meet it at every small slope.
 */
export class GraphTiltLevers {
	private readonly graphEngine: GraphEngine;
	private readonly group: d3.Selection<SVGGElement, unknown, null, undefined>;
	private readonly selection: TiltSelection;
	private hovered: string | null = null;
	/** The end last pointed at: it carries the readout. */
	private side: Side = 1;
	private drag: TiltDrag | null = null;
	/** Where this render has put a lever's name so far, so the next one keeps off it. */
	private nameYs: number[] = [];

	// As for a band node: a pointer that moves less than this is a click.
	private static readonly CLICK_DRAG_THRESHOLD = 3;

	constructor(
		graphEngine: GraphEngine,
		parent: d3.Selection<SVGGElement, unknown, null, undefined>,
		selection: TiltSelection
	) {
		this.graphEngine = graphEngine;
		this.group = parent.append('g').attr('class', 'eq-tilt-levers');
		this.selection = selection;
	}

	clear(): void {
		this.hovered = null;
		this.drag = null;
		this.group.selectAll('.eq-tilt-lever').remove();
	}

	/** Draw a lever for each tilt that is on. Returns the bands they stand for, by flat index. */
	render(): Set<number> {
		const tilts = eqCommands.siteTilts();
		const data = tilts
			.filter(({ enabled }) => enabled)
			.map((tilt, order): TiltDatum => ({ ...tilt, index: tilt.indices[0], order }));
		// A grip removed under the pointer never gets its `mouseleave`.
		if (!data.some(({ def }) => def.id === this.hovered)) this.hovered = null;
		this.nameYs = [];

		const levers = this.group
			.selectAll<SVGGElement, TiltDatum>('.eq-tilt-lever')
			.data(data, (d) => d.def.id);
		levers.exit().remove();
		const merged = this._enter(levers.enter()).merge(levers);
		merged.each((d, i, elements) => {
			this._draw(d3.select(elements[i]), d);
		});

		return new Set(tilts.flatMap(({ indices }) => indices));
	}

	/** Step the tilt whose first band is at `index` by `steps` of its own; false for any other band. */
	nudge(index: number, steps: number): boolean {
		const tilt = eqCommands.siteTilts().find(({ indices }) => indices[0] === index);
		if (!tilt) return false;
		const { step } = filterGainRange(tilt.def);
		eqCommands.setSiteFilterGain(index, tilt.slope + steps * step);
		eqCommands.flushBand(index);
		return true;
	}

	/** Where a held tilt is now: Delete or an undo may take it out from under the pointer. */
	private _indexOf({ def }: TiltDatum): number | undefined {
		return eqCommands.siteTilts().find((tilt) => tilt.def.id === def.id)?.indices[0];
	}

	private _scale(): number {
		return this.graphEngine.graphHandle.isMobile ? MOBILE_SCALE : 1;
	}

	/** From the pivot to either grip: in graph units, and in octaves. */
	private _reach(d: TiltDatum): { reach: number; octaves: number } {
		const { xScale, graphGeometry, graphHandle } = this.graphEngine;
		const width = GRIP.width * this._scale();
		const inset = graphHandle.handleRadius + GAP + width / 2 + d.order * (width + GAP);
		const { pivot } = d;
		const end = graphGeometry.xEnd - inset;
		return { reach: end - xScale(pivot), octaves: Math.log2(xScale.invert(end) / pivot) };
	}

	private _enter(enter: d3.Selection<d3.EnterElement, TiltDatum, SVGGElement, unknown>) {
		const lever = enter.append('g').attr('class', 'eq-tilt-lever');
		const inert = lever.append('g').style('pointer-events', 'none');
		inert.append('path').attr('class', 'eq-tilt-wedge').attr('fill', INK).attr('opacity', 0.09);
		inert.append('line').attr('class', 'eq-tilt-line').attr('stroke', INK);
		inert
			.append('path')
			.attr('class', 'eq-tilt-fulcrum')
			.attr('d', 'M0 2 l7 12 h-14 Z')
			.attr('fill', PAPER)
			.attr('stroke', INK)
			.attr('stroke-width', 1.6)
			.attr('stroke-linejoin', 'round');
		inert
			.append('path')
			.attr('class', 'eq-tilt-rail')
			.attr('fill', 'none')
			.attr('stroke', INK)
			.attr('stroke-width', 1.5)
			.attr('opacity', 0.35);
		return lever;
	}

	private _draw(lever: d3.Selection<SVGGElement, unknown, null, undefined>, d: TiltDatum): void {
		const { xScale, baseYScale: y, graphGeometry } = this.graphEngine;
		const scale = this._scale();
		const { pivot } = d;
		const { reach, octaves } = this._reach(d);
		const x = (side: Side) => xScale(pivot) + side * reach;
		const yAt = (side: Side, slope: number) => y(side * slope * octaves);
		// A steep slope, or a graph moved up or down, never takes a grip out of reach.
		const margin = (GRIP.height / 2) * scale;
		const inPlot = (value: number) =>
			Math.max(graphGeometry.yTop + margin, Math.min(graphGeometry.yBottom - margin, value));

		const dragging = this.drag?.id === d.def.id;
		const active = dragging || this.hovered === d.def.id || this.selection.get() === d.index;
		const { min, max } = filterGainRange(d.def);
		const zero = y(0);
		const shown = active ? 'inline' : 'none';

		lever
			.select('.eq-tilt-line')
			.attr('x1', x(-1))
			.attr('y1', yAt(-1, d.slope))
			.attr('x2', x(1))
			.attr('y2', yAt(1, d.slope))
			.attr('stroke-width', active ? 2.2 : 1.6)
			// Scoped to one ear, a tilt still moves both: the lever's version of a hollow node.
			.attr('stroke-dasharray', eqStore.channelScope === 'BOTH' ? null : '6 4')
			.attr('opacity', active ? 1 : 0.6);
		lever
			.select('.eq-tilt-wedge')
			.style('display', shown)
			.attr('d', `M${x(-1)} ${zero} V${yAt(-1, d.slope)} L${x(1)} ${yAt(1, d.slope)} V${zero} Z`);
		lever
			.select('.eq-tilt-fulcrum')
			.attr('transform', `translate(${xScale(pivot)},${zero}) scale(${scale})`);
		const railX = x(this.side);
		const cap = GAP * scale;
		lever
			.select('.eq-tilt-rail')
			.style('display', shown)
			.attr(
				'd',
				[min, max]
					.map((limit) => `M${railX - cap} ${yAt(this.side, limit)} h${2 * cap}`)
					.join(' ') + ` M${railX} ${yAt(this.side, min)} V${yAt(this.side, max)}`
			);

		const grips = lever
			.selectAll<SVGGElement, GripDatum>('.eq-tilt-grip')
			.data(([-1, 1] as const).map((side): GripDatum => ({ tilt: d, side })))
			.join((enter) => this._enterGrips(enter))
			.attr(
				'transform',
				({ side }) => `translate(${x(side)},${inPlot(yAt(side, d.slope))}) scale(${scale})`
			);

		const isHeld = (g: GripDatum) => dragging && g.side === this.side;
		grips.select('.eq-tilt-grip-body').attr('fill', (g) => (isHeld(g) ? INK : PAPER));
		grips.select('.eq-tilt-grip-arrows').attr('stroke', (g) => (isHeld(g) ? PAPER : INK));

		// Names and readouts go on the far side of the grip from the line, so neither covers it.
		const above = (g: GripDatum) => g.side * d.slope >= 0;
		// Unless the plot's edge would clip them there. A little over the readout's 29 + 10 from the grip.
		const room = 40 * scale;
		const labelAbove = (g: GripDatum) => {
			const gripY = inPlot(yAt(g.side, d.slope));
			return above(g) ? gripY - room >= graphGeometry.yTop : gripY + room > graphGeometry.yBottom;
		};
		const treble: GripDatum = { tilt: d, side: 1 };
		const trebleY = inPlot(yAt(1, d.slope));
		const nameAbove = labelAbove(treble);
		let nameY = trebleY + (nameAbove ? -21 : 30);
		while (this.nameYs.some((other) => Math.abs(other - nameY) < NAME_LINE)) {
			nameY += nameAbove ? -NAME_LINE : NAME_LINE;
		}
		this.nameYs.push(nameY);
		grips
			.select('.eq-tilt-name')
			.style('display', (g) => (g.side === 1 && !active && scale === 1 ? 'inline' : 'none'))
			.attr('y', nameY - trebleY)
			.text(filterGraphName(d.def));
		grips
			.select('.eq-tilt-readout')
			.style('display', (g) => (active && g.side === this.side ? 'inline' : 'none'))
			.attr('transform', (g) => `translate(${-30 * g.side},${labelAbove(g) ? -29 : 29})`)
			.select('text')
			.text(readout(d.def, d.slope));
	}

	private _enterGrips(enter: d3.Selection<d3.EnterElement, GripDatum, SVGGElement, unknown>) {
		const grips = enter
			.append('g')
			.attr('class', 'eq-tilt-grip')
			.attr('data-side', (g) => (g.side === 1 ? 'treble' : 'bass'))
			.style('cursor', 'ns-resize')
			.style('user-select', 'none')
			.call(this._buildDragBehavior())
			.on('mouseenter', (_event: MouseEvent, g) => {
				if (this.drag) return;
				this.hovered = g.tilt.def.id;
				this.side = g.side;
				this.render();
			})
			.on('mouseleave', () => {
				this.hovered = null;
				this.render();
			})
			// As on a band node.
			.on('dblclick', (_event: MouseEvent, g) => {
				eqCommands.removeBand(g.tilt.index);
			});

		grips
			.append('rect')
			.attr('class', 'eq-tilt-hit-area')
			.attr('x', (g) => (g.side === 1 ? -HIT.inward : -HIT.outward))
			.attr('y', -HIT.y)
			.attr('width', HIT.inward + HIT.outward)
			.attr('height', 2 * HIT.y)
			.attr('fill', 'transparent');
		grips
			.append('rect')
			.attr('class', 'eq-tilt-grip-body')
			.attr('x', -GRIP.width / 2)
			.attr('y', -GRIP.height / 2)
			.attr('width', GRIP.width)
			.attr('height', GRIP.height)
			.attr('rx', GRIP.width / 2)
			.attr('stroke', INK)
			.attr('stroke-width', 1.8);
		grips
			.append('path')
			.attr('class', 'eq-tilt-grip-arrows')
			.attr('d', 'M-3.5 -4 L0 -7.5 L3.5 -4 M-3.5 4 L0 7.5 L3.5 4')
			.attr('fill', 'none')
			.attr('stroke-width', 1.8)
			.attr('stroke-linecap', 'round')
			.attr('stroke-linejoin', 'round');
		grips
			.append('text')
			.attr('class', 'eq-tilt-name')
			.attr('x', GRIP.width / 2)
			.attr('text-anchor', 'end')
			.attr('font-size', '11px')
			.attr('font-weight', 600)
			.attr('fill', INK)
			.attr('stroke', PAPER)
			.attr('stroke-width', 3)
			.attr('stroke-linejoin', 'round')
			.attr('paint-order', 'stroke')
			.style('pointer-events', 'none');

		const chip = grips.append('g').attr('class', 'eq-tilt-readout').style('pointer-events', 'none');
		chip
			.append('rect')
			.attr('x', -42)
			.attr('y', -10)
			.attr('width', 84)
			.attr('height', 20)
			.attr('rx', 6)
			.attr('fill', PAPER)
			.attr('stroke', INK);
		chip
			.append('text')
			.attr('y', 4)
			.attr('text-anchor', 'middle')
			.attr('font-size', '11px')
			.attr('font-weight', 600)
			.attr('fill', INK);
		return grips;
	}

	private _buildDragBehavior() {
		return (
			d3
				.drag<SVGGElement, GripDatum>()
				// As on a band node: linked uniPEQ takes no edits while it is read-only. One grip at a
				// time: a second finger would take over the drag of the first.
				.filter(
					(event: MouseEvent) =>
						!event.ctrlKey && !event.button && !linkStore.readOnly && !this.drag
				)
				.on('start', (event: GripDragEvent, { tilt, side }) => {
					this.side = side;
					this.drag = {
						id: tilt.def.id,
						startX: event.x,
						startY: event.y,
						startSlope: tilt.slope,
						moved: false
					};
					this.render();
				})
				.on('drag', (event: GripDragEvent, { tilt, side }) => {
					const index = this._indexOf(tilt);
					if (!this.drag || index === undefined) return;
					const { startX, startY, startSlope } = this.drag;
					this.drag.moved ||=
						Math.hypot(event.x - startX, event.y - startY) >= GraphTiltLevers.CLICK_DRAG_THRESHOLD;
					if (!this.drag.moved) return;
					// From where the grip was taken, so it does not jump to the pointer.
					const y = this.graphEngine.baseYScale;
					const pulled = y.invert(event.y) - y.invert(startY);
					const slope = startSlope + (side * pulled) / this._reach(tilt).octaves;
					eqCommands.setSiteFilterGain(index, slope);
					this.render();
				})
				.on('end', (_event: GripDragEvent, { tilt }) => {
					const { drag } = this;
					const index = this._indexOf(tilt);
					this.drag = null;
					if (index === undefined) return;
					// One undo entry for the whole drag.
					// No drag left: `clear()` hid the lever under the pointer, which is no click.
					if (!drag || drag.moved) eqCommands.flushBand(index);
					else this.selection.toggle(index);
					this.render();
				})
		);
	}
}

/** `+0.8 dB/oct`. English like every text drawn in the graph, which is shared as a screenshot. */
function readout(def: SiteTilt['def'], slope: number): string {
	const sign = slope > 0 ? '+' : slope < 0 ? '−' : '';
	return `${sign}${formatFilterGain(def, Math.abs(slope))} dB/oct`;
}
