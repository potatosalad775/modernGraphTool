/**
 * The legend in `GraphContainer`: one pill per item, Svelte-rendered SVG, each
 * laid out from its measured text.
 *
 * Measurement is batched: one animation frame reads every text's length off a
 * hidden probe and only then writes the sizes. Writing text by text let Svelte
 * resize a pill between reads, so every later read forced a fresh layout. Runs
 * in the `client` project because text lengths need real layout.
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { tick } from 'svelte';
import GraphContainer from './GraphContainer.svelte';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { graphStore } from '#lib/stores/graph-store.svelte.js';
import { graphEngine } from '#lib/graph/GraphEngine.svelte.js';
import { baseline } from '#lib/graph/baseline.js';
import type { FRDataObject, SampleDisplayKey } from '#lib/types/data-types.js';
import { runShade } from '#lib/utils/curve-palette.js';
import { VARIANT_GAP } from '#lib/graph/svg-text-fit.js';

/** Five items of two lines each: the 10 lines `MAX_ROWS` allows by default. */
const NAMES = ['Alpha', 'Bravo Two', 'Charlie Three Long', 'Delta', 'Epsilon'];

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

/** The pills as they read: each one's texts in order (name, caption, words, then each group's name and words). */
function pillTexts() {
	return [...document.querySelectorAll('.fr-graph-label-pill')].map((pill) =>
		[...pill.querySelectorAll('text')].map((text) => text.textContent)
	);
}
const names = () => [...document.querySelectorAll<SVGTextElement>('.fr-graph-label-name')];
const probes = () => [...document.querySelectorAll<SVGTextElement>('.fr-graph-label-probe')];

function chips() {
	return [...document.querySelectorAll<SVGRectElement>('.fr-graph-label-chip')].map((rect) => {
		const [x, y] = (rect.parentElement!.getAttribute('transform') ?? '')
			.replace(/[^\d.,-]/g, '')
			.split(',')
			.map(Number);
		return {
			x,
			y,
			width: Number(rect.getAttribute('width')),
			height: Number(rect.getAttribute('height')),
			fill: rect.getAttribute('fill'),
			stroke: rect.getAttribute('stroke')
		};
	});
}

/** The legend's text size, in graph units. */
const textSize = () => Number(names()[0].getAttribute('font-size'));

/**
 * A pill of a name over one `AVG` key: as wide as the wider line, plus 0.7em of
 * padding each side. The key line is the word, in its smaller text, 0.36em, then a 1.6em sample.
 */
function pillWidthFor(pill: Element) {
	const size = textSize();
	const [name, word] = [...pill.querySelectorAll('text')].map((t) => t.getComputedTextLength());
	return Math.max(name, 1.96 * size + word) + 1.4 * size;
}
const pillWidths = () =>
	[...document.querySelectorAll('.fr-graph-label-pill')].map((pill) =>
		expect.closeTo(pillWidthFor(pill), 1)
	);

/** Count reads of probe lengths, noting whether any pill was already drawn. */
function spyOnProbeReads() {
	const original = SVGTextContentElement.prototype.getComputedTextLength;
	const reads: { noPillYet: boolean }[] = [];
	vi.spyOn(SVGTextContentElement.prototype, 'getComputedTextLength').mockImplementation(function (
		this: SVGTextContentElement
	) {
		if (this.classList.contains('fr-graph-label-probe')) {
			reads.push({ noPillYet: chips().length === 0 });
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

/** A frame to measure, and one more for a `+N more` pill that only then is known. */
async function settle() {
	await nextFrame();
	await nextFrame();
}

describe('GraphContainer Y scale', () => {
	afterEach(() => {
		eqStore.isEnabled = false;
		graphStore.yScale = 50;
	});

	it('keeps a panned graph when the EQ is switched on', async () => {
		await render(GraphContainer);
		await settle();
		const reset = vi.spyOn(graphEngine.graphHandle, 'resetHandle');

		eqStore.isEnabled = true;
		await settle();

		expect(reset).not.toHaveBeenCalled();
		reset.mockRestore();
	});

	it('keeps the scale the user picked when it is mounted again', async () => {
		graphStore.yScale = 40;
		await render(GraphContainer);
		await settle();

		expect(graphStore.yScale).toBe(40);
		expect(graphEngine.yScaleValue).toBe(40);
	});
});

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

	it('reads every text once, in one frame, before drawing any pill', async () => {
		// Five names and the one `AVG` they share; the ellipses were measured with the empty graph.
		expect(
			probes()
				.map((p) => p.textContent)
				.sort()
		).toEqual([...NAMES, 'AVG'].sort());
		expect(chips()).toHaveLength(0);
		const reads = spyOnProbeReads();

		await nextFrame();

		expect(reads).toHaveLength(NAMES.length + 1);
		expect(reads.every((r) => r.noPillYet)).toBe(true);
		expect(probes()).toHaveLength(0);
	});

	it('draws one pill per item, sized from its text, after one frame', async () => {
		await nextFrame();

		expect(textSize()).toBe(11);
		expect(pillTexts()).toEqual(NAMES.map((name) => [name, 'AVG']));
		expect(chips().map((c) => c.width)).toEqual(pillWidths());
		// A name line of 1.32em, a key line as tall for its 10-unit text, 0.25em of padding top and bottom.
		chips().forEach((c) => expect(c.height).toBeCloseTo(33.22, 1));
	});

	it('fades the background of a pill to `BACKGROUND_OPACITY`, 0.8 by default, and nothing else', async () => {
		await nextFrame();
		const chip = document.querySelector('.fr-graph-label-chip')!;
		expect(chip.getAttribute('fill-opacity')).toBe('0.8');
		expect(chip.getAttribute('stroke-opacity')).toBeNull();
		expect(chip.getAttribute('opacity')).toBeNull();
	});

	it('stacks the pills up from 45 in and 21 up from the bottom-left plot corner', async () => {
		await nextFrame();
		const { xStart, yBottom } = graphEngine.graphGeometry;
		const placed = chips();

		expect(placed.every((c) => c.x === xStart + 45)).toBe(true);
		expect(placed.at(-1)!.y + placed.at(-1)!.height).toBeCloseTo(yBottom - 21);
		placed.slice(1).forEach((c, i) => expect(c.y).toBeCloseTo(placed[i].y + 33.22 + 3.3, 1));
	});

	it('names each pill in the label colour, never the curve colour, and keys it with a sample', async () => {
		await nextFrame();
		const first = document.querySelector('.fr-graph-label-pill')!;
		const [name, word] = first.querySelectorAll('text');
		expect(name.getAttribute('fill')).toBe('var(--color-graph-label)');
		expect(name.getAttribute('font-weight')).toBe('650');
		expect(word.getAttribute('fill')).toBe('var(--color-graph-label-muted)');
		expect(word.getAttribute('font-weight')).toBe('400');
		expect(Number(word.getAttribute('font-size'))).toBeCloseTo(10);
		const sample = first.querySelector('.fr-graph-label-sample')!;
		expect(sample.getAttribute('stroke')).toBe('#00ff00');
		expect(Number(sample.getAttribute('stroke-width'))).toBeCloseTo(2.2);
		// The sample follows its word on the key line, under the name.
		expect(Number(sample.getAttribute('x1'))).toBeGreaterThan(Number(word.getAttribute('x')));
		expect(word.getAttribute('x')).toBe(name.getAttribute('x'));
		expect(Number(word.getAttribute('y'))).toBeGreaterThan(Number(name.getAttribute('y')));
	});

	it('tints a pill in its item colour, pale colours darkened first', async () => {
		frStore.set('p0', { ...phone('p0', 'Alpha'), colors: { AVG: '#F0E442' } });
		await tick();
		await nextFrame();
		const [pale, green] = chips();
		expect(green.fill).toBe(
			'color-mix(in srgb, #00ff00 var(--color-graph-pill-tint, 10%), var(--color-base-100))'
		);
		expect(green.stroke).toContain('#00ff00 var(--color-graph-pill-border, 62%)');
		expect(pale.fill).not.toContain('#F0E442');
		// The sample keeps the curve's own colour.
		expect(document.querySelector('.fr-graph-label-sample')!.getAttribute('stroke')).toBe(
			'#F0E442'
		);
	});

	it('keys each channel of a headphone with its own sample and word', async () => {
		frStore.set('p0', {
			...phone('p0', 'Alpha'),
			dispChannel: ['R', 'L'],
			colors: { L: '#aa0000', R: '#0000aa', AVG: '#00aa00' },
			channels: {
				L: phone('x', 'x').channels.AVG!,
				R: phone('x', 'x').channels.AVG!
			}
		});
		await tick();
		await nextFrame();
		expect(pillTexts()[0]).toEqual(['Alpha', 'Left', 'Right']);
		const samples = [...document.querySelector('.fr-graph-label-pill')!.querySelectorAll('line')];
		expect(samples.map((s) => s.getAttribute('stroke'))).toEqual(['#aa0000', '#0000aa']);
	});

	describe('a sample set that draws runs', () => {
		const channel = phone('x', 'x').channels.AVG!;
		const COLORS = { L: '#aa0000', R: '#0000aa', AVG: '#00aa00' };
		/** Three runs, each measured left, right and averaged, with these picked. */
		async function pick(dispSamples: SampleDisplayKey[], extra: Partial<FRDataObject> = {}) {
			frStore.set('p0', {
				...phone('p0', 'Alpha'),
				colors: COLORS,
				channels: { L: channel, R: channel, AVG: channel },
				samples: ['Center', 'Front', 'Back'].map((label) => ({
					label,
					L: channel,
					R: channel,
					AVG: channel
				})),
				showAvg: false,
				dispSamples,
				...extra
			});
			await tick();
			await nextFrame();
			return document.querySelector('.fr-graph-label-pill')!;
		}
		const heads = (pill: Element) => [
			...pill.querySelectorAll<SVGTextElement>('.fr-graph-label-head')
		];
		/** The groups as they read: each one's name, then its words. */
		const groups = (pill: Element) => {
			const read: string[][] = [];
			for (const text of pill.querySelectorAll('text')) {
				if (text.classList.contains('fr-graph-label-head')) read.push([text.textContent]);
				else if (text.classList.contains('fr-graph-label-word'))
					read.at(-1)?.push(text.textContent);
			}
			return read;
		};

		it('groups its curves by run on two channels or more, every curve with its sample', async () => {
			const pill = await pick(['sample0_L', 'sample0_R', 'sample1_L', 'sample1_AVG']);
			expect(pillTexts()[0]).toEqual([
				'Alpha',
				...['Center', 'Left', 'Right'],
				...['Front', 'Left', 'AVG']
			]);
			// One sample per curve, in its own colour: a run takes its channel's.
			const samples = [...pill.querySelectorAll('.fr-graph-label-sample')];
			expect(samples.map((s) => s.getAttribute('stroke'))).toEqual([
				runShade(COLORS.L, 0, 3),
				runShade(COLORS.R, 0, 3),
				runShade(COLORS.L, 1, 3),
				runShade(COLORS.AVG, 1, 3)
			]);
			// The name and a line per run.
			expect(chips()[0].height).toBeCloseTo(2 * 2.75 + 14.52 + 2 * 13.2, 1);

			const name = pill.querySelector('.fr-graph-label-name')!;
			for (const head of heads(pill)) {
				expect(head.getAttribute('x')).toBe(name.getAttribute('x'));
				expect(head.getAttribute('fill')).toBe('var(--color-graph-label)');
				expect(head.getAttribute('font-weight')).toBe('600');
				expect(Number(head.getAttribute('font-size'))).toBeCloseTo(10);
			}
			// The keys start in one column, 0.7em after the wider name.
			const widest = Math.max(...heads(pill).map((head) => head.getComputedTextLength()));
			for (const head of heads(pill)) {
				const word = head.nextElementSibling!;
				expect(word.getAttribute('class')).toBe('fr-graph-label-word');
				expect(Number(word.getAttribute('x'))).toBeCloseTo(7.7 + widest + 7.7, 1);
				expect(word.getAttribute('y')).toBe(head.getAttribute('y'));
			}
		});

		it('gives one run drawn for two channels one group, and runs on a channel each a group each', async () => {
			expect(groups(await pick(['sample0_L', 'sample0_R']))).toEqual([['Center', 'Left', 'Right']]);
			expect(groups(await pick(['sample1_R', 'sample0_L']))).toEqual([
				['Center', 'Left'],
				['Front', 'Right']
			]);
		});

		it("starts with the set's own average and says every channel, also when it alone is drawn for another", async () => {
			const pill = await pick(['sample0_L', 'sample1_L'], { showAvg: true, dispChannel: ['AVG'] });
			expect(groups(pill)).toEqual([
				['Set average', 'AVG'],
				['Center', 'Left'],
				['Front', 'Left']
			]);
			expect(pill.querySelector('.fr-graph-label-caption')).toBeNull();
		});

		it('puts more than three groups side by side, two to a line', async () => {
			const pill = await pick(['sample0_L', 'sample0_R', 'sample1_L', 'sample1_R', 'sample2_L'], {
				showAvg: true,
				dispChannel: ['L', 'R']
			});
			expect(groups(pill)).toEqual([
				['Set average', 'Left', 'Right'],
				['Center', 'Left', 'Right'],
				['Front', 'Left', 'Right'],
				['Back', 'Left']
			]);
			const [average, center, front, back] = heads(pill).map((head) => ({
				x: Number(head.getAttribute('x')),
				y: Number(head.getAttribute('y'))
			}));
			expect([center.y, back.y]).toEqual([average.y, front.y]);
			expect(front.y).toBeGreaterThan(average.y);
			expect([front.x, back.x]).toEqual([average.x, center.x]);
			expect(center.x).toBeGreaterThan(average.x);
			// The name and two lines of groups, not four.
			expect(chips()[0].height).toBeCloseTo(2 * 2.75 + 14.52 + 2 * 13.2, 1);
		});

		it('keeps one key line, the channel after the name, while every curve is drawn for one', async () => {
			const pill = await pick(['sample0_R', 'sample1_R'], { showAvg: true, dispChannel: ['R'] });
			expect(pillTexts()[0]).toEqual(['Alpha', 'Right', 'Set average', 'Center', 'Front']);
			expect(heads(pill)).toHaveLength(0);
			expect(pill.querySelector('.fr-graph-label-caption')!.textContent).toBe('Right');
		});

		it('counts a line of groups as a line against MAX_ROWS', async () => {
			// 3 lines here and 2 for each of the next three: 9 of 10, and a fourth would leave `+N more` no line.
			await pick(['sample0_L', 'sample0_R', 'sample1_L', 'sample1_AVG']);
			await settle();
			expect(pillTexts().map((texts) => texts[0])).toEqual([
				'Alpha',
				'Bravo Two',
				'Charlie Three Long',
				'Delta',
				'+1 more'
			]);
		});
	});

	it('leaves a target neutral, its dashed sample after its name', async () => {
		frStore.set('t', { ...phone('t', 'Flat Target'), type: 'target', dash: '6 3' });
		await tick();
		await nextFrame();
		// Targets come first.
		expect(pillTexts()[0]).toEqual(['Flat Target']);
		expect(chips()[0].fill).toBe('var(--color-base-100)');
		expect(chips()[0].height).toBeCloseTo(20.02, 1);
		const pill = document.querySelector('.fr-graph-label-pill')!;
		const sample = pill.querySelector('line')!;
		expect(sample.getAttribute('stroke-dasharray')).toBe('6 3');
		const name = pill.querySelector('text')!;
		expect(Number(sample.getAttribute('x1'))).toBeGreaterThan(
			Number(name.getAttribute('x')) + name.getComputedTextLength()
		);
	});

	it("draws a variant after the device's name in the same text, at regular weight", async () => {
		frStore.clear();
		frStore.set('p0', { ...phone('p0', 'Alpha'), dispSuffix: 'Foam Tip' });
		await tick();
		await settle();

		const [name] = names();
		// Exactly these characters: a space the template let in would widen the gap.
		expect(name.textContent).toBe(`Alpha${VARIANT_GAP}Foam Tip`);
		expect(name.getAttribute('font-weight')).toBe('650');
		const variant = name.querySelector('.fr-graph-label-variant')!;
		expect(variant.textContent).toBe(`${VARIANT_GAP}Foam Tip`);
		expect(variant.getAttribute('font-weight')).toBe('400');
		expect(variant.getAttribute('fill')).toBeNull();
		// The pill is sized for the name and the variant together.
		expect(chips().map((c) => c.width)).toEqual(pillWidths());
		expect(chips()[0].width).toBeCloseTo(name.getComputedTextLength() + 1.4 * textSize(), 0);
	});

	it('cuts a variant too long for the pill and keeps the name whole', async () => {
		frStore.clear();
		const dispSuffix = 'An Extraordinarily Long Variant Suffix '.repeat(6).trim();
		frStore.set('p0', { ...phone('p0', 'Alpha'), dispSuffix });
		await tick();
		await settle();

		const [name] = names();
		expect(name.textContent).toMatch(new RegExp(`^Alpha${VARIANT_GAP}An Extraordinarily.*…$`));
		const { xStart, xEnd } = graphEngine.graphGeometry;
		expect(chips()[0].width).toBeLessThanOrEqual(0.6 * (xEnd - xStart) + 0.5);
		expect(name.getComputedTextLength()).toBeLessThanOrEqual(
			chips()[0].width - 1.4 * textSize() + 0.5
		);
	});

	it('re-measures a name that changes under the same item', async () => {
		await nextFrame();
		const before = chips()[0].width;

		frStore.set('p0', phone('p0', 'Alpha With A Much Longer Name'));
		await tick();
		await nextFrame();

		expect(chips()[0].width).toBeGreaterThan(before);
		expect(chips().map((c) => c.width)).toEqual(pillWidths());
	});

	it('drops a removed item and keeps the others sized', async () => {
		await nextFrame();

		frStore.delete('p2');
		await tick();
		await nextFrame();

		expect(chips()).toHaveLength(NAMES.length - 1);
		expect(chips().map((c) => c.width)).toEqual(pillWidths());
	});

	it('re-measures every text in one batch when a web font finishes loading, pills kept', async () => {
		await settle();
		const shown = chips().length;
		const reads = spyOnProbeReads();

		document.fonts.dispatchEvent(new Event('loadingdone'));
		await tick();
		expect(chips()).toHaveLength(shown);
		await nextFrame();

		// Five names, `AVG` and the four ellipses.
		expect(reads).toHaveLength(NAMES.length + 5);
		expect(chips()).toHaveLength(shown);
	});

	it('counts every line against MAX_ROWS (10 by default) and ends on a neutral +N more pill', async () => {
		['F', 'G', 'H', 'I', 'J'].forEach((name) => frStore.set(name, phone(name, name)));
		await tick();
		await settle();

		// Four pills of two lines, and a line for the last: 9 of 10; a fifth pill would make 11.
		expect(pillTexts()).toEqual([
			['Alpha', 'AVG'],
			['Bravo Two', 'AVG'],
			['Charlie Three Long', 'AVG'],
			['Delta', 'AVG'],
			['+6 more']
		]);
		const more = names().at(-1)!;
		expect(more.getAttribute('fill')).toBe('var(--color-graph-label-muted)');
		expect(more.getAttribute('font-weight')).toBe('400');
		expect(chips().at(-1)!.fill).toBe('var(--color-base-100)');
	});

	it('keeps its text size on a phone-sized graph, as a desktop screenshot has it', async () => {
		await sizeGraph(390);
		await settle();

		expect(textSize()).toBe(11);
		expect(pillTexts()).toEqual(NAMES.map((name) => [name, 'AVG']));
	});

	describe('with `POSITION.UP` starting it high in the plot', () => {
		// Before the outer `beforeEach` renders: the legend reads its config once.
		beforeAll(() => {
			window.GRAPHTOOL_CONFIG = { VISUALIZATION: { LABEL: { POSITION: { UP: '300' } } } } as never;
		});
		afterAll(() => {
			delete window.GRAPHTOOL_CONFIG;
		});

		it('folds to the room left above it, no pill over the plot top', async () => {
			await settle();

			// 120 units from the corner to the plot top: not the five pills that fit the plot.
			const drawn = chips();
			expect(drawn.length).toBeLessThan(NAMES.length);
			expect(pillTexts().at(-1)![0]).toMatch(/^\+\d more$/);
			for (const chip of drawn) {
				expect(chip.y).toBeGreaterThanOrEqual(graphEngine.graphGeometry.yTop);
			}
		});
	});

	describe('on a phone-sized graph with `ENLARGE_ON_PHONE`', () => {
		// Before the outer `beforeEach` renders: the legend reads its config once.
		beforeAll(() => {
			window.GRAPHTOOL_CONFIG = { VISUALIZATION: { LABEL: { ENLARGE_ON_PHONE: true } } } as never;
		});
		afterAll(() => {
			delete window.GRAPHTOOL_CONFIG;
		});
		beforeEach(async () => {
			await sizeGraph(390);
		});

		it('keeps the text 9px on screen and the same structure and row limit', async () => {
			frStore.set('F', phone('F', 'F'));
			await tick();
			await settle();

			expect(textSize() * (390 / 800)).toBeCloseTo(9);
			expect(pillTexts()).toEqual([
				['Alpha', 'AVG'],
				['Bravo Two', 'AVG'],
				['Charlie Three Long', 'AVG'],
				['Delta', 'AVG'],
				['+2 more']
			]);
			const sample = document.querySelector('.fr-graph-label-sample')!;
			expect(Number(sample.getAttribute('stroke-width'))).toBeCloseTo(0.2 * textSize());
		});

		it('scales a dash pattern up with the text', async () => {
			frStore.set('t', { ...phone('t', 'Flat Target'), type: 'target', dash: '6 3' });
			await tick();
			await settle();
			const k = textSize() / 11;
			const dash = document
				.querySelector('.fr-graph-label-sample')!
				.getAttribute('stroke-dasharray');
			expect(dash!.split(' ').map(Number)).toEqual([
				expect.closeTo(6 * k, 2),
				expect.closeTo(3 * k, 2)
			]);
		});

		it('cuts a long name with an ellipsis, the pill within 60% of the plot', async () => {
			frStore.set('p0', phone('p0', 'An Extraordinarily Long Headphone Name With A Variant'));
			await tick();
			await settle();

			const { xStart, xEnd } = graphEngine.graphGeometry;
			expect(pillTexts()[0][0]).toMatch(/^An Extra.*…$/);
			expect(chips()[0].width).toBeLessThanOrEqual(0.6 * (xEnd - xStart) + 0.5);
			expect(chips()[0].width).toBeGreaterThan(0.55 * (xEnd - xStart));
		});

		it('moves a caption that does not fit beside the name to a smaller line under it', async () => {
			const channel = phone('x', 'x').channels.AVG!;
			const band = { upper: channel.data, lower: channel.data };
			frStore.set('p0', {
				...phone('p0', 'Demo Sample Sets Pad Positions'),
				samples: [{ label: 'Center', AVG: channel }],
				envelope: { L: band, R: band, AVG: band },
				showFill: true,
				sampleDescription: '(Positional Variance Across Five Reseats)'
			});
			await tick();
			await settle();
			const pill = document.querySelector('.fr-graph-label-pill')!;
			const sub = pill.querySelector('.fr-graph-label-subtext')!;
			expect(sub.textContent).toBe('(Positional Variance Across Five Reseats)');
			expect(Number(sub.getAttribute('font-size'))).toBeCloseTo((10 / 11) * textSize());
			expect(pill.querySelector('.fr-graph-label-caption')).toBeNull();

			// On a wide graph the same caption follows the name on its line.
			await sizeGraph(1200);
			await settle();
			const wide = document.querySelector('.fr-graph-label-pill')!;
			const caption = wide.querySelector('.fr-graph-label-caption')!;
			expect(caption.textContent).toBe('(Positional Variance Across Five Reseats)');
			expect(caption.getAttribute('y')).toBe(wide.querySelector('text')!.getAttribute('y'));
			expect(wide.querySelector('.fr-graph-label-subtext')).toBeNull();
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

		// Polled: a web font landing mid-test has the texts measured once more.
		await expect.poll(pillTexts).toEqual([['Alpha', 'AVG', 'Center']]);
	});

	it('pairs the EQ curve with its source: the channel after the name, With EQ, then Before EQ', async () => {
		frStore.set('p', phone('p', 'Alpha'));
		frStore.set('eq', { ...phone('eq', 'Alpha'), type: 'eq', dispSuffix: '(EQ)' });
		eqStore.isEnabled = true;
		eqStore.sourcePhoneUUID = 'p';
		eqStore.eqCurveUUID = 'eq';
		await tick();

		await expect.poll(pillTexts).toEqual([['Alpha', 'AVG', 'With EQ', 'Before EQ']]);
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
