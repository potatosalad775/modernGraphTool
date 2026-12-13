import { describe, it, expect } from 'vitest';
import {
	drawnDashes,
	foldReadout,
	formatFrequency,
	formatLevel,
	legendPills,
	morePill,
	offsetNote,
	readoutItems,
	sampleWidthEm,
	type LegendInput,
	type LegendItem,
	type LegendPill,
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
 * The legend's pills and the readout's rows: what each item lists, in what
 * order and in which words.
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

/** A pill as it reads: its name line, then its key line. */
const reads = (pill: LegendPill) => [
	[pill.name, pill.caption].filter(Boolean).join('  '),
	pill.keys.map((k) => k.word).join(' | ')
];

describe('legendPills', () => {
	it('keys a phone with a sample and a word per channel, left before right', () => {
		const [pill] = legendPills(input([phone({ dispChannel: ['R', 'L'] })]));
		expect(reads(pill)).toEqual(['Phone A', 'Left | Right']);
		expect(pill.keys.map((k) => k.sample)).toEqual([
			{ kind: 'line', color: '#ff0000', dash: '1 0', width: 2, opacity: 1 },
			{ kind: 'line', color: '#0000ff', dash: '1 0', width: 2, opacity: 1 }
		]);
		expect(pill).toMatchObject({ key: 'a', lead: null, muted: false });
	});

	it('tints a phone in the colour of its first curve', () => {
		expect(legendPills(input([phone()]))[0].tint).toBe('#ff0000');
		expect(legendPills(input([phone({ dispChannel: ['AVG'] })]))[0]).toMatchObject({
			tint: '#00ff00',
			keys: [{ word: 'AVG' }]
		});
	});

	it('writes runs of spaces as one, as SVG draws them', () => {
		const obj = phone({ identifier: ' Phone  A ', dispChannel: ['L'] });
		expect(legendPills(input([obj]))[0].name).toBe('Phone A');
		expect(readoutItems(input([obj]))[0].rows[0].name).toBe('Phone A');
	});

	it('lists targets first, whatever the store order', () => {
		const pills = legendPills(input([phone(), target()]));
		expect(pills.map((pill) => pill.key)).toEqual(['t', 'a']);
	});

	it('leaves a target neutral, its dashed sample leading its name', () => {
		const [pill] = legendPills(input([target()]));
		expect(pill).toMatchObject({ tint: null, name: 'Harman Target', caption: null, keys: [] });
		expect(pill.lead).toMatchObject({ kind: 'line', color: '#666666', dash: '4 4' });
	});

	it("puts a target's adjustment summary on the key line, after its sample", () => {
		const summary = 'Tilt −0.8 dB/oct · Bass +6.0 dB';
		const [pill] = legendPills(input([target({ adjustmentLabel: summary })]));
		expect(pill.lead).toBeNull();
		expect(reads(pill)).toEqual(['Harman Target', summary]);
		expect(pill.keys[0].sample).toMatchObject({ kind: 'line', dash: '4 4' });
	});

	it('skips hidden items and items that draw nothing', () => {
		const pills = legendPills(
			input([phone({ hidden: true }), phone({ uuid: 'b', channels: {} }), target()])
		);
		expect(pills.map((pill) => pill.key)).toEqual(['t']);
	});

	it('ends a list cut short on a neutral, muted pill', () => {
		expect(morePill(3)).toMatchObject({ key: 'more', name: '+3 more', tint: null, muted: true });
	});

	describe('a sample set', () => {
		it('keys its average, then each run once in its own shade', () => {
			const set = sampleSet({ dispSamples: ['sample0_AVG', 'sample1_AVG'] });
			const [pill] = legendPills(input([set]));
			expect(reads(pill)).toEqual(['Phone A', 'AVG | Center | Front']);
			expect(pill.keys.map((k) => k.sample.color)).toEqual([
				'#00ff00',
				runShade('#00ff00', 0, 2),
				runShade('#00ff00', 1, 2)
			]);
		});

		it('names a run once when it is drawn for two channels', () => {
			const runs = sampleSet({
				showAvg: false,
				dispSamples: ['sample0_L', 'sample1_L', 'sample0_R']
			});
			const [pill] = legendPills(input([runs]));
			expect(reads(pill)).toEqual(['Phone A  Left · Right', 'Center | Front']);
			expect(pill.tint).toBe(runShade('#ff0000', 0, 2));
		});

		it('says which channel its runs are drawn for', () => {
			const runs = sampleSet({ showAvg: false, dispSamples: ['sample0_R', 'sample1_R'] });
			expect(reads(legendPills(input([runs]))[0])).toEqual(['Phone A  Right', 'Center | Front']);
		});

		it('names a channel average as Average beside runs, as the readout does', () => {
			const set = sampleSet({ dispChannel: ['L'], dispSamples: ['sample0_L', 'sample1_L'] });
			expect(reads(legendPills(input([set]))[0])).toEqual([
				'Phone A',
				'Average Left | Center | Front'
			]);
		});

		it('keys a set that draws only its band with a block of it', () => {
			const [pill] = legendPills(input([sampleSet({ showFill: true, showAvg: false })]));
			expect(reads(pill)).toEqual(['Phone A', 'Range']);
			expect(pill.keys[0].sample).toEqual({ kind: 'band', color: '#00ff00', opacity: 0.3 });
		});

		it('captions the name while the band is drawn, without the parentheses', () => {
			const obj = (caption: string, showFill = true) =>
				sampleSet({ showFill, sampleDescription: caption });
			expect(legendPills(input([obj('(Positional Variance)')]))[0].caption).toBe(
				'Positional Variance'
			);
			expect(legendPills(input([obj('(L) and (R)')]))[0].caption).toBe('(L) and (R)');
			expect(legendPills(input([obj('Pad wear', false)]))[0].caption).toBeNull();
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
				expect(reads(legendPills(input([obj]))[0])).toEqual(['Phone A Foam (Deep)', 'AVG']);
			});

			it('still prints a caption that differs from the note', () => {
				const obj = labelled({ description: 'Deep', sampleDescription: '(Fit)' }, '(Fit)');
				expect(reads(legendPills(input([obj]))[0])).toEqual(['Phone A Foam (Deep)  Fit', 'AVG']);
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

		it('reads as one pill: its channels after the name, With EQ, then Before EQ faded', () => {
			const pills = legendPills(input([phone(), eqCurve], eq));
			expect(pills.map(reads)).toEqual([['Phone A  Left · Right', 'With EQ | Before EQ']]);
			const [withEq, before] = pills[0].keys;
			expect(withEq.sample).toMatchObject({ color: '#aa0000', opacity: 1 });
			expect(before.sample).toMatchObject({ color: '#ff0000', opacity: 0.35 });
			expect(pills[0].tint).toBe('#aa0000');
		});

		it('names the run the EQ source draws in place of the average', () => {
			const run: LiveEq = { sourceUuid: 'a', sample: { index: 1, variant: '' }, curveUuid: null };
			const [pill] = legendPills(input([sampleSet({ showAvg: false })], run));
			expect(reads(pill)).toEqual(['Phone A  AVG', 'Front']);
			expect(pill.keys[0].sample).toMatchObject({ opacity: 0.35 });
		});

		it('keeps the channel of a source run drawn for one channel alone', () => {
			const run: LiveEq = { sourceUuid: 'a', sample: { index: 1, variant: '' }, curveUuid: null };
			const set = sampleSet({ showAvg: false, dispChannel: ['L'] });
			expect(reads(legendPills(input([set], run))[0])).toEqual(['Phone A  Left', 'Front']);
		});

		it('tells the two channels of the source run apart', () => {
			const run: LiveEq = { sourceUuid: 'a', sample: { index: 0, variant: '' }, curveUuid: null };
			const set = sampleSet({ showAvg: false, dispChannel: ['L', 'R'] });
			expect(reads(legendPills(input([set], run))[0])).toEqual([
				'Phone A',
				'Center Left | Center Right'
			]);
		});

		it('names the source run once when that run is also drawn as a run', () => {
			const run: LiveEq = { sourceUuid: 'a', sample: { index: 1, variant: '' }, curveUuid: null };
			const set = sampleSet({ showAvg: false, dispSamples: ['sample1_AVG'] });
			expect(reads(legendPills(input([set], run))[0])).toEqual(['Phone A  AVG', 'Front']);
		});

		it('lists the EQ curve as a pill of its own while its source is hidden', () => {
			const pills = legendPills(input([phone({ hidden: true }), eqCurve], eq));
			expect(pills.map((pill) => pill.key)).toEqual(['eq']);
		});

		it('keys the runs of a set after the pair, the source run named after the name', () => {
			const set = sampleSet({ showAvg: false, dispSamples: ['sample0_AVG', 'sample1_AVG'] });
			const eqSet = { ...eqCurve, dispChannel: ['AVG'] } as FRDataObject;
			const run: LiveEq = { sourceUuid: 'a', sample: { index: 1, variant: '' }, curveUuid: 'eq' };
			const [pill] = legendPills(input([set, eqSet], run));
			expect(reads(pill)).toEqual(['Phone A  Front · AVG', 'With EQ | Before EQ | Center | Front']);
		});
	});
});

describe('foldReadout', () => {
	const readoutLines = (items: FRDataObject[], maxRows: number) => {
		const { rows, more } = foldReadout(readoutItems(input(items)), maxRows);
		return { lines: rows.map(line), more };
	};
	const one = (uuid: string) => phone({ uuid, identifier: uuid, dispChannel: ['L'] });

	it('leaves rows that fit as they are', () => {
		expect(readoutLines([phone()], 3)).toEqual({ lines: ['Phone A', 'Left', 'Right'], more: 0 });
	});

	it('leaves rows out from the end, counting the curves left out', () => {
		expect(readoutLines(['A', 'B', 'C', 'D'].map(one), 3)).toEqual({
			lines: ['A  Left', 'B  Left'],
			more: 2
		});
	});

	it('keeps the header and the rows that fit of an item too long, even the only one', () => {
		const set = sampleSet({
			dispChannel: ['L', 'R'],
			dispSamples: ['sample0_L', 'sample1_L', 'sample0_R', 'sample1_R']
		});
		expect(readoutLines([set], 5)).toEqual({
			lines: ['Phone A', 'Average  Left', 'Average  Right', 'Center  Left'],
			more: 3
		});
	});

	it('does not end on a header, and always keeps the first curve', () => {
		// Three rows of budget would end on Phone A's header.
		expect(readoutLines([one('A'), one('B'), phone()], 4)).toEqual({
			lines: ['A  Left', 'B  Left'],
			more: 2
		});
		expect(readoutLines([phone(), one('B')], 1)).toEqual({ lines: ['Phone A', 'Left'], more: 2 });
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

	it('shares one width across every readout sample: the targets set it for the phones too', () => {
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
			['Left', '#ff0000'],
			['Right', '#0000ff']
		]);
		expect(items[0].rows.map((row) => row.child)).toEqual([false, true, true]);
	});

	it('takes a phone that draws one curve on one row', () => {
		const items = readoutItems(input([phone({ dispChannel: ['L'] })]));
		expect(values(items)).toEqual([['Phone A  Left', '#ff0000']]);
	});

	it("names a run by its label and its channel, in the legend's words", () => {
		const items = readoutItems(input([sampleSet({ dispSamples: ['sample1_AVG'] })]));
		expect(items[0].rows.map(line)).toEqual(['Phone A', 'AVG', 'Front  AVG']);
	});

	it('names a channel average as Average beside runs, so it is not read as a run', () => {
		const set = sampleSet({ dispChannel: ['L'], dispSamples: ['sample1_L'] });
		expect(readoutItems(input([set]))[0].rows.map(line)).toEqual([
			'Phone A',
			'Average  Left',
			'Front  Left'
		]);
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
			'With EQ  Left',
			'With EQ  Right',
			'Before EQ  Left',
			'Before EQ  Right'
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
