import * as d3 from 'd3';
import type { GraphEngine } from './GraphEngine.svelte.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { eqCommands } from '#lib/services/eq-commands.js';
import { eqConstraintsStore } from '#lib/stores/eq-constraints-store.svelte.js';
import { linkStore } from '#lib/stores/link-store.svelte.js';
import { Equalizer, usesGain, type EQFilter } from '#lib/utils/equalizer.js';
import { indexedEffectiveFilters, indexedFiltersInScope } from '#lib/utils/eq-channel.js';
import { eqSourceChannels } from '#lib/utils/eq-source.js';
import { lookupFRValueAtFreq } from '#lib/utils/fr-lookup.js';
import { isWidgetFocused } from '#lib/utils/widget-focus.js';
import { baseline, compensateAt } from './baseline.js';
import { GraphTiltLevers } from './GraphTiltLevers.js';
import type { Channel, FRDataPoint, ParsedFRData } from '#lib/types/data-types.js';

interface BandDatum {
	/** Only a band with a frequency and a gain gets a node. */
	filter: EQFilter & { freq: number; gain: number };
	index: number;
}

/**
 * GraphEqOverlay — renders interactive EQ band nodes, EQ response curve,
 * and ghost (pre-EQ) curve on the graph SVG.
 *
 * PK (peaking) filter nodes are positioned directly on the EQ-modified FR
 * curve, matching the UX of pro audio EQ plugins (FabFilter Pro-Q, etc.).
 * LSQ/HSQ (shelf) filters keep absolute (freq, gain) positioning. The two shelves of a site
 * tilt have no nodes: `GraphTiltLevers` draws one lever for them.
 *
 * Interaction model:
 *   - Drag horizontal  → adjust frequency
 *   - Drag vertical    → adjust gain (PK: relative to curve, shelf: absolute)
 *   - Scroll on node   → adjust Q (±0.1 per tick, clamped [0.1, 10])
 *   - Double-click     → remove band
 *   - Click empty area → add new PK band (only when EQ panel active + source phone selected)
 */
type BandDragEvent = d3.D3DragEvent<SVGGElement, BandDatum, BandDatum>;

/** One drag of a band node, from mousedown to release. */
interface DragState {
	isPK: boolean;
	/** The band's frequency is not the pointer's to move (`_freqPinned`). */
	freqPinned: boolean;
	baseCurveDb: number | null;
	shiftOriginX: number;
	shiftOriginY: number;
	lockedFreq: number;
	lockedGain: number;
	axisLock: 'h' | 'v' | null;
}

const ARROW_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class GraphEqOverlay {
	private graphEngine: GraphEngine;
	private clipWrapper!: d3.Selection<SVGGElement, unknown, null, undefined>;
	private overlayGroup!: d3.Selection<SVGGElement, unknown, null, undefined>;
	private tiltLevers!: GraphTiltLevers;
	private clickRect: d3.Selection<SVGRectElement, unknown, null, undefined> | null = null;
	private _eqPanelActive = false;
	private _dragThrottleTimers = new Map<number, ReturnType<typeof setTimeout>>();
	private _keydownHandler: ((e: KeyboardEvent) => void) | null = null;
	private selectedFilterIndex: number | null = null;
	private _draggingIndex: number | null = null;
	private eq = new Equalizer();

	private static readonly CLIP_ID = 'eq-overlay-clip';
	// Click vs drag threshold (pixels). A pointer that moves less than this between
	// dragstart and dragend is treated as a click and toggles selection.
	private static readonly CLICK_DRAG_THRESHOLD = 3;

	constructor(graphEngine: GraphEngine) {
		this.graphEngine = graphEngine;
		this._createOverlayGroup();
	}

	destroy(): void {
		this._setKeydownActive(false);
		this._removeClickRect();
		this.clipWrapper.remove();
		this.graphEngine.svg.select(`#${GraphEqOverlay.CLIP_ID}`).remove();
	}

	// ── SVG setup ──────────────────────────────────────────────────────────────

	private _createOverlayGroup(): void {
		const { xStart, xEnd, yTop, yBottom } = this.graphEngine.graphGeometry;

		// Create clipPath in <defs> matching the graph viewport
		this.graphEngine.svg
			.select<SVGDefsElement>('defs')
			.append('clipPath')
			.attr('id', GraphEqOverlay.CLIP_ID)
			.append('rect')
			.attr('x', xStart)
			.attr('y', yTop)
			.attr('width', xEnd - xStart)
			.attr('height', yBottom - yTop);

		// Wrapper group with clip — stays fixed (no transform)
		this.clipWrapper = this.graphEngine.svg
			.append('g')
			.attr('class', 'fr-graph-eq-clip-wrapper')
			.attr('clip-path', `url(#${GraphEqOverlay.CLIP_ID})`);

		// Inner overlay group — handle applies transform to this
		this.overlayGroup = this.clipWrapper.append('g').attr('class', 'fr-graph-eq-overlay');
		// Before any node, so a node over a grip stays the one that is grabbed.
		this.tiltLevers = new GraphTiltLevers(this.graphEngine, this.overlayGroup, {
			get: () => this.selectedFilterIndex,
			toggle: (index) => this._toggleSelection(index)
		});

		this.graphEngine.orderOverlayLayers();
	}

	// ── Public render API ──────────────────────────────────────────────────────

	render(): void {
		// Hide everything when EQ is globally disabled or panel is not active
		if (!eqStore.isEnabled || !this._eqPanelActive) {
			this.overlayGroup.selectAll('.eq-band-node').remove();
			this.tiltLevers.clear();
			return;
		}

		const xScale = this.graphEngine.xScale;
		const yScale = this.graphEngine.baseYScale;
		const filters = eqStore.filters;
		const sourceUUID = eqStore.sourcePhoneUUID;

		// Drop a stale selection that points past the end of the filter list
		// (can happen after external removal / import).
		if (this.selectedFilterIndex !== null && this.selectedFilterIndex >= filters.length) {
			this.selectedFilterIndex = null;
		}

		const onLever = this.tiltLevers.render();

		// Resolve curve color to match nodes with the visible EQ curve. Scoped to
		// one ear, that ear's curve colour — the nodes sit on it.
		const scope = eqStore.channelScope;
		const eqCurveObj = eqStore.eqCurveUUID ? frStore.get(eqStore.eqCurveUUID) : null;
		const curveColor =
			(scope !== 'BOTH' ? eqCurveObj?.colors[scope] : null) ??
			eqCurveObj?.colors.AVG ??
			'var(--color-primary)';

		// Data join for interactive nodes. Scoped to one ear this is that ear's
		// *effective* set — shared bands shape its curve too, so hiding them would
		// leave nodes missing from a curve they visibly bend. They render hollow
		// (see `.eq-center-dot` below) because dragging one moves both ears.
		const data: BandDatum[] = (
			scope === 'BOTH'
				? indexedFiltersInScope(filters, 'BOTH')
				: indexedEffectiveFilters(filters, scope)
		).filter((d): d is BandDatum => {
			if (onLever.has(d.index)) return false;
			if (!d.filter.enabled || d.filter.freq == null || d.filter.gain == null) return false;
			// On-curve nodes require a source phone (we need curve data for positioning)
			if (onCurve(d.filter) && !sourceUUID) return false;
			return true;
		});

		const nodes = this.overlayGroup
			.selectAll<SVGGElement, BandDatum>('.eq-band-node')
			.data(data, (d) => String(d.index));

		// EXIT
		nodes.exit().remove();

		// ENTER
		const entered = nodes
			.enter()
			.append('g')
			.attr('class', 'eq-band-node')
			.call(this._buildDragBehavior());

		// Transparent hit area (larger than visible dot for easier grabbing)
		entered.append('circle').attr('class', 'eq-hit-area').attr('r', 16).attr('fill', 'transparent');

		// Q ring
		entered
			.append('circle')
			.attr('class', 'eq-q-ring')
			.attr('fill', 'none')
			.attr('stroke', curveColor)
			.attr('stroke-width', 1.5)
			.attr('opacity', 0.5);

		// Center dot
		entered
			.append('circle')
			.attr('class', 'eq-center-dot')
			.attr('r', 6)
			.attr('fill', curveColor)
			.attr('opacity', 0.9);

		// Freq label
		entered
			.append('text')
			.attr('class', 'eq-freq-label')
			.attr('text-anchor', 'middle')
			.attr('dy', '-10')
			.attr('font-size', '10px')
			.attr('fill', 'var(--color-base-content)')
			.style('pointer-events', 'none')
			.style('user-select', 'none');

		// Hover feedback
		entered
			.on('mouseenter', function () {
				const node = d3.select(this);
				node.select('.eq-center-dot').attr('r', 8).attr('opacity', 1);
				node.select('.eq-q-ring').attr('opacity', 0.7);
			})
			.on('mouseleave', function () {
				const node = d3.select(this);
				node.select('.eq-center-dot').attr('r', 6).attr('opacity', 0.9);
				node.select('.eq-q-ring').attr('opacity', 0.5);
			});

		// Double-click to remove
		entered.on('dblclick', (_event: MouseEvent, d: BandDatum) => {
			eqCommands.removeBand(d.index);
		});

		// Scroll to adjust Q — repeated ticks coalesce into one undo entry
		entered.on(
			'wheel',
			(event: WheelEvent, d: BandDatum) => {
				event.preventDefault();
				const delta = event.deltaY > 0 ? -0.1 : 0.1;
				const newQ = Math.max(0.1, Math.min(10, (d.filter.q ?? 0) + delta));
				eqCommands.updateBand(d.index, { q: parseFloat(newQ.toFixed(2)) });
			},
			{ passive: false } as EventListenerOptions
		);

		// UPDATE (entered + updated)
		const merged = entered.merge(nodes);

		merged.style('cursor', (d) => this._cursor(d.index));

		merged.attr('transform', (d) => {
			const freq = Math.max(20, Math.min(20000, d.filter.freq));
			const x = xScale(freq);

			if (onCurve(d.filter)) {
				// PK and gainless: position on the EQ-modified FR curve
				const curveDb = this._getCurveDbAtFreq(freq);
				if (curveDb === null) return 'translate(-100,-100)';
				return `translate(${x},${yScale(curveDb)})`;
			} else {
				// LSQ/HSQ: absolute gain positioning
				const y = yScale(Math.max(-40, Math.min(40, d.filter.gain)));
				return `translate(${x},${y})`;
			}
		});

		merged
			.select<SVGCircleElement>('.eq-q-ring')
			.attr('r', (d) => this._qToRadius(d.filter.q ?? 0))
			.attr('stroke', curveColor)
			.attr('stroke-width', (d) => (d.index === this.selectedFilterIndex ? 3 : 1.5))
			.attr('opacity', (d) => (d.index === this.selectedFilterIndex ? 0.9 : 0.5));

		// A shared band shown while scoped to one ear renders hollow: it is on this
		// curve, but dragging it moves the other ear too, and that has to be
		// visible before the drag rather than discovered after it.
		const isShownAsShared = (d: BandDatum) => scope !== 'BOTH' && d.filter.channel == null;
		merged
			.select<SVGCircleElement>('.eq-center-dot')
			.attr('fill', (d) => (isShownAsShared(d) ? 'var(--color-graph-bg)' : curveColor))
			.attr('stroke', (d) => (isShownAsShared(d) ? curveColor : null))
			.attr('stroke-width', (d) => (isShownAsShared(d) ? 2 : null))
			.attr('r', (d) => (d.index === this.selectedFilterIndex ? 8 : 6))
			.attr('opacity', (d) => (d.index === this.selectedFilterIndex ? 1 : 0.9));

		merged.select<SVGTextElement>('.eq-freq-label').text((d) => this._formatFreq(d.filter.freq));
	}

	private _toggleSelection(index: number): void {
		this.selectedFilterIndex = this.selectedFilterIndex === index ? null : index;
		this.render();
	}

	setEqPanelActive(active: boolean): void {
		if (active !== this._eqPanelActive) {
			this._eqPanelActive = active;
			this._updateClickRect();
			this._setKeydownActive(active);
			if (!active) this.selectedFilterIndex = null;
			this.render();
		}
	}

	// ── Keyboard handling (window-level, only while EQ panel is active) ────────

	private _setKeydownActive(active: boolean): void {
		if (active && !this._keydownHandler) {
			this._keydownHandler = (e: KeyboardEvent) => {
				this._onKeydown(e);
			};
			window.addEventListener('keydown', this._keydownHandler);
		} else if (!active && this._keydownHandler) {
			window.removeEventListener('keydown', this._keydownHandler);
			this._keydownHandler = null;
		}
	}

	private _onKeydown(e: KeyboardEvent): void {
		const target = e.target as HTMLElement;
		if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
			return;
		}
		// Custom widgets (bits-ui sliders, listboxes, comboboxes) own
		// Delete/Backspace/arrows while focused — don't steal them.
		if (isWidgetFocused(target)) return;
		// Every key here acts on the selected band
		const idx = this.selectedFilterIndex;
		if (idx === null) return;
		if (e.key === 'Delete' || e.key === 'Backspace') {
			e.preventDefault();
			this.selectedFilterIndex = null;
			eqCommands.removeBand(idx);
		} else if (e.key === 'Escape') {
			this.selectedFilterIndex = null;
			this.render();
		} else if (ARROW_KEYS.has(e.key)) {
			e.preventDefault();
			this._nudgeBand(idx, e.key, e.shiftKey ? 10 : 1);
		}
	}

	/** An arrow key on the selected band: up/down is gain, left/right frequency. */
	private _nudgeBand(idx: number, key: string, multiplier: number): void {
		const filter = eqStore.filters.at(idx);
		if (!filter) return;
		if (key === 'ArrowUp' || key === 'ArrowDown') {
			const dir = key === 'ArrowUp' ? 1 : -1;
			if (this.tiltLevers.nudge(idx, dir * multiplier)) {
				this.render();
				return;
			}
			// A site filter moves by its own step: 0.1 dB would round back onto the gain it has.
			const siteStep = eqCommands.siteGainStep(idx);
			const step = siteStep ?? 0.1;
			const newGain = Math.max(-40, Math.min(40, (filter.gain ?? 0) + dir * step * multiplier));
			eqCommands.updateBand(idx, { gain: Number(newGain.toFixed(siteStep === null ? 1 : 3)) });
			eqCommands.flushBand(idx);
		} else if (!this._freqPinned(idx)) {
			const dir = key === 'ArrowRight' ? 1 : -1;
			const newFreq = Math.max(20, Math.min(20000, (filter.freq ?? 1000) + dir * multiplier));
			eqCommands.updateBand(idx, { freq: newFreq });
			eqCommands.flushBand(idx);
		}
		this.render();
	}

	// ── Curve lookup helpers ──────────────────────────────────────────────────

	/**
	 * Get the EQ-modified FR data for the source phone's primary displayed channel.
	 * Reads from the frStore EQ entry (post-normalization) to match the visible EQ curve.
	 * Falls back to source phone data when no EQ curve exists yet (click-to-add first band).
	 * Stored channels are already smoothed, so both are returned as-is.
	 * Returns the chosen item's own `yOffset` with the data, so a caller positions against the
	 * curve as drawn (the engine translates each item by its offset).
	 */
	private _getSourceChannelData(): { data: FRDataPoint[]; yOffset: number } | null {
		// Prefer EQ curve data (post-normalization, matches visible curve)
		const eqCurveUUID = eqStore.eqCurveUUID;
		if (eqCurveUUID) {
			const eqEntry = frStore.get(eqCurveUUID);
			if (eqEntry) {
				const channelData = this._pickChannelData(eqEntry.channels);
				if (channelData) return { data: channelData, yOffset: eqEntry.yOffset ?? 0 };
			}
		}
		// Fallback: source phone data (for click-to-add first band)
		const sourceUUID = eqStore.sourcePhoneUUID;
		if (!sourceUUID) return null;
		const sourceData = frStore.get(sourceUUID);
		if (!sourceData) return null;
		const channelData = this._pickChannelData(eqSourceChannels(sourceData, eqStore.sourceSample));
		return channelData ? { data: channelData, yOffset: sourceData.yOffset ?? 0 } : null;
	}

	/**
	 * Pick the channel the band nodes should sit on.
	 *
	 * Scoped to one ear, that ear — with per-channel bands the two curves differ,
	 * and a node positioned on AVG would float off the curve it is editing. In
	 * `BOTH` scope it stays AVG-first, which is where a shared band's effect is
	 * legible against both curves.
	 */
	private _pickChannelData(
		channels: ParsedFRData,
		dispChannelOverride?: string[]
	): FRDataPoint[] | null {
		const scope = eqStore.channelScope;
		const scoped = scope === 'BOTH' ? undefined : channels[scope];
		if (scoped?.data.length) return scoped.data;

		const dispChannels = dispChannelOverride ??
			frStore.get(eqStore.eqCurveUUID ?? '')?.dispChannel ??
			frStore.get(eqStore.sourcePhoneUUID ?? '')?.dispChannel ?? ['AVG'];

		let channelKey: Channel;
		if (channels.AVG) {
			channelKey = 'AVG';
		} else {
			channelKey = (dispChannels[0] ?? 'L') as Channel;
		}

		const ch = channels[channelKey];
		if (!ch?.data.length) return null;
		return ch.data;
	}

	/**
	 * Get the dB value of the displayed EQ curve at a given frequency.
	 * Accounts for baseline compensation and the curve's own y-offset, so it matches the drawn line.
	 */
	private _getCurveDbAtFreq(freq: number): number | null {
		const source = this._getSourceChannelData();
		if (!source) return null;

		const curveDb = lookupFRValueAtFreq(source.data, freq);
		if (curveDb === null) return null;

		return compensateAt(curveDb, freq, baseline.channelData) + source.yOffset;
	}

	/**
	 * Get curve dB at freq with a specific filter's contribution removed.
	 * Used during PK drag to compute "base curve without this filter".
	 */
	private _getCurveDbExcludingFilter(freq: number, excludeIndex: number): number | null {
		const curveDb = this._getCurveDbAtFreq(freq);
		if (curveDb === null) return null;

		const filter = eqStore.filters.at(excludeIndex);
		if (!filter?.enabled || !filter.freq || !filter.q || filter.gain == null) return curveDb;

		const thisFilterGain = this.eq.calculateGainsFromFilter([freq], [filter])[0];
		return curveDb - thisFilterGain;
	}

	/**
	 * Whether the band at `index` keeps its frequency whatever the pointer does: a graphic EQ's
	 * bands sit on preset frequencies, and a site filter's frequency is the admin's.
	 */
	private _freqPinned(index: number): boolean {
		return eqConstraintsStore.isGraphic || eqCommands.isSiteFilter(index);
	}

	/** A band that only moves up and down says so before the drag, and through it. */
	private _cursor(index: number): string {
		if (this._freqPinned(index)) return 'ns-resize';
		return index === this._draggingIndex ? 'grabbing' : 'grab';
	}

	/** Shift+Drag: lock to the axis the pointer left along; releasing Shift restarts from here. */
	private _updateAxisLock(state: DragState, event: BandDragEvent, d: BandDatum): void {
		const shiftHeld = (event.sourceEvent as MouseEvent).shiftKey;
		if (shiftHeld && state.axisLock === null) {
			const dx = Math.abs(event.x - state.shiftOriginX);
			const dy = Math.abs(event.y - state.shiftOriginY);
			if (dx > 3 || dy > 3) {
				state.axisLock = dx >= dy ? 'h' : 'v';
			}
		} else if (!shiftHeld && state.axisLock !== null) {
			state.axisLock = null;
			state.shiftOriginX = event.x;
			state.shiftOriginY = event.y;
			state.lockedFreq = Math.max(20, Math.min(20000, this.graphEngine.xScale.invert(event.x)));
			state.lockedGain = d.filter.gain;
		}
	}

	/** Where the pointer puts a dragged band, and the y its node is drawn at meanwhile. */
	private _dragTarget(
		state: DragState | null,
		event: BandDragEvent,
		d: BandDatum
	): { freq: number; gain: number; visualY: number } {
		const ys = this.graphEngine.baseYScale;

		let freq = Math.max(20, Math.min(20000, this.graphEngine.xScale.invert(event.x)));
		if (state?.axisLock === 'v') freq = state.lockedFreq;
		// Last, as on release: the lock holds the pointer's frequency once Shift was let go mid-drag.
		if (state?.freqPinned) freq = d.filter.freq;

		let gain: number;
		let visualY: number;
		if (state?.isPK && state.baseCurveDb !== null) {
			// PK on curve: gain = cursor dB position minus base curve value
			gain = this._gainOnCurve(state, state.baseCurveDb, ys.invert(event.y), freq, d);
			// Node follows the cursor directly (it's on the curve)
			visualY = event.y;
		} else {
			// LSQ/HSQ: absolute gain positioning (unchanged)
			gain = Math.max(-40, Math.min(40, ys.invert(event.y)));
			visualY = ys(gain);
		}

		// A gainless band has no gain to drag: it only moves along the curve.
		if (state && (state.axisLock === 'h' || !usesGain(d.filter.type))) {
			gain = usesGain(d.filter.type) ? state.lockedGain : 0;
			visualY = state.isPK && state.baseCurveDb !== null ? ys(gain + state.baseCurveDb) : ys(gain);
		}
		return { freq, ...this._onSiteGrid(state, d.index, gain, visualY) };
	}

	/** A site filter's node stops at the admin's limits, on its steps: the gain the band will take. */
	private _onSiteGrid(
		state: DragState | null,
		index: number,
		gain: number,
		visualY: number
	): { gain: number; visualY: number } {
		const taken = eqCommands.siteGain(index, gain);
		if (taken === null) return { gain, visualY };
		const base = state?.isPK ? (state.baseCurveDb ?? 0) : 0;
		return { gain: taken, visualY: this.graphEngine.baseYScale(taken + base) };
	}

	/** The gain that puts a peaking band's curve at `targetDb`, given the curve without the band. */
	private _gainOnCurve(
		state: DragState,
		base: number,
		targetDb: number,
		freq: number,
		d: BandDatum
	): number {
		// Recompute baseCurveDb at new freq if frequency changed significantly
		// (the base curve shape varies across frequency) — skipped while the
		// frequency is pinned.
		const origFreq = d.filter.freq;
		if (!state.freqPinned && Math.abs(freq - origFreq) / origFreq > 0.05) {
			const newBase = this._getCurveDbExcludingFilter(freq, d.index);
			if (newBase !== null) base = state.baseCurveDb = newBase;
		}
		return Math.max(-40, Math.min(40, targetDb - base));
	}

	// ── Drag behavior ──────────────────────────────────────────────────────────

	private _buildDragBehavior() {
		let dragState: DragState | null = null;

		return (
			d3
				.drag<SVGGElement, BandDatum>()
				// d3's default filter, plus: linked uniPEQ takes no edits now and would put the band back.
				.filter(
					(event: MouseEvent) =>
						(!event.ctrlKey || event.type === 'wheel') && !event.button && !linkStore.readOnly
				)
				.on('start', (_event: d3.D3DragEvent<SVGGElement, BandDatum, BandDatum>, d: BandDatum) => {
					const source = _event.sourceEvent as MouseEvent | TouchEvent;
					const node =
						source.target instanceof Element ? source.target.closest('.eq-band-node') : null;
					const nodeEl = d3.select(node ?? (source.currentTarget as Element));
					this._draggingIndex = d.index;
					nodeEl.style('cursor', this._cursor(d.index)).raise();
					nodeEl.select('.eq-center-dot').attr('r', 9).attr('opacity', 1);
					nodeEl.select('.eq-q-ring').attr('opacity', 0.8);

					const isPK = onCurve(d.filter);
					const common = {
						freqPinned: this._freqPinned(d.index),
						shiftOriginX: _event.x,
						shiftOriginY: _event.y,
						lockedFreq: d.filter.freq,
						lockedGain: d.filter.gain,
						axisLock: null as 'h' | 'v' | null
					};
					if (isPK) {
						const baseCurveDb = this._getCurveDbExcludingFilter(d.filter.freq, d.index);
						dragState = { isPK: true, baseCurveDb, ...common };
					} else {
						dragState = { isPK: false, baseCurveDb: null, ...common };
					}
				})
				.on('drag', (event: d3.D3DragEvent<SVGGElement, BandDatum, BandDatum>, d: BandDatum) => {
					const xs = this.graphEngine.xScale;
					if (dragState) this._updateAxisLock(dragState, event, d);
					const { freq, gain, visualY } = this._dragTarget(dragState, event, d);

					// Move node visually with zero latency
					this.overlayGroup
						.selectAll<SVGGElement, BandDatum>('.eq-band-node')
						.filter((n) => n.index === d.index)
						.attr('transform', `translate(${xs(freq)},${visualY})`);

					// Throttle state update to ~60fps. Mid-drag updates flow through the
					// coalescer, which mutates the store directly *and* tracks the burst
					// — so a whole drag becomes one undo entry once dragend flushes.
					if (!this._dragThrottleTimers.has(d.index)) {
						this._dragThrottleTimers.set(
							d.index,
							setTimeout(() => {
								this._dragThrottleTimers.delete(d.index);
								eqCommands.updateBand(d.index, {
									freq: Math.round(freq),
									gain: parseFloat(gain.toFixed(1))
								});
							}, 16)
						);
					}
				})
				.on('end', (event: d3.D3DragEvent<SVGGElement, BandDatum, BandDatum>, d: BandDatum) => {
					const xs = this.graphEngine.xScale;
					const ys = this.graphEngine.baseYScale;

					// Click vs drag: if the pointer barely moved between start and end,
					// treat as a click — toggle selection without committing position.
					const moved = dragState
						? Math.hypot(event.x - dragState.shiftOriginX, event.y - dragState.shiftOriginY)
						: 0;
					const isClick = moved < GraphEqOverlay.CLICK_DRAG_THRESHOLD;
					this._draggingIndex = null;

					if (isClick) {
						this._toggleSelection(d.index);
						dragState = null;
						return;
					}

					let freq = Math.max(20, Math.min(20000, xs.invert(event.x)));
					if (dragState?.axisLock === 'v') freq = dragState.lockedFreq;
					if (dragState?.freqPinned) freq = d.filter.freq;

					let gain: number;

					if (dragState?.isPK && dragState.baseCurveDb !== null) {
						const targetDb = ys.invert(event.y);
						gain = Math.max(-40, Math.min(40, targetDb - dragState.baseCurveDb));
					} else {
						gain = Math.max(-40, Math.min(40, ys.invert(event.y)));
					}
					if (dragState?.axisLock === 'h') gain = dragState.lockedGain;
					if (!usesGain(d.filter.type)) gain = 0;

					// Cancel pending throttle and commit final position to the store
					// (still through the coalescer so the whole drag stays one entry).
					const pending = this._dragThrottleTimers.get(d.index);
					if (pending !== undefined) {
						clearTimeout(pending);
						this._dragThrottleTimers.delete(d.index);
					}
					eqCommands.updateBand(d.index, {
						freq: Math.round(freq),
						gain: parseFloat(gain.toFixed(1))
					});
					// Flush the burst now so undo immediately undoes the whole drag.
					eqCommands.flushBand(d.index);

					// Reset the drag's cursor and transient hover sizing.
					this.render();

					dragState = null;
				})
		);
	}

	// ── Click-to-add ───────────────────────────────────────────────────────────

	private _updateClickRect(): void {
		if (this._eqPanelActive && eqStore.sourcePhoneUUID) {
			this._addClickRect();
		} else {
			this._removeClickRect();
		}
	}

	private _addClickRect(): void {
		if (this.clickRect) return;
		const { xStart, xEnd, yTop, yBottom } = this.graphEngine.graphGeometry;
		this.clickRect = this.overlayGroup
			.insert('rect', ':first-child') // below nodes
			.attr('class', 'eq-click-area')
			.attr('x', xStart)
			.attr('y', yTop)
			.attr('width', xEnd - xStart)
			.attr('height', yBottom - yTop)
			.attr('fill', 'transparent')
			.style('cursor', 'crosshair')
			.on('click', (event: MouseEvent) => {
				if (!eqStore.isEnabled || !eqStore.sourcePhoneUUID || linkStore.readOnly) return;
				// Don't fire when clicking on a node
				if ((event.target as Element).closest('.eq-band-node')) return;
				const xScale = this.graphEngine.xScale;
				const yScale = this.graphEngine.baseYScale;
				const [mx, my] = d3.pointer(event);
				const freq = Math.round(Math.max(20, Math.min(20000, xScale.invert(mx))));
				const clickedDb = yScale.invert(my);

				// PK on curve: gain = clicked position minus current curve value
				const curveDb = this._getCurveDbAtFreq(freq);
				if (curveDb !== null) {
					const gain = parseFloat(Math.max(-40, Math.min(40, clickedDb - curveDb)).toFixed(1));
					// Lands in the bucket the panel is scoped to, matching the curve
					// the user just clicked on.
					const scope = eqStore.channelScope;
					const added = eqCommands.addBand({
						enabled: true,
						type: 'PK',
						freq,
						q: 1.0,
						gain,
						...(scope === 'BOTH' ? {} : { channel: scope })
					});
					// Newly added band sits at the end — auto-select for immediate Delete
					// affordance. Skipped when the active maxBands cap rejected the add,
					// so the previous selection survives.
					if (added) this.selectedFilterIndex = eqStore.filters.length - 1;
				}
			});
		this.graphEngine.orderOverlayLayers();
	}

	private _removeClickRect(): void {
		if (!this.clickRect) return;
		this.clickRect.remove();
		this.clickRect = null;
	}

	// ── Helpers ────────────────────────────────────────────────────────────────

	private _qToRadius(q: number): number {
		return Math.min(40, Math.max(8, 20 / Math.sqrt(q)));
	}

	private _formatFreq(freq: number): string {
		if (freq >= 1000) return `${(freq / 1000).toFixed(freq % 1000 === 0 ? 0 : 1)}k`;
		return String(Math.round(freq));
	}
}

/** Nodes drawn on the EQ'd curve rather than at their absolute gain: peaks, and gainless bands. */
function onCurve(filter: EQFilter): boolean {
	return filter.type === 'PK' || !usesGain(filter.type);
}
