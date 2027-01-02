/**
 * `GraphEqOverlay` renders the draggable EQ band nodes on top of the graph.
 *
 * Driven through a minimal fake `GraphEngine` — the overlay only reads `svg`,
 * `graphGeometry`, `xScale`, `baseYScale` and `orderOverlayLayers()`; the
 * baseline comes from the `baseline` module, i.e. the stores. Runs in the `client` project because it builds real
 * SVG, attaches window key listeners and dispatches real pointer events; d3's
 * `pointer()` needs a laid-out element to invert against.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as d3 from 'd3';
import { GraphEqOverlay } from './GraphEqOverlay.js';
import type { GraphEngine } from './GraphEngine.svelte.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { graphStore } from '#lib/stores/graph-store.svelte.js';
import { eqCommands } from '#lib/services/eq-commands.js';
import { eqConstraintsStore } from '#lib/stores/eq-constraints-store.svelte.js';
import { BASS_FILTER, setSiteFilters, TILT_FILTER } from '#lib/services/eq-site-filter.fixtures.js';
import { commandHistory } from '#lib/services/command-history.svelte.js';
import type { EQFilter } from '#lib/utils/equalizer.js';
import type { FRDataObject, FRDataPoint } from '#lib/types/data-types.js';

const VIEW_W = 800;
const VIEW_H = 450;
const MARGIN = 15;

interface FakeEngine {
	svg: d3.Selection<SVGSVGElement, unknown, null, undefined>;
	graphGeometry: { xStart: number; xEnd: number; yTop: number; yBottom: number };
	xScale: d3.ScaleLogarithmic<number, number>;
	baseYScale: d3.ScaleLinear<number, number>;
	graphHandle: { isMobile: boolean; handleRadius: number };
	orderOverlayLayers: () => void;
}

let svgEl: SVGSVGElement;

function makeEngine(): FakeEngine {
	svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svgEl.setAttribute('viewBox', `0 0 ${VIEW_W} ${VIEW_H}`);
	svgEl.style.width = `${VIEW_W}px`;
	svgEl.style.height = `${VIEW_H}px`;
	const svg = d3.select(svgEl);
	svg.append('defs');
	document.body.appendChild(svgEl);

	return {
		svg,
		graphGeometry: {
			xStart: MARGIN,
			xEnd: VIEW_W - MARGIN,
			yTop: MARGIN,
			yBottom: VIEW_H - MARGIN
		},
		xScale: d3
			.scaleLog()
			.domain([20, 20000])
			.range([MARGIN, VIEW_W - MARGIN]),
		baseYScale: d3
			.scaleLinear()
			.domain([-25, 25])
			.range([VIEW_H - MARGIN, MARGIN]),
		graphHandle: { isMobile: false, handleRadius: 10 },
		orderOverlayLayers: () => {}
	};
}

/** A log-spaced flat-ish curve for the source phone. */
function curveData(db = 80): FRDataPoint[] {
	const points: FRDataPoint[] = [];
	const step = Math.pow(2, 1 / 24);
	for (let f = 20; f <= 20000; f *= step) points.push([f, db]);
	return points;
}

function makePhone(uuid: string, db = 80): FRDataObject {
	return {
		uuid,
		type: 'phone',
		identifier: `Phone ${uuid}`,
		channels: { AVG: { data: curveData(db), metadata: { minFreq: 20, maxFreq: 20000 } } },
		dispChannel: ['AVG'],
		dispSuffix: '',
		colors: { AVG: '#00ff00' },
		dash: '1 0'
	};
}

function pk(freq: number, gain = 3, q = 1, enabled = true): EQFilter {
	return { enabled, type: 'PK', freq, q, gain };
}

function shelf(type: 'LSQ' | 'HSQ', freq: number, gain = 3): EQFilter {
	return { enabled: true, type, freq, q: 0.7, gain };
}

describe('GraphEqOverlay', () => {
	let engine: FakeEngine;
	let overlay: GraphEqOverlay;

	function nodes() {
		return engine.svg.selectAll('.eq-band-node');
	}

	beforeEach(() => {
		frStore.clear();
		// Node positions read stored channels as-is; this only resets what a test changed.
		graphStore.smoothValue = 'none';
		graphStore.baselineUUID = null;
		graphStore.baselineMode = 'off';
		eqStore.filters = [];
		eqStore.isEnabled = true;
		eqStore.sourcePhoneUUID = null;
		eqStore.eqCurveUUID = null;
		eqStore.channelScope = 'BOTH';
		eqConstraintsStore.setActive('default');

		engine = makeEngine();
		overlay = new GraphEqOverlay(engine as unknown as GraphEngine);
	});

	afterEach(() => {
		overlay.destroy();
		svgEl.remove();
		vi.restoreAllMocks();
	});

	// ── Setup / teardown ─────────────────────────────────────────────────────

	describe('SVG scaffolding', () => {
		it('creates a clipped wrapper and an inner overlay group', () => {
			expect(engine.svg.select('.fr-graph-eq-clip-wrapper').size()).toBe(1);
			expect(engine.svg.select('.fr-graph-eq-overlay').size()).toBe(1);
		});

		it('clips to the graph viewport', () => {
			const rect = engine.svg.select('#eq-overlay-clip rect');
			expect(rect.attr('x')).toBe(String(MARGIN));
			expect(rect.attr('width')).toBe(String(VIEW_W - 2 * MARGIN));
			expect(rect.attr('height')).toBe(String(VIEW_H - 2 * MARGIN));
		});

		it('destroy removes both the wrapper and the clipPath', () => {
			overlay.destroy();
			expect(engine.svg.select('.fr-graph-eq-clip-wrapper').size()).toBe(0);
			expect(engine.svg.select('#eq-overlay-clip').size()).toBe(0);
			// destroy() again in afterEach must stay harmless
			overlay = new GraphEqOverlay(engine as unknown as GraphEngine);
		});
	});

	// ── render() gating ──────────────────────────────────────────────────────

	describe('render gating', () => {
		beforeEach(() => {
			eqStore.sourcePhoneUUID = 'p';
			frStore.set('p', makePhone('p'));
			eqStore.filters = [pk(1000)];
		});

		it('draws nothing while the EQ panel is closed', () => {
			overlay.render();
			expect(nodes().size()).toBe(0);
		});

		it('draws nothing while the equalizer is globally disabled', () => {
			overlay.setEqPanelActive(true);
			eqStore.isEnabled = false;
			overlay.render();
			expect(nodes().size()).toBe(0);
		});

		it('clears existing nodes when the panel closes again', () => {
			overlay.setEqPanelActive(true);
			expect(nodes().size()).toBe(1);
			overlay.setEqPanelActive(false);
			expect(nodes().size()).toBe(0);
		});

		it('skips disabled filters', () => {
			eqStore.filters = [pk(1000), pk(2000, 3, 1, false)];
			overlay.setEqPanelActive(true);
			expect(nodes().size()).toBe(1);
		});

		it('skips filters with no frequency or gain', () => {
			eqStore.filters = [
				pk(1000),
				{ enabled: true, type: 'PK', freq: null, q: 1, gain: 3 },
				{ enabled: true, type: 'PK', freq: 1000, q: 1, gain: null }
			];
			overlay.setEqPanelActive(true);
			expect(nodes().size()).toBe(1);
		});

		it('drops PK nodes when no source phone is selected — they have no curve to sit on', () => {
			eqStore.sourcePhoneUUID = null;
			eqStore.filters = [pk(1000), shelf('LSQ', 100)];
			overlay.setEqPanelActive(true);

			// Only the shelf survives; it is positioned absolutely.
			expect(nodes().size()).toBe(1);
		});
	});

	// ── Channel scoping ──────────────────────────────────────────────────────

	describe('channel scope', () => {
		/** A phone with distinct L and R curves, so the pick is observable. */
		function stereoPhone(uuid: string): FRDataObject {
			return {
				...makePhone(uuid),
				channels: {
					L: { data: curveData(80), metadata: { minFreq: 20, maxFreq: 20000 } },
					R: { data: curveData(60), metadata: { minFreq: 20, maxFreq: 20000 } },
					AVG: { data: curveData(70), metadata: { minFreq: 20, maxFreq: 20000 } }
				},
				dispChannel: ['L', 'R'],
				colors: { L: '#ff0000', R: '#0000ff', AVG: '#00ff00' }
			};
		}

		beforeEach(() => {
			eqStore.sourcePhoneUUID = 'p';
			frStore.set('p', stereoPhone('p'));
			overlay.setEqPanelActive(true);
		});

		it('shows only the shared bands in BOTH scope', () => {
			eqStore.filters = [pk(1000), { ...pk(2000), channel: 'L' }, { ...pk(4000), channel: 'R' }];
			overlay.render();

			expect(nodes().size()).toBe(1);
		});

		// Shared bands bend the scoped ear's curve too, so hiding them would leave
		// visible bumps with no handle on them.
		it('shows the shared bands plus that ear’s own when scoped', () => {
			eqStore.filters = [pk(1000), { ...pk(2000), channel: 'L' }, { ...pk(4000), channel: 'R' }];
			eqStore.channelScope = 'L';
			overlay.render();

			expect(nodes().size()).toBe(2);
			expect(nodes().data()).toMatchObject([{ index: 0 }, { index: 1 }]);
		});

		it('renders a shared band hollow while scoped so a drag reads as two-eared', () => {
			eqStore.filters = [pk(1000), { ...pk(2000), channel: 'L' }];
			eqStore.channelScope = 'L';
			overlay.render();

			const dots = nodes()
				.nodes()
				.map((n) => (n as SVGGElement).querySelector('.eq-center-dot')!);
			// Shared band first (flat-array order): outlined, filled with the graph
			// background. The band the scope owns is filled with the curve colour.
			expect(dots[0].getAttribute('stroke')).not.toBeNull();
			expect(dots[0].getAttribute('fill')).toBe('var(--color-graph-bg)');
			expect(dots[1].getAttribute('stroke')).toBeNull();
			expect(dots[1].getAttribute('fill')).not.toBe('var(--color-graph-bg)');
		});

		it('takes the node colour from the scoped channel of the EQ curve', () => {
			frStore.set('eq', {
				...stereoPhone('eq'),
				type: 'eq',
				colors: { L: '#ff0000', R: '#0000ff', AVG: '#00ff00' }
			});
			eqStore.eqCurveUUID = 'eq';
			eqStore.filters = [{ ...pk(1000), channel: 'R' }];
			eqStore.channelScope = 'R';
			overlay.render();

			const dot = (nodes().nodes()[0] as SVGGElement).querySelector('.eq-center-dot')!;
			expect(dot.getAttribute('fill')).toBe('#0000ff');
		});

		// With per-channel bands the two curves differ, so a node positioned on AVG
		// would float off the curve it is actually editing.
		it('positions nodes on the scoped channel’s curve', () => {
			eqStore.filters = [pk(1000, 0)];
			eqStore.channelScope = 'R';
			overlay.render();

			const onR = engine.baseYScale(60);
			const t = (nodes().nodes()[0] as SVGGElement).getAttribute('transform')!;
			const y = Number(/translate\([^,]+,([^)]+)\)/.exec(t)![1]);
			expect(y).toBeCloseTo(onR, 3);
		});

		it('keeps the flat-array index so commands still address the right band', () => {
			eqStore.filters = [
				{ ...pk(1000), channel: 'L' },
				{ ...pk(2000), channel: 'R' }
			];
			eqStore.channelScope = 'R';
			overlay.render();

			// One node, and it is the band at flat index 1.
			expect(nodes().size()).toBe(1);
			expect(nodes().datum()).toMatchObject({ index: 1 });
		});
	});

	// ── Node geometry ────────────────────────────────────────────────────────

	describe('node positioning', () => {
		beforeEach(() => {
			eqStore.sourcePhoneUUID = 'p';
			frStore.set('p', makePhone('p'));
		});

		function transformOf(index = 0): { x: number; y: number } {
			const t = nodes().nodes()[index] as SVGGElement;
			const [, x, y] = /translate\(([-\d.]+),([-\d.]+)\)/.exec(t.getAttribute('transform')!)!;
			return { x: parseFloat(x), y: parseFloat(y) };
		}

		it('places a node at the x of its frequency', () => {
			eqStore.filters = [pk(1000)];
			overlay.setEqPanelActive(true);
			expect(transformOf().x).toBeCloseTo(engine.xScale(1000), 3);
		});

		// Stored channels are already smoothed. A second pass here would pull a node
		// off the curve it is drawn on — the zigzag averages to a flat line at 1/3oct.
		describe('reads the stored curve without re-smoothing it', () => {
			const zigzag = curveData().map(([f], i) => [f, i % 2 ? 10 : -10] as FRDataPoint);
			const [freq, db] = zigzag[101];

			beforeEach(() => {
				graphStore.smoothValue = '1/3';
				eqStore.filters = [pk(freq, 0)];
			});

			it('from the source phone', () => {
				frStore.set('p', {
					...makePhone('p'),
					channels: { AVG: { data: zigzag, metadata: { minFreq: 20, maxFreq: 20000 } } }
				});
				overlay.setEqPanelActive(true);
				expect(transformOf().y).toBeCloseTo(engine.baseYScale(db), 3);
			});

			it('from the EQ curve when one exists', () => {
				frStore.set('eq', {
					...makePhone('eq'),
					type: 'eq',
					channels: { AVG: { data: zigzag, metadata: { minFreq: 20, maxFreq: 20000 } } }
				});
				eqStore.eqCurveUUID = 'eq';
				overlay.setEqPanelActive(true);
				expect(transformOf().y).toBeCloseTo(engine.baseYScale(db), 3);
			});
		});

		it('places a shelf node at its absolute gain', () => {
			eqStore.filters = [shelf('HSQ', 8000, 6)];
			overlay.setEqPanelActive(true);
			expect(transformOf().y).toBeCloseTo(engine.baseYScale(6), 3);
		});

		it('clamps an out-of-range frequency into the axis domain', () => {
			eqStore.filters = [shelf('LSQ', 5, 3)];
			overlay.setEqPanelActive(true);
			expect(transformOf().x).toBeCloseTo(engine.xScale(20), 3);
		});

		it('parks a PK node offscreen when the source curve has no value there', () => {
			frStore.set('p', {
				...makePhone('p'),
				channels: { AVG: { data: [], metadata: { minFreq: 20, maxFreq: 20000 } } }
			});
			eqStore.filters = [pk(1000)];
			overlay.setEqPanelActive(true);
			expect(transformOf()).toEqual({ x: -100, y: -100 });
		});

		it('subtracts the baseline curve from a PK node position', () => {
			eqStore.filters = [pk(1000)];
			overlay.setEqPanelActive(true);
			const unbaselined = transformOf().y;

			// A hidden item is still the baseline.
			frStore.set('base', { ...makePhone('base', 10), hidden: true });
			graphStore.baselineUUID = 'base';
			graphStore.baselineMode = 'withoutAdjustment';
			overlay.render();

			// 80 dB curve minus a flat 10 dB baseline = 70 dB, i.e. lower on screen
			// than the uncompensated position (yScale is inverted).
			expect(transformOf().y).toBeCloseTo(engine.baseYScale(70), 3);
			expect(transformOf().y).not.toBeCloseTo(unbaselined, 3);
		});

		it('follows the EQ curve own y-offset', () => {
			frStore.set('eq', { ...makePhone('eq'), type: 'eq', yOffset: 5 });
			eqStore.eqCurveUUID = 'eq';
			eqStore.filters = [pk(1000)];
			overlay.setEqPanelActive(true);

			expect(transformOf().y).toBeCloseTo(engine.baseYScale(85), 3);
		});

		it('uses the source offset while no EQ curve exists yet', () => {
			frStore.set('p', { ...makePhone('p'), yOffset: -4 });
			eqStore.filters = [pk(1000)];
			overlay.setEqPanelActive(true);

			expect(transformOf().y).toBeCloseTo(engine.baseYScale(76), 3);
		});

		it('ignores the source offset once the EQ curve exists', () => {
			frStore.set('p', { ...makePhone('p'), yOffset: -4 });
			// The nodes sit on the EQ curve, which has its own offset.
			frStore.set('eq', { ...makePhone('eq'), type: 'eq', yOffset: 0 });
			eqStore.eqCurveUUID = 'eq';
			eqStore.filters = [pk(1000)];
			overlay.setEqPanelActive(true);

			expect(transformOf().y).toBeCloseTo(engine.baseYScale(80), 3);
		});

		it('leaves a shelf node at its absolute gain under an offset', () => {
			frStore.set('eq', { ...makePhone('eq'), type: 'eq', yOffset: 5 });
			eqStore.eqCurveUUID = 'eq';
			eqStore.filters = [shelf('HSQ', 8000, 6)];
			overlay.setEqPanelActive(true);

			expect(transformOf().y).toBeCloseTo(engine.baseYScale(6), 3);
		});

		it('sizes the Q ring inversely to Q, clamped to [8, 40]', () => {
			eqStore.filters = [pk(1000, 3, 0.1), pk(2000, 3, 1), pk(4000, 3, 4), pk(8000, 3, 10)];
			overlay.setEqPanelActive(true);

			const radii = nodes()
				.selectAll('.eq-q-ring')
				.nodes()
				.map((n) => parseFloat((n as SVGCircleElement).getAttribute('r')!));

			expect(radii[0]).toBe(40); // 20/sqrt(0.1) = 63 → clamped to the ceiling
			expect(radii[1]).toBeCloseTo(20, 5);
			expect(radii[2]).toBeCloseTo(10, 5);
			expect(radii[3]).toBe(8); // 20/sqrt(10) = 6.3 → clamped to the floor
		});

		it('labels sub-kHz bands in Hz and the rest in kHz', () => {
			eqStore.filters = [pk(120), pk(1000), pk(3500)];
			overlay.setEqPanelActive(true);

			const labels = nodes()
				.selectAll('.eq-freq-label')
				.nodes()
				.map((n) => (n as SVGTextElement).textContent);

			expect(labels).toEqual(['120', '1k', '3.5k']);
		});

		it('takes the node color from the EQ curve entry when one exists', () => {
			frStore.set('eq', { ...makePhone('eq'), colors: { AVG: '#123456' } });
			eqStore.eqCurveUUID = 'eq';
			eqStore.filters = [pk(1000)];
			overlay.setEqPanelActive(true);

			expect(nodes().select('.eq-center-dot').attr('fill')).toBe('#123456');
		});
	});

	// ── Pointer interactions ─────────────────────────────────────────────────

	describe('node interactions', () => {
		beforeEach(() => {
			eqStore.sourcePhoneUUID = 'p';
			frStore.set('p', makePhone('p'));
			eqStore.filters = [pk(1000), pk(4000)];
			overlay.setEqPanelActive(true);
		});

		it('removes a band on double click', () => {
			const spy = vi.spyOn(eqCommands, 'removeBand').mockImplementation(() => {});
			(nodes().nodes()[1] as SVGGElement).dispatchEvent(
				new MouseEvent('dblclick', { bubbles: true })
			);
			expect(spy).toHaveBeenCalledWith(1);
		});

		it('nudges Q down on a downward wheel tick', () => {
			const spy = vi.spyOn(eqCommands, 'updateBand').mockImplementation(() => {});
			(nodes().nodes()[0] as SVGGElement).dispatchEvent(
				new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })
			);
			expect(spy).toHaveBeenCalledWith(0, { q: 0.9 });
		});

		it('nudges Q up on an upward wheel tick', () => {
			const spy = vi.spyOn(eqCommands, 'updateBand').mockImplementation(() => {});
			(nodes().nodes()[0] as SVGGElement).dispatchEvent(
				new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true })
			);
			expect(spy).toHaveBeenCalledWith(0, { q: 1.1 });
		});

		it('clamps Q at the bottom of its range', () => {
			eqStore.filters = [pk(1000, 3, 0.1)];
			overlay.render();
			const spy = vi.spyOn(eqCommands, 'updateBand').mockImplementation(() => {});
			(nodes().nodes()[0] as SVGGElement).dispatchEvent(
				new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true })
			);
			expect(spy).toHaveBeenCalledWith(0, { q: 0.1 });
		});

		it('grows the dot on hover and restores it on leave', () => {
			const node = nodes().nodes()[0] as SVGGElement;
			node.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
			expect(d3.select(node).select('.eq-center-dot').attr('r')).toBe('8');

			node.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
			expect(d3.select(node).select('.eq-center-dot').attr('r')).toBe('6');
		});
	});

	// ── Site filters ─────────────────────────────────────────────────────────

	describe('site filters', () => {
		/** 10 dB below 1.5 kHz and 0 above, so a peak's gain shows where the curve was read. */
		const stepped = curveData().map(([f]) => [f, f < 1500 ? 10 : 0] as FRDataPoint);

		function nodeOf(index: number): SVGGElement {
			return nodes()
				.filter((d) => (d as { index: number }).index === index)
				.node() as SVGGElement;
		}

		/** Press the band's node at `from` and move to `to`, both as [Hz, dB]; `release` lets go. */
		function drag(index: number, from: [number, number], to: [number, number]): () => void {
			const box = svgEl.getBoundingClientRect();
			const at = ([freq, db]: [number, number]) => ({
				bubbles: true,
				cancelable: true,
				view: window,
				button: 0,
				clientX: box.left + engine.xScale(freq),
				clientY: box.top + engine.baseYScale(db)
			});
			nodeOf(index).dispatchEvent(new MouseEvent('mousedown', at(from)));
			window.dispatchEvent(new MouseEvent('mousemove', at(to)));
			return () => window.dispatchEvent(new MouseEvent('mouseup', at(to)));
		}

		function xOf(index: number): number {
			return Number(/translate\(([^,]+),/.exec(nodeOf(index).getAttribute('transform')!)![1]);
		}

		beforeEach(() => {
			setSiteFilters();
			eqStore.sourcePhoneUUID = 'p';
			frStore.set('p', {
				...makePhone('p'),
				channels: { AVG: { data: stepped, metadata: { minFreq: 20, maxFreq: 20000 } } }
			});
			eqStore.filters = [
				{ ...shelf('LSQ', 105), q: 0.707, siteFilter: 'bass' },
				{ ...pk(2750, 0), siteFilter: 'ear' },
				pk(5000, 0)
			];
			overlay.setEqPanelActive(true);
		});

		afterEach(async () => {
			delete window.GRAPHTOOL_CONFIG;
			// d3-drag swallows the click after a drag until its next timer: let it run.
			await new Promise((resolve) => setTimeout(resolve));
		});

		it('keeps the node on its frequency while a drag changes the gain', () => {
			const release = drag(0, [105, 3], [800, 6]);
			expect(xOf(0)).toBeCloseTo(engine.xScale(105), 3);

			release();
			expect(eqStore.filters[0]).toMatchObject({ freq: 105, q: 0.707, gain: 6 });
		});

		it('reads a peak’s gain off the curve at its own frequency, not the pointer’s', () => {
			drag(1, [2750, 0], [800, 4])();
			expect(eqStore.filters[1]).toMatchObject({ freq: 2750, q: 1, gain: 4 });
		});

		it('shows the up-and-down cursor on their nodes, through a drag, and the grab on the rest', () => {
			const cursors = () => [0, 1, 2].map((i) => nodeOf(i).style.cursor);
			expect(cursors()).toEqual(['ns-resize', 'ns-resize', 'grab']);

			const release = drag(0, [105, 3], [800, 6]);
			expect(nodeOf(0).style.cursor).toBe('ns-resize');
			release();
			expect(cursors()).toEqual(['ns-resize', 'ns-resize', 'grab']);
		});

		it('keeps the node on its frequency when Shift is let go and held again mid-drag', () => {
			const box = svgEl.getBoundingClientRect();
			const at = (freq: number, db: number, shiftKey: boolean) => ({
				bubbles: true,
				cancelable: true,
				view: window,
				button: 0,
				shiftKey,
				clientX: box.left + engine.xScale(freq),
				clientY: box.top + engine.baseYScale(db)
			});
			nodeOf(0).dispatchEvent(new MouseEvent('mousedown', at(105, 3, true)));
			window.dispatchEvent(new MouseEvent('mousemove', at(105, 6, true)));
			window.dispatchEvent(new MouseEvent('mousemove', at(800, 6, false)));
			window.dispatchEvent(new MouseEvent('mousemove', at(800, 9, true)));
			expect(xOf(0)).toBeCloseTo(engine.xScale(105), 3);

			window.dispatchEvent(new MouseEvent('mouseup', at(800, 9, true)));
			expect(eqStore.filters[0].freq).toBe(105);
		});

		it('stops the node at the site’s limit, where the band’s gain stops', () => {
			setSiteFilters([{ id: 'bass', name: 'Bass', type: 'LSQ', freq: 105, q: 0.707, max: 3 }]);
			const release = drag(0, [105, 0], [105, 10]);
			const y = Number(/,([^)]+)\)/.exec(nodeOf(0).getAttribute('transform')!)![1]);
			expect(y).toBeCloseTo(engine.baseYScale(3), 3);

			release();
			expect(eqStore.filters[0].gain).toBe(3);
		});

		it('steps a selected one by its own step on ArrowUp', () => {
			eqStore.filters = [{ ...eqStore.filters[0], gain: 0 }];
			overlay.render();
			drag(0, [105, 0], [105, 0])(); // a click: selects the node
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
			expect(eqStore.filters[0].gain).toBe(0.5);
		});

		it('leaves an ordinary band beside them following the pointer', () => {
			// A mouse event lands on a whole pixel, so the frequency is 3 kHz to within one.
			const release = drag(2, [5000, 0], [3000, 4]);
			expect(Math.abs(xOf(2) - engine.xScale(3000))).toBeLessThan(1);
			// The store's own updates redraw the nodes mid-drag.
			overlay.render();
			expect(nodeOf(2).style.cursor).toBe('grabbing');

			release();
			expect(eqStore.filters[2].freq).toBeGreaterThan(2900);
			expect(eqStore.filters[2].freq).toBeLessThan(3100);
		});
	});

	// ── Tilt lever ───────────────────────────────────────────────────────────

	describe('tilt lever', () => {
		type End = 'bass' | 'treble';

		const tilt = (slope: number): EQFilter[] => [
			{ ...shelf('LSQ', 112, -5 * slope), q: 0.35, siteFilter: 'tilt' },
			{ ...shelf('HSQ', 3550, 5 * slope), q: 0.35, siteFilter: 'tilt' }
		];
		const gains = () => eqStore.filters.map((f) => f.gain);
		const grip = (end: End) =>
			engine.svg.select<SVGGElement>(`.eq-tilt-grip[data-side="${end}"]`).node()!;

		function position(end: End): { x: number; y: number } {
			const [, x, y] = /translate\(([^,]+),([^)]+)\)/.exec(grip(end).getAttribute('transform')!)!;
			return { x: Number(x), y: Number(y) };
		}

		/** Press the grip and move it `dy` px down, `dx` px right; the returned function lets go. */
		function drag(end: End, dy: number, dx = 0): () => void {
			const box = svgEl.getBoundingClientRect();
			const { x, y } = position(end);
			const at = (offset: number, across = 0) => ({
				bubbles: true,
				cancelable: true,
				view: window,
				button: 0,
				clientX: box.left + x + across,
				clientY: box.top + y + offset
			});
			grip(end).dispatchEvent(new MouseEvent('mousedown', at(0)));
			if (dy || dx) window.dispatchEvent(new MouseEvent('mousemove', at(dy, dx)));
			return () => window.dispatchEvent(new MouseEvent('mouseup', at(dy, dx)));
		}

		function readout(): string[] {
			return [...svgEl.querySelectorAll<SVGGElement>('.eq-tilt-readout')]
				.filter((el) => el.style.display !== 'none')
				.map((el) => el.textContent);
		}

		function press(key: string, shiftKey = false): void {
			window.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
		}

		beforeEach(() => {
			setSiteFilters([TILT_FILTER, BASS_FILTER]);
			eqStore.filters = tilt(1);
			overlay.setEqPanelActive(true);
		});

		afterEach(async () => {
			eqCommands.flushAll();
			delete window.GRAPHTOOL_CONFIG;
			await new Promise((resolve) => setTimeout(resolve));
		});

		it('stands in for the nodes of the two shelves, and leaves the other bands theirs', () => {
			eqStore.filters = [...tilt(1), shelf('LSQ', 105)];
			overlay.render();
			expect(engine.svg.selectAll('.eq-tilt-lever').size()).toBe(1);
			expect(nodes().data()).toMatchObject([{ index: 2 }]);
		});

		it('is named by the default text of a translated name', () => {
			setSiteFilters([{ ...TILT_FILTER, name: { default: 'Tilt', i18n: { en: 'Translated' } } }]);
			overlay.render();
			const names = [...svgEl.querySelectorAll('.eq-tilt-name')].map((el) => el.textContent);
			expect(new Set(names)).toEqual(new Set(['Tilt']));
		});

		it('draws two shelves that hold no one slope as ordinary nodes', () => {
			eqStore.filters = tilt(1).map((f, i) => (i ? { ...f, gain: 2 } : f));
			overlay.render();
			expect(engine.svg.selectAll('.eq-tilt-lever').size()).toBe(0);
			expect(nodes().size()).toBe(2);
		});

		it('goes with the tilt’s switch and with the panel', () => {
			eqStore.filters = tilt(1).map((f) => ({ ...f, enabled: false }));
			overlay.render();
			expect(engine.svg.selectAll('.eq-tilt-lever').size()).toBe(0);
			expect(nodes().size()).toBe(0);

			eqStore.filters = tilt(1);
			overlay.render();
			expect(engine.svg.selectAll('.eq-tilt-lever').size()).toBe(1);
			overlay.setEqPanelActive(false);
			expect(engine.svg.selectAll('.eq-tilt-lever').size()).toBe(0);
		});

		it('puts each grip on the slope at its own frequency, around the pivot', () => {
			for (const end of ['bass', 'treble'] as const) {
				const { x, y } = position(end);
				const octaves = Math.log2(engine.xScale.invert(x) / Math.sqrt(112 * 3550));
				expect(engine.baseYScale.invert(y)).toBeCloseTo(octaves, 3);
			}
		});

		it.each([
			{ isMobile: false, handleRadius: 10, halfGrip: 9 },
			{ isMobile: true, handleRadius: 20, halfGrip: 15.75 }
		])('keeps clear of the y-axis handle (mobile: $isMobile)', ({ halfGrip, ...handle }) => {
			engine.graphHandle = handle;
			overlay.render();
			const handleEdge = VIEW_W - MARGIN - handle.handleRadius;
			expect(position('treble').x + halfGrip).toBeLessThan(handleEdge);
		});

		it('keeps a grip inside the plot however steep the site lets the tilt be', () => {
			setSiteFilters([{ ...TILT_FILTER, min: -8, max: 8 }]);
			eqStore.filters = tilt(8);
			overlay.render();
			expect(position('treble').y).toBe(MARGIN + 14);
			expect(position('bass').y).toBe(VIEW_H - MARGIN - 14);
		});

		it.each([
			{ end: 'treble', dy: -30 },
			{ end: 'bass', dy: 30 }
		] as const)('raises the slope as the $end grip is pulled by $dy', ({ end, dy }) => {
			eqStore.filters = tilt(0);
			overlay.render();
			drag(end, dy)();
			const [low, high] = gains() as number[];
			expect(high).toBeGreaterThan(0);
			expect(low).toBe(-high);
		});

		it('follows the pointer, and reads out the slope on the grip that is held', () => {
			const from = position('treble').y;
			expect(readout()).toEqual([]);
			const release = drag('treble', 20);
			// To within half a step of the site's 0.1 dB/oct.
			expect(Math.abs(position('treble').y - from - 20)).toBeLessThan(2.5);
			expect(readout()).toEqual([`+${(gains()[1]! / 5).toFixed(1)} dB/oct`]);
			release();
			expect(readout()).toEqual([]);
		});

		it('stops at the site’s limits', () => {
			drag('treble', 400)();
			expect(gains()).toEqual([10, -10]);
		});

		it('undoes a whole drag at once', () => {
			const release = drag('treble', 20);
			const { x, y } = position('treble');
			const box = svgEl.getBoundingClientRect();
			window.dispatchEvent(
				new MouseEvent('mousemove', {
					bubbles: true,
					view: window,
					clientX: box.left + x,
					clientY: box.top + y + 40
				})
			);
			release();
			commandHistory.undo(frStore);
			expect(gains()).toEqual([-5, 5]);
		});

		it('steps the slope of a clicked lever with the arrow keys, up for more treble', () => {
			drag('bass', 0)();
			expect(gains()).toEqual([-5, 5]);
			expect(readout()).toEqual(['+1.0 dB/oct']);

			press('ArrowUp');
			expect(gains()).toEqual([-5.5, 5.5]);
			press('ArrowDown', true);
			expect(gains()).toEqual([-0.5, 0.5]);
			press('ArrowRight');
			expect(eqStore.filters.map((f) => f.freq)).toEqual([112, 3550]);
			press('Delete');
			expect(eqStore.filters).toEqual([]);
		});

		it('removes the tilt on double click', () => {
			grip('treble').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
			expect(eqStore.filters).toEqual([]);
		});

		it.each(['bass', 'treble'] as const)('keeps the %s readout inside the plot', (end) => {
			setSiteFilters([{ ...TILT_FILTER, min: -8, max: 8 }]);
			eqStore.filters = tilt(8);
			overlay.render();
			grip(end).dispatchEvent(new MouseEvent('mouseenter'));
			const chip = grip(end).querySelector('.eq-tilt-readout rect')!.getBoundingClientRect();
			const top = svgEl.getBoundingClientRect().top;
			expect(chip.top - top).toBeGreaterThanOrEqual(MARGIN);
			expect(chip.bottom - top).toBeLessThanOrEqual(VIEW_H - MARGIN);
		});

		it('leaves the band that takes the place of a tilt deleted mid-drag alone', () => {
			eqStore.filters = [...tilt(1), { ...shelf('LSQ', 105, 2), q: 0.707, siteFilter: 'bass' }];
			overlay.render();
			drag('treble', 0)(); // selects it
			const release = drag('treble', 10);
			press('Delete');
			window.dispatchEvent(
				new MouseEvent('mousemove', { bubbles: true, view: window, clientX: 400, clientY: 100 })
			);
			release();
			expect(gains()).toEqual([2]);
		});

		it('does not come back hovered after it was removed under the pointer', () => {
			grip('treble').dispatchEvent(new MouseEvent('mouseenter'));
			grip('treble').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
			overlay.render();
			eqStore.filters = tilt(1);
			overlay.render();
			expect(readout()).toEqual([]);
		});

		it('commits a drag the panel closed on, and does not select the tilt', () => {
			const release = drag('treble', 20);
			overlay.setEqPanelActive(false);
			release();
			overlay.setEqPanelActive(true);
			expect(readout()).toEqual([]);
			commandHistory.undo(frStore);
			expect(gains()).toEqual([-5, 5]);
		});

		it('does not take a sideways drag for a click', () => {
			drag('treble', 0, -60)();
			expect(readout()).toEqual([]);
			expect(gains()).toEqual([-5, 5]);
		});

		it('dashes the line while scoped to one ear, since it moves both', () => {
			const dash = () => svgEl.querySelector('.eq-tilt-line')!.getAttribute('stroke-dasharray');
			expect(dash()).toBeNull();
			eqStore.channelScope = 'L';
			overlay.render();
			expect(dash()).not.toBeNull();
		});

		it.each([8, -8])('keeps the name inside the plot at a slope of %d', (slope) => {
			setSiteFilters([{ ...TILT_FILTER, min: -8, max: 8 }]);
			eqStore.filters = tilt(slope);
			overlay.render();
			const name = grip('treble').querySelector('.eq-tilt-name')!.getBoundingClientRect();
			const top = svgEl.getBoundingClientRect().top;
			expect(name.top - top).toBeGreaterThanOrEqual(MARGIN);
			expect(name.bottom - top).toBeLessThanOrEqual(VIEW_H - MARGIN);
		});

		it.each([0, 0.3, 0.7, -0.3])(
			'keeps two levers’ names apart, %d dB/oct between them',
			(slope) => {
				setSiteFilters([TILT_FILTER, { ...TILT_FILTER, id: 'tilt2' }]);
				eqStore.filters = [
					...tilt(0.3),
					...tilt(0.3 - slope).map((f) => ({ ...f, siteFilter: 'tilt2' }))
				];
				overlay.render();
				const ys = [
					...svgEl.querySelectorAll('.eq-tilt-grip[data-side="treble"] .eq-tilt-name')
				].map((el) => el.getBoundingClientRect().top);
				expect(Math.abs(ys[0] - ys[1])).toBeGreaterThanOrEqual(12.9);
			}
		);

		it('keeps two levers’ grips apart', () => {
			setSiteFilters([TILT_FILTER, { ...TILT_FILTER, id: 'tilt2' }]);
			eqStore.filters = [...tilt(0), ...tilt(0).map((f) => ({ ...f, siteFilter: 'tilt2' }))];
			overlay.render();
			const xs = [...svgEl.querySelectorAll('.eq-tilt-grip[data-side="treble"]')].map((el) =>
				Number(/translate\(([^,]+)/.exec(el.getAttribute('transform')!)![1])
			);
			expect(Math.abs(xs[0] - xs[1])).toBeGreaterThan(18);
		});
	});

	// ── Click-to-add ─────────────────────────────────────────────────────────

	describe('click-to-add', () => {
		it('adds no click surface until a source phone is chosen', () => {
			overlay.setEqPanelActive(true);
			expect(engine.svg.select('.eq-click-area').size()).toBe(0);
		});

		it('adds the click surface when panel-active with a source phone', () => {
			eqStore.sourcePhoneUUID = 'p';
			frStore.set('p', makePhone('p'));
			overlay.setEqPanelActive(true);
			expect(engine.svg.select('.eq-click-area').size()).toBe(1);
		});

		it('removes the click surface when the panel closes', () => {
			eqStore.sourcePhoneUUID = 'p';
			frStore.set('p', makePhone('p'));
			overlay.setEqPanelActive(true);
			overlay.setEqPanelActive(false);
			expect(engine.svg.select('.eq-click-area').size()).toBe(0);
		});

		it('adds a PK band at the clicked position', () => {
			eqStore.sourcePhoneUUID = 'p';
			frStore.set('p', makePhone('p'));
			overlay.setEqPanelActive(true);

			const spy = vi.spyOn(eqCommands, 'addBand').mockReturnValue(true);
			const rect = engine.svg.select<SVGRectElement>('.eq-click-area').node()!;
			const box = rect.getBoundingClientRect();
			rect.dispatchEvent(
				new MouseEvent('click', {
					bubbles: true,
					clientX: box.left + box.width / 2,
					clientY: box.top + box.height / 2
				})
			);

			expect(spy).toHaveBeenCalledTimes(1);
			const added = spy.mock.calls[0][0];
			expect(added.type).toBe('PK');
			expect(added.q).toBe(1);
			expect(added.freq).toBeGreaterThan(20);
			expect(added.freq).toBeLessThan(20000);
		});

		it('does not add a band while the equalizer is globally disabled', () => {
			eqStore.sourcePhoneUUID = 'p';
			frStore.set('p', makePhone('p'));
			overlay.setEqPanelActive(true);

			const spy = vi.spyOn(eqCommands, 'addBand').mockReturnValue(true);
			eqStore.isEnabled = false;
			engine.svg
				.select<SVGRectElement>('.eq-click-area')
				.node()!
				.dispatchEvent(new MouseEvent('click', { bubbles: true }));

			expect(spy).not.toHaveBeenCalled();
		});
	});

	// ── Keyboard ─────────────────────────────────────────────────────────────

	describe('keyboard', () => {
		/** Click-to-add auto-selects the new band, which is how a selection is made. */
		function selectNewestBand() {
			const rect = engine.svg.select<SVGRectElement>('.eq-click-area').node()!;
			const box = rect.getBoundingClientRect();
			rect.dispatchEvent(
				new MouseEvent('click', {
					bubbles: true,
					clientX: box.left + box.width / 2,
					clientY: box.top + box.height / 2
				})
			);
		}

		beforeEach(() => {
			eqStore.sourcePhoneUUID = 'p';
			frStore.set('p', makePhone('p'));
			eqStore.filters = [pk(1000)];
			overlay.setEqPanelActive(true);
			selectNewestBand();
		});

		it('selects the band it just added, drawing it with the emphasised ring', () => {
			// The click handler records the selection; the emphasis lands on the next
			// render, which the panel's own reactive effect drives in the app.
			overlay.render();
			const selected = nodes()
				.selectAll('.eq-q-ring')
				.nodes()
				.filter((n) => (n as SVGCircleElement).getAttribute('stroke-width') === '3');
			expect(selected).toHaveLength(1);
		});

		it('deletes the selected band on Delete', () => {
			const spy = vi.spyOn(eqCommands, 'removeBand').mockImplementation(() => {});
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
			expect(spy).toHaveBeenCalledTimes(1);
		});

		it('deletes the selected band on Backspace', () => {
			const spy = vi.spyOn(eqCommands, 'removeBand').mockImplementation(() => {});
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
			expect(spy).toHaveBeenCalledTimes(1);
		});

		it('clears the selection on Escape', () => {
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
			const emphasised = nodes()
				.selectAll('.eq-q-ring')
				.nodes()
				.filter((n) => (n as SVGCircleElement).getAttribute('stroke-width') === '3');
			expect(emphasised).toHaveLength(0);
		});

		it('nudges gain up by 0.1 dB on ArrowUp', () => {
			const spy = vi.spyOn(eqCommands, 'updateBand').mockImplementation(() => {});
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));

			const [, patch] = spy.mock.calls[0];
			const gain = eqStore.filters[eqStore.filters.length - 1].gain ?? 0;
			expect(patch.gain).toBeCloseTo(Math.round((gain + 0.1) * 10) / 10, 5);
		});

		it('takes a 10x step with Shift held', () => {
			const spy = vi.spyOn(eqCommands, 'updateBand').mockImplementation(() => {});
			window.dispatchEvent(
				new KeyboardEvent('keydown', { key: 'ArrowUp', shiftKey: true, bubbles: true })
			);

			const [, patch] = spy.mock.calls[0];
			const gain = eqStore.filters[eqStore.filters.length - 1].gain ?? 0;
			expect(patch.gain).toBeCloseTo(Math.round((gain + 1) * 10) / 10, 5);
		});

		it('nudges frequency on ArrowRight', () => {
			const spy = vi.spyOn(eqCommands, 'updateBand').mockImplementation(() => {});
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));

			const [idx, patch] = spy.mock.calls[0];
			expect(patch.freq).toBe((eqStore.filters[idx].freq ?? 1000) + 1);
		});

		it('leaves frequency alone in graphic-EQ mode — bands are pinned', () => {
			eqConstraintsStore.setActive('generic-10-band');
			const spy = vi.spyOn(eqCommands, 'updateBand').mockImplementation(() => {});
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
			expect(spy).not.toHaveBeenCalled();
		});

		it('ignores keys typed into a text field', () => {
			const input = document.createElement('input');
			document.body.appendChild(input);
			input.focus();

			const spy = vi.spyOn(eqCommands, 'removeBand').mockImplementation(() => {});
			input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));

			expect(spy).not.toHaveBeenCalled();
			input.remove();
		});

		it('ignores keys aimed at a bits-ui slider thumb', () => {
			const thumb = document.createElement('div');
			thumb.setAttribute('role', 'slider');
			document.body.appendChild(thumb);

			const spy = vi.spyOn(eqCommands, 'removeBand').mockImplementation(() => {});
			thumb.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));

			expect(spy).not.toHaveBeenCalled();
			thumb.remove();
		});

		it('stops listening once the panel closes', () => {
			overlay.setEqPanelActive(false);
			const spy = vi.spyOn(eqCommands, 'removeBand').mockImplementation(() => {});
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
			expect(spy).not.toHaveBeenCalled();
		});
	});
});
