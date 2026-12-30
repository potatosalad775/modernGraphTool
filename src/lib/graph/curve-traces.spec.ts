import { describe, it, expect } from 'vitest';
import {
	curveTraces,
	dashPeriod,
	wholeDashLength,
	listedTraces,
	selectEnvelope,
	traceStroke,
	type CurveTrace
} from './curve-traces.js';
import type {
	ChannelData,
	FRDataObject,
	FRDataPoint,
	SampleEnvelope
} from '#lib/types/data-types.js';
import { runShade } from '#lib/utils/curve-palette.js';

/**
 * "Which traces does this item draw?" — the one answer the engine, the labels
 * and the hover readout all read. Table cases over item shapes; that each
 * reader actually uses it is covered by their own specs.
 */

function channel(db: number): ChannelData {
	const data: FRDataPoint[] = [
		[20, db],
		[1000, db],
		[20000, db]
	];
	return { data, metadata: { minFreq: 20, maxFreq: 20000 } };
}

function envelope(upper: number, lower: number): SampleEnvelope {
	return {
		upper: channel(upper).data,
		lower: channel(lower).data
	};
}

function item(extra: Partial<FRDataObject> = {}): FRDataObject {
	return {
		uuid: 'a',
		type: 'phone',
		identifier: 'Phone A',
		channels: { L: channel(80), R: channel(78), AVG: channel(79) },
		dispChannel: ['AVG'],
		dispSuffix: '',
		colors: { L: '#ff0000', R: '#0000ff', AVG: '#00ff00' },
		dash: '',
		...extra
	};
}

/** A set with two labelled runs and an envelope — the fullest shape an item takes. */
function sampleSet(extra: Partial<FRDataObject> = {}): FRDataObject {
	return item({
		samples: [
			{ label: 'Center', L: channel(81), R: channel(79), AVG: channel(80) },
			{ label: 'Front', L: channel(83), R: channel(77), AVG: channel(80) }
		],
		envelope: { L: envelope(83, 81), R: envelope(79, 77), AVG: envelope(82, 78) },
		...extra
	});
}

const summary = (traces: CurveTrace[]) => traces.map((t) => `${t.kind}:${t.key}`);
/** Which curve a trace is, as the legend and the readout name it: the run, then the channel. */
const named = (t: CurveTrace) => {
	if (t.kind === 'run') return `${t.label}, ${t.channel}`;
	if (t.kind === 'main') return t.runLabel ? `${t.runLabel}, ${t.channel}` : t.channel;
	return null;
};

describe('curveTraces', () => {
	describe('an item with no sample set', () => {
		it('draws its displayed channels as main traces, in dispChannel order', () => {
			const traces = curveTraces(item({ dispChannel: ['R', 'L'] }), null);

			expect(summary(traces)).toEqual(['main:R', 'main:L']);
			expect(traces.map(named)).toEqual(['R', 'L']);
			expect(traces.map((t) => t.color)).toEqual(['#0000ff', '#ff0000']);
			expect(traces.every((t) => !t.ghost)).toBe(true);
		});

		it('binds the stored channel array as the trace data', () => {
			const phone = item();
			const [trace] = curveTraces(phone, null);
			expect(trace.kind === 'main' && trace.data).toBe(phone.channels.AVG!.data);
		});

		it('falls back to the AVG colour for a channel with none of its own', () => {
			const [trace] = curveTraces(item({ dispChannel: ['L'], colors: { AVG: '#00ff00' } }), null);
			expect(trace.color).toBe('#00ff00');
		});

		it('skips a dispChannel entry that has no data', () => {
			const phone = item({ dispChannel: ['L', 'R'], channels: { L: channel(80) } });
			expect(summary(curveTraces(phone, null))).toEqual(['main:L']);
		});
	});

	describe('a sample set', () => {
		it('draws only the fill for a fill-only set', () => {
			const traces = curveTraces(sampleSet({ showFill: true, showAvg: false }), null);

			expect(summary(traces)).toEqual(['fill:fill_AVG']);
			const fill = traces[0];
			expect(fill.kind === 'fill' && fill.channel).toBe('AVG');
			expect(fill.color).toBe('#00ff00');
			expect(fill.kind === 'fill' && fill.envelope.upper.length).toBeGreaterThan(0);
		});

		it('draws only runs for a runs-only set', () => {
			const traces = curveTraces(
				sampleSet({ showAvg: false, dispSamples: ['sample0_L', 'sample1_R'] }),
				null
			);

			expect(summary(traces)).toEqual(['run:sample0_L', 'run:sample1_R']);
			expect(traces.map(named)).toEqual(['Center, L', 'Front, R']);
			expect(traces.every((t) => !t.ghost)).toBe(true);
		});

		it('orders fill, then runs, then main traces', () => {
			const traces = curveTraces(
				sampleSet({ showFill: true, showAvg: true, dispSamples: ['sample1_AVG', 'sample0_AVG'] }),
				null
			);
			expect(summary(traces)).toEqual([
				'fill:fill_AVG',
				'run:sample1_AVG',
				'run:sample0_AVG',
				'main:AVG'
			]);
		});

		it("colours a run with a shade of its channel's colour, by its index in the set", () => {
			const traces = curveTraces(
				sampleSet({
					showAvg: false,
					dispSamples: ['sample1_L', 'sample0_L', 'sample1_R']
				}),
				null
			);
			expect(traces.map((t) => t.color)).toEqual([
				runShade('#ff0000', 1, 2),
				runShade('#ff0000', 0, 2),
				runShade('#0000ff', 1, 2)
			]);
			expect(new Set(traces.map((t) => t.color)).size).toBe(3);
		});

		it('shades the AVG colour for a run whose channel has none of its own', () => {
			const [trace] = curveTraces(
				sampleSet({ showAvg: false, dispSamples: ['sample0_L'], colors: { AVG: '#00ff00' } }),
				null
			);
			expect(trace.color).toBe(runShade('#00ff00', 0, 2));
		});

		it('leaves a single run in the channel colour as written', () => {
			const [trace] = curveTraces(
				item({ samples: [{ L: channel(81) }], showAvg: false, dispSamples: ['sample0_L'] }),
				null
			);
			expect(trace.color).toBe('#ff0000');
		});

		it('labels an unlabelled run with a 1-based ordinal', () => {
			const phone = item({ samples: [{ L: channel(81) }, { L: channel(83) }], showAvg: false });
			phone.dispSamples = ['sample1_L'];
			expect(named(curveTraces(phone, null)[0])).toBe('Sample 2, L');
		});

		it('draws no fill without an envelope, or when the picked envelope is empty', () => {
			expect(curveTraces(sampleSet({ showFill: true, envelope: undefined }), null)).toHaveLength(1);
			const empty = { upper: [], lower: [] };
			const bare = sampleSet({ showFill: true, envelope: { L: empty, R: empty, AVG: empty } });
			expect(summary(curveTraces(bare, null))).toEqual(['main:AVG']);
		});

		it('draws one fill per channel shown, each in its own colour', () => {
			const phone = sampleSet({ showFill: true, showAvg: false, dispChannel: ['L', 'R'] });
			const traces = curveTraces(phone, null);
			expect(summary(traces)).toEqual(['fill:fill_L', 'fill:fill_R']);
			expect(traces.map((t) => t.color)).toEqual(['#ff0000', '#0000ff']);
		});

		it('draws the fill only while showFill is on', () => {
			expect(summary(curveTraces(sampleSet({ showFill: false }), null))).toEqual(['main:AVG']);
		});

		it('keeps the main traces with showAvg true or absent, drops them when false', () => {
			expect(curveTraces(sampleSet({ showAvg: true }), null)).toHaveLength(1);
			expect(curveTraces(sampleSet({ showAvg: undefined }), null)).toHaveLength(1);
			expect(curveTraces(sampleSet({ showAvg: false }), null)).toHaveLength(0);
		});

		it('skips undrawable run keys: unparseable, past the set, or a channel the run lacks', () => {
			const phone = sampleSet({
				samples: [{ label: 'Only', L: channel(81) }],
				showAvg: false
			});
			phone.dispSamples = ['sample0_L', 'sample0_R', 'sample9_L', 'nonsense' as never];
			expect(summary(curveTraces(phone, null))).toEqual(['run:sample0_L']);
		});

		it('draws a run key listed twice once, as a hand-edited share link can carry it', () => {
			const phone = sampleSet({
				showAvg: false,
				dispSamples: ['sample0_L', 'sample0_L', 'sample0_R']
			});
			expect(summary(curveTraces(phone, null))).toEqual(['run:sample0_L', 'run:sample0_R']);
		});

		it('does not let an undrawable key stand in for a drawn trace', () => {
			const phone = sampleSet({ showFill: true, showAvg: false });
			phone.dispSamples = ['sample9_L'];
			expect(summary(curveTraces(phone, null))).toEqual(['fill:fill_AVG']);
		});
	});

	describe('the EQ source', () => {
		const eqAvg = { sample: null };

		it('ghosts the average and the fill when the average is the source', () => {
			const traces = curveTraces(
				sampleSet({ showFill: true, dispSamples: ['sample0_AVG'] }),
				eqAvg
			);

			expect(summary(traces)).toEqual(['fill:fill_AVG', 'run:sample0_AVG', 'main:AVG']);
			expect(traces.map((t) => t.ghost)).toEqual([true, false, true]);
			const main = traces[2];
			expect(named(main)).toBe('AVG');
			expect(main.kind === 'main' && main.fromRun).toBe(false);
		});

		it('draws the source run in place of the average, ghosted and named by the run', () => {
			const phone = sampleSet({ dispChannel: ['L', 'R'] });
			const traces = curveTraces(phone, { sample: { index: 1, variant: '' } });

			expect(traces.map(named)).toEqual(['Front, L', 'Front, R']);
			expect(traces.every((t) => t.ghost && t.kind === 'main' && t.fromRun)).toBe(true);
			const [l] = traces;
			expect(l.kind === 'main' && l.data).toBe(phone.samples![1].L!.data);
		});

		it('still draws the run with the average toggled off', () => {
			const traces = curveTraces(sampleSet({ showAvg: false }), {
				sample: { index: 0, variant: '' }
			});
			expect(summary(traces)).toEqual(['main:AVG']);
			expect(traces[0].ghost).toBe(true);
			expect(named(traces[0])).toBe('Center, AVG');
		});

		it('names an unlabelled source run by its ordinal', () => {
			const phone = item({ samples: [{ AVG: channel(70) }, { AVG: channel(71) }] });
			const [trace] = curveTraces(phone, { sample: { index: 1, variant: '' } });
			expect(named(trace)).toBe('Sample 2, AVG');
		});

		it('skips a channel the source run lacks, rather than drawing the average there', () => {
			const phone = item({
				dispChannel: ['L', 'AVG'],
				samples: [{ AVG: channel(70) }]
			});
			const traces = curveTraces(phone, { sample: { index: 0, variant: '' } });
			expect(summary(traces)).toEqual(['main:AVG']);
		});

		it('reads a stale pick as the average', () => {
			const phone = sampleSet({ dispSuffix: 'Modded' });
			const traces = curveTraces(phone, { sample: { index: 0, variant: 'Stock' } });

			expect(traces).toHaveLength(1);
			expect(traces[0].ghost).toBe(true);
			expect(traces[0].kind === 'main' && traces[0].data).toBe(phone.channels.AVG!.data);
			expect(named(traces[0])).toBe('AVG');
		});

		it('leaves the average-off set empty for a stale pick', () => {
			const phone = sampleSet({ showAvg: false });
			expect(curveTraces(phone, { sample: { index: 5, variant: '' } })).toHaveLength(0);
		});

		it('keeps the run traces un-ghosted next to a ghosted source run', () => {
			const traces = curveTraces(sampleSet({ dispSamples: ['sample0_AVG'] }), {
				sample: { index: 0, variant: '' }
			});
			expect(summary(traces)).toEqual(['run:sample0_AVG', 'main:AVG']);
			expect(traces.map((t) => t.ghost)).toEqual([false, true]);
		});

		it('ghosts an inserted-phone that is the source, like a phone', () => {
			const [trace] = curveTraces(item({ type: 'inserted-phone' }), eqAvg);
			expect(trace.ghost).toBe(true);
		});

		it('does not ghost an inserted-phone when it is not the source', () => {
			const [trace] = curveTraces(item({ type: 'inserted-phone' }), null);
			expect(trace.ghost).toBe(false);
		});

		it('does not ghost a target', () => {
			const [trace] = curveTraces(item({ type: 'target', channels: { AVG: channel(75) } }), eqAvg);
			expect(trace.ghost).toBe(false);
		});
	});

	describe('targets', () => {
		it('draws one AVG main trace in the target colour', () => {
			const traces = curveTraces(
				item({
					type: 'target',
					identifier: 'Harman',
					adjustmentLabel: '(Tilt: -1dB/oct)',
					channels: { AVG: channel(75) },
					colors: { AVG: '#666666' }
				}),
				null
			);

			expect(summary(traces)).toEqual(['main:AVG']);
			expect(traces[0].color).toBe('#666666');
		});

		it('falls back to the base content colour', () => {
			const [trace] = curveTraces(
				item({ type: 'target', channels: { AVG: channel(75) }, colors: {} as never }),
				null
			);
			expect(trace.color).toBe('var(--color-base-content)');
		});

		it('draws an uploaded target by the same rule, whatever dispChannel names', () => {
			const traces = curveTraces(
				item({
					type: 'inserted-target',
					identifier: 'Mine',
					channels: { AVG: channel(75), L: channel(70) },
					dispChannel: ['L', 'R']
				}),
				null
			);
			expect(summary(traces)).toEqual(['main:AVG']);
		});

		it('ignores sample-set fields', () => {
			const traces = curveTraces(
				sampleSet({
					type: 'target',
					channels: { AVG: channel(75) },
					showFill: true,
					showAvg: false,
					dispSamples: ['sample0_L']
				}),
				null
			);
			expect(summary(traces)).toEqual(['main:AVG']);
		});

		it('draws nothing for a target with no AVG data', () => {
			expect(curveTraces(item({ type: 'target', channels: {} }), null)).toEqual([]);
		});
	});

	describe('other item types', () => {
		it.each(['eq', 'inserted-phone', 'inserted-eq'] as const)(
			'%s follows the phone rule over its dispChannel',
			(type) => {
				const traces = curveTraces(item({ type, dispChannel: ['L', 'R'] }), null);
				expect(summary(traces)).toEqual(['main:L', 'main:R']);
			}
		);
	});

	it('does not filter hidden items', () => {
		expect(curveTraces(item({ hidden: true }), null)).toHaveLength(1);
	});
});

describe('listedTraces', () => {
	it('lists main traces then runs, and leaves the fill out', () => {
		const traces = curveTraces(
			sampleSet({ showFill: true, dispSamples: ['sample0_L'], dispChannel: ['L', 'R'] }),
			null
		);
		expect(summary(listedTraces(traces))).toEqual(['main:L', 'main:R', 'run:sample0_L']);
	});

	describe('when the EQ source run is also shown as a run', () => {
		const pick = { sample: { index: 0, variant: '' } };

		it('draws both traces but lists the run once', () => {
			const traces = curveTraces(sampleSet({ dispSamples: ['sample0_AVG'] }), pick);

			expect(summary(traces)).toEqual(['run:sample0_AVG', 'main:AVG']);
			expect(summary(listedTraces(traces))).toEqual(['run:sample0_AVG']);
		});

		it('lists the run once when a share link names it by an alias of its key', () => {
			const set = sampleSet({ dispSamples: ['sample00_AVG' as never, 'sample0_AVG'] });
			const traces = curveTraces(set, pick);

			expect(summary(traces)).toEqual(['run:sample0_AVG', 'main:AVG']);
			expect(summary(listedTraces(traces))).toEqual(['run:sample0_AVG']);
		});

		it('lists the ghost row when that run is not shown as a run', () => {
			const traces = curveTraces(sampleSet({ dispSamples: ['sample1_AVG'] }), pick);

			expect(summary(listedTraces(traces))).toEqual(['main:AVG', 'run:sample1_AVG']);
		});

		it('lists the ghost row when the run is shown on another channel only', () => {
			const traces = curveTraces(sampleSet({ dispSamples: ['sample0_L'] }), pick);

			expect(summary(listedTraces(traces))).toEqual(['main:AVG', 'run:sample0_L']);
		});

		it('drops only the channel that is also a run', () => {
			const traces = curveTraces(
				sampleSet({ dispChannel: ['L', 'R'], dispSamples: ['sample0_R'] }),
				pick
			);
			expect(summary(listedTraces(traces))).toEqual(['main:L', 'run:sample0_R']);
		});

		it('keeps an ordinary average that merely shares a channel with a run', () => {
			const traces = curveTraces(sampleSet({ dispSamples: ['sample0_AVG'] }), null);
			expect(summary(listedTraces(traces))).toEqual(['main:AVG', 'run:sample0_AVG']);
		});
	});
});

describe('selectEnvelope', () => {
	const empty = { upper: [], lower: [] };

	it('is empty without an envelope', () => {
		expect(selectEnvelope(item(), 'AVG')).toEqual(empty);
	});

	it("uses a side's own band", () => {
		const phone = sampleSet();
		expect(selectEnvelope(phone, 'L')).toBe(phone.envelope!.L);
		expect(selectEnvelope(phone, 'R')).toBe(phone.envelope!.R);
	});

	it('averages the L and R bands for AVG, so a channel imbalance does not widen it', () => {
		// Both sides vary by 2 dB, 20 dB apart.
		const phone = sampleSet({
			envelope: { L: envelope(91, 89), R: envelope(71, 69), AVG: envelope(80, 80) }
		});
		const picked = selectEnvelope(phone, 'AVG');
		expect(picked.upper[0][1]).toBe(81);
		expect(picked.lower[0][1]).toBe(79);
	});

	it('is empty for AVG when only one of two measured sides has a band', () => {
		const phone = sampleSet({ envelope: { L: envelope(91, 89), R: empty, AVG: empty } });
		expect(selectEnvelope(phone, 'AVG')).toEqual(empty);
		expect(selectEnvelope(phone, 'L')).toBe(phone.envelope!.L);
	});

	it('falls back for AVG to the one band there is, in a set with one side', () => {
		const right = sampleSet({
			channels: { R: channel(0) },
			envelope: { L: empty, R: envelope(2, -2), AVG: empty }
		});
		expect(selectEnvelope(right, 'AVG')).toBe(right.envelope!.R);
		const avg = sampleSet({
			channels: { AVG: channel(0) },
			envelope: { L: empty, R: empty, AVG: envelope(2, -2) }
		});
		expect(selectEnvelope(avg, 'AVG')).toBe(avg.envelope!.AVG);
	});
});

describe('traceStroke', () => {
	const style = { phoneThickness: 2, targetThickness: 1, fillOpacity: 0.3 };

	/** The stroke of every trace `obj` draws, as the engine and the legend both read it. */
	function strokes(obj: FRDataObject, eq: { sample: null } | null = null) {
		const traces = curveTraces(obj, eq);
		const ctx = { traces, eqSource: eq !== null };
		return traces.map((t) => ({ key: t.key, ...traceStroke(obj, t, ctx, style) }));
	}

	it('draws a phone solid at the phone thickness', () => {
		expect(strokes(item())).toEqual([{ key: 'AVG', width: 2, dash: '1 0', opacity: 1 }]);
	});

	it('draws a target at the target thickness with its own dash, or 4 4 when it has none', () => {
		const target = item({ type: 'target', channels: { AVG: channel(75) } });
		expect(strokes(target)).toEqual([{ key: 'AVG', width: 1, dash: '4 4', opacity: 1 }]);
		expect(strokes({ ...target, dash: '24 6 3 6' })[0].dash).toBe('24 6 3 6');
	});

	it('keeps a phone dash as written', () => {
		expect(strokes(item({ dash: '6 2' }))[0].dash).toBe('6 2');
	});

	it('draws runs thinner, at half strength behind their average', () => {
		const set = sampleSet({ dispSamples: ['sample0_AVG'] });
		expect(strokes(set)).toEqual([
			{ key: 'sample0_AVG', width: 1.2, dash: '1 0', opacity: 0.5 },
			{ key: 'AVG', width: 2, dash: '1 0', opacity: 1 }
		]);
	});

	it('draws runs at full strength with the average off, but not as the EQ source', () => {
		const set = sampleSet({ dispSamples: ['sample0_AVG'], showAvg: false });
		expect(strokes(set)[0].opacity).toBe(1);
		expect(strokes(set, { sample: null })[0].opacity).toBe(0.5);
	});

	it('dims the EQ "before" curve and its fill', () => {
		const set = sampleSet({ showFill: true });
		expect(strokes(set, { sample: null })).toEqual([
			{ key: 'fill_AVG', width: 1, dash: '1 0', opacity: 0.35 },
			{ key: 'AVG', width: 2, dash: '1 0', opacity: 0.35 }
		]);
	});
});

describe('dashPeriod', () => {
	it.each([
		['1 0', 0],
		['', 0],
		['4 4', 8],
		['24 6 3 6', 39],
		['4,2', 6],
		['5', 10],
		['6 2 3', 22],
		['4px 2px', 6],
		['4PX,2', 6]
	])('reads %j as %d', (dash, period) => {
		expect(dashPeriod(dash)).toBe(period);
	});
});

describe('wholeDashLength', () => {
	it.each([
		// Solid: the least asked for.
		['1 0', 17.6, 38.5, 17.6],
		// One repeat, less the gap it ends on.
		['8 5 2 5 6 5', 17.6, 38.5, 26],
		// The fewest repeats that reach the least.
		['4 4', 17.6, 38.5, 20],
		['5', 17.6, 38.5, 25],
		// Those would pass the most: as many as fit.
		['12 10', 17.6, 38.5, 34],
		['4 4', 39, 39, 36],
		// Not one repeat fits.
		['40 20', 17.6, 38.5, 38.5]
	])('draws %j from %d to %d as %d', (dash, min, max, length) => {
		expect(wholeDashLength(dash, min, max)).toBeCloseTo(length);
	});
});
