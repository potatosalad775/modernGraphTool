import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as d3 from 'd3';
import GraphInspection from './GraphInspection.js';
import type { GraphEngine } from './GraphEngine.svelte.js';
import type { TraceStyle } from './curve-traces.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { graphStore } from '#lib/stores/graph-store.svelte.js';
import type { ChannelData, FRDataObject, FRDataPoint } from '#lib/types/data-types.js';
import { runShade } from '#lib/utils/curve-palette.js';

/**
 * The inspection overlay reads `frStore` and writes SVG. It runs in the client
 * project because the card is sized from measured text, which only has real
 * lengths for an element in the document.
 */

const GEOMETRY = { xStart: 60, xEnd: 760, yTop: 20, yBottom: 400 };

interface FakeEngine {
	svg: d3.Selection<SVGSVGElement, unknown, null, undefined>;
	graphGeometry: typeof GEOMETRY;
	viewBoxWidth: number;
	renderedWidth: number;
	xScale: d3.ScaleLogarithmic<number, number>;
	yScale: d3.ScaleLinear<number, number>;
	traceStyle(): TraceStyle;
}

let host: SVGSVGElement;
let engine: FakeEngine;
let inspection: GraphInspection;

function makeEngine(): FakeEngine {
	host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	host.setAttribute('width', '800');
	host.setAttribute('height', '450');
	document.body.appendChild(host);

	return {
		svg: d3.select(host),
		graphGeometry: GEOMETRY,
		viewBoxWidth: 800,
		renderedWidth: 0,
		xScale: d3.scaleLog().domain([20, 20000]).range([GEOMETRY.xStart, GEOMETRY.xEnd]),
		// 50 dB across the plot, centred on 75.
		yScale: d3.scaleLinear().domain([50, 100]).range([GEOMETRY.yBottom, GEOMETRY.yTop]),
		traceStyle: () => ({ phoneThickness: 2, targetThickness: 1, fillOpacity: 0.3 })
	};
}

function makeInspection(e: FakeEngine): GraphInspection {
	return new GraphInspection(e as unknown as GraphEngine);
}

/** A flat channel at `db`, on a grid dense enough to interpolate anywhere. */
function channel(db: number): ChannelData {
	const data: FRDataPoint[] = Array.from({ length: 50 }, (_, i) => [
		20 * Math.pow(1000, i / 49),
		db
	]);
	return { data, metadata: { minFreq: 20, maxFreq: 20000 } };
}

function addPhone(uuid: string, identifier: string, db: number, extra: Partial<FRDataObject> = {}) {
	frStore.set(uuid, {
		uuid,
		type: 'phone',
		identifier,
		channels: { L: channel(db), R: channel(db - 2), AVG: channel(db - 1) },
		dispChannel: ['AVG'],
		colors: { L: '#ff0000', R: '#0000ff', AVG: '#00ff00' },
		dash: '',
		...extra
	} as FRDataObject);
}

function addTarget(
	uuid: string,
	identifier: string,
	db: number,
	extra: Partial<FRDataObject> = {}
) {
	frStore.set(uuid, {
		uuid,
		type: 'target',
		identifier,
		channels: { AVG: channel(db) },
		dispChannel: ['AVG'],
		colors: { AVG: '#888888' },
		dash: '',
		...extra
	} as FRDataObject);
}

/**
 * Frames are stepped by hand: the readout renders in an animation frame, so a
 * test decides when one runs. `cancelled` records what was cancelled.
 */
let frames: { id: number; cb: FrameRequestCallback }[];
let cancelledIds: number[];
let nextFrameId: number;

function runFrames() {
	const due = frames;
	frames = [];
	for (const f of due) f.cb(performance.now());
}

/** Dispatch a mousemove at user-space x, without letting a frame run. */
function moveToX(x: number) {
	const rect = host.querySelector('.mouse-tracker') as SVGRectElement;
	rect.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: 200, bubbles: true }));
}

/** Drive a mousemove at user-space x and let the frame it asked for render. */
function hoverAtX(x: number) {
	moveToX(x);
	runFrames();
}

/** Drive a mousemove at the x position of `hz`. */
function hoverAt(hz: number) {
	hoverAtX(engine.xScale(hz));
}

const rowNodes = () => [...host.querySelectorAll<SVGGElement>('.inspection-row')];
/** The text with its no-break spaces read as spaces. */
const text = (node: Element | null) => (node?.textContent ?? '').replace(/\s/g, ' ');

/** The card's rows as they read: `name  suffix`, then ` = value` for a row that has one. */
function readout(): string[] {
	return rowNodes().map((row) => {
		const name = text(row.querySelector('.inspection-name'));
		const value = text(row.querySelector('.inspection-value'));
		return value ? `${name} = ${value}` : name;
	});
}

const frequency = () => text(host.querySelector('.inspection-frequency'));

/** The card in graph units: its group's translation and its rect's size. */
function card() {
	const group = host.querySelector('.inspection-values') as SVGGElement;
	const [x, y] = (group.getAttribute('transform') ?? '').match(/-?[\d.]+/g)!.map(Number);
	const rect = host.querySelector('.inspection-card') as SVGRectElement;
	return {
		x,
		y,
		width: Number(rect.getAttribute('width')),
		height: Number(rect.getAttribute('height'))
	};
}

const dots = () =>
	[...host.querySelectorAll<SVGCircleElement>('.inspection-dot')].map((dot) => ({
		y: Number(dot.getAttribute('cy')),
		fill: dot.getAttribute('fill')
	}));

describe('GraphInspection', () => {
	beforeEach(() => {
		frames = [];
		cancelledIds = [];
		nextFrameId = 1;
		vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
			const id = nextFrameId++;
			frames.push({ id, cb });
			return id;
		});
		vi.stubGlobal('cancelAnimationFrame', (id: number) => {
			cancelledIds.push(id);
			frames = frames.filter((f) => f.id !== id);
		});
		for (const uuid of [...frStore.entries.keys()]) frStore.delete(uuid);
		graphStore.baselineUUID = null;
		graphStore.baselineMode = 'off';
		engine = makeEngine();
		inspection = makeInspection(engine);
	});

	afterEach(() => {
		inspection.destroy();
		host.remove();
		graphStore.baselineUUID = null;
		graphStore.baselineMode = 'off';
		eqStore.isEnabled = false;
		eqStore.sourcePhoneUUID = null;
		eqStore.eqCurveUUID = null;
		vi.unstubAllGlobals();
	});

	describe('setup', () => {
		it('creates a hidden inspection group with a dashed vertical line', () => {
			const group = host.querySelector('.fr-graph-inspection') as SVGGElement;
			expect(group).not.toBeNull();
			expect(group.style.display).toBe('none');

			const line = host.querySelector('.inspection-line') as SVGLineElement;
			expect(line.getAttribute('y1')).toBe(String(GEOMETRY.yTop));
			expect(line.getAttribute('y2')).toBe(String(GEOMETRY.yBottom));
			expect(line.getAttribute('stroke-dasharray')).toBe('2 3');
		});

		it('does not attach a mouse tracker until enabled', () => {
			expect(host.querySelector('.mouse-tracker')).toBeNull();
		});
	});

	describe('setEnabled', () => {
		it('shows the group, adds the tracker and hides the legend', () => {
			engine.svg.append('g').attr('class', 'fr-graph-label');
			inspection.setEnabled(true);

			expect(inspection.isEnabled).toBe(true);
			expect((host.querySelector('.fr-graph-inspection') as SVGGElement).style.display).toBe(
				'block'
			);
			expect(host.querySelector('.mouse-tracker')).not.toBeNull();
			// Not `display: none`: the legend still measures its text while hidden.
			const label = host.querySelector('.fr-graph-label') as SVGGElement;
			expect(label.style.visibility).toBe('hidden');
			expect(label.style.display).toBe('');
		});

		it('sizes the tracker to the plot area, overhanging both x edges', () => {
			inspection.setEnabled(true);
			const rect = host.querySelector('.mouse-tracker') as SVGRectElement;

			// The overhang is what makes the domain endpoints reachable — a pointer
			// position is a whole CSS pixel, so a rect ending on `xEnd` can never be
			// hovered at `xEnd` itself. See the clamping tests below.
			const x = Number(rect.getAttribute('x'));
			const width = Number(rect.getAttribute('width'));
			expect(x).toBeLessThan(GEOMETRY.xStart);
			expect(x + width).toBeGreaterThan(GEOMETRY.xEnd);
			expect(GEOMETRY.xStart - x).toBe(x + width - GEOMETRY.xEnd);
			expect(rect.getAttribute('height')).toBe(String(GEOMETRY.yBottom - GEOMETRY.yTop));
		});

		it('removes the tracker and restores the legend when disabled', () => {
			engine.svg.append('g').attr('class', 'fr-graph-label');
			inspection.setEnabled(true);
			inspection.setEnabled(false);

			expect(inspection.isEnabled).toBe(false);
			expect(host.querySelector('.mouse-tracker')).toBeNull();
			expect((host.querySelector('.fr-graph-label') as SVGGElement).style.visibility).toBe('');
			expect((host.querySelector('.fr-graph-inspection') as SVGGElement).style.display).toBe(
				'none'
			);
		});

		it('is idempotent — enabling twice leaves one tracker', () => {
			inspection.setEnabled(true);
			inspection.setEnabled(true);
			expect(host.querySelectorAll('.mouse-tracker')).toHaveLength(1);
		});
	});

	describe('frequency', () => {
		beforeEach(() => inspection.setEnabled(true));

		it('reads in whole hertz with a thousands separator, never in kHz', () => {
			// Value within 2%, not exact: the harness's clientX lands a fraction of a
			// pixel off, which on a log axis is a constant *relative* frequency error.
			for (const hz of [500, 5000]) {
				hoverAt(hz);
				expect(frequency()).toMatch(/^[\d,]+ Hz$/);
				expect(Math.abs(Number(frequency().replace(/[^\d]/g, '')) / hz - 1)).toBeLessThan(0.02);
			}
		});

		it('reaches both domain endpoints when hovering into the overhang', () => {
			// Regression: with the tracker flush to the plot the top of the axis read
			// ~19870 Hz, because one unreachable pixel is a constant ~0.65% of the
			// frequency on a log scale — 0.13 Hz at 20 Hz, but 130 Hz at 20 kHz.
			hoverAtX(GEOMETRY.xEnd + 3);
			expect(frequency()).toBe('20,000 Hz');

			hoverAtX(GEOMETRY.xStart - 3);
			expect(frequency()).toBe('20 Hz');
		});

		it('is the first line of the card, at weight 600', () => {
			addPhone('a', 'Phone A', 80);
			hoverAt(1000);
			const freq = host.querySelector('.inspection-frequency') as SVGTextElement;
			const firstRow = rowNodes()[0].querySelector('.inspection-name') as SVGTextElement;
			expect(Number(freq.getAttribute('y'))).toBeLessThan(Number(firstRow.getAttribute('y')));
			expect(freq.getAttribute('font-weight')).toBe('600');
		});

		it('pins the vertical line to the plot edge inside the overhang', () => {
			hoverAtX(GEOMETRY.xEnd + 3);
			const line = host.querySelector('.inspection-line') as SVGLineElement;
			expect(Number(line.getAttribute('x1'))).toBeCloseTo(GEOMETRY.xEnd, 0);
		});

		it('tracks the cursor with the vertical line', () => {
			hoverAt(1000);
			const line = host.querySelector('.inspection-line') as SVGLineElement;
			expect(Math.abs(Number(line.getAttribute('x1')) - engine.xScale(1000))).toBeLessThan(1);
			expect(line.getAttribute('x1')).toBe(line.getAttribute('x2'));
		});
	});

	describe('the card', () => {
		beforeEach(() => {
			inspection.setEnabled(true);
			addPhone('a', 'Phone A', 80);
		});

		it('sits right of the pointer, 18 units a row, 25 from the plot top', () => {
			hoverAt(1000);
			const pointer = engine.xScale(1000);
			const { x, y, height } = card();
			expect(x).toBeGreaterThan(pointer);
			expect(y).toBe(GEOMETRY.yTop + 10);
			// The frequency and one row: 18 each, plus the text size.
			expect(height).toBe(18 * 2 + 12);
		});

		it('flips left of the pointer near the right edge, and stays inside the plot', () => {
			hoverAt(15000);
			const { x, width } = card();
			expect(x + width).toBeLessThan(engine.xScale(15000));
			expect(x).toBeGreaterThanOrEqual(GEOMETRY.xStart);
		});

		it('keeps the values in one right-aligned column', () => {
			addPhone('b', 'A Much Longer Headphone Name', 70);
			hoverAt(1000);
			const values = rowNodes().map((row) => row.querySelector('.inspection-value')!);
			expect(values.map((v) => v.getAttribute('x'))).toEqual([
				values[0].getAttribute('x'),
				values[0].getAttribute('x')
			]);
			expect(values[0].getAttribute('text-anchor')).toBe('end');
			expect((values[0] as SVGTextElement).style.fontVariantNumeric).toBe('tabular-nums');
		});

		it('cuts a name too long for the card with an ellipsis', () => {
			addPhone('b', 'An Extraordinarily Long Headphone Name '.repeat(4).trim(), 70);
			hoverAt(1000);
			const name = rowNodes()[1].querySelector('.inspection-name') as SVGTextElement;
			expect(name.textContent).toMatch(/…$/);
			// `readoutNameCap`: at most 20 × the text size.
			expect(name.getComputedTextLength()).toBeLessThanOrEqual(240 + 0.5);
		});

		it('never covers the pointer line, even with long names on a phone', () => {
			addPhone('b', 'An Extraordinarily Long Headphone Name '.repeat(4).trim(), 70);
			addTarget('t', 'A Target With A Rather Long Name Too', 70);
			engine.renderedWidth = 390;
			for (const hz of [60, 300, 632, 1500, 6000]) {
				hoverAt(hz);
				const { x, width } = card();
				const pointer = engine.xScale(hz);
				expect(x >= pointer || x + width <= pointer, `at ${hz} Hz`).toBe(true);
			}
		});

		it('lists at most 7 rows on a phone, ending on +N more', () => {
			for (const id of ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']) addPhone(id, id, 70);
			engine.renderedWidth = 390;
			hoverAt(1000);
			const lines = readout();
			expect(lines).toHaveLength(7);
			expect(lines.at(-1)).toBe('+3 more');
			// And the text grows to stay 9px on screen.
			const size = Number(host.querySelector('.inspection-frequency')!.getAttribute('font-size'));
			expect(size * (390 / 800)).toBeCloseTo(9);
		});

		it('keeps the header and the rows that fit of an item too long for the card', () => {
			// One set alone: header, two averages and six runs, nine rows against 7.
			frStore.delete('a');
			const run = { L: channel(81), R: channel(79) };
			addPhone('set', 'Set', 80, {
				dispChannel: ['L', 'R'],
				samples: [run, run, run],
				dispSamples: ['sample0_L', 'sample1_L', 'sample2_L', 'sample0_R', 'sample1_R', 'sample2_R']
			} as Partial<FRDataObject>);
			engine.renderedWidth = 390;
			hoverAt(1000);

			const lines = readout();
			expect(lines).toHaveLength(7);
			expect(lines[0]).toBe('Set');
			expect(lines[1]).toBe('Set average  Left = +80.0 dB');
			expect(lines.at(-1)).toBe('+3 more');
			expect(dots()).toHaveLength(5);
		});

		it('keeps the channel of a curve whose name is too long for a narrow phone, cutting the name', () => {
			frStore.delete('a');
			addPhone('set', 'Set', 80, {
				dispChannel: ['L', 'R'],
				samples: [{ label: 'Center', L: channel(81), R: channel(79) }],
				dispSamples: ['sample0_L']
			} as Partial<FRDataObject>);
			engine.renderedWidth = 320;
			hoverAt(1000);

			const lines = readout();
			expect(lines[1]).toMatch(/^Set.*… {2}Left = \+80\.0 dB$/);
			expect(lines[2]).toMatch(/^Set.*… {2}Right = \+78\.0 dB$/);
			expect(lines[3]).toBe('Center  Left = +81.0 dB');
			// Still within the cap, so the card stays beside the pointer.
			const { x, width } = card();
			const pointer = engine.xScale(1000);
			expect(x >= pointer || x + width <= pointer).toBe(true);
		});

		it("shrinks its text, not the legend's, where a large TEXT_SIZE would not fit beside the pointer", () => {
			addPhone('b', 'An Extraordinarily Long Headphone Name '.repeat(4).trim(), 70);
			(inspection as unknown as { _config: { readoutTextSize: number } })._config.readoutTextSize =
				40;
			for (const hz of [60, 632, 6000]) {
				hoverAt(hz);
				const { x, width } = card();
				const pointer = engine.xScale(hz);
				expect(x >= pointer || x + width <= pointer, `at ${hz} Hz`).toBe(true);
			}
			const size = Number(host.querySelector('.inspection-frequency')!.getAttribute('font-size'));
			expect(size).toBeLessThan(40);
		});

		it('measures the names again once a web font has loaded', () => {
			hoverAt(1000);
			const name = rowNodes()[0].querySelector('.inspection-name') as SVGTextElement;
			const measure = vi.spyOn(name, 'getComputedTextLength');

			hoverAt(1500);
			expect(measure).not.toHaveBeenCalled();

			document.fonts.dispatchEvent(new Event('loadingdone'));
			hoverAt(2000);
			expect(measure).toHaveBeenCalled();
			expect(text(name)).toBe('Phone A  AVG');
		});

		it('stops listening for fonts when destroyed', () => {
			const remove = vi.spyOn(document.fonts, 'removeEventListener');
			inspection.destroy();
			expect(remove).toHaveBeenCalledWith('loadingdone', expect.any(Function));
		});
	});

	describe('rows', () => {
		beforeEach(() => inspection.setEnabled(true));

		it('lists each channel of a phone under its name, with its level', () => {
			addPhone('a', 'Phone A', 80, { dispChannel: ['L', 'R'] });
			hoverAt(1000);

			expect(readout()).toEqual(['Phone A', 'Left = +80.0 dB', 'Right = +78.0 dB']);
		});

		it('puts a phone that draws one curve on one row', () => {
			addPhone('a', 'Phone A', 80);
			hoverAt(1000);
			expect(readout()).toEqual(['Phone A  AVG = +79.0 dB']);
		});

		it('lists targets first, with their adjustment summary', () => {
			addPhone('a', 'Phone A', 80);
			addTarget('t', 'Harman Target', 75, { adjustmentLabel: 'Tilt −0.8 dB/oct' });

			hoverAt(1000);
			expect(readout()).toEqual([
				'Harman Target  Tilt −0.8 dB/oct = +75.0 dB',
				'Phone A  AVG = +79.0 dB'
			]);
		});

		it('carries the variant suffix, so two variants stay distinguishable', () => {
			addPhone('a', 'Phone A', 80, { dispSuffix: 'Stock' });
			addPhone('b', 'Phone A', 70, { dispSuffix: 'Modded' });

			hoverAt(1000);
			expect(readout()).toEqual([
				'Phone A Stock  AVG = +79.0 dB',
				'Phone A Modded  AVG = +69.0 dB'
			]);
		});

		it('draws the variant after the name, in its colour at regular weight', () => {
			addPhone('a', 'Phone A', 80, { dispSuffix: 'Stock' });
			hoverAt(1000);

			const name = rowNodes()[0].querySelector('.inspection-name')!;
			const variant = name.querySelector('.inspection-variant')!;
			expect(text(variant)).toBe(' Stock');
			expect(variant.getAttribute('font-weight')).toBe('400');
			expect(variant.getAttribute('fill')).toBeNull();
			expect(name.querySelector('.inspection-suffix')!.getAttribute('fill')).not.toBeNull();
		});

		it('cuts a variant too long for the card, keeping the name and dropping the suffix', () => {
			const dispSuffix = 'An Extraordinarily Long Variant Suffix '.repeat(4).trim();
			addPhone('a', 'Phone A', 80, { dispSuffix });
			hoverAt(1000);

			const name = rowNodes()[0].querySelector('.inspection-name') as SVGTextElement;
			expect(text(name)).toMatch(/^Phone A An Extraordinarily.*…$/);
			expect(text(name.querySelector('.inspection-variant'))).toMatch(/…$/);
			expect(name.querySelector('.inspection-suffix')).toBeNull();
			expect(name.getComputedTextLength()).toBeLessThanOrEqual(240 + 0.5);
		});

		it('prints a level below zero with a real minus sign', () => {
			addPhone('a', 'Phone A', -2);
			hoverAt(1000);
			expect(readout()).toEqual(['Phone A  AVG = −3.0 dB']);
		});

		it('skips hidden curves', () => {
			addPhone('a', 'Phone A', 80);
			addPhone('b', 'Phone B', 70, { hidden: true });

			hoverAt(1000);
			expect(readout()).toEqual(['Phone A  AVG = +79.0 dB']);
		});

		it('names the header in the label colour and the channels muted', () => {
			addPhone('a', 'Phone A', 80, { dispChannel: ['L', 'R'] });
			hoverAt(1000);

			const fills = rowNodes().map((row) =>
				row.querySelector('.inspection-name')!.getAttribute('fill')
			);
			expect(fills).toEqual([
				'var(--color-graph-label)',
				'var(--color-graph-label-muted)',
				'var(--color-graph-label-muted)'
			]);
		});

		it("draws each row's sample in its curve's colour", () => {
			addPhone('a', 'Phone A', 80, { dispChannel: ['L', 'R'] });
			hoverAt(1000);

			const strokes = rowNodes().map(
				(row) => row.querySelector('.inspection-sample line')?.getAttribute('stroke') ?? null
			);
			expect(strokes).toEqual([null, '#ff0000', '#0000ff']);
		});

		it('names a run by its curator label and channel', () => {
			addPhone('a', 'Phone A', 80, {
				samples: [
					{ label: 'Center', L: channel(81), R: channel(79) },
					{ label: 'Front', L: channel(83), R: channel(77) }
				],
				dispSamples: ['sample1_L']
			} as Partial<FRDataObject>);

			hoverAt(1000);
			expect(readout()).toEqual([
				'Phone A',
				'Set average  AVG = +79.0 dB',
				'Front  Left = +83.0 dB'
			]);
			const run = rowNodes()[2].querySelector('.inspection-sample line')!;
			expect(run.getAttribute('stroke')).toBe(runShade('#ff0000', 1, 2));
		});

		it('falls back to a 1-based ordinal for an unlabelled run', () => {
			// Keys are 0-based internally, but "Sample 1" is what the operator
			// numbered the file.
			addPhone('a', 'Phone A', 80, {
				samples: [{ L: channel(81) }, { L: channel(83) }],
				dispSamples: ['sample1_L'],
				showAvg: false
			} as Partial<FRDataObject>);

			hoverAt(1000);
			expect(readout()).toEqual(['Phone A  Sample 2 · Left = +83.0 dB']);
		});

		it('lists nothing for a set that draws only its band', () => {
			addPhone('a', 'Phone A', 80, { showFill: true, showAvg: false });

			hoverAt(1000);
			expect(readout()).toEqual([]);
		});

		it('reads the EQ source run in place of the average, named by the run', () => {
			addPhone('a', 'Phone A', 80, {
				samples: [{ label: 'Center', AVG: channel(70) }],
				showAvg: false
			} as Partial<FRDataObject>);
			eqStore.isEnabled = true;
			eqStore.sourcePhoneUUID = 'a';
			eqStore.sourceSample = { index: 0, variant: '' };

			hoverAt(1000);
			expect(readout()).toEqual(['Phone A  Center · AVG = +70.0 dB']);
		});

		it('reads the EQ pair as With EQ and Before EQ, under one name', () => {
			addPhone('a', 'Phone A', 80);
			addPhone('eq', 'Phone A', 85, { type: 'eq', dispSuffix: '(EQ)' });
			eqStore.isEnabled = true;
			eqStore.sourcePhoneUUID = 'a';
			eqStore.eqCurveUUID = 'eq';

			hoverAt(1000);
			expect(readout()).toEqual(['Phone A  AVG', 'With EQ = +84.0 dB', 'Before EQ = +79.0 dB']);
		});

		it('reads a target as one row whatever dispChannel says', () => {
			addTarget('t', 'Mine', 75, {
				type: 'inserted-target',
				channels: { AVG: channel(75), L: channel(70) },
				dispChannel: ['L', 'R']
			});

			hoverAt(1000);
			expect(readout()).toEqual(['Mine = +75.0 dB']);
		});

		describe('y-offset note', () => {
			it('notes a signed offset in the suffix, leaving the value unshifted', () => {
				addPhone('a', 'Phone A', 80, { yOffset: 2 });
				addPhone('b', 'Phone B', 80, { yOffset: -2.5 });
				hoverAt(1000);
				expect(readout()).toEqual([
					'Phone A  AVG · offset +2 dB = +79.0 dB',
					'Phone B  AVG · offset −2.5 dB = +79.0 dB'
				]);
			});

			it('rounds away float noise, and notes nothing for an offset too small to show', () => {
				addPhone('a', 'Phone A', 80, { yOffset: 0.1 + 0.2 });
				addPhone('b', 'Phone B', 80, { yOffset: 0.001 });
				hoverAt(1000);
				expect(readout()).toEqual([
					'Phone A  AVG · offset +0.3 dB = +79.0 dB',
					'Phone B  AVG = +79.0 dB'
				]);
			});

			it("rides on the item's header when it lists several curves", () => {
				addPhone('a', 'Phone A', 80, { yOffset: 2, dispChannel: ['L', 'R'] });
				hoverAt(1000);
				expect(readout()).toEqual(['Phone A  offset +2 dB', 'Left = +80.0 dB', 'Right = +78.0 dB']);
			});
		});
	});

	describe('dots', () => {
		beforeEach(() => inspection.setEnabled(true));

		it('marks where the pointer crosses each curve, in its colour', () => {
			addPhone('a', 'Phone A', 80, { dispChannel: ['L', 'R'] });
			hoverAt(1000);
			expect(dots()).toEqual([
				{ y: engine.yScale(80), fill: '#ff0000' },
				{ y: engine.yScale(78), fill: '#0000ff' }
			]);
			const dot = host.querySelector('.inspection-dot')!;
			expect(dot.getAttribute('r')).toBe('2.6');
			expect(dot.getAttribute('stroke')).toBe('var(--color-base-100)');
		});

		it('sits on the curve as drawn, offset included', () => {
			addPhone('a', 'Phone A', 80, { yOffset: 5 });
			hoverAt(1000);
			expect(dots()).toEqual([{ y: engine.yScale(79 + 5), fill: '#00ff00' }]);
		});

		it('marks a curve up to both ends of its data, and not past them', () => {
			const data: FRDataPoint[] = [
				[100, 80],
				[10000, 80]
			];
			addPhone('a', 'Phone A', 80, {
				channels: { AVG: { data, metadata: { minFreq: 100, maxFreq: 10000 } } }
			});
			const at = (hz: number) => {
				inspection._updateReadout(hz, engine.xScale(hz));
				return dots().length;
			};

			expect([100, 1000, 10000].map(at)).toEqual([1, 1, 1]);
			expect([50, 15000].map(at)).toEqual([0, 0]);
			// The value is still read, held at the nearest end.
			expect(readout()).toEqual(['Phone A  AVG = +80.0 dB']);
		});

		it('leaves out the dimmed curve before EQ, and a curve off the plot', () => {
			addPhone('a', 'Phone A', 80);
			addPhone('eq', 'Phone A', 85, { type: 'eq', dispSuffix: '(EQ)' });
			addPhone('low', 'Phone Low', 20);
			eqStore.isEnabled = true;
			eqStore.sourcePhoneUUID = 'a';
			eqStore.eqCurveUUID = 'eq';

			hoverAt(1000);
			expect(dots()).toEqual([{ y: engine.yScale(84), fill: '#00ff00' }]);
		});
	});

	describe('frame coalescing', () => {
		beforeEach(() => {
			inspection.setEnabled(true);
			addPhone('a', 'Phone A', 80);
		});

		function leave() {
			const rect = host.querySelector('.mouse-tracker') as SVGRectElement;
			rect.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false }));
		}

		it('renders nothing until the frame runs', () => {
			moveToX(engine.xScale(1000));

			expect(frames).toHaveLength(1);
			expect(readout()).toEqual([]);
			expect(frequency()).toBe('');
		});

		it('renders once for many moves in a frame, at the last position', () => {
			const render = vi.spyOn(inspection, '_updateReadout');

			for (const hz of [100, 300, 700, 2000]) moveToX(engine.xScale(hz));

			expect(frames).toHaveLength(1);
			runFrames();

			expect(render).toHaveBeenCalledTimes(1);
			const line = host.querySelector('.inspection-line') as SVGLineElement;
			expect(Math.abs(Number(line.getAttribute('x1')) - engine.xScale(2000))).toBeLessThan(1);
			expect(readout()).toEqual(['Phone A  AVG = +79.0 dB']);
		});

		it('asks for a new frame on the first move after one has rendered', () => {
			moveToX(engine.xScale(100));
			runFrames();
			moveToX(engine.xScale(200));

			expect(frames).toHaveLength(1);
			runFrames();
			const line = host.querySelector('.inspection-line') as SVGLineElement;
			expect(Math.abs(Number(line.getAttribute('x1')) - engine.xScale(200))).toBeLessThan(1);
		});

		it('drops the pending frame on mouseleave and dims the readout', () => {
			const render = vi.spyOn(inspection, '_updateReadout');
			moveToX(engine.xScale(1000));
			leave();

			expect(cancelledIds).toHaveLength(1);
			expect(frames).toHaveLength(0);
			runFrames();
			expect(render).not.toHaveBeenCalled();
			expect((host.querySelector('.fr-graph-inspection') as SVGGElement).style.opacity).toBe('0.7');
		});

		it('drops the pending frame when inspection is turned off', () => {
			moveToX(engine.xScale(1000));
			inspection.setEnabled(false);

			expect(frames).toHaveLength(0);
		});

		it('keeps the row nodes between moves instead of rebuilding them', () => {
			addPhone('b', 'Phone B', 70);
			hoverAt(1000);
			const before = rowNodes().map((row) => row.querySelector('.inspection-name'));
			expect(before).toHaveLength(2);

			hoverAt(2000);
			expect(rowNodes().map((row) => row.querySelector('.inspection-name'))).toEqual(before);
		});

		it('writes every text, then measures every row, then moves them (one layout a frame)', () => {
			addPhone('b', 'Phone B', 70);
			// A cold render: no name is measured yet, so both are written and read.
			const calls: string[] = [];
			const measured: Element[] = [];
			const inCard = (node: Node) => !!node.parentElement?.closest('.inspection-values');
			const proto = SVGTextElement.prototype;
			const measure = proto.getComputedTextLength;
			const setAttribute = Element.prototype.setAttribute;
			const textContent = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')!;
			vi.spyOn(proto, 'getComputedTextLength').mockImplementation(function (this: SVGTextElement) {
				calls.push('read');
				measured.push(this);
				return measure.call(this);
			});
			vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (
				this: Element,
				name: string,
				value: string
			) {
				if (inCard(this) && (name === 'x' || name === 'y')) calls.push('move');
				return setAttribute.call(this, name, value);
			});
			vi.spyOn(Node.prototype, 'textContent', 'set').mockImplementation(function (
				this: Node,
				value: string | null
			) {
				if (inCard(this)) calls.push('text');
				textContent.set!.call(this, value);
			});

			hoverAt(1500);
			vi.restoreAllMocks();

			const names = rowNodes().map((row) => row.querySelector('.inspection-name'));
			expect(names).toHaveLength(2);
			for (const name of names) expect(measured).toContain(name);
			expect(calls).toContain('text');
			expect(calls.lastIndexOf('text')).toBeLessThan(calls.indexOf('read'));
			expect(calls.lastIndexOf('read')).toBeLessThan(calls.indexOf('move'));
		});

		it('adds and removes rows as the item count changes', () => {
			hoverAt(1000);
			expect(rowNodes()).toHaveLength(1);

			addPhone('b', 'Phone B', 70);
			hoverAt(1000);
			expect(rowNodes()).toHaveLength(2);

			frStore.delete('a');
			frStore.delete('b');
			hoverAt(1000);
			expect(rowNodes()).toHaveLength(0);
		});

		it('updates a kept row when its value changes', () => {
			hoverAt(1000);
			expect(readout()).toEqual(['Phone A  AVG = +79.0 dB']);

			frStore.delete('a');
			addPhone('a', 'Phone A', 60);
			hoverAt(1000);
			expect(readout()).toEqual(['Phone A  AVG = +59.0 dB']);
		});
	});

	describe('baseline compensation', () => {
		beforeEach(() => {
			inspection.setEnabled(true);
			// Hidden, so it has no row of its own — and a hidden baseline still compensates.
			addPhone('baseline', 'Baseline', 6, { hidden: true });
			graphStore.baselineUUID = 'baseline';
			graphStore.baselineMode = 'withoutAdjustment';
		});

		it('subtracts the baseline from every reported value', () => {
			addPhone('a', 'Phone A', 80);
			hoverAt(1000);
			expect(readout()).toEqual(['Phone A  AVG = +74.0 dB']);
		});

		it('reports raw values when no baseline is set', () => {
			graphStore.baselineUUID = null;
			graphStore.baselineMode = 'off';

			addPhone('a', 'Phone A', 80);
			hoverAt(1000);
			expect(readout()).toEqual(['Phone A  AVG = +79.0 dB']);
		});

		it('reports raw values while the baseline item is absent (dormant)', () => {
			addPhone('a', 'Phone A', 80);
			frStore.delete('baseline');
			hoverAt(1000);
			expect(readout()).toEqual(['Phone A  AVG = +79.0 dB']);
		});
	});

	describe('_interpolateSPL', () => {
		it('interpolates linearly between the bracketing points', () => {
			const data: FRDataPoint[] = [
				[100, 10],
				[200, 20]
			];
			expect(inspection._interpolateSPL(data, 150)).toBeCloseTo(15, 6);
		});

		it('clamps to the first and last point outside the measured range', () => {
			const data: FRDataPoint[] = [
				[100, 10],
				[200, 20]
			];
			expect(inspection._interpolateSPL(data, 50)).toBe(10);
			expect(inspection._interpolateSPL(data, 500)).toBe(20);
		});

		it('returns null for empty data', () => {
			expect(inspection._interpolateSPL([], 1000)).toBeNull();
		});
	});

	describe('onLabelsUpdated', () => {
		it('re-hides the legend only while inspection is on', () => {
			const label = engine.svg.append('g').attr('class', 'fr-graph-label');

			inspection.onLabelsUpdated();
			expect(label.node()!.style.visibility).toBe('');

			inspection.setEnabled(true);
			label.style('visibility', null);
			inspection.onLabelsUpdated();
			expect(label.node()!.style.visibility).toBe('hidden');
		});
	});

	describe('destroy', () => {
		it('removes the overlay and the tracker', () => {
			inspection.setEnabled(true);
			inspection.destroy();

			expect(host.querySelector('.fr-graph-inspection')).toBeNull();
			expect(host.querySelector('.mouse-tracker')).toBeNull();
		});
	});
});
