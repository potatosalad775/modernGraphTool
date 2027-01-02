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
	PhoneFileVariant,
	SampleDisplayKey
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

/** A name as it reads: the device, then what tells this curve from its others. */
const named = ({ name, variant }: Pick<LegendRow, 'name' | 'variant'>) =>
	variant ? `${name} ${variant}` : name;

/** A row as it reads: the name, then its muted suffix. */
const line = (row: LegendRow) => (row.suffix ? `${named(row)}  ${row.suffix}` : named(row));

/** A pill as it reads: its name line, then its key line, or a line per group (`Center: Left | Right`). */
const reads = (pill: LegendPill) => [
	[named(pill), pill.caption].filter(Boolean).join('  '),
	...(pill.groups.length > 0
		? pill.groups.map((group) => `${group.name}: ${group.keys.map((k) => k.word).join(' | ')}`)
		: [pill.keys.map((k) => k.word).join(' | ')])
];

/** Every key of a pill's groups, group after group. */
const groupKeys = (pill: LegendPill) => pill.groups.flatMap((group) => group.keys);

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

	it('names a device without the brand suffix its site hides', () => {
		const obj = phone({ identifier: 'Sivga Audio Luan', dispName: 'Sivga Luan' });
		expect(legendPills(input([obj]))[0].name).toBe('Sivga Luan');
		expect(readoutItems(input([obj]))[0].rows[0].name).toBe('Sivga Luan');
	});

	it("keeps what tells a device's curves apart out of its name", () => {
		const foam = phone({ dispSuffix: 'Foam' });
		expect(legendPills(input([foam]))[0]).toMatchObject({ name: 'Phone A', variant: 'Foam' });
		const [header, left] = readoutItems(input([foam]))[0].rows;
		expect(header).toMatchObject({ name: 'Phone A', variant: 'Foam' });
		expect(left).toMatchObject({ name: 'Left', variant: null });
		// What the app named a curve reads the same way.
		const uploaded = phone({ dispSuffix: ' Uploaded ' });
		expect(legendPills(input([uploaded]))[0].variant).toBe('Uploaded');
	});

	it('has no variant for a device with one curve or a target', () => {
		expect(legendPills(input([phone()]))[0].variant).toBeNull();
		expect(readoutItems(input([phone()]))[0].rows[0].variant).toBeNull();
		expect(legendPills(input([target()]))[0].variant).toBeNull();
	});

	it('lists targets first, whatever the store order', () => {
		const pills = legendPills(input([phone(), target()]));
		expect(pills.map((pill) => pill.key)).toEqual(['t', 'a']);
	});

	it('leaves a target neutral, its dashed sample leading its name', () => {
		const [pill] = legendPills(input([target()]));
		expect(pill).toMatchObject({
			tint: null,
			name: 'Harman Target',
			caption: null,
			keys: [],
			groups: []
		});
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
		expect(morePill(3)).toMatchObject({
			key: 'more',
			name: '+3 more',
			tint: null,
			muted: true,
			keys: [],
			groups: []
		});
	});

	describe('a sample set', () => {
		it('keys its average, then each run in its own shade, their one channel after the name', () => {
			const set = sampleSet({ dispSamples: ['sample0_AVG', 'sample1_AVG'] });
			const [pill] = legendPills(input([set]));
			expect(reads(pill)).toEqual(['Phone A  AVG', 'Set average | Center | Front']);
			expect(pill.groups).toEqual([]);
			expect(pill.keys.map((k) => k.sample.color)).toEqual([
				'#00ff00',
				runShade('#00ff00', 0, 2),
				runShade('#00ff00', 1, 2)
			]);
		});

		it('says which channel its runs are drawn for', () => {
			const runs = sampleSet({ showAvg: false, dispSamples: ['sample0_R', 'sample1_R'] });
			expect(reads(legendPills(input([runs]))[0])).toEqual(['Phone A  Right', 'Center | Front']);
		});

		it('lists the runs as the set has them, whatever was picked first', () => {
			const runs = sampleSet({ showAvg: false, dispSamples: ['sample1_R', 'sample0_R'] });
			expect(reads(legendPills(input([runs]))[0])).toEqual(['Phone A  Right', 'Center | Front']);
		});

		it('keys a set that draws only its band with a block of it', () => {
			const [pill] = legendPills(input([sampleSet({ showFill: true, showAvg: false })]));
			expect(reads(pill)).toEqual(['Phone A', 'Range']);
			expect(pill.keys[0].sample).toEqual({ kind: 'band', color: '#00ff00', opacity: 0.3 });
		});

		it('keys each band of a set that draws only its left and right bands', () => {
			const bands = sampleSet({ showFill: true, showAvg: false, dispChannel: ['L', 'R'] });
			const [pill] = legendPills(input([bands]));
			expect(reads(pill)).toEqual(['Phone A', 'Left range | Right range']);
			expect(pill.keys.map((k) => k.sample.color)).toEqual(['#ff0000', '#0000ff']);
		});

		it('captions the name while the band is drawn, as the caption is written', () => {
			const obj = (caption: string, showFill = true) =>
				sampleSet({ showFill, sampleDescription: caption });
			const caption = (written: string) => legendPills(input([obj(written)]))[0].caption;
			expect(caption('(Positional Variance)')).toBe('(Positional Variance)');
			expect(caption('Pad wear')).toBe('Pad wear');
			expect(caption('(L) and (R)')).toBe('(L) and (R)');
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
				expect(legendPills(input([obj]))[0]).toMatchObject({
					name: 'Phone A',
					variant: 'Foam (Deep)'
				});
				expect(reads(legendPills(input([obj]))[0])).toEqual(['Phone A Foam (Deep)', 'AVG']);
			});

			it('still prints a caption that differs from the note', () => {
				const obj = labelled({ description: 'Deep', sampleDescription: '(Fit)' }, '(Fit)');
				expect(reads(legendPills(input([obj]))[0])).toEqual(['Phone A Foam (Deep)  (Fit)', 'AVG']);
			});
		});
	});

	describe('a sample set drawn for two channels or more', () => {
		const picked = (dispSamples: SampleDisplayKey[], extra: Partial<FRDataObject> = {}) =>
			legendPills(input([sampleSet({ showAvg: false, dispSamples, ...extra })]))[0];

		it('groups its curves by run: the run, then each channel it is drawn for with its sample', () => {
			const pill = picked(['sample0_L', 'sample0_R', 'sample1_L', 'sample1_AVG']);
			expect(reads(pill)).toEqual(['Phone A', 'Center: Left | Right', 'Front: Left | AVG']);
			expect(pill.keys).toEqual([]);
			// Every curve has a sample of its own: a run's colour follows its channel.
			expect(groupKeys(pill).map((k) => k.sample)).toEqual(
				[
					runShade('#ff0000', 0, 2),
					runShade('#0000ff', 0, 2),
					runShade('#ff0000', 1, 2),
					runShade('#00ff00', 1, 2)
				].map((color) => ({ kind: 'line', color, dash: '1 0', width: 2, opacity: 1 }))
			);
			expect(new Set(groupKeys(pill).map((k) => k.key)).size).toBe(4);
			expect(new Set(pill.groups.map((group) => group.key)).size).toBe(2);
			expect(pill.tint).toBe(runShade('#ff0000', 0, 2));
		});

		it('gives one run drawn for two channels one group', () => {
			expect(reads(picked(['sample0_L', 'sample0_R']))).toEqual([
				'Phone A',
				'Center: Left | Right'
			]);
		});

		it('gives runs each drawn for another channel a group each', () => {
			expect(reads(picked(['sample0_L', 'sample1_R']))).toEqual([
				'Phone A',
				'Center: Left',
				'Front: Right'
			]);
		});

		it('orders the runs as the set has them and the channels left, right, average, whatever was picked first', () => {
			expect(reads(picked(['sample1_AVG', 'sample1_R', 'sample0_R', 'sample1_L']))).toEqual([
				'Phone A',
				'Center: Right',
				'Front: Left | Right | AVG'
			]);
		});

		it("starts with the set's own average, as a group of its own", () => {
			const pill = picked(['sample0_L', 'sample1_L', 'sample0_R'], {
				showAvg: true,
				dispChannel: ['R', 'L']
			});
			expect(reads(pill)).toEqual([
				'Phone A',
				'Set average: Left | Right',
				'Center: Left | Right',
				'Front: Left'
			]);
			const [average, , run] = groupKeys(pill);
			expect(average.sample).toMatchObject({ color: '#ff0000', width: 2, opacity: 1 });
			// A run beside the average: at half strength, as it is drawn.
			expect(run.sample).toMatchObject({ color: runShade('#ff0000', 0, 2), opacity: 0.5 });
			expect(pill.tint).toBe('#ff0000');
		});

		it('says the channel of every curve when the average alone is drawn for another', () => {
			const runs: SampleDisplayKey[] = ['sample0_L', 'sample1_L'];
			expect(reads(picked(runs, { showAvg: true, dispChannel: ['AVG'] }))).toEqual([
				'Phone A',
				'Set average: AVG',
				'Center: Left',
				'Front: Left'
			]);
			expect(reads(picked(runs, { showAvg: true, dispChannel: ['L', 'R'] }))).toEqual([
				'Phone A',
				'Set average: Left | Right',
				'Center: Left',
				'Front: Left'
			]);
		});

		it('leaves the channels out of the caption, which keeps the note on the band', () => {
			const pill = picked(['sample0_L', 'sample0_R'], {
				showFill: true,
				sampleDescription: '(Positional Variance)'
			});
			expect(reads(pill)).toEqual(['Phone A  (Positional Variance)', 'Center: Left | Right']);
		});

		it('names the one channel after the caption', () => {
			const pill = picked(['sample0_L', 'sample1_L'], {
				showFill: true,
				sampleDescription: '(Positional Variance)'
			});
			expect(reads(pill)).toEqual(['Phone A  (Positional Variance) · Left', 'Center | Front']);
		});

		it('groups the EQ source run, which stands in for the average, as a run', () => {
			const run: LiveEq = { sourceUuid: 'a', sample: { index: 0, variant: '' }, curveUuid: null };
			const set = (extra: Partial<FRDataObject>) =>
				legendPills(input([sampleSet({ showAvg: false, ...extra })], run))[0];
			const both = set({ dispChannel: ['L', 'R'], dispSamples: ['sample1_L', 'sample1_R'] });
			expect(reads(both)).toEqual(['Phone A', 'Center: Left | Right', 'Front: Left | Right']);
			expect(groupKeys(both).map((k) => k.sample.opacity)).toEqual([0.35, 0.35, 0.5, 0.5]);
			// With that run's other channel drawn as a run, the two are one group.
			const mixed = set({ dispChannel: ['L'], dispSamples: ['sample0_R'] });
			expect(reads(mixed)).toEqual(['Phone A', 'Center: Left | Right']);
			expect(groupKeys(mixed).map((k) => k.sample.opacity)).toEqual([0.35, 0.5]);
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

		it('keys both channels of the EQ curve and of its faded source, left first', () => {
			const [pill] = legendPills(input([phone({ dispChannel: ['R', 'L'] }), eqCurve], eq));
			expect(reads(pill)).toEqual([
				'Phone A',
				'With EQ · Left | With EQ · Right | Before EQ · Left | Before EQ · Right'
			]);
			const keys = pill.keys;
			expect(keys.map((k) => [k.sample.color, k.sample.opacity])).toEqual([
				['#aa0000', 1],
				['#0000aa', 1],
				['#ff0000', 0.35],
				['#0000ff', 0.35]
			]);
			expect(new Set(keys.map((k) => k.key)).size).toBe(4);
			expect(pill.tint).toBe('#aa0000');
		});

		it('keys only the channels drawn for each side of the pair', () => {
			const [pill] = legendPills(input([phone({ dispChannel: ['R'] }), eqCurve], eq));
			expect(reads(pill)).toEqual([
				'Phone A',
				'With EQ · Left | With EQ · Right | Before EQ · Right'
			]);
		});

		it('names the channel of a lone EQ trace when the source has no line', () => {
			const source = phone({ dispChannel: [] });
			const curve = phone({ ...eqCurve, dispChannel: ['R'] });
			expect(legendPills(input([source, curve], eq)).map(reads)).toEqual([
				['Phone A  Right', 'With EQ']
			]);
		});

		it('keeps the runs after a stereo EQ pair', () => {
			const set = sampleSet({ dispChannel: ['L', 'R'], dispSamples: ['sample0_R', 'sample0_L'] });
			const [pill] = legendPills(input([set, eqCurve], eq));
			expect(reads(pill)).toEqual([
				'Phone A',
				'With EQ · Left | With EQ · Right | Before EQ · Left | Before EQ · Right | Center · Left | Center · Right'
			]);
			expect(new Set(pill.keys.map((k) => k.key)).size).toBe(6);
			expect(new Set(pill.keys.map((k) => k.sample.color)).size).toBe(6);
		});

		it('names the run the EQ source draws in place of the average', () => {
			const run: LiveEq = { sourceUuid: 'a', sample: { index: 1, variant: '' }, curveUuid: null };
			const [pill] = legendPills(input([sampleSet({ showAvg: false })], run));
			expect(reads(pill)).toEqual(['Phone A  AVG', 'Front']);
			expect(pill.keys[0].sample).toMatchObject({ opacity: 0.35 });
		});

		it('tells the two channels of the source run apart', () => {
			const run: LiveEq = { sourceUuid: 'a', sample: { index: 0, variant: '' }, curveUuid: null };
			const set = sampleSet({ showAvg: false, dispChannel: ['L', 'R'] });
			expect(reads(legendPills(input([set], run))[0])).toEqual(['Phone A', 'Center: Left | Right']);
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

		it("keys the runs in the set's order, whatever was picked first", () => {
			const set = sampleSet({ showAvg: false, dispSamples: ['sample1_AVG', 'sample0_AVG'] });
			const eqSet = { ...eqCurve, dispChannel: ['AVG'] } as FRDataObject;
			const run: LiveEq = { sourceUuid: 'a', sample: { index: 1, variant: '' }, curveUuid: 'eq' };
			const [pill] = legendPills(input([set, eqSet], run));
			expect(reads(pill)[1]).toBe('With EQ | Before EQ | Center | Front');
		});

		it('names the channel of every key when the runs are drawn for others than the pair', () => {
			const set = sampleSet({ showAvg: false, dispSamples: ['sample0_L', 'sample0_R'] });
			const eqSet = { ...eqCurve, dispChannel: ['AVG'] } as FRDataObject;
			const run: LiveEq = { sourceUuid: 'a', sample: { index: 1, variant: '' }, curveUuid: 'eq' };
			const [pill] = legendPills(input([set, eqSet], run));
			expect(reads(pill)).toEqual([
				'Phone A  Front',
				'With EQ · AVG | Before EQ · AVG | Center · Left | Center · Right'
			]);
			expect(pill.groups).toEqual([]);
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
			lines: ['Phone A', 'Set average  Left', 'Set average  Right', 'Center  Left'],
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
		expect(items[0].rows.map(line)).toEqual(['Phone A', 'Set average  AVG', 'Front  AVG']);
	});

	it('lists a set as the legend does: its average, then run by run, left, right, average', () => {
		const set = sampleSet({
			dispChannel: ['R', 'L'],
			dispSamples: ['sample1_L', 'sample0_AVG', 'sample0_R', 'sample0_L']
		});
		expect(readoutItems(input([set]))[0].rows.map(line)).toEqual([
			'Phone A',
			'Set average  Left',
			'Set average  Right',
			'Center  Left',
			'Center  Right',
			'Center  AVG',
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
