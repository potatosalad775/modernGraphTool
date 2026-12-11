import { describe, it, expect } from 'vitest';
import type { LegendRow, RowSample } from './curve-label-rows.js';
import {
	layoutLegend,
	layoutReadout,
	legendCorner,
	legendMaxRows,
	legendScale,
	legendTextCap,
	readoutMaxRows,
	readoutNameCap,
	readoutSize,
	type LegendOffsets
} from './legend-layout.js';
import { cutLine } from './svg-text-fit.js';

/**
 * The legend and readout geometry against the GraphLegend card's preview: a
 * 16:9 graph (plot 15..785 by 15..435) at text size 12. Its numbers are rounded
 * to a tenth, hence `toBeCloseTo(…, 0)` where the preview is the reference.
 */

const PLOT = { xStart: 15, xEnd: 785, yTop: 15, yBottom: 435 };
const CORNERS = {
	BOTTOM_LEFT: { x: 15, y: 435, anchor: 'start', growUp: true },
	BOTTOM_RIGHT: { x: 785, y: 435, anchor: 'end', growUp: true },
	TOP_LEFT: { x: 15, y: 15, anchor: 'start', growUp: false },
	TOP_RIGHT: { x: 785, y: 15, anchor: 'end', growUp: false },
	CENTER: { x: 400, y: 225, anchor: 'middle', growUp: false }
};

const line = (color = '#8c8c8c', dash = '1 0'): RowSample => ({
	kind: 'line',
	color,
	dash,
	width: 2,
	opacity: 1
});

function row(name: string, extra: Partial<LegendRow> = {}): LegendRow {
	return {
		key: name,
		sample: line(),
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
		expect(legendScale(12, 1280, 800)).toEqual({ size: 12, narrow: false });
		expect(legendScale(12, 0, 800)).toEqual({ size: 12, narrow: false });
	});

	it('keeps text at least 9px on screen on a phone', () => {
		const { size, narrow } = legendScale(12, 390, 800);
		expect(narrow).toBe(true);
		expect(size * (390 / 800)).toBeCloseTo(9);
	});

	it('keeps a configured size that already renders above 9px', () => {
		expect(legendScale(24, 500, 800)).toEqual({ size: 24, narrow: true });
	});

	it('lists 5 rows at most on a phone, 7 in the readout', () => {
		expect(legendMaxRows(8, true)).toBe(5);
		expect(legendMaxRows(3, true)).toBe(3);
		expect(legendMaxRows(12, false)).toBe(12);
		expect(readoutMaxRows(420, 18, true)).toBe(7);
		expect(readoutMaxRows(420, 12, false)).toBe(20);
	});

	it('cuts a legend row at 60% of the plot, sample and indent included', () => {
		expect(legendTextCap(770, 12, 24, false)).toBeCloseTo(462 - 24 - 6);
		expect(legendTextCap(770, 12, 24, true)).toBeCloseTo(462 - 24 - 6 - 10.8);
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

	it('sits 30 units inside the plot corner by default, in every corner', () => {
		expect(at('BOTTOM_LEFT')).toEqual({ x: 45, y: 405, align: 'start' });
		expect(at('BOTTOM_RIGHT')).toEqual({ x: 755, y: 405, align: 'end' });
		expect(at('TOP_LEFT')).toEqual({ x: 45, y: 45, align: 'start' });
		expect(at('TOP_RIGHT')).toEqual({ x: 755, y: 45, align: 'end' });
		expect(at('CENTER')).toEqual({ x: 400, y: 225, align: 'middle' });
	});

	it('applies an offset the operator set as before, 0 included', () => {
		// The old defaults, written out, put the legend where it always was.
		expect(at('BOTTOM_LEFT', { right: 44, up: 43 })).toMatchObject({ x: 59, y: 392 });
		expect(at('BOTTOM_LEFT', { right: 0 })).toMatchObject({ x: 15, y: 405 });
		expect(at('BOTTOM_RIGHT', { left: 10, down: 5 })).toMatchObject({ x: 775, y: 410 });
	});
});

describe('layoutLegend', () => {
	it('places the chips of a bottom-left legend as the card draws them', () => {
		const chips = layoutLegend(
			[
				{ key: 'kemar', rows: [row('KEMAR', { sample: line('#8c8c8c', '4 4'), subtext: 'Tilt' })] },
				{ key: 'harman', rows: [row('Harman', { sample: line('#8c8c8c', '24 6 3 6') })] },
				{ key: 'hd600', rows: [row('HD 600', { suffix: 'L · R' })] },
				{ key: 'aria', rows: [row('Aria Snow', { suffix: 'L · R' })] }
			],
			{
				corner: legendCorner(CORNERS.BOTTOM_LEFT, {}),
				size: 12,
				sampleWidth: 39,
				widths: (key) =>
					({
						kemar: { line: 161, subtext: 150 },
						harman: { line: 145.4, subtext: 0 },
						hd600: { line: 75.1, subtext: 0 },
						aria: { line: 90, subtext: 0 }
					})[key]!
			}
		);

		expect(chips.map((c) => [c.x, c.y, c.height])).toEqual([
			[39, expect.closeTo(314, 0), expect.closeTo(31, 0)],
			[39, expect.closeTo(347), 18],
			[39, expect.closeTo(367), 18],
			[39, expect.closeTo(387), 18]
		]);
		expect(chips[3].y + chips[3].height).toBeCloseTo(405);
		expect(chips.map((c) => c.width)).toEqual(
			[218, 202.4, 132.1, 147].map((w) => expect.closeTo(w))
		);

		const [kemar] = chips[0].rows;
		expect(kemar.textX).toBe(90);
		expect(kemar.baseline).toBeCloseTo(327.8, 0);
		expect(kemar.subBaseline).toBeCloseTo(341.5, 0);
		expect(kemar.anchor).toBe('start');
		expect(kemar.shapes).toEqual([
			expect.objectContaining({ kind: 'line', x1: 45, x2: 84, y: expect.closeTo(323.7, 0) })
		]);
	});

	it('mirrors a right-hand legend, its samples a column on the plot edge', () => {
		const ramp: RowSample = { kind: 'ramp', colors: ['#1', '#2', '#3', '#4', '#5'] };
		const runs = ['Center', 'Front', 'Back', 'Up', 'Down'].map((name) =>
			row(name, { child: true })
		);
		const chips = layoutLegend(
			[
				{ key: 'kemar', rows: [row('KEMAR')] },
				{ key: 'hd600', rows: [row('HD 600', { sample: ramp, suffix: 'L · R' }), ...runs] }
			],
			{
				corner: legendCorner(CORNERS.BOTTOM_RIGHT, {}),
				size: 12,
				sampleWidth: 24,
				widths: (key, r) => ({ line: key === 'kemar' ? 161 : r.child ? 40 : 147.6, subtext: 0 })
			}
		);

		expect(chips.map((c) => [c.x, c.y, c.width, c.height])).toEqual([
			[558, 287, 203, 18],
			[expect.closeTo(571.4), 307, expect.closeTo(189.6), 98]
		]);
		const [header, center] = chips[1].rows;
		expect(header.anchor).toBe('end');
		expect(header.textX).toBe(725);
		expect(center.textX).toBeCloseTo(714, 0);
		// The ramp: five segments 4.8 apart, 1.5 of gap, on the sample column.
		expect(header.shapes.map((s) => (s.kind === 'line' ? [s.x1, s.x2] : null))).toEqual(
			[0, 1, 2, 3, 4].map((i) => [
				expect.closeTo(731 + 4.8 * i),
				expect.closeTo(731 + 4.8 * i + 3.3)
			])
		);
		expect(center.shapes).toEqual([expect.objectContaining({ x1: 731, x2: 755 })]);
	});

	it('hangs a top legend from its first chip, growing down', () => {
		const chips = layoutLegend(
			[
				{ key: 'a', rows: [row('A')] },
				{ key: 'b', rows: [row('B')] }
			],
			{
				corner: legendCorner(CORNERS.TOP_LEFT, {}),
				size: 12,
				sampleWidth: 24,
				widths: () => ({ line: 50, subtext: 0 })
			}
		);
		expect(chips.map((c) => c.y)).toEqual([45, 65]);
	});

	it('scales every gap with the text size', () => {
		const [chip] = layoutLegend([{ key: 'a', rows: [row('A')] }], {
			corner: legendCorner(CORNERS.TOP_LEFT, {}),
			size: 24,
			sampleWidth: 48,
			widths: () => ({ line: 100, subtext: 0 })
		});
		expect(chip.height).toBe(28 + 4);
		expect(chip.x).toBe(45 - 12);
		expect(chip.rows[0].textX).toBe(45 + 48 + 12);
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
