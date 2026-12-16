import { describe, it, expect } from 'vitest';
import { hsl } from 'd3';
import type {
	LegendGroup,
	LegendPill,
	LegendRow,
	LineSample,
	RowSample
} from './curve-label-rows.js';
import {
	dashScale,
	estimatedLines,
	foldPills,
	groupColumns,
	HEAD_WEIGHT,
	pillSampleWidth,
	layoutPill,
	layoutReadout,
	legendCorner,
	legendRoom,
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
import { cutLine, VARIANT_GAP, type TextFit } from './svg-text-fit.js';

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
		variant: null,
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

	it('sits 45 units in and 21 up or down from the plot corner by default, in every corner', () => {
		expect(at('BOTTOM_LEFT')).toEqual({ x: 60, y: 414, align: 'start' });
		expect(at('BOTTOM_RIGHT')).toEqual({ x: 740, y: 414, align: 'end' });
		expect(at('TOP_LEFT')).toEqual({ x: 60, y: 36, align: 'start' });
		expect(at('TOP_RIGHT')).toEqual({ x: 740, y: 36, align: 'end' });
		expect(at('CENTER')).toEqual({ x: 400, y: 225, align: 'middle' });
	});

	it('applies an offset the operator set as before, 0 included', () => {
		// The old defaults, written out, put the legend where it always was.
		expect(at('BOTTOM_LEFT', { right: 44, up: 43 })).toMatchObject({ x: 59, y: 392 });
		expect(at('BOTTOM_LEFT', { right: 0 })).toMatchObject({ x: 15, y: 414 });
		expect(at('BOTTOM_RIGHT', { left: 10, down: 5 })).toMatchObject({ x: 775, y: 419 });
	});
});

describe('legendRoom', () => {
	const PLOT = { yTop: 15, yBottom: 435 };
	const room = (corner: keyof typeof CORNERS, offsets: LegendOffsets = {}) =>
		legendRoom(legendCorner(CORNERS[corner], offsets), PLOT);

	it('is the plot height less the inset, from a corner at its default', () => {
		expect(room('BOTTOM_LEFT')).toBe(399);
		expect(room('TOP_RIGHT')).toBe(399);
	});

	it('ends at the plot edge the legend grows toward, wherever POSITION starts it', () => {
		expect(room('BOTTOM_LEFT', { up: 150 })).toBe(270);
		expect(room('TOP_LEFT', { down: 100 })).toBe(320);
		// Mid-plot, growing down.
		expect(room('CENTER')).toBe(210);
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
	AVG: 22,
	'Set average': 60,
	'+3 more': 43.7
};

/** A probe's text as it reads, a tail and its gap included. */
const read = (probe: TextProbe) =>
	(probe.text + (probe.tail?.text ?? '')).replaceAll(VARIANT_GAP, ' ');

/** Every text fits: its width scaled to the probe's size. */
const fits = (probe: TextProbe): TextFit => ({
	kept: null,
	width: (WIDTHS[read(probe)] ?? 50) * (probe.size / 11)
});

const options = (extra: Partial<PillOptions> = {}): PillOptions => ({
	size: 11,
	maxWidth: pillMaxWidth(770),
	weight: '650',
	dashScale: 1,
	...extra
});

function pill(name: string, extra: Partial<LegendPill> = {}): LegendPill {
	return {
		key: name,
		tint: '#c9731c',
		lead: null,
		name,
		variant: null,
		muted: false,
		caption: null,
		keys: [],
		groups: [],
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

	it('draws a headphone as the card does: the name, then a key line of word and sample pairs', () => {
		const layout = laid(pill('Sennheiser HD 600', { keys: channels() }));
		// A 1.32em name line, a key line as tall for its 10-unit text, 0.25em of padding each way.
		expect(layout.height).toBeCloseTo(33.22, 1);
		expect(layout.lines).toBe(2);
		const [name, left, right] = layout.texts;
		expect(name).toMatchObject({ role: 'name', weight: '650', muted: false, size: 11 });
		expect(name.x).toBeCloseTo(7.7);
		expect(name.y).toBeCloseTo(13.47, 1);
		expect(left).toMatchObject({ role: 'word', text: 'Left', weight: '400', muted: true });
		expect(left.size).toBeCloseTo(10);
		expect(left.y).toBeCloseTo(27.02, 1);
		// Every text starts at the padding; 1.2em between a sample and the next word.
		expect(left.x).toBeCloseTo(7.7);
		const leftEnd = left.x + (20 * 10) / 11 + 3.96 + 17.6;
		expect(right.x - leftEnd).toBeCloseTo(13.2);
		const [first, second] = layout.samples;
		expect(first).toMatchObject({ kind: 'line', color: '#c9731c', width: 2.2, dash: '1 0' });
		// The sample follows its word.
		expect((first as { x1: number }).x1).toBeCloseTo(left.x + (20 * 10) / 11 + 3.96);
		expect((first as { x2: number }).x2).toBeCloseTo(leftEnd);
		expect((first as { y: number }).y).toBeCloseTo(23.62, 1);
		expect(second).toMatchObject({ color: '#e8ab63' });
		// As wide as its widest line, here the name, plus the padding.
		expect(layout.width).toBeCloseTo(105.5 + 2 * 7.7);
	});

	it('keeps the caption on the name line when it fits there', () => {
		const layout = laid(
			pill('Demo Sample Sets Pad Positions', { caption: 'Positional Variance', keys: channels() })
		);
		expect(layout.lines).toBe(2);
		const caption = layout.texts[1];
		expect(caption).toMatchObject({ role: 'caption', weight: '400', muted: true, size: 11 });
		expect(caption.y).toBe(layout.texts[0].y);
		expect(caption.x).toBeCloseTo(7.7 + 176 + 6.05);
		expect(layout.width).toBeCloseTo(caption.x + 98 + 7.7);
	});

	it("draws a name's variant after it in the same text, at regular weight", () => {
		const layout = laid(
			pill('Demo Sample Sets', {
				variant: 'Pad Positions',
				caption: '(Positional Variance)',
				keys: channels()
			})
		);
		const [name, caption] = layout.texts;
		expect(name).toMatchObject({
			role: 'name',
			text: 'Demo Sample Sets',
			weight: '650',
			muted: false,
			tail: { text: `${VARIANT_GAP}Pad Positions`, weight: '400' }
		});
		// The caption follows the variant: the two are measured as the one text they are drawn as.
		expect(caption.role).toBe('caption');
		expect(caption.x).toBeCloseTo(7.7 + 176 + 6.05);
		expect(laid(pill('Sennheiser HD 600')).texts[0].tail).toBeUndefined();
	});

	it('measures a name with its variant, and apart from the same words in one weight', () => {
		const split = pillProbes(pill('Demo Sample Sets', { variant: 'Pad Positions' }), options());
		const whole = pillProbes(pill('Demo Sample Sets Pad Positions'), options());
		expect(split.name).toMatchObject({
			text: 'Demo Sample Sets',
			weight: '650',
			tail: { text: `${VARIANT_GAP}Pad Positions`, weight: '400' }
		});
		expect(split.name.cap).toBe(whole.name.cap);
		expect(probeKey(split.name)).not.toBe(probeKey(whole.name));
		expect(probeKey(split.name)).not.toBe(
			probeKey(pillProbes(pill('Demo Sample Sets', { variant: 'Pad' }), options()).name)
		);
	});

	it('cuts the variant before the name, and drops it when the name itself is cut', () => {
		const cutAt =
			(kept: number) =>
			(probe: TextProbe): TextFit =>
				probe.tail ? { kept, width: probe.cap ?? 0 } : { kept: null, width: 30 };
		const named = pill('Demo Sample Sets', { variant: 'Pad Positions', caption: '(Fit)' });
		// 16 characters of name, the gap, then "Pad Po".
		const inVariant = laid(named, options(), cutAt(23));
		expect(inVariant.texts[0]).toMatchObject({
			text: 'Demo Sample Sets',
			tail: { text: `${VARIANT_GAP}Pad Po…`, weight: '400' }
		});
		// A cut name line leaves the caption no room beside it.
		expect(inVariant.texts[1].role).toBe('subtext');
		const inName = laid(named, options(), cutAt(11));
		expect(inName.texts[0].text).toBe('Demo Sample…');
		expect(inName.texts[0].tail).toBeUndefined();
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
		expect(layout.height).toBeCloseTo(77.9, 0);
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

	it('wraps a word and its sample together when the key line would pass the pill width', () => {
		const keys = ['Center', 'Front', 'Back', 'Up'].map((word) => ({
			key: word,
			sample: line(),
			word
		}));
		// Each pair is 45.5 + 3.96 + 17.6 wide; two and their gap fit in 180, three do not.
		const layout = laid(pill('Set', { keys }), options({ maxWidth: 180 + 2 * 7.7 }));
		expect(layout.lines).toBe(3);
		const words = layout.texts.filter((t) => t.role === 'word');
		expect(words.map((t) => t.y)).toEqual([words[0].y, words[0].y, words[2].y, words[2].y]);
		expect(words[2].y - words[0].y).toBeCloseTo(1.32 * 10);
		expect(words[2].x).toBe(words[0].x);
		// The samples wrap with their words.
		const starts = layout.samples.map((s) => (s as { x1: number }).x1);
		expect(starts).toEqual([starts[0], starts[1], starts[0], starts[1]]);
		expect(starts[0]).toBeGreaterThan(words[0].x);
		expect(starts[1]).toBeGreaterThan(words[1].x);
		expect(layout.height).toBeCloseTo(2 * 2.75 + 14.52 + 2 * 13.2);
	});

	describe('with groups', () => {
		const COLORS = { Left: '#c9731c', Right: '#2f6fb3', AVG: '#3a9a5c' };
		const group = (name: string, ...words: (keyof typeof COLORS)[]): LegendGroup => ({
			key: name,
			name,
			keys: words.map((word) => ({ key: name + word, sample: line(COLORS[word]), word }))
		});
		/** At the groups' 10 units: a run's name, and a key with its gap and sample. */
		const NAME = (50 * 10) / 11;
		const key = (word: keyof typeof COLORS) => (WIDTHS[word] * 10) / 11 + 3.96 + 17.6;
		const heads = (layout: PillLayout) => layout.texts.filter((t) => t.role === 'head');
		const firsts = (layout: PillLayout) =>
			layout.texts.filter((t, i) => layout.texts[i - 1]?.role === 'head');

		// Center drawn left and right, Front left and averaged.
		const two = pill('Sennheiser HD 600', {
			groups: [group('Center', 'Left', 'Right'), group('Front', 'Left', 'AVG')]
		});

		it('gives each group a line: its name, then a word and a sample per channel', () => {
			const layout = laid(two);
			expect(texts(layout)).toEqual([
				['name', 'Sennheiser HD 600'],
				['head', 'Center'],
				['word', 'Left'],
				['word', 'Right'],
				['head', 'Front'],
				['word', 'Left'],
				['word', 'AVG']
			]);
			// The name and a line per group.
			expect(layout.lines).toBe(3);
			expect(layout.height).toBeCloseTo(2 * 2.75 + 14.52 + 2 * 13.2);
			const [center, front] = heads(layout);
			// As small as the keys, but heavier and in the names' colour.
			for (const head of [center, front]) {
				expect(head).toMatchObject({ weight: HEAD_WEIGHT, muted: false });
				expect(head.size).toBeCloseTo(10);
				expect(head.x).toBeCloseTo(7.7);
			}
			expect(center.y).toBeCloseTo(27.02, 1);
			expect(front.y - center.y).toBeCloseTo(13.2);
			// The keys start 0.7em after the widest name, on every line.
			const [left, frontLeft] = firsts(layout);
			const right = layout.texts[3];
			expect(left.x).toBeCloseTo(7.7 + NAME + 7.7);
			expect(frontLeft.x).toBe(left.x);
			expect(left.y).toBe(center.y);
			expect(right.x - left.x).toBeCloseTo(key('Left') + 13.2);
			// Every curve has its sample, after its word.
			expect(layout.samples.map((s) => s.color)).toEqual([
				COLORS.Left,
				COLORS.Right,
				COLORS.Left,
				COLORS.AVG
			]);
			const [first] = layout.samples as { x1: number; y: number }[];
			expect(first.x1).toBeCloseTo(left.x + (20 * 10) / 11 + 3.96);
			expect(first.y).toBeCloseTo(center.y - 3.4);
			// As wide as its widest line: here the first group, wider than the name.
			expect(layout.width).toBeCloseTo(left.x + key('Left') + 13.2 + key('Right') + 7.7);
		});

		// The set's average and three runs.
		const four = pill('Set', {
			groups: [
				group('Set average', 'Left', 'Right'),
				group('Center', 'Left', 'Right'),
				group('Front', 'Left', 'Right'),
				group('Back', 'Left')
			]
		});
		/** The first column: its widest name, then a group's two keys. */
		const COLUMN = (60 * 10) / 11 + 7.7 + key('Left') + 13.2 + key('Right');

		it('puts more than three groups side by side, read across and then down', () => {
			const layout = laid(four);
			// Two lines of two, not four lines.
			expect(layout.lines).toBe(3);
			expect(layout.height).toBeCloseTo(2 * 2.75 + 14.52 + 2 * 13.2);
			const [average, center, front, back] = heads(layout);
			expect([average, center, front, back].map((t) => t.text)).toEqual([
				'Set average',
				'Center',
				'Front',
				'Back'
			]);
			expect([center.y, back.y]).toEqual([average.y, front.y]);
			expect(front.y - average.y).toBeCloseTo(13.2);
			// The second column starts 2em after the first, whose names share a width.
			expect(average.x).toBeCloseTo(7.7);
			expect(front.x).toBe(average.x);
			expect(center.x).toBeCloseTo(7.7 + COLUMN + 22);
			expect(back.x).toBe(center.x);
			const [a, c, f, b] = firsts(layout);
			expect(a.x).toBeCloseTo(7.7 + (60 * 10) / 11 + 7.7);
			expect(f.x).toBe(a.x);
			expect(c.x).toBeCloseTo(center.x + NAME + 7.7);
			expect(b.x).toBe(c.x);
			expect(layout.width).toBeCloseTo(
				center.x + NAME + 7.7 + key('Left') + 13.2 + key('Right') + 7.7
			);
		});

		it('keeps to fewer columns where the pill is not wide enough for them', () => {
			// Room for one column and most of a second.
			const layout = laid(four, options({ maxWidth: 2 * 7.7 + 2 * COLUMN }));
			expect(layout.lines).toBe(5);
			for (const head of heads(layout)) expect(head.x).toBeCloseTo(7.7);
			expect(new Set(firsts(layout).map((t) => t.x)).size).toBe(1);
			expect(layout.width).toBeCloseTo(7.7 + COLUMN + 7.7);
		});

		it('draws a group name no heavier than a lighter TEXT_WEIGHT makes the item names', () => {
			const weights = (weight: string) => [
				...heads(laid(two, options({ weight }))).map((t) => t.weight),
				pillProbes(two, options({ weight })).groups[0].head.weight
			];
			expect(weights('400')).toEqual(['400', '400', '400']);
			expect(weights('900')).toEqual([HEAD_WEIGHT, HEAD_WEIGHT, HEAD_WEIGHT]);
			// Not a number: the default.
			expect(weights('bold')).toEqual([HEAD_WEIGHT, HEAD_WEIGHT, HEAD_WEIGHT]);
		});

		it('wraps the keys of a group too long for one line under its first key', () => {
			const wide = pill('Set', {
				groups: [group('Center', 'Left', 'Right', 'AVG'), group('Front', 'Left')]
			});
			// After the name: room for `Left` and `Right`, not for `AVG` too.
			const room = key('Left') + 13.2 + key('Right') + 20;
			const layout = laid(wide, options({ maxWidth: 2 * 7.7 + NAME + 7.7 + room }));
			expect(layout.lines).toBe(4);
			const [center, front] = heads(layout);
			const words = layout.texts.filter((t) => t.role === 'word');
			expect(words.map((t) => t.text)).toEqual(['Left', 'Right', 'AVG', 'Left']);
			expect(words[2].x).toBe(words[0].x);
			expect(words[2].y - center.y).toBeCloseTo(13.2);
			expect(front.y - center.y).toBeCloseTo(26.4);
			expect(words[3].x).toBe(words[0].x);
		});

		it('cuts a name at 40% of the pill, and a key in the room such a name leaves', () => {
			const inner = 462 - 2 * 7.7;
			const [probes] = pillProbes(two, options()).groups;
			expect(probes.head).toEqual({
				text: 'Center',
				size: expect.closeTo(10),
				weight: HEAD_WEIGHT,
				cap: expect.closeTo(0.4 * inner)
			});
			expect(probes.words[0].cap).toBeCloseTo(inner - 17.6 - 3.96 - 0.4 * inner - 7.7);
			const cut = (probe: TextProbe): TextFit =>
				probe.text === 'Center' ? { kept: 3, width: 20 } : fits(probe);
			expect(heads(laid(two, options(), cut)).map((t) => t.text)).toEqual(['Cen…', 'Front']);
		});

		it('counts its lines before it is measured: up to three groups a line each, more in columns', () => {
			expect([1, 2, 3, 4, 6, 7, 9, 10].map(groupColumns)).toEqual([1, 1, 1, 2, 2, 3, 3, 4]);
			expect(estimatedLines(two)).toBe(3);
			expect(estimatedLines(four)).toBe(3);
			const seven = pill('Set', {
				groups: Array.from({ length: 7 }, (_, i) => group(`Run ${i}`, 'Left'))
			});
			expect(estimatedLines(seven)).toBe(4);
			expect(laid(seven).lines).toBe(4);
		});
	});

	it('draws a target with no adjustment on one line: its name, then its dashed sample', () => {
		const target = pill('KEMAR DF (KB006x) Target', { tint: null, lead: line('#7d828c', '7 5') });
		const layout = laid(target);
		expect(layout.lines).toBe(1);
		expect(layout.height).toBeCloseTo(20.02, 1);
		// Two dashes with the gap between them: 7 + 5 + 7.
		const [sample] = layout.samples as { x1: number; x2: number }[];
		expect(sample).toMatchObject({ dash: '7 5', color: '#7d828c' });
		expect(sample.x2 - sample.x1).toBeCloseTo(19);
		// The name starts at the padding, and the sample closes the line.
		expect(layout.texts[0].x).toBeCloseTo(7.7);
		expect(sample.x1).toBeGreaterThan(layout.texts[0].x);
		expect(layout.width).toBeCloseTo(sample.x2 + 7.7);
		// The name is cut where the sample leaves it room.
		expect(pillProbes(target, options()).name.cap).toBeCloseTo(462 - 2 * 7.7 - 19 - 3.96);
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

	it('puts the sample after a caption that sits beside the name', () => {
		const layout = laid(pill('Target', { lead: line('#7d828c', '7 5'), caption: 'Short' }));
		const [name, caption] = layout.texts;
		expect([name.role, caption.role]).toEqual(['name', 'caption']);
		const [sample] = layout.samples as { x1: number; x2: number }[];
		expect(sample.x1).toBeGreaterThan(caption.x);
		expect(layout.width).toBeCloseTo(sample.x2 + 7.7);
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
		// A 360px CrinGraph plot: 20-unit text, a one-line pill 36.4 high and 6 apart.
		const lines = Array.from({ length: 8 }, () => 1);
		const room = { height: 298, size: 20 };
		// Eight pills are 333.2 high and seven 290.8: six, and `+2 more`.
		expect(foldPills(lines, 8, room)).toEqual({ kept: 6, more: 2 });
		expect(foldPills(lines.slice(0, 6), 8, room)).toEqual({ kept: 6, more: 0 });
		// At the default size all eight fit.
		expect(foldPills(lines, 8, { height: 298, size: 11 })).toEqual({ kept: 8, more: 0 });
		expect(foldPills([9, 1], 8, { height: 100, size: 20 })).toEqual({ kept: 1, more: 1 });
	});
});

describe('pillSampleWidth', () => {
	it('is 1.6em for a solid line and for a band', () => {
		expect(pillSampleWidth(line(), 11, 1)).toBeCloseTo(17.6);
		expect(pillSampleWidth({ kind: 'band', color: '#8c8c8c', opacity: 0.3 }, 11, 1)).toBeCloseTo(
			17.6
		);
	});

	it('ends a dashed line on a whole repeat, whatever else is on the graph', () => {
		// Two long dashes and a dot: one repeat, less the gap it ends on.
		expect(pillSampleWidth(line('#8c8c8c', '8 5 2 5 6 5'), 11, 1)).toBe(26);
		// A short pattern repeats until it is 1.6em.
		expect(pillSampleWidth(line('#8c8c8c', '4 4'), 11, 1)).toBe(20);
		expect(pillSampleWidth(line('#8c8c8c', '6 3'), 11, 2)).toBe(30);
	});

	it('is at most 3.5em: fewer repeats, or a repeat longer than that cut', () => {
		expect(pillSampleWidth(line('#8c8c8c', '12 10'), 11, 1)).toBe(34);
		expect(pillSampleWidth(line('#8c8c8c', '40 20'), 11, 1)).toBe(38.5);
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
	const three = [box('a', 196.3, 33.22), box('b', 296.9, 33.22), box('c', 121.3, 33.22)];
	const at = (corner: keyof typeof CORNERS) =>
		stackPills(three, legendCorner(CORNERS[corner], {}), 11).map(({ x, y }) => ({ x, y }));

	it('stacks a bottom-left legend up from the corner, 0.3em apart', () => {
		const placed = at('BOTTOM_LEFT');
		expect(placed.map((p) => p.x)).toEqual([60, 60, 60]);
		expect(placed[0].y).toBeCloseTo(307.74, 1);
		expect(placed[1].y).toBeCloseTo(344.26, 1);
		expect(placed[2].y + 33.22).toBeCloseTo(414);
	});

	it('lines the right edges up in a right-hand corner', () => {
		const placed = at('BOTTOM_RIGHT');
		expect(placed.map((p, i) => p.x + three[i].width)).toEqual([740, 740, 740]);
	});

	it('hangs a top legend from its first pill, growing down', () => {
		const placed = at('TOP_RIGHT');
		expect(placed[0].y).toBe(36);
		expect(placed[1].y).toBeCloseTo(36 + 33.22 + 3.3);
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
			// `4 4` in the 39-unit column: five dashes, ending on the last one.
			expect.objectContaining({ x1: 7, x2: 43, y: expect.closeTo(56.9 - 25, 1) })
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
	const cut = (name: string, variant: string | null, suffix: string | null, kept: number | null) =>
		cutLine({ name, variant, suffix }, kept);

	it('leaves a line that fits as it is', () => {
		expect(cut('HD 600', 'Stock', 'L · R', null)).toEqual({
			name: 'HD 600',
			variant: 'Stock',
			suffix: 'L · R'
		});
	});

	it('cuts inside the suffix first, keeping the name whole', () => {
		// "HD 600", two spaces, then "L · R": 11 characters keep "L ·".
		expect(cut('HD 600', null, 'L · R', 11)).toEqual({
			name: 'HD 600',
			variant: null,
			suffix: 'L…'
		});
	});

	it('drops the suffix when the cut falls in the name', () => {
		expect(cut('Sennheiser HD 600', null, 'L · R', 11)).toEqual({
			name: 'Sennheiser…',
			variant: null,
			suffix: null
		});
	});

	it('cuts the name and keeps the suffix whole for a fit that kept it', () => {
		expect(cutLine({ name: 'Set average', variant: null, suffix: 'Left' }, 6, true)).toEqual({
			name: 'Set av…',
			variant: null,
			suffix: 'Left'
		});
		// "Phone A", a space, then "Foam Tip": 10 characters keep "Fo" of the variant.
		expect(cutLine({ name: 'Phone A', variant: 'Foam Tip', suffix: 'Left' }, 10, true)).toEqual({
			name: 'Phone A',
			variant: 'Fo…',
			suffix: 'Left'
		});
	});

	it('never cuts between the two halves of a surrogate pair', () => {
		expect(cut('AB😀CD', null, null, 3).name).toBe('AB…');
		expect(cut('AB😀CD', null, null, 4).name).toBe('AB😀…');
	});

	it('ends the name on the ellipsis when only the gap would survive', () => {
		expect(cut('HD 600', null, 'L · R', 7)).toEqual({
			name: 'HD 600…',
			variant: null,
			suffix: null
		});
	});

	describe('with a variant', () => {
		// "HD 600", a space, "Stock": 12 characters, then two spaces and "L · R".
		it('cuts inside the suffix first, keeping the name and the variant whole', () => {
			expect(cut('HD 600', 'Stock', 'L · R', 17)).toEqual({
				name: 'HD 600',
				variant: 'Stock',
				suffix: 'L…'
			});
		});

		it('drops the suffix when the cut falls in the variant', () => {
			expect(cut('HD 600', 'Stock', 'L · R', 9)).toEqual({
				name: 'HD 600',
				variant: 'St…',
				suffix: null
			});
		});

		it('drops both when the cut falls in the name', () => {
			expect(cut('HD 600', 'Stock', 'L · R', 4)).toEqual({
				name: 'HD 6…',
				variant: null,
				suffix: null
			});
		});

		it('ends on the text before a gap that alone would survive', () => {
			expect(cut('HD 600', 'Stock', 'L · R', 7).name).toBe('HD 600…');
			expect(cut('HD 600', 'Stock', 'L · R', 7).variant).toBeNull();
			expect(cut('HD 600', 'Stock', 'L · R', 13)).toEqual({
				name: 'HD 600',
				variant: 'Stock…',
				suffix: null
			});
		});
	});
});
