/**
 * The legend in `GraphContainer`: one chip per item, Svelte-rendered SVG, each
 * sized from its rows' measured text.
 *
 * Measurement is batched: one animation frame reads every row's length and only
 * then writes the sizes. Writing row by row let Svelte resize a chip between
 * reads, so every later read forced a fresh layout. Runs in the `client`
 * project because text lengths need real layout.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { tick } from 'svelte';
import GraphContainer from './GraphContainer.svelte';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { graphStore } from '#lib/stores/graph-store.svelte.js';
import { graphEngine } from '#lib/graph/GraphEngine.svelte.js';
import { baseline } from '#lib/graph/baseline.js';
import type { FRDataObject } from '#lib/types/data-types.js';

const NAMES = ['Alpha', 'Bravo Two', 'Charlie Three Long', 'Delta', 'Echo Echo Echo Echo'];

function phone(uuid: string, identifier: string): FRDataObject {
	return {
		uuid,
		type: 'phone',
		identifier,
		channels: {
			AVG: {
				data: [
					[20, 0],
					[20000, 0]
				],
				metadata: { minFreq: 20, maxFreq: 20000 }
			}
		},
		dispChannel: ['AVG'],
		dispSuffix: '',
		colors: { AVG: '#00ff00' },
		dash: '1 0'
	};
}

/** Resolve after the next animation frame and the Svelte flush its callbacks queued. */
async function nextFrame() {
	await new Promise((resolve) => requestAnimationFrame(resolve));
	await tick();
}

function baselineLabel() {
	return document.querySelector('.fr-graph-baseline-text')?.textContent ?? null;
}

/** The legend's name lines, as they read: name, two spaces, muted suffix. */
function rowTexts() {
	return [...document.querySelectorAll<SVGTextElement>('.fr-graph-label-text')];
}
/** The text with its no-break spaces read as spaces. */
const read = (text: SVGTextElement) => text.textContent.replace(/\s/g, ' ');

function chips() {
	return [...document.querySelectorAll<SVGRectElement>('.fr-graph-label-chip')].map((rect) => ({
		x: Number(rect.getAttribute('x')),
		y: Number(rect.getAttribute('y')),
		width: Number(rect.getAttribute('width')),
		height: Number(rect.getAttribute('height'))
	}));
}

/** The legend's text size, in graph units. */
const textSize = () => Number(rowTexts()[0].getAttribute('font-size'));

/** A chip of one solid-sampled row: 2em of sample, 0.5em to the name, 0.5em of padding each side. */
const chipWidthFor = (text: SVGTextElement) => text.getComputedTextLength() + 3.5 * textSize();

/** Count reads of row lengths, noting whether any chip was already drawn. */
function spyOnRowReads() {
	const original = SVGTextContentElement.prototype.getComputedTextLength;
	const reads: { noChipYet: boolean }[] = [];
	vi.spyOn(SVGTextContentElement.prototype, 'getComputedTextLength').mockImplementation(function (
		this: SVGTextContentElement
	) {
		if (this.classList.contains('fr-graph-label-text')) {
			reads.push({ noChipYet: chips().length === 0 });
		}
		return original.call(this);
	});
	return reads;
}

/** Render the graph `width` CSS pixels wide, at 16:9, and let the resize reach the legend. */
async function sizeGraph(width: number) {
	const svg = document.querySelector<SVGSVGElement>('svg[role="img"]')!;
	svg.style.width = `${width}px`;
	svg.style.height = `${(width * 9) / 16}px`;
	await nextFrame();
	await nextFrame();
}

describe('GraphContainer legend', () => {
	beforeEach(async () => {
		frStore.clear();
		await render(GraphContainer);
		await tick();
		await sizeGraph(1200);
		NAMES.forEach((name, i) => frStore.set(`p${i}`, phone(`p${i}`, name)));
		await tick();
	});

	afterEach(() => {
		vi.restoreAllMocks();
		frStore.clear();
	});

	it('reads every row in one frame before drawing any chip', async () => {
		expect(rowTexts()).toHaveLength(NAMES.length);
		const reads = spyOnRowReads();

		await nextFrame();

		expect(reads).toHaveLength(NAMES.length);
		expect(reads.every((r) => r.noChipYet)).toBe(true);
	});

	it('draws one chip per item, sized from its row, after one frame', async () => {
		await nextFrame();

		expect(textSize()).toBe(12);
		expect(chips().map((c) => c.width)).toEqual(
			rowTexts().map((t) => expect.closeTo(chipWidthFor(t)))
		);
		expect(chips().map((c) => c.height)).toEqual(NAMES.map(() => 18));
	});

	it('stacks the chips up from 30 units inside the bottom-left plot corner', async () => {
		await nextFrame();
		const { xStart, yBottom } = graphEngine.graphGeometry;
		const placed = chips();

		// Content starts 30 in, so the chip (6 units of padding) at 24.
		expect(placed.every((c) => c.x === xStart + 24)).toBe(true);
		expect(placed.at(-1)!.y + placed.at(-1)!.height).toBeCloseTo(yBottom - 30);
		placed.slice(1).forEach((c, i) => expect(c.y).toBeCloseTo(placed[i].y + 18 + 2));
	});

	it('names each row in the label colour, and samples it in the curve colour', async () => {
		await nextFrame();
		expect(rowTexts().map((t) => t.getAttribute('fill'))).toEqual(
			NAMES.map(() => 'var(--color-graph-label)')
		);
		const samples = [...document.querySelectorAll('.fr-graph-label-sample')];
		expect(samples.map((s) => s.getAttribute('stroke'))).toEqual(NAMES.map(() => '#00ff00'));
	});

	it('puts the channels in a muted suffix after the name', async () => {
		frStore.set('p0', {
			...phone('p0', 'Alpha'),
			dispChannel: ['R', 'L'],
			channels: {
				L: phone('x', 'x').channels.AVG!,
				R: phone('x', 'x').channels.AVG!
			}
		});
		await tick();
		expect(read(rowTexts()[0])).toBe('Alpha  L · R');
		const suffix = rowTexts()[0].querySelector('.fr-graph-label-suffix')!;
		expect(suffix.getAttribute('fill')).toBe('var(--color-graph-label-muted)');
		expect(suffix.getAttribute('font-weight')).toBe('500');
	});

	it('re-measures a row whose text changes under the same item', async () => {
		await nextFrame();
		const before = chips()[0].width;

		frStore.set('p0', phone('p0', 'Alpha With A Much Longer Name'));
		await tick();
		await nextFrame();

		expect(chips()[0].width).toBeGreaterThan(before);
		expect(chips()[0].width).toBeCloseTo(chipWidthFor(rowTexts()[0]));
	});

	it('drops a removed item and keeps the others sized', async () => {
		await nextFrame();

		frStore.delete('p2');
		await tick();
		await nextFrame();

		expect(chips()).toHaveLength(NAMES.length - 1);
		expect(chips().map((c) => c.width)).toEqual(
			rowTexts().map((t) => expect.closeTo(chipWidthFor(t)))
		);
	});

	it('re-measures every row in one batch when a web font finishes loading, chips kept', async () => {
		await nextFrame();
		const reads = spyOnRowReads();

		document.fonts.dispatchEvent(new Event('loadingdone'));
		await tick();
		expect(chips()).toHaveLength(NAMES.length);
		await nextFrame();

		expect(reads).toHaveLength(NAMES.length);
	});

	it('lists MAX_ROWS rows (8 by default), the last one +N more', async () => {
		['F', 'G', 'H', 'I', 'J'].forEach((name) => frStore.set(name, phone(name, name)));
		await tick();

		expect(rowTexts().map(read)).toEqual([
			'Alpha  AVG',
			'Bravo Two  AVG',
			'Charlie Three Long  AVG',
			'Delta  AVG',
			'Echo Echo Echo Echo  AVG',
			'F  AVG',
			'G  AVG',
			'+3 more'
		]);
		expect(rowTexts().at(-1)!.getAttribute('fill')).toBe('var(--color-graph-label-muted)');
	});

	describe('on a phone-sized graph', () => {
		beforeEach(async () => {
			await sizeGraph(390);
		});

		it('keeps the text 9px on screen, and lists 5 rows at most', async () => {
			['F', 'G'].forEach((name) => frStore.set(name, phone(name, name)));
			await tick();

			expect(textSize() * (390 / 800)).toBeCloseTo(9);
			expect(rowTexts().map(read).at(-1)).toBe('+3 more');
			expect(rowTexts()).toHaveLength(5);
		});

		it('cuts a long name with an ellipsis within 60% of the plot', async () => {
			frStore.set('p0', phone('p0', 'An Extraordinarily Long Headphone Name With A Variant'));
			await tick();
			await nextFrame();

			const [first] = rowTexts();
			const { xStart, xEnd } = graphEngine.graphGeometry;
			expect(read(first)).toMatch(/…$/);
			expect(chips()[0].width - textSize()).toBeLessThanOrEqual(0.6 * (xEnd - xStart) + 0.5);
		});
	});
});

describe('GraphContainer legend for the EQ', () => {
	beforeEach(async () => {
		frStore.clear();
		await render(GraphContainer);
		await tick();
	});

	afterEach(() => {
		eqStore.isEnabled = false;
		eqStore.sourcePhoneUUID = null;
		eqStore.eqCurveUUID = null;
		frStore.clear();
	});

	it('names the ghosted source run, even with the average off', async () => {
		const channel = phone('x', 'x').channels.AVG!;
		frStore.set('p', {
			...phone('p', 'Alpha'),
			samples: [{ label: 'Center', AVG: channel }],
			showAvg: false
		});
		eqStore.isEnabled = true;
		eqStore.sourcePhoneUUID = 'p';
		eqStore.sourceSample = { index: 0, variant: '' };
		await tick();

		expect(rowTexts().map(read)).toEqual(['Alpha  Center · AVG']);
	});

	it('pairs the EQ curve with its source: With EQ, then Before EQ', async () => {
		frStore.set('p', phone('p', 'Alpha'));
		frStore.set('eq', { ...phone('eq', 'Alpha'), type: 'eq', dispSuffix: '(EQ)' });
		eqStore.isEnabled = true;
		eqStore.sourcePhoneUUID = 'p';
		eqStore.eqCurveUUID = 'eq';
		await tick();

		expect(rowTexts().map(read)).toEqual(['Alpha  AVG', 'With EQ', 'Before EQ']);
		const samples = [...document.querySelectorAll('.fr-graph-label-sample')];
		expect(samples.map((s) => s.getAttribute('opacity'))).toEqual([null, '0.35']);
	});
});

describe('GraphContainer baseline', () => {
	const flat = (db: number): FRDataObject['channels'] => ({
		AVG: {
			data: [
				[20, db],
				[20000, db]
			],
			metadata: { minFreq: 20, maxFreq: 20000 }
		}
	});

	const phonePath = () => document.querySelector('.fr-graph-phone-curve')?.getAttribute('d') ?? '';

	/** Wait for the rAF redraw and any path transition (duration 0) to settle. */
	async function settle() {
		await nextFrame();
		await nextFrame();
		await nextFrame();
	}

	beforeEach(async () => {
		frStore.clear();
		graphStore.baselineUUID = null;
		graphStore.baselineMode = 'off';
		await render(GraphContainer);
		await tick();
		graphEngine.transitionDuration = 0;
		frStore.set('p', phone('p', 'Alpha'));
		frStore.set('t', { ...phone('t', 'Tgt'), type: 'target', channels: flat(5) });
		await settle();
	});

	afterEach(() => {
		graphStore.baselineUUID = null;
		graphStore.baselineMode = 'off';
		frStore.clear();
	});

	it('moves the drawn curves when the baseline is cycled, and labels it', async () => {
		const before = phonePath();
		expect(baselineLabel()).toBeNull();

		baseline.cycle('t');
		await tick();
		await settle();

		expect(phonePath()).not.toBe(before);
		expect(baselineLabel()).toBe('Tgt Compensated');

		baseline.cycle('t');
		await settle();
		expect(phonePath()).toBe(before);
		expect(baselineLabel()).toBeNull();
	});

	it('reaches the drawn curves when only unadjustedChannels changes', async () => {
		frStore.set('t', { ...frStore.get('t')!, unadjustedChannels: { AVG: flat(5).AVG! } });
		baseline.cycle('t');
		await settle();
		const before = phonePath();

		frStore.set('t', { ...frStore.get('t')!, unadjustedChannels: { AVG: flat(12).AVG! } });
		await settle();

		expect(phonePath()).not.toBe(before);
	});

	it('goes dormant when the baseline item is removed and returns with it', async () => {
		const before = phonePath();
		baseline.cycle('t');
		await settle();
		const compensated = phonePath();
		const target = frStore.get('t')!;

		frStore.delete('t');
		await settle();
		expect(phonePath()).toBe(before);
		expect(baselineLabel()).toBeNull();

		frStore.set('t', target);
		await settle();
		expect(phonePath()).toBe(compensated);
		expect(baselineLabel()).toBe('Tgt Compensated');
	});
});

describe('GraphContainer with a baseline restored before it mounts', () => {
	afterEach(() => {
		graphStore.baselineUUID = null;
		graphStore.baselineMode = 'off';
		frStore.clear();
	});

	it('draws the curves compensated, as the URL restore of a cold boot needs', async () => {
		frStore.clear();
		frStore.set('p', phone('p', 'Alpha'));
		frStore.set('t', {
			...phone('t', 'Tgt'),
			type: 'target',
			channels: {
				AVG: {
					data: [
						[20, 5],
						[20000, 5]
					],
					metadata: { minFreq: 20, maxFreq: 20000 }
				}
			}
		});
		baseline.restoreFromURL({ key: 'Tgt', mode: 'withoutAdjustment' });

		await render(GraphContainer);
		await tick();
		for (let i = 0; i < 3; i++) await nextFrame();

		const d = document.querySelector('.fr-graph-phone-curve')!.getAttribute('d')!;
		const y = Number(/^M[-\d.]+,([-\d.]+)/.exec(d)![1]);
		// A flat 0 dB curve against a flat 5 dB baseline sits at -5 dB.
		expect(y).toBeCloseTo(graphEngine.getScales().yScale(-5), 2);
		expect(baselineLabel()).toBe('Tgt Compensated');
	});
});
