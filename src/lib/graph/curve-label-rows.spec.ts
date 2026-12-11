import { describe, it, expect } from 'vitest';
import {
	drawnDashes,
	foldLegend,
	foldReadout,
	formatFrequency,
	formatLevel,
	legendItems,
	offsetNote,
	readoutItems,
	rowWeight,
	sampleWidthEm,
	type LegendInput,
	type LegendItem,
	type LegendRow,
	type LiveEq
} from './curve-label-rows.js';
import type { TraceStyle } from './curve-traces.js';
import type {
	ChannelData,
	FRDataObject,
	FRDataPoint,
	PhoneFileVariant
} from '#lib/types/data-types.js';
import { runShade } from '#lib/utils/curve-palette.js';

/**
 * The legend's and the readout's rows: what each item lists, in what order,
 * and how the legend folds to fit `MAX_ROWS`.
 */

function channel(db: number): ChannelData {
	const data: FRDataPoint[] = [
		[20, db],
		[20000, db]
	];
	return { data, metadata: { minFreq: 20, maxFreq: 20000 } };
}

const band = { upper: channel(83).data, lower: channel(77).data };
const style: TraceStyle = { phoneThickness: 2, targetThickness: 1, fillOpacity: 0.3 };

function phone(extra: Partial<FRDataObject> = {}): FRDataObject {
	return {
		uuid: 'a',
		type: 'phone',
		identifier: 'Phone A',
		channels: { L: channel(80), R: channel(78), AVG: channel(79) },
		dispChannel: ['L', 'R'],
		dispSuffix: '',
		colors: { L: '#ff0000', R: '#0000ff', AVG: '#00ff00' },
		dash: '',
		...extra
	};
}

function sampleSet(extra: Partial<FRDataObject> = {}): FRDataObject {
	return phone({
		dispChannel: ['AVG'],
		samples: [
			{ label: 'Center', L: channel(81), R: channel(79), AVG: channel(80) },
			{ label: 'Front', L: channel(83), R: channel(77), AVG: channel(80) }
		],
		envelope: { L: band, R: band, AVG: band },
		...extra
	});
}

function target(extra: Partial<FRDataObject> = {}): FRDataObject {
	return {
		uuid: 't',
		type: 'target',
		identifier: 'Harman Target',
		channels: { AVG: channel(75) },
		dispChannel: ['AVG'],
		colors: { AVG: '#666666' },
		dash: '',
		...extra
	};
}

const input = (items: FRDataObject[], eq: LiveEq | null = null): LegendInput => ({
	items,
	eq,
	style
});

/** A row as it reads: the name, then its muted suffix. */
const line = (row: LegendRow) => (row.suffix ? `${row.name}  ${row.suffix}` : row.name);
const lines = (items: LegendItem[]) => items.map((item) => item.rows.map(line));

describe('legendItems', () => {
	it('lists one row per phone, channels in the suffix, left before right', () => {
		const [item] = legendItems(input([phone({ dispChannel: ['R', 'L'] })]));
		expect(item.rows.map(line)).toEqual(['Phone A  L · R']);
		expect(item.rows[0].sample).toEqual({
			kind: 'line',
			color: '#ff0000',
			dash: '1 0',
			width: 2,
			opacity: 1
		});
	});

	it('writes runs of spaces as one, as SVG draws them', () => {
		const obj = phone({ identifier: ' Phone  A ', dispChannel: ['L'] });
		expect(legendItems(input([obj]))[0].rows[0].name).toBe('Phone A');
		expect(readoutItems(input([obj]))[0].rows[0].name).toBe('Phone A');
	});

	it('lists targets first, whatever the store order', () => {
		const items = legendItems(input([phone(), target()]));
		expect(items.map((item) => item.uuid)).toEqual(['t', 'a']);
	});

	it("draws a target's sample with its dash, at least 2 wide", () => {
		const [item] = legendItems(input([target()]));
		expect(item.rows[0].sample).toMatchObject({ kind: 'line', dash: '4 4', width: 2 });
	});

	it("puts a target's adjustment summary on its own line, not in the name", () => {
		const summary = 'Tilt −0.8 dB/oct · Bass +6.0 dB';
		const [row] = legendItems(input([target({ adjustmentLabel: summary })]))[0].rows;
		expect(row.name).toBe('Harman Target');
		expect(row.suffix).toBeNull();
		expect(row.subtext).toBe(summary);
	});

	it('skips hidden items and items that draw nothing', () => {
		const items = legendItems(
			input([phone({ hidden: true }), phone({ uuid: 'b', channels: {} }), target()])
		);
		expect(items.map((item) => item.uuid)).toEqual(['t']);
	});

	describe('a sample set', () => {
		const runs = sampleSet({
			showAvg: false,
			dispSamples: ['sample0_L', 'sample1_L', 'sample0_R']
		});

		it('heads its runs with a ramp of their colours, one run per row, named once', () => {
			const [item] = legendItems(input([runs]));
			expect(item.rows[0].sample).toEqual({
				kind: 'ramp',
				colors: [runShade('#ff0000', 0, 2), runShade('#ff0000', 1, 2)]
			});
			expect(item.rows.map(line)).toEqual(['Phone A  L · R', 'Center', 'Front']);
			expect(item.rows.map((row) => row.child)).toEqual([false, true, true]);
		});

		it('folds to one row that counts the runs', () => {
			const [item] = legendItems(input([runs]));
			expect(item.folded?.map(line)).toEqual(['Phone A  2 runs · L · R']);
		});

		it('draws a band sample for a set that draws only its band', () => {
			const [item] = legendItems(input([sampleSet({ showFill: true, showAvg: false })]));
			expect(item.rows.map(line)).toEqual(['Phone A  AVG']);
			expect(item.rows[0].sample).toEqual({ kind: 'band', color: '#00ff00', opacity: 0.3 });
			expect(item.folded).toBeNull();
		});

		it('keeps a short caption on the name line and moves a long one under it', () => {
			const short = sampleSet({ showFill: true, sampleDescription: 'Pad wear' });
			expect(legendItems(input([short]))[0].rows.map(line)).toEqual(['Phone A  Pad wear · AVG']);

			const caption = 'Five insertions, pads replaced between each';
			const [row] = legendItems(
				input([sampleSet({ showFill: true, sampleDescription: caption })])
			)[0].rows;
			expect(line(row)).toBe('Phone A  AVG');
			expect(row.subtext).toBe(caption);
		});

		it('drops the caption once the band is off', () => {
			const obj = sampleSet({ showFill: false, sampleDescription: 'Pad wear' });
			expect(legendItems(input([obj]))[0].rows.map(line)).toEqual(['Phone A  AVG']);
		});

		describe('a variant whose caption is also its note', () => {
			// As `_uniqueSuffixes` leaves a second "Foam": addressed "Foam 2", named by its note.
			const labelled = (note: Partial<PhoneFileVariant>, caption: string) =>
				sampleSet({
					dispSuffix: 'Foam 2',
					sampleDescription: caption,
					showFill: true,
					meta: {
						brand: 'Brand',
						name: 'A',
						identifier: 'Phone A',
						files: [
							{ suffix: 'Foam', fullName: 'Phone A Foam', fileName: 'A' },
							{ suffix: 'Foam 2', label: 'Foam', fullName: '', fileName: 'B', ...note }
						]
					}
				});

			it('prints the caption once, in the name', () => {
				const obj = labelled({ description: 'Deep', sampleDescription: '(Deep)' }, '(Deep)');
				expect(legendItems(input([obj]))[0].rows.map(line)).toEqual(['Phone A Foam (Deep)  AVG']);
			});

			it('still prints a caption that differs from the note', () => {
				const obj = labelled({ description: 'Deep', sampleDescription: '(Fit)' }, '(Fit)');
				expect(legendItems(input([obj]))[0].rows.map(line)).toEqual([
					'Phone A Foam (Deep)  (Fit) · AVG'
				]);
			});
		});
	});

	describe('the EQ pair', () => {
		const eqCurve = phone({
			uuid: 'eq',
			type: 'eq',
			identifier: 'Phone A',
			dispSuffix: '(EQ)',
			colors: { L: '#aa0000', R: '#0000aa', AVG: '#00aa00' }
		});
		const eq: LiveEq = { sourceUuid: 'a', sample: null, curveUuid: 'eq' };

		it('reads as one item: With EQ, then Before EQ at the ghost opacity', () => {
			const items = legendItems(input([phone(), eqCurve], eq));
			expect(lines(items)).toEqual([['Phone A  L · R', 'With EQ', 'Before EQ']]);
			const [header, withEq, before] = items[0].rows;
			expect(header.sample).toBeNull();
			expect(withEq.sample).toMatchObject({ color: '#aa0000', opacity: 1 });
			expect(before.sample).toMatchObject({ color: '#ff0000', opacity: 0.35 });
		});

		it('names the run the EQ source draws in place of the average', () => {
			const run: LiveEq = { sourceUuid: 'a', sample: { index: 1, variant: '' }, curveUuid: null };
			const [item] = legendItems(input([sampleSet({ showAvg: false })], run));
			expect(item.rows.map(line)).toEqual(['Phone A  Front · AVG']);
		});

		it('keeps the source run on the header when that run is also drawn as a run', () => {
			const run: LiveEq = { sourceUuid: 'a', sample: { index: 1, variant: '' }, curveUuid: null };
			const set = sampleSet({ showAvg: false, dispSamples: ['sample1_AVG'] });
			const [item] = legendItems(input([set], run));
			expect(item.rows.map(line)).toEqual(['Phone A  Front · AVG', 'Front']);
			expect(item.folded?.map(line)).toEqual(['Phone A  Front · 1 run · AVG']);
		});

		it('lists the EQ curve as an item of its own while its source is hidden', () => {
			const items = legendItems(input([phone({ hidden: true }), eqCurve], eq));
			expect(items.map((item) => item.uuid)).toEqual(['eq']);
		});

		it('keeps the pair when a set with runs folds', () => {
			const set = sampleSet({ dispSamples: ['sample0_AVG', 'sample1_AVG'] });
			const eqSet = { ...eqCurve, dispChannel: ['AVG'] } as FRDataObject;
			const [item] = legendItems(input([set, eqSet], eq));
			expect(item.rows.map(line)).toEqual([
				'Phone A  AVG',
				'With EQ',
				'Before EQ',
				'Center',
				'Front'
			]);
			expect(item.folded?.map(line)).toEqual(['Phone A  2 runs · AVG', 'With EQ', 'Before EQ']);
		});
	});
});

describe('foldLegend', () => {
	const set = (uuid: string) =>
		sampleSet({
			uuid,
			identifier: uuid,
			showAvg: false,
			dispSamples: ['sample0_AVG', 'sample1_AVG']
		});

	it('leaves a list that fits as it is', () => {
		const items = legendItems(input([target(), phone()]));
		expect(foldLegend(items, 8)).toEqual({ items, more: 0 });
	});

	it('folds sample sets first, the last one first', () => {
		// Two sets of three rows each, plus a phone: 7 rows against 5.
		const items = legendItems(input([set('S1'), set('S2'), phone()]));
		const { items: shown, more } = foldLegend(items, 5);
		expect(more).toBe(0);
		expect(lines(shown)).toEqual([
			['S1  AVG', 'Center', 'Front'],
			['S2  2 runs · AVG'],
			['Phone A  L · R']
		]);
	});

	it('then leaves items out from the end, keeping a row for +N more', () => {
		const phones = ['A', 'B', 'C', 'D', 'E'].map((id) => phone({ uuid: id, identifier: id }));
		const { items, more } = foldLegend(legendItems(input([set('S1'), ...phones])), 4);
		// Three items and the `+3 more` line: four rows.
		expect(lines(items)).toEqual([['S1  2 runs · AVG'], ['A  L · R'], ['B  L · R']]);
		expect(more).toBe(3);
	});

	it('counts a subtext line as half a row', () => {
		const adjusted = (uuid: string) => target({ uuid, adjustmentLabel: 'Bass +6.0 dB' });
		const items = legendItems(input([adjusted('t1'), adjusted('t2'), adjusted('t3')]));
		expect(items.map((item) => rowWeight(item.rows))).toEqual([1.5, 1.5, 1.5]);
		// 4.5 rows: inside 5, while whole rows (6) would not be.
		expect(foldLegend(items, 5).more).toBe(0);
		expect(foldLegend(items, 4)).toMatchObject({ more: 1 });
	});

	it('keeps the first item even when it alone is over the limit', () => {
		const items = legendItems(input([target({ adjustmentLabel: 'Bass +6.0 dB' }), phone()]));
		const { items: shown, more } = foldLegend(items, 1);
		expect(shown.map((item) => item.uuid)).toEqual(['t']);
		expect(more).toBe(1);
		expect(foldLegend(items.slice(0, 1), 1)).toEqual({ items: items.slice(0, 1), more: 0 });
	});
});

describe('foldReadout', () => {
	const readoutLines = (items: FRDataObject[], maxRows: number) => {
		const { rows, more } = foldReadout(readoutItems(input(items)), maxRows);
		return { lines: rows.map(line), more };
	};
	const one = (uuid: string) => phone({ uuid, identifier: uuid, dispChannel: ['L'] });

	it('leaves rows that fit as they are', () => {
		expect(readoutLines([phone()], 3)).toEqual({ lines: ['Phone A', 'L', 'R'], more: 0 });
	});

	it('leaves rows out from the end, counting the curves left out', () => {
		expect(readoutLines(['A', 'B', 'C', 'D'].map(one), 3)).toEqual({
			lines: ['A  L', 'B  L'],
			more: 2
		});
	});

	it('keeps the header and the rows that fit of an item too long, even the only one', () => {
		const set = sampleSet({
			dispChannel: ['L', 'R'],
			dispSamples: ['sample0_L', 'sample1_L', 'sample0_R', 'sample1_R']
		});
		expect(readoutLines([set], 5)).toEqual({
			lines: ['Phone A', 'Average  L', 'Average  R', 'Center  L'],
			more: 3
		});
	});

	it('does not end on a header, and always keeps the first curve', () => {
		// Three rows of budget would end on Phone A's header.
		expect(readoutLines([one('A'), one('B'), phone()], 4)).toEqual({
			lines: ['A  L', 'B  L'],
			more: 2
		});
		expect(readoutLines([phone(), one('B')], 1)).toEqual({ lines: ['Phone A', 'L'], more: 2 });
	});
});

describe('sampleWidthEm', () => {
	it('is 2em while every curve is solid', () => {
		expect(sampleWidthEm(['1 0', '1 0'], 12)).toBe(2);
		expect(sampleWidthEm([], 12)).toBe(2);
	});

	it('grows to the longest dash period on the graph', () => {
		expect(sampleWidthEm(['4 4', '24 6 3 6'], 12)).toBe(39 / 12);
	});

	it('reads an odd-length dash list twice over, as SVG does', () => {
		expect(sampleWidthEm(['6 3 6'], 12)).toBe(30 / 12);
	});

	it('stops at 3.5em', () => {
		expect(sampleWidthEm(['40 20'], 12)).toBe(3.5);
	});

	it('shares one width across every sample: the targets set it for the phones too', () => {
		const dashes = drawnDashes(input([phone(), target({ dash: '24 6 3 6' })]));
		expect(dashes).toEqual(['24 6 3 6', '1 0', '1 0']);
	});
});

describe('readoutItems', () => {
	const values = (items: LegendItem[]) =>
		items.flatMap((item) => item.rows.map((row) => [line(row), row.value?.color ?? null]));

	it('lists a target as one row with its value, its summary in the suffix', () => {
		const items = readoutItems(input([target({ adjustmentLabel: 'Bass +6.0 dB' })]));
		expect(values(items)).toEqual([['Harman Target  Bass +6.0 dB', '#666666']]);
	});

	it('lists every channel of a phone under its name', () => {
		const items = readoutItems(input([phone()]));
		expect(values(items)).toEqual([
			['Phone A', null],
			['L', '#ff0000'],
			['R', '#0000ff']
		]);
		expect(items[0].rows.map((row) => row.child)).toEqual([false, true, true]);
	});

	it('takes a phone that draws one curve on one row', () => {
		const items = readoutItems(input([phone({ dispChannel: ['L'] })]));
		expect(values(items)).toEqual([['Phone A  L', '#ff0000']]);
	});

	it('names a run by its label, and the average as Average beside runs', () => {
		const items = readoutItems(input([sampleSet({ dispSamples: ['sample1_AVG'] })]));
		expect(items[0].rows.map(line)).toEqual(['Phone A', 'Average  AVG', 'Front  AVG']);
	});

	it('lists nothing for a set that draws only its band', () => {
		expect(readoutItems(input([sampleSet({ showFill: true, showAvg: false })]))).toEqual([]);
	});

	it('notes the y-offset in the suffix, never in the value', () => {
		const [row] = readoutItems(input([target({ yOffset: 2.5 })]))[0].rows;
		expect(line(row)).toBe('Harman Target  offset +2.5 dB');
		expect(row.value?.yOffset).toBe(2.5);
	});

	it('gives the EQ pair a value each, and the ghosted before curve no dot', () => {
		const eqCurve = phone({ uuid: 'eq', type: 'eq', dispChannel: ['AVG'] });
		const items = readoutItems(
			input([phone({ dispChannel: ['AVG'] }), eqCurve], {
				sourceUuid: 'a',
				sample: null,
				curveUuid: 'eq'
			})
		);
		// The one channel both are drawn for stays on the header, as the legend prints it.
		expect(items[0].rows.map(line)).toEqual(['Phone A  AVG', 'With EQ', 'Before EQ']);
		expect(items[0].rows.map((row) => row.value?.dot ?? null)).toEqual([null, true, false]);
	});

	it('names the channel on each EQ row when the pair is drawn for several', () => {
		const eqCurve = phone({ uuid: 'eq', type: 'eq' });
		const items = readoutItems(
			input([phone(), eqCurve], { sourceUuid: 'a', sample: null, curveUuid: 'eq' })
		);
		expect(items[0].rows.map(line)).toEqual([
			'Phone A',
			'With EQ  L',
			'With EQ  R',
			'Before EQ  L',
			'Before EQ  R'
		]);
	});

	describe('the EQ pair of a run', () => {
		const eqCurve = phone({ uuid: 'eq', type: 'eq', dispChannel: ['AVG'] });
		const eq: LiveEq = { sourceUuid: 'a', sample: { index: 1, variant: '' }, curveUuid: 'eq' };

		it('names the run on the header', () => {
			const items = readoutItems(input([sampleSet({ showAvg: false }), eqCurve], eq));
			expect(items[0].rows.map(line)).toEqual(['Phone A  Front · AVG', 'With EQ', 'Before EQ']);
		});

		it('keeps Before EQ, without a dot, when that run is also drawn as a run', () => {
			const set = sampleSet({ showAvg: false, dispSamples: ['sample1_AVG'] });
			const [item] = readoutItems(input([set, eqCurve], eq));
			expect(item.rows.map(line)).toEqual([
				'Phone A  Front · AVG',
				'With EQ',
				'Before EQ',
				'Front  AVG'
			]);
			expect(item.rows.map((row) => row.value?.dot ?? null)).toEqual([null, true, false, true]);
		});
	});

	describe('the EQ pair at different offsets', () => {
		const pair = (sourceOffset: number, eqOffset: number) =>
			readoutItems(
				input(
					[
						phone({ dispChannel: ['AVG'], yOffset: sourceOffset }),
						phone({ uuid: 'eq', type: 'eq', dispChannel: ['AVG'], yOffset: eqOffset })
					],
					{ sourceUuid: 'a', sample: null, curveUuid: 'eq' }
				)
			)[0].rows.map(line);

		it('notes a shared offset once, on the header', () => {
			expect(pair(2, 2)).toEqual(['Phone A  AVG · offset +2 dB', 'With EQ', 'Before EQ']);
		});

		it('notes each curve its own, 0 dB included', () => {
			expect(pair(2, 0)).toEqual([
				'Phone A  AVG',
				'With EQ  offset 0 dB',
				'Before EQ  offset +2 dB'
			]);
			expect(pair(0, -3)).toEqual([
				'Phone A  AVG',
				'With EQ  offset −3 dB',
				'Before EQ  offset 0 dB'
			]);
		});
	});

	it('names the EQ source run standing in for the average by the run', () => {
		const items = readoutItems(
			input([sampleSet({ showAvg: false })], {
				sourceUuid: 'a',
				sample: { index: 1, variant: '' },
				curveUuid: null
			})
		);
		expect(items[0].rows.map(line)).toEqual(['Phone A  Front · AVG']);
	});
});

describe('readout formatting', () => {
	it('prints a level with a sign and a real minus, never −0.0', () => {
		expect(formatLevel(1.26)).toBe('+1.3 dB');
		expect(formatLevel(-3.5)).toBe('−3.5 dB');
		expect(formatLevel(-0.01)).toBe('+0.0 dB');
	});

	it('prints the frequency in whole hertz with a thousands separator', () => {
		expect(formatFrequency(1299.6)).toBe('1,300 Hz');
		expect(formatFrequency(20)).toBe('20 Hz');
		expect(formatFrequency(20000)).toBe('20,000 Hz');
	});

	it('notes an offset with its sign, without float noise, and nothing for none', () => {
		expect(offsetNote(2)).toBe('offset +2 dB');
		expect(offsetNote(-0.1 - 0.2)).toBe('offset −0.3 dB');
		expect(offsetNote(0.001)).toBeNull();
		expect(offsetNote()).toBeNull();
	});
});
