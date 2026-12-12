import { describe, it, expect } from 'vitest';
import { hsl } from 'd3';
import type { LegendPill, LegendRow, LineSample, RowSample } from './curve-label-rows.js';
import {
	dashScale,
	estimatedLines,
	foldPills,
	pillSampleWidth,
	layoutPill,
	layoutReadout,
	legendCorner,
	legendScale,
	pillColors,
	pillMaxWidth,
	pillProbes,
	probeKey,
	readoutMaxRows,
	readoutNameCap,
	readoutSize,
	scaleDash,
	stackPills,
	tintColor,
	type LegendOffsets,
	type PillLayout,
	type PillOptions,
	type TextProbe
} from './legend-layout.js';
import { cutLine, type TextFit } from './svg-text-fit.js';

/**
 * The legend and readout geometry against the GraphLegend card's preview: a
 * 16:9 graph (plot 15..785 by 15..435), the legend at text size 11. Its numbers
 * are rounded to a tenth, hence `toBeCloseTo(…, 0)` where the preview is the
 * reference.
 */

const PLOT = { xStart: 15, xEnd: 785, yTop: 15, yBottom: 435 };
const CORNERS = {
	BOTTOM_LEFT: { x: 15, y: 435, anchor: 'start', growUp: true },
	BOTTOM_RIGHT: { x: 785, y: 435, anchor: 'end', growUp: true },
	TOP_LEFT: { x: 15, y: 15, anchor: 'start', growUp: false },
	TOP_RIGHT: { x: 785, y: 15, anchor: 'end', growUp: false },
	CENTER: { x: 400, y: 225, anchor: 'middle', growUp: false }
};

const line = (color = '#8c8c8c', dash = '1 0', opacity = 1): LineSample => ({
	kind: 'line',
	color,
	dash,
	width: 2,
	opacity
});

function row(name: string, extra: Partial<LegendRow> = {}): LegendRow {
	return {
		key: name,
		sample: line() as RowSample,
		name,
		suffix: null,
		subtext: null,
		child: false,
		value: null,
		...extra
	};
}

describe('legendScale', () => {
	it('keeps the configured size on a wide graph, or one not measured yet', () => {
		expect(legendScale(11, 1280, 800)).toEqual({ size: 11, narrow: false });
		expect(legendScale(11, 0, 800)).toEqual({ size: 11, narrow: false });
	});

	it('keeps text at least 9px on screen on a phone', () => {
		const { size, narrow } = legendScale(11, 390, 800);
		expect(narrow).toBe(true);
		expect(size * (390 / 800)).toBeCloseTo(9);
	});

	it('keeps a configured size that already renders above 9px', () => {
		expect(legendScale(24, 500, 800)).toEqual({ size: 24, narrow: true });
	});

	it('lists 7 rows at most in the readout on a phone', () => {
		expect(readoutMaxRows(420, 18, true)).toBe(7);
		expect(readoutMaxRows(420, 12, false)).toBe(20);
	});

	it('scales the sample dashes with the text a phone enlarged, never down', () => {
		expect(dashScale(18.46, 11)).toBeCloseTo(1.678, 3);
		expect(dashScale(11, 11)).toBe(1);
		expect(dashScale(11, 14)).toBe(1);
		expect(scaleDash('7 5', dashScale(18.46, 11))).toBe('11.75 8.39');
		expect(scaleDash('12,4 2 4', 2)).toBe('24,8 4 8');
		expect(scaleDash('7 5', 1)).toBe('7 5');
	});
});

describe('readoutSize', () => {
	it('keeps the legend size where the card fits in half the plot', () => {
		expect(readoutSize(12, 770)).toBe(12);
		// A 390px phone: 9px on screen is 18.5 units.
		expect(readoutSize(18.46, 770)).toBe(18.46);
	});

	it('shrinks where it would not, leaving a name 4em whatever the sample width', () => {
		const size = readoutSize(40, 770);
		expect(size).toBeLessThan(40);
		expect(readoutNameCap(770, size, 3.5 * size)).toBeCloseTo(4 * size);
		expect(readoutNameCap(770, size, 2 * size)).toBeCloseTo(5.5 * size);
	});

	it('never lets a name take more than the room there is', () => {
		expect(readoutNameCap(770, 12, 24)).toBe(240);
		expect(readoutNameCap(770, 40, 140)).toBe(0);
	});
});

describe('legendCorner', () => {
	const at = (corner: keyof typeof CORNERS, offsets: LegendOffsets = {}) => {
		const { x, y, align } = legendCorner(CORNERS[corner], offsets);
		return { x, y, align };
	};

	it('sits 45 units in and 28 up or down from the plot corner by default, in every corner', () => {
		expect(at('BOTTOM_LEFT')).toEqual({ x: 60, y: 407, align: 'start' });
		expect(at('BOTTOM_RIGHT')).toEqual({ x: 740, y: 407, align: 'end' });
		expect(at('TOP_LEFT')).toEqual({ x: 60, y: 43, align: 'start' });
		expect(at('TOP_RIGHT')).toEqual({ x: 740, y: 43, align: 'end' });
		expect(at('CENTER')).toEqual({ x: 400, y: 225, align: 'middle' });
	});

	it('applies an offset the operator set as before, 0 included', () => {
		// The old defaults, written out, put the legend where it always was.
		expect(at('BOTTOM_LEFT', { right: 44, up: 43 })).toMatchObject({ x: 59, y: 392 });
		expect(at('BOTTOM_LEFT', { right: 0 })).toMatchObject({ x: 15, y: 407 });
		expect(at('BOTTOM_RIGHT', { left: 10, down: 5 })).toMatchObject({ x: 775, y: 412 });
	});
});

// ── Pills ──────────────────────────────────────────────────────────────────

/** Text widths at size 11, as the preview measured them. */
const WIDTHS: Record<string, number> = {
	'Sennheiser HD 600': 105.5,
	'Demo Sample Sets Pad Positions': 176,
	'Positional Variance': 98,
	'KEMAR DF (KB006x) Target': 150,
	'Tilt −0.8 dB/oct · Bass +6.0 dB': 158,
	Left: 20,
	Right: 26,
	'+3 more': 43.7
};

/** Every text fits: its width scaled to the probe's size. */
const fits = (probe: TextProbe): TextFit => ({
	kept: null,
	width: (WIDTHS[probe.text] ?? 50) * (probe.size / 11)
});

const options = (extra: Partial<PillOptions> = {}): PillOptions => ({
	size: 11,
	maxWidth: pillMaxWidth(770),
	weight: '650',
	dashScale: 1,
	sampleWidth: 17.6,
	...extra
});

function pill(name: string, extra: Partial<LegendPill> = {}): LegendPill {
	return {
		key: name,
		tint: '#c9731c',
		lead: null,
		name,
		muted: false,
		caption: null,
		keys: [],
		...extra
	};
}

const channels = (left = '#c9731c', right = '#e8ab63') => [
	{ key: 'L', sample: line(left), word: 'Left' },
	{ key: 'R', sample: line(right), word: 'Right' }
];

const laid = (p: LegendPill, opts = options(), fit = fits) =>
	layoutPill(p, opts, fit) as PillLayout;
const texts = (layout: PillLayout) => layout.texts.map((t) => [t.role, t.text]);

describe('layoutPill', () => {
	it('is at most 60% of the plot wide', () => {
		expect(pillMaxWidth(770)).toBe(462);
	});

	it('draws a headphone as the card does: the name, then a key line of sample and word pairs', () => {
		const layout = laid(pill('Sennheiser HD 600', { keys: channels() }));
		// A 1.32em name line, a key line as tall for its 10-unit text, 0.38em of padding each way.
		expect(layout.height).toBeCloseTo(36.08, 1);
		expect(layout.lines).toBe(2);
		const [name, left, right] = layout.texts;
		expect(name).toMatchObject({ role: 'name', weight: '650', muted: false, size: 11 });
		expect(name.x).toBeCloseTo(7.92);
		expect(name.y).toBeCloseTo(14.9, 1);
		expect(left).toMatchObject({ role: 'word', text: 'Left', weight: '400', muted: true });
		expect(left.size).toBeCloseTo(10);
		expect(left.y).toBeCloseTo(28.45, 1);
		// 0.9em between a word and the next sample.
		expect(right.x - (left.x + (20 * 10) / 11)).toBeCloseTo(9.9 + 17.6 + 3.96);
		const [first, second] = layout.samples;
		expect(first).toMatchObject({ kind: 'line', color: '#c9731c', width: 2.2, dash: '1 0' });
		expect(first).toMatchObject({ x1: 7.92, x2: 7.92 + 17.6 });
		expect((first as { y: number }).y).toBeCloseTo(25.05, 1);
		expect(second).toMatchObject({ color: '#e8ab63' });
		// As wide as its widest line, here the name, plus the padding: the preview's 121.3.
		expect(layout.width).toBeCloseTo(105.5 + 2 * 7.92);
	});

	it('keeps the caption on the name line when it fits there', () => {
		const layout = laid(
			pill('Demo Sample Sets Pad Positions', { caption: 'Positional Variance', keys: channels() })
		);
		expect(layout.lines).toBe(2);
		const caption = layout.texts[1];
		expect(caption).toMatchObject({ role: 'caption', weight: '400', muted: true, size: 11 });
		expect(caption.y).toBe(layout.texts[0].y);
		expect(caption.x).toBeCloseTo(7.92 + 176 + 6.05);
		expect(layout.width).toBeCloseTo(caption.x + 98 + 7.92);
	});

	it('moves a caption that does not fit to a smaller line under the name', () => {
		// The preview's phone: a 390px graph, text at 18.46 units.
		const opts = options({ size: 18.46 });
		const layout = laid(
			pill('Demo Sample Sets Pad Positions', { caption: 'Positional Variance', keys: channels() }),
			opts
		);
		expect(layout.lines).toBe(3);
		expect(texts(layout).slice(0, 2)).toEqual([
			['name', 'Demo Sample Sets Pad Positions'],
			['subtext', 'Positional Variance']
		]);
		const [name, sub, word] = layout.texts;
		expect(sub.size).toBeCloseTo((10 / 11) * 18.46);
		expect(word.size).toBe(sub.size);
		expect(sub.x).toBe(name.x);
		expect(sub.y).toBeGreaterThan(name.y);
		expect(word.y).toBeGreaterThan(sub.y);
		expect(layout.height).toBeCloseTo(82.7, 0);
	});

	it('moves the caption under a name that was cut, and cuts the caption there too', () => {
		const cut = (probe: TextProbe): TextFit =>
			probe.cap !== null && probe.text.length > 12
				? { kept: 12, width: probe.cap }
				: { kept: null, width: 30 };
		const layout = laid(
			pill('A very long device name', { caption: 'A very long caption' }),
			options(),
			cut
		);
		expect(texts(layout)).toEqual([
			['name', 'A very long…'],
			['subtext', 'A very long…']
		]);
		expect(layout.width).toBeCloseTo(462);
	});

	it('wraps a sample and its word together when the key line would pass the pill width', () => {
		const keys = ['Center', 'Front', 'Back', 'Up'].map((word) => ({
			key: word,
			sample: line(),
			word
		}));
		// Each pair is 17.6 + 3.96 + 45.5 wide; two and their gap fit in 180, three do not.
		const layout = laid(pill('Set', { keys }), options({ maxWidth: 180 + 2 * 7.92 }));
		expect(layout.lines).toBe(3);
		const words = layout.texts.filter((t) => t.role === 'word');
		expect(words.map((t) => t.y)).toEqual([words[0].y, words[0].y, words[2].y, words[2].y]);
		expect(words[2].y - words[0].y).toBeCloseTo(1.32 * 10);
		expect(words[2].x).toBe(words[0].x);
		// The samples wrap with their words.
		expect(layout.samples.map((s) => (s as { x1: number }).x1)).toEqual([
			7.92,
			layout.samples[1].kind === 'line' ? layout.samples[1].x1 : NaN,
			7.92,
			layout.samples[1].kind === 'line' ? layout.samples[1].x1 : NaN
		]);
		expect(layout.height).toBeCloseTo(2 * 4.18 + 14.52 + 2 * 13.2);
	});

	it('draws a target with no adjustment on one line: its dashed sample, then its name', () => {
		const target = pill('KEMAR DF (KB006x) Target', { tint: null, lead: line('#7d828c', '7 5') });
		const layout = laid(target);
		expect(layout.lines).toBe(1);
		expect(layout.height).toBeCloseTo(22.9, 1);
		expect(layout.samples[0]).toMatchObject({ x1: 7.92, dash: '7 5', color: '#7d828c' });
		expect(layout.texts[0].x).toBeCloseTo(7.92 + 17.6 + 3.96);
		// The name is cut where the sample leaves it room.
		expect(pillProbes(target, options()).name.cap).toBeCloseTo(462 - 2 * 7.92 - 17.6 - 3.96);
	});

	it("puts an adjusted target's sample and summary on the key line, the summary cut", () => {
		const summary = 'Tilt −0.8 dB/oct · Bass +6.0 dB';
		const target = pill('KEMAR DF (KB006x) Target', {
			tint: null,
			keys: [{ key: 'adjustment', sample: line('#7d828c', '7 5'), word: summary }]
		});
		expect(texts(laid(target))).toEqual([
			['name', 'KEMAR DF (KB006x) Target'],
			['word', summary]
		]);
		const cut = (probe: TextProbe): TextFit =>
			probe.text === summary ? { kept: 14, width: 80 } : fits(probe);
		expect(texts(laid(target, options(), cut))[1]).toEqual(['word', 'Tilt −0.8 dB/o…']);
	});

	it('draws the samples of a phone thicker and their dashes longer, with its text', () => {
		const target = pill('Target', { lead: line('#7d828c', '7 5', 0.35) });
		const [sample] = laid(
			target,
			options({ size: 18.46, dashScale: dashScale(18.46, 11) })
		).samples;
		expect(sample).toMatchObject({ dash: '11.75 8.39', opacity: 0.35 });
		expect((sample as { width: number }).width).toBeCloseTo(3.69, 2);
	});

	it('draws +N more as one muted line in regular weight', () => {
		const layout = laid(pill('+3 more', { tint: null, muted: true }));
		expect(layout.texts).toEqual([
			expect.objectContaining({ role: 'name', text: '+3 more', weight: '400', muted: true })
		]);
		expect(layout.width).toBeCloseTo(59.5, 0);
	});

	it('is not laid out until every text is measured, and counts as its name and key line', () => {
		const p = pill('Sennheiser HD 600', { keys: channels() });
		expect(
			layoutPill(p, options(), (probe) => (probe.text === 'Right' ? undefined : fits(probe)))
		).toBeNull();
		expect(estimatedLines(p)).toBe(2);
		expect(estimatedLines(pill('Target'))).toBe(1);
	});

	it('keeps a measurement under everything its width depends on', () => {
		const probe: TextProbe = { text: 'Left', size: 11, weight: '400', cap: 100 };
		const keys = [
			probe,
			{ ...probe, size: 12 },
			{ ...probe, weight: '650' },
			{ ...probe, cap: null }
		];
		expect(new Set(keys.map(probeKey)).size).toBe(4);
	});
});

describe('pillColors', () => {
	it("tints a pill in its colour over the background, by the theme's amounts", () => {
		expect(pillColors('#2f6fb3')).toEqual({
			fill: 'color-mix(in srgb, #2f6fb3 var(--color-graph-pill-tint, 10%), var(--color-base-100))',
			stroke:
				'color-mix(in srgb, #2f6fb3 var(--color-graph-pill-border, 62%), var(--color-base-100))'
		});
	});

	it('darkens a pale colour to lightness 0.58 first, so its tint still shows', () => {
		const darkened = tintColor('#F0E442');
		expect(hsl(darkened).l).toBeCloseTo(0.58, 2);
		expect(hsl(darkened).h).toBeCloseTo(hsl('#F0E442').h, 0);
		expect(pillColors('#F0E442').fill).toContain(darkened);
		expect(pillColors('#F0E442').fill).not.toContain('#F0E442');
	});

	it('keeps a colour that is dark enough, and one it cannot read', () => {
		expect(tintColor('#2f6fb3')).toBe('#2f6fb3');
		expect(tintColor('var(--color-base-content)')).toBe('var(--color-base-content)');
	});

	it('leaves a target and +N more neutral: the background, a grey border', () => {
		expect(pillColors(null)).toEqual({
			fill: 'var(--color-base-100)',
			stroke: 'color-mix(in srgb, #7d828c 45%, var(--color-base-100))'
		});
	});
});

describe('foldPills', () => {
	it('keeps every pill while the lines fit', () => {
		expect(foldPills([2, 1, 2, 3], 8)).toEqual({ kept: 4, more: 0 });
	});

	it('counts every line, and leaves whole pills out from the end with a line for +N more', () => {
		// The card's "past 8 rows" figure: 2 + 1 + 1 + 2, then +3 more.
		expect(foldPills([2, 1, 1, 2, 2, 2, 3], 8)).toEqual({ kept: 4, more: 3 });
		// A pill that would fit alone still goes when +N more needs its line.
		expect(foldPills([2, 2, 2, 2, 1], 8)).toEqual({ kept: 3, more: 2 });
	});

	it('keeps the first pill even when it alone is over the limit', () => {
		expect(foldPills([4, 1], 3)).toEqual({ kept: 1, more: 1 });
		expect(foldPills([4], 3)).toEqual({ kept: 1, more: 0 });
	});

	it('leaves out the pills that would not fit the plot height, on a phone', () => {
		// A 360px CrinGraph plot: 20-unit text, a one-line pill 41.6 high and 8.4 apart.
		const lines = Array.from({ length: 8 }, () => 1);
		const room = { height: 298, size: 20 };
		// Six pills are 291.6 high: five, and `+3 more`.
		expect(foldPills(lines, 8, room)).toEqual({ kept: 5, more: 3 });
		expect(foldPills(lines.slice(0, 6), 8, room)).toEqual({ kept: 6, more: 0 });
		// At the default size all eight fit.
		expect(foldPills(lines, 8, { height: 298, size: 11 })).toEqual({ kept: 8, more: 0 });
		expect(foldPills([9, 1], 8, { height: 100, size: 20 })).toEqual({ kept: 1, more: 1 });
	});
});

describe('pillSampleWidth', () => {
	it('is 1.6em while every curve is solid', () => {
		expect(pillSampleWidth(['1 0', '1 0'], 11, 1)).toBeCloseTo(17.6);
		expect(pillSampleWidth([], 11, 1)).toBeCloseTo(17.6);
	});

	it('grows to the longest dash period as drawn, up to 3.5em', () => {
		expect(pillSampleWidth(['4 4', '20 10'], 11, 1)).toBe(30);
		expect(pillSampleWidth(['6 3'], 11, 2)).toBe(18);
		expect(pillSampleWidth(['12 6'], 11, 2)).toBe(36);
		expect(pillSampleWidth(['40 20'], 11, 1)).toBe(38.5);
	});
});

describe('stackPills', () => {
	const box = (key: string, width: number, height: number): PillLayout => ({
		key,
		tint: null,
		width,
		height,
		lines: 1,
		texts: [],
		samples: []
	});
	const three = [box('a', 196.3, 36.08), box('b', 296.9, 36.08), box('c', 121.3, 36.08)];
	const at = (corner: keyof typeof CORNERS) =>
		stackPills(three, legendCorner(CORNERS[corner], {}), 11).map(({ x, y }) => ({ x, y }));

	it('stacks a bottom-left legend up from the corner, 0.42em apart, as the card draws it', () => {
		const placed = at('BOTTOM_LEFT');
		expect(placed.map((p) => p.x)).toEqual([60, 60, 60]);
		expect(placed[0].y).toBeCloseTo(289.5, 1);
		expect(placed[1].y).toBeCloseTo(330.2, 1);
		expect(placed[2].y + 36.08).toBeCloseTo(407);
	});

	it('lines the right edges up in a right-hand corner', () => {
		const placed = at('BOTTOM_RIGHT');
		expect(placed.map((p, i) => p.x + three[i].width)).toEqual([740, 740, 740]);
	});

	it('hangs a top legend from its first pill, growing down', () => {
		const placed = at('TOP_RIGHT');
		expect(placed[0].y).toBe(43);
		expect(placed[1].y).toBeCloseTo(43 + 36.08 + 4.62);
	});

	it('centres a middle legend as a left-aligned block', () => {
		const placed = at('CENTER');
		expect(placed.map((p) => p.x)).toEqual([400 - 296.9 / 2, 400 - 296.9 / 2, 400 - 296.9 / 2]);
	});
});

describe('layoutReadout', () => {
	// The card's readout: two targets, then two phones of two channels each.
	const rows = [
		row('KEMAR', { sample: line('#8c8c8c', '4 4') }),
		row('Harman', { sample: line('#8c8c8c', '24 6 3 6') }),
		row('HD 600', { sample: null }),
		row('L', { child: true }),
		row('R', { child: true }),
		row('Aria Snow', { sample: null }),
		row('L', { child: true }),
		row('R', { child: true })
	];
	const layout = (pointerX: number) =>
		layoutReadout({
			rows,
			size: 12,
			sampleWidth: 39,
			pointerX,
			plot: PLOT,
			frequencyWidth: 50,
			nameWidths: [227.4, 150, 40, 8, 8, 60, 8, 8],
			valueWidths: [44, 44, 0, 44, 44, 0, 44, 44]
		});

	it('draws the card as the design does: frequency, then a row every 18 units', () => {
		const { card, frequency, rows: placed } = layout(480.3);
		expect(card).toEqual({
			x: expect.closeTo(125.9),
			y: 25,
			width: expect.closeTo(342.4),
			height: 174
		});
		expect(frequency).toEqual({ x: 7, baseline: 18 });
		// Relative to the card: add (125.9, 25) for the preview's numbers.
		expect(placed.map((p) => p.baseline + card.y)).toEqual([61, 79, 97, 115, 133, 151, 169, 187]);
		expect(placed[0].nameX + card.x).toBeCloseTo(177.9);
		expect(placed[0].valueX + card.x).toBeCloseTo(461.3);
		expect(placed[0].shapes).toEqual([
			expect.objectContaining({ x1: 7, x2: 46, y: expect.closeTo(56.9 - 25, 1) })
		]);
		// A header without a sample keeps its name in the column.
		expect(placed[2].nameX).toBe(placed[0].nameX);
		expect(placed[3].nameX + card.x).toBeCloseTo(188.9, 0);
	});

	it('sits right of the pointer when there is room, flips left when not', () => {
		expect(layout(100).card.x).toBe(112);
		const flipped = layout(700).card;
		expect(flipped.x + flipped.width).toBeCloseTo(688);
	});

	it('stays inside the plot', () => {
		const wide = layoutReadout({
			rows: [row('A')],
			size: 12,
			sampleWidth: 24,
			pointerX: 300,
			plot: PLOT,
			frequencyWidth: 40,
			nameWidths: [600],
			valueWidths: [44]
		});
		expect(wide.card.x).toBe(PLOT.xStart);
	});
});

describe('cutLine', () => {
	it('leaves a line that fits as it is', () => {
		expect(cutLine('HD 600', 'L · R', null)).toEqual({ name: 'HD 600', suffix: 'L · R' });
	});

	it('cuts inside the suffix first, keeping the name whole', () => {
		// "HD 600", two spaces, then "L · R": 11 characters keep "L ·".
		expect(cutLine('HD 600', 'L · R', 11)).toEqual({ name: 'HD 600', suffix: 'L…' });
	});

	it('drops the suffix when the cut falls in the name', () => {
		expect(cutLine('Sennheiser HD 600', 'L · R', 11)).toEqual({
			name: 'Sennheiser…',
			suffix: null
		});
	});

	it('never cuts between the two halves of a surrogate pair', () => {
		expect(cutLine('AB😀CD', null, 3)).toEqual({ name: 'AB…', suffix: null });
		expect(cutLine('AB😀CD', null, 4)).toEqual({ name: 'AB😀…', suffix: null });
	});

	it('ends the name on the ellipsis when only the gap would survive', () => {
		expect(cutLine('HD 600', 'L · R', 7)).toEqual({ name: 'HD 600…', suffix: null });
	});
});
