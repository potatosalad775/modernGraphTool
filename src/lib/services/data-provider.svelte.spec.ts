import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { dataProvider } from './data-provider.svelte.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { graphStore } from '#lib/stores/graph-store.svelte.js';
import { targetAdjustmentStore } from '#lib/stores/target-adjustment-store.svelte.js';
import { commandHistory } from './command-history.svelte.js';
import { toast } from '#lib/services/toast.js';
import { baseline } from '#lib/graph/baseline.js';
import FRParser, { type FRParseResult } from '#lib/utils/fr-parser.js';
import MetadataParser from '#lib/utils/metadata-parser.js';
import { DataProcessor } from '#lib/utils/data-processor.js';
import type {
	FRDataObject,
	FRDataPoint,
	ParsedFRData,
	PhoneMetadata,
	PhoneFileVariant,
	SampleData
} from '#lib/types/data-types.js';

/** Generate synthetic FR data points spanning 20–20kHz at 1/48-octave spacing */
function makeFRPoints(baseDb = 80, count = 480): FRDataPoint[] {
	const step = Math.pow(2, 1 / 48);
	let freq = 20;
	const data: FRDataPoint[] = [];
	for (let i = 0; i < count; i++) {
		data.push([freq, baseDb + Math.sin(i * 0.1) * 3]);
		freq *= step;
	}
	return data;
}

function makeFRDataObject(uuid: string, overrides: Partial<FRDataObject> = {}): FRDataObject {
	return {
		uuid,
		type: 'phone',
		identifier: `Brand Phone-${uuid}`,
		channels: {
			L: { data: [[1000, 80]], metadata: { minFreq: 20, maxFreq: 20000 } },
			R: { data: [[1000, 78]], metadata: { minFreq: 20, maxFreq: 20000 } },
			AVG: { data: [[1000, 79]], metadata: { minFreq: 20, maxFreq: 20000 } }
		},
		dispChannel: ['AVG'],
		dispSuffix: '',
		colors: { L: '#ff0000', R: '#0000ff', AVG: '#00ff00' },
		dash: '1 0',
		...overrides
	};
}

function makeFullChannelData(baseDb = 80) {
	return {
		L: { data: makeFRPoints(baseDb), metadata: { minFreq: 20, maxFreq: 20000 } },
		R: { data: makeFRPoints(baseDb - 2), metadata: { minFreq: 20, maxFreq: 20000 } },
		AVG: { data: makeFRPoints(baseDb - 1), metadata: { minFreq: 20, maxFreq: 20000 } }
	};
}

function makeTargetObject(uuid: string, overrides: Partial<FRDataObject> = {}): FRDataObject {
	return makeFRDataObject(uuid, {
		type: 'target',
		identifier: `Test Target-${uuid}`,
		channels: {
			AVG: { data: makeFRPoints(75), metadata: { minFreq: 20, maxFreq: 20000 } }
		},
		colors: { AVG: '#666666' },
		dash: '4 4',
		...overrides
	});
}

/** One `PhoneFileVariant` entry, with the L/R file reference filled in. */
function phoneFile(base: string, suffix: string): PhoneFileVariant {
	return {
		suffix,
		fullName: suffix ? `${base} ${suffix}` : base,
		fileName: base,
		files: { L: `${base} L.txt`, R: `${base} R.txt` }
	};
}

/** A two-run labelled sample set with its envelope, as an FRDataObject fragment. */
function makeSampleSet(overrides: Partial<FRDataObject> = {}): Partial<FRDataObject> {
	return {
		samples: [
			{
				label: 'Sample A',
				L: { data: makeFRPoints(80), metadata: { minFreq: 20, maxFreq: 20000 } },
				R: { data: makeFRPoints(78), metadata: { minFreq: 20, maxFreq: 20000 } },
				AVG: { data: makeFRPoints(79), metadata: { minFreq: 20, maxFreq: 20000 } }
			},
			{
				label: 'Sample B',
				L: { data: makeFRPoints(82), metadata: { minFreq: 20, maxFreq: 20000 } },
				R: { data: makeFRPoints(80), metadata: { minFreq: 20, maxFreq: 20000 } },
				AVG: { data: makeFRPoints(81), metadata: { minFreq: 20, maxFreq: 20000 } }
			}
		],
		envelope: {
			L: { upper: makeFRPoints(82), lower: makeFRPoints(80) },
			R: { upper: makeFRPoints(80), lower: makeFRPoints(78) },
			AVG: { upper: makeFRPoints(81), lower: makeFRPoints(79) }
		},
		showFill: true,
		showAvg: true,
		...overrides
	};
}

describe('DataProvider', () => {
	beforeEach(() => {
		frStore.clear();
		commandHistory.clear();
		graphStore.baselineUUID = null;
		graphStore.baselineMode = 'off';
	});

	// ── Read helpers ─────────────────────────────────────────────────────────

	describe('isFRDataLoaded', () => {
		it('returns true when identifier matches', () => {
			frStore.set('a', makeFRDataObject('a'));
			expect(dataProvider.isFRDataLoaded('phone', 'Brand Phone-a')).toBe(true);
		});

		it('returns false when identifier not found', () => {
			expect(dataProvider.isFRDataLoaded('phone', 'Unknown Phone')).toBe(false);
		});

		it('returns true when identifier and suffix both match', () => {
			frStore.set('a', makeFRDataObject('a', { dispSuffix: 'v2' }));
			expect(dataProvider.isFRDataLoaded('phone', 'Brand Phone-a', 'v2')).toBe(true);
		});

		it('returns false when identifier matches but suffix does not', () => {
			frStore.set('a', makeFRDataObject('a', { dispSuffix: 'v2' }));
			expect(dataProvider.isFRDataLoaded('phone', 'Brand Phone-a', 'v3')).toBe(false);
		});

		it('returns true when suffix is not specified (any suffix matches)', () => {
			frStore.set('a', makeFRDataObject('a', { dispSuffix: 'v2' }));
			expect(dataProvider.isFRDataLoaded('phone', 'Brand Phone-a')).toBe(true);
		});
	});

	// ── Remove ───────────────────────────────────────────────────────────────

	describe('removeFRData', () => {
		it('removes entry matching identifier', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.removeFRData('phone', 'Brand Phone-a');
			expect(frStore.has('a')).toBe(false);
		});

		it('does nothing when identifier not found', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.removeFRData('phone', 'Unknown');
			expect(frStore.has('a')).toBe(true);
		});

		it('only removes first match', () => {
			frStore.set('a', makeFRDataObject('a', { identifier: 'Same' }));
			frStore.set('b', makeFRDataObject('b', { identifier: 'Same' }));
			dataProvider.removeFRData('phone', 'Same');
			// One removed, one remains
			expect(frStore.size).toBe(1);
		});
	});

	describe('removeFRDataWithUUID', () => {
		it('removes entry by UUID', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.removeFRDataWithUUID('phone', 'a');
			expect(frStore.has('a')).toBe(false);
		});

		it('does nothing when UUID not found', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.removeFRDataWithUUID('phone', 'nonexistent');
			expect(frStore.has('a')).toBe(true);
		});
	});

	// ── Field updates ────────────────────────────────────────────────────────

	describe('updateDisplayChannel', () => {
		it('updates dispChannel for existing UUID', () => {
			frStore.set('a', makeFRDataObject('a', { dispChannel: ['AVG'] }));
			dataProvider.updateDisplayChannel('a', ['L', 'R']);
			expect(frStore.get('a')!.dispChannel).toEqual(['L', 'R']);
		});

		it('does nothing for non-existent UUID', () => {
			dataProvider.updateDisplayChannel('nonexistent', ['L']);
			expect(frStore.size).toBe(0);
		});
	});

	describe('updateColors', () => {
		it('updates colors for existing UUID', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.updateColors('a', { AVG: '#ffffff' });
			expect(frStore.get('a')!.colors.AVG).toBe('#ffffff');
		});

		it('does nothing for non-existent UUID', () => {
			dataProvider.updateColors('nonexistent', { AVG: '#fff' });
			expect(frStore.size).toBe(0);
		});
	});

	describe('updateDashPattern', () => {
		it('updates dash pattern for existing UUID', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.updateDashPattern('a', '5 5');
			expect(frStore.get('a')!.dash).toBe('5 5');
		});

		it('does nothing for non-existent UUID', () => {
			dataProvider.updateDashPattern('nonexistent', '5 5');
			expect(frStore.size).toBe(0);
		});
	});

	describe('updateVisibility', () => {
		it('sets hidden to true', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.updateVisibility('a', true);
			expect(frStore.get('a')!.hidden).toBe(true);
		});

		it('sets hidden to false', () => {
			frStore.set('a', makeFRDataObject('a', { hidden: true }));
			dataProvider.updateVisibility('a', false);
			expect(frStore.get('a')!.hidden).toBe(false);
		});

		it('does nothing for non-existent UUID', () => {
			dataProvider.updateVisibility('nonexistent', true);
			expect(frStore.size).toBe(0);
		});
	});

	describe('updateYOffset', () => {
		it('sets y-offset', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.updateYOffset('a', 5);
			expect(frStore.get('a')!.yOffset).toBe(5);
		});

		it('supports negative offsets', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.updateYOffset('a', -3);
			expect(frStore.get('a')!.yOffset).toBe(-3);
		});

		it('does nothing for non-existent UUID', () => {
			dataProvider.updateYOffset('nonexistent', 5);
			expect(frStore.size).toBe(0);
		});
	});

	// ── Undo / Redo integration ──────────────────────────────────────────────

	describe('undo/redo integration', () => {
		it('undoes a remove operation (restores entry)', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.removeFRDataWithUUID('phone', 'a');
			expect(frStore.has('a')).toBe(false);

			commandHistory.undo(frStore);
			expect(frStore.has('a')).toBe(true);
			expect(frStore.get('a')!.identifier).toBe('Brand Phone-a');
		});

		it('undoes a visibility update', () => {
			frStore.set('a', makeFRDataObject('a', { hidden: false }));
			dataProvider.updateVisibility('a', true);
			expect(frStore.get('a')!.hidden).toBe(true);

			commandHistory.undo(frStore);
			expect(frStore.get('a')!.hidden).toBe(false);
		});

		it('undoes a color update', () => {
			frStore.set('a', makeFRDataObject('a', { colors: { AVG: '#00ff00' } }));
			dataProvider.updateColors('a', { AVG: '#ffffff' });
			expect(frStore.get('a')!.colors.AVG).toBe('#ffffff');

			commandHistory.undo(frStore);
			expect(frStore.get('a')!.colors.AVG).toBe('#00ff00');
		});

		it('undoes a y-offset update', () => {
			frStore.set('a', makeFRDataObject('a', { yOffset: 0 }));
			dataProvider.updateYOffset('a', 10);
			commandHistory.undo(frStore);
			expect(frStore.get('a')!.yOffset).toBe(0);
		});

		it('redoes after undo', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.updateVisibility('a', true);
			commandHistory.undo(frStore);
			expect(frStore.get('a')!.hidden).toBe(false);

			commandHistory.redo(frStore);
			expect(frStore.get('a')!.hidden).toBe(true);
		});

		it('supports multi-step undo in LIFO order', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.updateVisibility('a', true);
			dataProvider.updateYOffset('a', 5);
			dataProvider.updateColors('a', { AVG: '#000000' });

			commandHistory.undo(frStore); // undo colors
			expect(frStore.get('a')!.colors.AVG).toBe('#00ff00');

			commandHistory.undo(frStore); // undo yOffset
			expect(frStore.get('a')!.yOffset).toBe(0);

			commandHistory.undo(frStore); // undo visibility
			expect(frStore.get('a')!.hidden).toBe(false);
		});
	});

	// ── Sample display ───────────────────────────────────────────────────

	describe('updateSampleDisplay', () => {
		const withSamples = (overrides: Partial<FRDataObject> = {}) =>
			makeFRDataObject('a', {
				samples: [
					{ L: { data: [[1000, 80]], metadata: { minFreq: 20, maxFreq: 20000 } } },
					{ L: { data: [[1000, 82]], metadata: { minFreq: 20, maxFreq: 20000 } } }
				],
				dispSamples: [],
				...overrides
			});

		it('sets dispSamples on a loaded phone', () => {
			frStore.set('a', withSamples());
			dataProvider.updateSampleDisplay('a', ['sample0_L', 'sample1_L']);
			expect(frStore.get('a')!.dispSamples).toEqual(['sample0_L', 'sample1_L']);
		});

		it('does nothing for non-existent UUID', () => {
			dataProvider.updateSampleDisplay('nonexistent', ['sample0_L']);
			expect(frStore.size).toBe(0);
		});

		it('can clear the run picks (set to empty array)', () => {
			frStore.set('a', withSamples({ dispSamples: ['sample0_L', 'sample0_R'] }));
			dataProvider.updateSampleDisplay('a', []);
			expect(frStore.get('a')!.dispSamples).toEqual([]);
		});

		it('is undoable', () => {
			frStore.set('a', withSamples({ dispSamples: ['sample0_L'] }));
			dataProvider.updateSampleDisplay('a', ['sample0_L', 'sample1_L']);
			expect(frStore.get('a')!.dispSamples).toEqual(['sample0_L', 'sample1_L']);

			commandHistory.undo(frStore);
			expect(frStore.get('a')!.dispSamples).toEqual(['sample0_L']);
		});

		it('is safe to set on a phone without sample data', () => {
			frStore.set('a', makeFRDataObject('a'));
			dataProvider.updateSampleDisplay('a', ['sample0_L']);
			expect(frStore.get('a')!.dispSamples).toEqual(['sample0_L']);
		});

		it('sets the fill and average toggles when given', () => {
			frStore.set('a', withSamples({ showFill: false, showAvg: true }));
			dataProvider.updateSampleDisplay('a', ['sample0_AVG'], true, false);
			expect(frStore.get('a')!.showFill).toBe(true);
			expect(frStore.get('a')!.showAvg).toBe(false);
		});

		it('leaves the toggles alone when the caller only changes run picks', () => {
			// The selector calls this on every checkbox tick without restating the
			// other two toggles — they must not silently reset.
			frStore.set('a', withSamples({ showFill: true, showAvg: false }));
			dataProvider.updateSampleDisplay('a', ['sample0_AVG']);
			expect(frStore.get('a')!.showFill).toBe(true);
			expect(frStore.get('a')!.showAvg).toBe(false);
		});

		it('can hide the average — impossible for multi-sample before unification', () => {
			frStore.set('a', withSamples({ showAvg: true }));
			dataProvider.updateSampleDisplay('a', [], false, false);
			expect(frStore.get('a')!.showAvg).toBe(false);
		});

		it('restores all three fields on undo', () => {
			frStore.set('a', withSamples({ dispSamples: ['sample0_L'], showFill: true, showAvg: true }));
			dataProvider.updateSampleDisplay('a', ['sample1_R'], false, false);
			commandHistory.undo(frStore);
			expect(frStore.get('a')!.dispSamples).toEqual(['sample0_L']);
			expect(frStore.get('a')!.showFill).toBe(true);
			expect(frStore.get('a')!.showAvg).toBe(true);
		});
	});

	// ── renormalizeAll ───────────────────────────────────────────────────

	describe('renormalizeAll', () => {
		it('re-normalizes all entries in frStore', () => {
			frStore.set(
				'a',
				makeFRDataObject('a', {
					channels: { AVG: { data: makeFRPoints(80), metadata: { minFreq: 20, maxFreq: 20000 } } }
				})
			);
			const beforeDb = frStore.get('a')!.channels.AVG!.data[100][1];
			graphStore.normType = 'Avg';
			dataProvider.renormalizeAll();
			const afterDb = frStore.get('a')!.channels.AVG!.data[100][1];
			// Avg normalization shifts values relative to mean — should differ from raw
			expect(afterDb).not.toBe(beforeDb);
		});

		it('preserves run labels and display toggles during renormalization', () => {
			frStore.set(
				'p',
				makeFRDataObject('p', {
					channels: makeFullChannelData(),
					...makeSampleSet(),
					dispSamples: ['sample0_AVG'],
					showAvg: false
				})
			);
			dataProvider.renormalizeAll();
			const updated = frStore.get('p')!;
			expect(updated.samples).toHaveLength(2);
			expect(updated.samples!.map((s) => s.label)).toEqual(['Sample A', 'Sample B']);
			expect(updated.showFill).toBe(true);
			expect(updated.showAvg).toBe(false);
			expect(updated.dispSamples).toEqual(['sample0_AVG']);
		});

		it('rebuilds the envelope from the renormalized runs', () => {
			// A stale envelope would no longer bound the runs it is drawn around.
			frStore.set(
				'p',
				makeFRDataObject('p', { channels: makeFullChannelData(), ...makeSampleSet() })
			);
			graphStore.normType = 'Hz';
			graphStore.normHzValue = 1000;
			dataProvider.renormalizeAll();

			const { samples, envelope } = frStore.get('p')!;
			const n = samples![0].L!.data.length;
			for (let k = 0; k < n; k++) {
				const values = samples!.map((s) => s.L!.data[k][1]);
				expect(envelope!.L.upper[k][1]).toBeCloseTo(Math.max(...values), 6);
				expect(envelope!.L.lower[k][1]).toBeCloseTo(Math.min(...values), 6);
			}
		});

		it('clears command history after renormalization', () => {
			frStore.set('a', makeFRDataObject('a', { channels: makeFullChannelData() }));
			dataProvider.updateYOffset('a', 5);
			expect(commandHistory.canUndo).toBe(true);
			dataProvider.renormalizeAll();
			expect(commandHistory.canUndo).toBe(false);
		});

		// 'withoutAdjustment' baselines read the target's unadjustedChannels, which must
		// also track the current normalization — otherwise the baseline and the curves
		// would sit at different reference points, producing a constant-dB drift after
		// any normalization change.
		it('keeps unadjustedChannels aligned with the current normalization', () => {
			const originalAvg = makeFRPoints(75);
			frStore.set(
				't',
				makeTargetObject('t', {
					channels: { AVG: { data: originalAvg, metadata: { minFreq: 20, maxFreq: 20000 } } },
					unadjustedChannels: {
						AVG: {
							data: originalAvg.map(([f, d]) => [f, d]),
							metadata: { minFreq: 20, maxFreq: 20000 }
						}
					}
				})
			);

			graphStore.normType = 'Hz';
			graphStore.normHzValue = 1000;
			dataProvider.renormalizeAll();

			const normalizedFr = frStore.get('t')!.channels.AVG!.data;
			const normalizedOriginal = frStore.get('t')!.unadjustedChannels!.AVG!.data;
			for (let i = 0; i < normalizedFr.length; i++) {
				expect(normalizedOriginal[i][0]).toBe(normalizedFr[i][0]);
				expect(normalizedOriginal[i][1]).toBeCloseTo(normalizedFr[i][1], 10);
			}
		});

		// Sample runs are anchored to a single pooled L+R mean, so every pairwise
		// value difference — within a channel, across runs, and between L & R
		// at any frequency — must stay constant when the user changes
		// normalization. This covers both the per-channel envelope spread and
		// the combined L+R envelope used when displaying both channels.
		it('preserves run deltas across normalization changes', () => {
			frStore.set(
				'p',
				makeFRDataObject('p', { channels: makeFullChannelData(), ...makeSampleSet() })
			);

			const snapshotDeltas = () => {
				const samples = frStore.get('p')!.samples!;
				const env = frStore.get('p')!.envelope!;
				const n = samples[0].L!.data.length;
				const lSpan = new Array(n);
				const rSpan = new Array(n);
				const combinedSpan = new Array(n);
				const lrGap = new Array(n);
				for (let k = 0; k < n; k++) {
					lSpan[k] = env.L.upper[k][1] - env.L.lower[k][1];
					rSpan[k] = env.R.upper[k][1] - env.R.lower[k][1];
					// Combined upper/lower = max/min across L and R at bin k
					// (mirrors combineEnvelopes in curve-traces.ts).
					const up = Math.max(env.L.upper[k][1], env.R.upper[k][1]);
					const lo = Math.min(env.L.lower[k][1], env.R.lower[k][1]);
					combinedSpan[k] = up - lo;
					// Run-0 L minus run-0 R gap — another invariant under
					// pooled anchoring.
					lrGap[k] = samples[0].L!.data[k][1] - samples[0].R!.data[k][1];
				}
				return { lSpan, rSpan, combinedSpan, lrGap };
			};

			graphStore.normType = 'Hz';
			graphStore.normHzValue = 60;
			dataProvider.renormalizeAll();
			const bass = snapshotDeltas();

			graphStore.normHzValue = 6000;
			dataProvider.renormalizeAll();
			const treble = snapshotDeltas();

			graphStore.normType = 'Avg';
			dataProvider.renormalizeAll();
			const avg = snapshotDeltas();

			expect(treble.lSpan).toHaveLength(bass.lSpan.length);
			for (let k = 0; k < bass.lSpan.length; k++) {
				expect(treble.lSpan[k]).toBeCloseTo(bass.lSpan[k], 6);
				expect(treble.rSpan[k]).toBeCloseTo(bass.rSpan[k], 6);
				expect(treble.combinedSpan[k]).toBeCloseTo(bass.combinedSpan[k], 6);
				expect(treble.lrGap[k]).toBeCloseTo(bass.lrGap[k], 6);

				expect(avg.lSpan[k]).toBeCloseTo(bass.lSpan[k], 6);
				expect(avg.rSpan[k]).toBeCloseTo(bass.rSpan[k], 6);
				expect(avg.combinedSpan[k]).toBeCloseTo(bass.combinedSpan[k], 6);
				expect(avg.lrGap[k]).toBeCloseTo(bass.lrGap[k], 6);
			}
			expect(Math.max(...bass.combinedSpan)).toBeGreaterThan(0);
		});

		// Under Hz normalization, the pooled L+R run mean — not each channel
		// independently — reads 0 dB at the reference frequency. This is the
		// single vertical anchor shared by every run value.
		it('positions the pooled mean at 0 dB at the Hz reference', () => {
			frStore.set(
				'p',
				makeFRDataObject('p', { channels: makeFullChannelData(), ...makeSampleSet() })
			);

			graphStore.normType = 'Hz';
			graphStore.normHzValue = 1000;
			dataProvider.renormalizeAll();
			const samples = frStore.get('p')!.samples!;

			const pts = samples[0].L!.data;
			let nearest = 0;
			for (let i = 0; i < pts.length; i++) {
				if (Math.abs(pts[i][0] - 1000) < Math.abs(pts[nearest][0] - 1000)) nearest = i;
			}

			// Pooled mean at reference bin across all L and R run values.
			let sum = 0;
			let count = 0;
			for (const s of samples) {
				if (s.L) {
					sum += s.L.data[nearest][1];
					count++;
				}
				if (s.R) {
					sum += s.R.data[nearest][1];
					count++;
				}
			}
			const pooledAtRef = sum / count;
			expect(pooledAtRef).toBeCloseTo(0, 1);
		});
	});

	// ── Fill-only phone edge cases ──────────────────────────────────────
	//
	// `hptfOnly` used to be a field of its own; it is now simply `showAvg: false`,
	// which is why these all assert the flag survives unrelated field updates.

	describe('phone drawn as a fill only', () => {
		it('stores a set with the average off and no main channels', () => {
			frStore.set(
				'h',
				makeFRDataObject('h', {
					channels: {},
					...makeSampleSet({ showAvg: false }),
					dispSamples: []
				})
			);
			const data = frStore.get('h')!;
			expect(data.showAvg).toBe(false);
			expect(Object.keys(data.channels)).toHaveLength(0);
			expect(data.samples).toHaveLength(2);
			expect(data.envelope!.AVG.upper.length).toBeGreaterThan(0);
		});

		it('preserves showAvg through visibility toggle', () => {
			frStore.set(
				'h',
				makeFRDataObject('h', { channels: {}, ...makeSampleSet({ showAvg: false }) })
			);
			dataProvider.updateVisibility('h', true);
			expect(frStore.get('h')!.showAvg).toBe(false);
			expect(frStore.get('h')!.samples).toBeDefined();
			dataProvider.updateVisibility('h', false);
			expect(frStore.get('h')!.showAvg).toBe(false);
		});

		it('preserves showAvg through y-offset update', () => {
			frStore.set(
				'h',
				makeFRDataObject('h', { channels: {}, ...makeSampleSet({ showAvg: false }) })
			);
			dataProvider.updateYOffset('h', 10);
			expect(frStore.get('h')!.showAvg).toBe(false);
			expect(frStore.get('h')!.yOffset).toBe(10);
		});

		it('preserves showAvg through color update', () => {
			frStore.set(
				'h',
				makeFRDataObject('h', { channels: {}, ...makeSampleSet({ showAvg: false }) })
			);
			dataProvider.updateColors('h', { AVG: '#ff0000' });
			expect(frStore.get('h')!.showAvg).toBe(false);
			expect(frStore.get('h')!.colors.AVG).toBe('#ff0000');
		});
	});

	// ── Unadjusted channels coordination ────────────────────────────────

	describe('unadjusted channels coordination', () => {
		it('unadjustedChannels is independent of the drawn channels', () => {
			const targetData: ParsedFRData = {
				AVG: { data: makeFRPoints(75), metadata: { minFreq: 20, maxFreq: 20000 } }
			};
			frStore.set('t', makeTargetObject('t', { unadjustedChannels: targetData }));
			expect(frStore.get('t')!.unadjustedChannels).toBe(targetData);

			// Replacing the drawn channels should not affect unadjustedChannels
			frStore.set('t', {
				...frStore.get('t')!,
				channels: { AVG: { data: makeFRPoints(90), metadata: { minFreq: 20, maxFreq: 20000 } } }
			});
			expect(frStore.get('t')!.unadjustedChannels!.AVG!.data[0][1]).toBe(
				targetData.AVG!.data[0][1]
			);
		});

		it('unadjustedChannels is used for original baseline compensation', () => {
			const original: ParsedFRData = {
				AVG: {
					data: [
						[500, 70],
						[1000, 75],
						[2000, 72]
					],
					metadata: { minFreq: 20, maxFreq: 20000 }
				}
			};

			const adjusted: ParsedFRData = {
				AVG: {
					data: [
						[500, 72],
						[1000, 77],
						[2000, 74]
					],
					metadata: { minFreq: 20, maxFreq: 20000 }
				}
			};
			frStore.set('t', makeTargetObject('t', { channels: adjusted, unadjustedChannels: original }));

			// Original and adjusted should differ (adjustments were applied)
			const storedOriginal = frStore.get('t')!.unadjustedChannels!.AVG!.data;
			const storedAdjusted = frStore.get('t')!.channels.AVG!.data;
			expect(storedOriginal[1][1]).toBe(75);
			expect(storedAdjusted[1][1]).toBe(77);
		});
	});

	// ── Where the unadjusted channels come from ──────────────────────────────
	// The item carries them from the moment it is built, so nothing depends on a
	// mounted TargetCustomizer, and they follow the item through remove and undo.

	describe('unadjusted channels on a loaded item', () => {
		const META: PhoneMetadata = {
			brand: 'Brand',
			name: 'Thing',
			identifier: 'Brand Thing',
			files: [phoneFile('Brand Thing', '')]
		};

		beforeEach(() => {
			vi.spyOn(MetadataParser, 'getFRMetadata').mockReturnValue(META);
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue(
				makeFullChannelData() as FRParseResult
			);
		});

		afterEach(() => {
			vi.restoreAllMocks();
		});

		it('addFRData gives a target its unadjustedChannels, equal to its drawn channels', async () => {
			await dataProvider.addFRData('target', 'Brand Thing');

			const item = [...frStore.entries.values()][0];
			expect(item.unadjustedChannels).toBeDefined();
			expect(item.unadjustedChannels).toEqual(item.channels);
		});

		it('addFRData gives a phone no unadjustedChannels', async () => {
			await dataProvider.addFRData('phone', 'Brand Thing');

			expect([...frStore.entries.values()][0].unadjustedChannels).toBeUndefined();
		});

		it('insertRawFRData gives an uploaded target its unadjustedChannels', async () => {
			dataProvider.insertRawFRData('target', 'My Target', makeFullChannelData());

			const item = [...frStore.entries.values()][0];
			expect(item.type).toBe('inserted-target');
			expect(item.unadjustedChannels).toEqual(item.channels);
		});

		it('insertRawFRData gives an uploaded phone no unadjustedChannels', async () => {
			dataProvider.insertRawFRData('phone', 'My Upload', makeFullChannelData());

			expect([...frStore.entries.values()][0].unadjustedChannels).toBeUndefined();
		});

		it('keeps unadjustedChannels through remove → undo', async () => {
			await dataProvider.addFRData('target', 'Brand Thing');
			const [uuid, added] = [...frStore.entries][0];
			const unadjusted = added.unadjustedChannels;

			dataProvider.removeFRDataWithUUID('target', uuid);
			expect(frStore.has(uuid)).toBe(false);
			commandHistory.undo(frStore);

			expect(frStore.get(uuid)!.unadjustedChannels).toBe(unadjusted);
		});

		it('applyTargetAdjustment changes the drawn channels and leaves unadjustedChannels as they were', async () => {
			await dataProvider.addFRData('target', 'Brand Thing');
			const [uuid, added] = [...frStore.entries][0];
			const unadjusted = structuredClone(added.unadjustedChannels);
			targetAdjustmentStore.delete(uuid);
			targetAdjustmentStore.ensure(uuid, 'Brand Thing');
			targetAdjustmentStore.addFilter(uuid, 'bass');
			targetAdjustmentStore.setValue(uuid, 'bass', 6);

			dataProvider.applyTargetAdjustment(uuid);

			const item = frStore.get(uuid)!;
			expect(item.channels).not.toEqual(unadjusted);
			expect(item.unadjustedChannels).toEqual(unadjusted);
			targetAdjustmentStore.delete(uuid);
		});

		it('applyTargetAdjustment does nothing for an item without unadjustedChannels', () => {
			frStore.set('p', makeFRDataObject('p'));
			targetAdjustmentStore.ensure('p', 'Brand Phone');
			targetAdjustmentStore.addFilter('p', 'bass');
			targetAdjustmentStore.setValue('p', 'bass', 6);
			const before = frStore.get('p');

			dataProvider.applyTargetAdjustment('p');

			expect(frStore.get('p')).toBe(before);
			expect(commandHistory.canUndo).toBe(false);
			targetAdjustmentStore.delete('p');
		});
	});

	// ── reSmoothAll re-applies target adjustments ────────────────────────────
	// reSmoothAll rebuilds every curve from its cached raw source, which is
	// pre-adjustment data. It used to signal mounted TargetCustomizer instances and let
	// them re-apply — so changing smoothing while the Graph tab was closed silently
	// discarded the user's target adjustments, including
	// the operator's INITIAL_TARGET_FILTERS defaults. DataProvider now re-applies them
	// itself; these tests run with no component mounted at all.

	describe('target adjustments (applyTargetAdjustment + reSmoothAll)', () => {
		const ADJUSTED = 'adjusted-target';
		const PLAIN = 'plain-target';

		/** A target with cached raw data and its unadjusted channels. */
		function seedTarget(uuid: string): void {
			const raw = makeFRPoints(75);
			frStore.set(
				uuid,
				makeTargetObject(uuid, {
					channels: { AVG: { data: raw, metadata: { minFreq: 20, maxFreq: 20000 } } },
					unadjustedChannels: {
						AVG: {
							data: raw.map(([f, d]) => [f, d] as FRDataPoint),
							metadata: { minFreq: 20, maxFreq: 20000 }
						}
					},
					_rawData: {
						channels: { AVG: { data: raw, metadata: { minFreq: 20, maxFreq: 20000 } } }
					}
				})
			);
		}

		/** Mean dB below 100 Hz — where a +6 dB low shelf shows up unambiguously. */
		function bassLevel(uuid: string): number {
			const low = frStore.get(uuid)!.channels.AVG!.data.filter(([f]) => f < 100);
			return low.reduce((sum, [, d]) => sum + d, 0) / low.length;
		}

		beforeEach(() => {
			targetAdjustmentStore.delete(ADJUSTED);
			targetAdjustmentStore.delete(PLAIN);
			graphStore.normType = 'Hz';
			graphStore.normHzValue = 1000;
		});

		// unadjustedChannels are already-smoothed channels, so re-running
		// the adjusted result through the smoother would blur the target twice and
		// resample it onto a different grid than the unadjusted channels that baseline
		// compensation reads against. applyTargetAdjustment normalizes only.
		it('keeps the adjusted curve on the cached original frequency grid', () => {
			seedTarget(ADJUSTED);
			targetAdjustmentStore.ensure(ADJUSTED, 'Test Target');
			targetAdjustmentStore.addFilter(ADJUSTED, 'bass');
			targetAdjustmentStore.setValue(ADJUSTED, 'bass', 6);

			dataProvider.applyTargetAdjustment(ADJUSTED);

			const adjusted = frStore.get(ADJUSTED)!.channels.AVG!.data;
			const original = frStore.get(ADJUSTED)!.unadjustedChannels!.AVG!.data;
			expect(adjusted).toHaveLength(original.length);
			for (let i = 0; i < original.length; i++) {
				expect(adjusted[i][0]).toBe(original[i][0]);
			}
		});

		it('re-applies the filter stack after re-smoothing, with nothing mounted', async () => {
			// Both targets start from identical source data; only one carries a shelf,
			// so the post-rebuild delta between them is the adjustment itself.
			seedTarget(ADJUSTED);
			seedTarget(PLAIN);
			targetAdjustmentStore.ensure(ADJUSTED, 'Test Target');
			targetAdjustmentStore.addFilter(ADJUSTED, 'bass');
			targetAdjustmentStore.setValue(ADJUSTED, 'bass', 6);

			await dataProvider.reSmoothAll();

			expect(bassLevel(ADJUSTED)).toBeGreaterThan(bassLevel(PLAIN) + 4);
		});

		it('restores the adjustment label after re-smoothing', async () => {
			seedTarget(ADJUSTED);
			targetAdjustmentStore.ensure(ADJUSTED, 'Test Target');
			targetAdjustmentStore.addFilter(ADJUSTED, 'bass');
			targetAdjustmentStore.setValue(ADJUSTED, 'bass', 6);

			await dataProvider.reSmoothAll();

			expect(frStore.get(ADJUSTED)!.adjustmentLabel).toBe('Bass +6.0 dB');
		});

		// An uploaded target is a target too: it has its own unadjustedChannels
		// and goes through the same re-apply pass, so they must follow the smoothing.
		it('re-smooths an uploaded target exactly like a manifest target', async () => {
			const manifest = 'manifest-target';
			const uploaded = 'uploaded-target';
			targetAdjustmentStore.delete(manifest);
			targetAdjustmentStore.delete(uploaded);
			const previousSmooth = graphStore.smoothValue;
			try {
				graphStore.smoothValue = '1/48';
				for (const [uuid, type] of [
					[manifest, 'target'],
					[uploaded, 'inserted-target']
				] as const) {
					seedTarget(uuid);
					frStore.set(uuid, { ...frStore.get(uuid)!, type });
					targetAdjustmentStore.ensure(uuid, 'Test Target');
				}

				await dataProvider.reSmoothAll();
				const atFirstSmoothing = structuredClone(frStore.get(manifest)!.channels.AVG!.data);

				graphStore.smoothValue = '1/3';
				await dataProvider.reSmoothAll();

				const drawnManifest = frStore.get(manifest)!.channels.AVG!.data;
				const drawnUploaded = frStore.get(uploaded)!.channels.AVG!.data;
				// Guard: the new smoothing really moved the curve.
				expect(drawnManifest).not.toEqual(atFirstSmoothing);
				expect(drawnUploaded).toEqual(drawnManifest);
				expect(frStore.get(uploaded)!.unadjustedChannels!.AVG!.data).toEqual(
					frStore.get(manifest)!.unadjustedChannels!.AVG!.data
				);
			} finally {
				graphStore.smoothValue = previousSmooth;
			}
		});

		// TargetCustomizer re-applies on every mount, so a re-apply that changes nothing must
		// not leave an undo entry behind — Ctrl+Z after a panel switch would do nothing visible.
		describe('re-applying an unchanged adjustment', () => {
			function adjustedTarget(): void {
				seedTarget(ADJUSTED);
				targetAdjustmentStore.ensure(ADJUSTED, 'Test Target');
				targetAdjustmentStore.addFilter(ADJUSTED, 'bass');
				targetAdjustmentStore.setValue(ADJUSTED, 'bass', 6);
				dataProvider.applyTargetAdjustment(ADJUSTED);
				commandHistory.clear();
			}

			it('records an undo entry by default', () => {
				seedTarget(ADJUSTED);
				targetAdjustmentStore.ensure(ADJUSTED, 'Test Target');
				targetAdjustmentStore.addFilter(ADJUSTED, 'bass');
				targetAdjustmentStore.setValue(ADJUSTED, 'bass', 6);

				dataProvider.applyTargetAdjustment(ADJUSTED);

				expect(commandHistory.canUndo).toBe(true);
			});

			it('changes the curve and label without an undo entry when undoable is false', () => {
				seedTarget(ADJUSTED);
				const before = frStore.get(ADJUSTED)!.channels;
				targetAdjustmentStore.ensure(ADJUSTED, 'Test Target');
				targetAdjustmentStore.addFilter(ADJUSTED, 'bass');
				targetAdjustmentStore.setValue(ADJUSTED, 'bass', 6);

				dataProvider.applyTargetAdjustment(ADJUSTED, { undoable: false });

				expect(frStore.get(ADJUSTED)!.channels).not.toEqual(before);
				expect(frStore.get(ADJUSTED)!.adjustmentLabel).toBe('Bass +6.0 dB');
				expect(commandHistory.canUndo).toBe(false);
			});

			it('adds no undo entry', () => {
				adjustedTarget();

				dataProvider.applyTargetAdjustment(ADJUSTED);

				expect(commandHistory.canUndo).toBe(false);
			});

			it('leaves the drawn curve and label as they were', () => {
				adjustedTarget();
				const before = frStore.get(ADJUSTED)!;

				dataProvider.applyTargetAdjustment(ADJUSTED);

				expect(frStore.get(ADJUSTED)!.channels).toEqual(before.channels);
				expect(frStore.get(ADJUSTED)!.adjustmentLabel).toBe('Bass +6.0 dB');
			});

			it('still records an entry when the stack changed', () => {
				adjustedTarget();
				targetAdjustmentStore.setValue(ADJUSTED, 'bass', 3);

				dataProvider.applyTargetAdjustment(ADJUSTED);

				expect(commandHistory.canUndo).toBe(true);
				expect(frStore.get(ADJUSTED)!.adjustmentLabel).toBe('Bass +3.0 dB');
			});

			it('still records an entry when only the label differs', () => {
				adjustedTarget();
				frStore.set(ADJUSTED, { ...frStore.get(ADJUSTED)!, adjustmentLabel: 'stale' });

				dataProvider.applyTargetAdjustment(ADJUSTED);

				expect(commandHistory.canUndo).toBe(true);
				expect(frStore.get(ADJUSTED)!.adjustmentLabel).toBe('Bass +6.0 dB');
			});

			it('still records an entry when the normalization changed', () => {
				adjustedTarget();
				graphStore.normHzValue = 500;

				dataProvider.applyTargetAdjustment(ADJUSTED);

				expect(commandHistory.canUndo).toBe(true);
			});
		});

		// An adjustment's undo entry carries the slider record next to the curve item, so undo and
		// redo keep the sliders and the curve together. These run with no component mounted: the
		// store record is put back by the entry itself, not by anything watching it.
		describe('undoing and redoing an adjustment', () => {
			/** A target whose slider stack is at `bass` dB and drawn that way (a first mount). */
			function adjustedAt(bass: number): void {
				seedTarget(ADJUSTED);
				targetAdjustmentStore.ensure(ADJUSTED, 'Test Target');
				targetAdjustmentStore.addFilter(ADJUSTED, 'bass');
				targetAdjustmentStore.setValue(ADJUSTED, 'bass', bass);
				dataProvider.applyTargetAdjustment(ADJUSTED, { undoable: false });
			}

			function edit(bass: number): void {
				targetAdjustmentStore.setValue(ADJUSTED, 'bass', bass);
				dataProvider.applyTargetAdjustment(ADJUSTED);
			}

			it('restores the curve, the label and the slider record on undo', () => {
				adjustedAt(2);
				const before = frStore.get(ADJUSTED)!;
				edit(5);

				commandHistory.undo(frStore);

				expect(frStore.get(ADJUSTED)!.channels).toEqual(before.channels);
				expect(frStore.get(ADJUSTED)!.adjustmentLabel).toBe('Bass +2.0 dB');
				expect(targetAdjustmentStore.get(ADJUSTED).values.bass).toBe(2);
			});

			it('puts the edited record and curve back on redo', () => {
				adjustedAt(2);
				edit(5);
				const edited = frStore.get(ADJUSTED)!;
				commandHistory.undo(frStore);

				commandHistory.redo(frStore);

				expect(frStore.get(ADJUSTED)!.channels).toEqual(edited.channels);
				expect(frStore.get(ADJUSTED)!.adjustmentLabel).toBe('Bass +5.0 dB');
				expect(targetAdjustmentStore.get(ADJUSTED).values.bass).toBe(5);
			});

			it('walks two edits back in order', () => {
				adjustedAt(2);
				edit(5);
				edit(7);

				commandHistory.undo(frStore);
				expect(targetAdjustmentStore.get(ADJUSTED).values.bass).toBe(5);
				expect(frStore.get(ADJUSTED)!.adjustmentLabel).toBe('Bass +5.0 dB');

				commandHistory.undo(frStore);
				expect(targetAdjustmentStore.get(ADJUSTED).values.bass).toBe(2);
				expect(frStore.get(ADJUSTED)!.adjustmentLabel).toBe('Bass +2.0 dB');
				expect(commandHistory.canUndo).toBe(false);
			});

			// TargetCustomizer's effect re-applies once undo writes the record back. That call has
			// to find the curve already matching, or it would record an entry and wipe the redo branch.
			it('keeps the redo branch when the restored record is re-applied', () => {
				adjustedAt(2);
				edit(5);
				commandHistory.undo(frStore);

				dataProvider.applyTargetAdjustment(ADJUSTED);

				expect(commandHistory.canRedo).toBe(true);
				expect(commandHistory.canUndo).toBe(false);
			});

			it('keeps the redo branch when the redone record is re-applied', () => {
				adjustedAt(2);
				edit(5);
				commandHistory.undo(frStore);
				commandHistory.redo(frStore);

				dataProvider.applyTargetAdjustment(ADJUSTED);

				expect(commandHistory.canUndo).toBe(true);
				expect(commandHistory.canRedo).toBe(false);
				commandHistory.undo(frStore);
				expect(targetAdjustmentStore.get(ADJUSTED).values.bass).toBe(2);
			});

			it('remembers the undone record for the next edit', () => {
				adjustedAt(2);
				edit(5);
				commandHistory.undo(frStore);
				dataProvider.applyTargetAdjustment(ADJUSTED);

				edit(7);
				commandHistory.undo(frStore);

				expect(targetAdjustmentStore.get(ADJUSTED).values.bass).toBe(2);
				expect(frStore.get(ADJUSTED)!.adjustmentLabel).toBe('Bass +2.0 dB');
			});

			it('remembers a record applied without an undo entry', () => {
				adjustedAt(2);
				targetAdjustmentStore.setValue(ADJUSTED, 'bass', 4);
				dataProvider.applyTargetAdjustment(ADJUSTED, { undoable: false });

				edit(5);
				commandHistory.undo(frStore);

				expect(targetAdjustmentStore.get(ADJUSTED).values.bass).toBe(4);
			});

			it('drops the record when the edit was the first the provider saw', () => {
				const FRESH = 'fresh-target';
				seedTarget(FRESH);
				targetAdjustmentStore.delete(FRESH);
				targetAdjustmentStore.ensure(FRESH, 'Test Target');
				targetAdjustmentStore.addFilter(FRESH, 'bass');
				targetAdjustmentStore.setValue(FRESH, 'bass', 6);

				dataProvider.applyTargetAdjustment(FRESH);
				commandHistory.undo(frStore);

				expect(targetAdjustmentStore.has(FRESH)).toBe(false);
				expect(frStore.get(FRESH)!.adjustmentLabel).toBeUndefined();
			});
		});

		it('leaves a registered but unadjusted target untouched', async () => {
			seedTarget(ADJUSTED);
			seedTarget(PLAIN);
			targetAdjustmentStore.ensure(ADJUSTED, 'Test Target');

			await dataProvider.reSmoothAll();

			expect(bassLevel(ADJUSTED)).toBeCloseTo(bassLevel(PLAIN), 6);
			expect(frStore.get(ADJUSTED)!.adjustmentLabel).toBeNull();
		});
	});

	// ── reSmoothAll: sample sets and the network fallback ────────────────────
	// The cached branch and the fallback branch each rebuild channels, runs and envelope
	// from raw. These pin what both leave behind so the shared builder can replace them.

	describe('reSmoothAll rebuilds from raw', () => {
		const SMOOTH = '1/3';
		const PARAMS = { smoothValue: SMOOTH, normType: 'Hz', normHz: 1000 };
		const META: PhoneMetadata = {
			brand: 'Brand',
			name: 'Phone',
			identifier: 'Brand Phone',
			files: [phoneFile('Brand Phone', '')]
		};

		function rawRuns(): SampleData[] {
			return [0, 1, 2].map((i) => ({
				label: `Run ${i}`,
				L: { data: makeFRPoints(80 + i * 3), metadata: { minFreq: 20, maxFreq: 20000 } },
				R: { data: makeFRPoints(78 - i * 2), metadata: { minFreq: 20, maxFreq: 20000 } }
			}));
		}

		/** Stale processed runs, as left behind by an earlier smoothing. */
		const STALE: Pick<FRDataObject, 'samples' | 'envelope'> = {
			samples: [
				{ label: 'stale', L: { data: [[1000, 1]], metadata: { minFreq: 20, maxFreq: 20000 } } }
			],
			envelope: {
				L: { upper: [[1000, 1]], lower: [[1000, 1]] },
				R: { upper: [], lower: [] },
				AVG: { upper: [], lower: [] }
			}
		};

		beforeEach(() => {
			graphStore.normType = 'Hz';
			graphStore.normHzValue = 1000;
			graphStore.smoothValue = SMOOTH;
		});

		afterEach(() => {
			graphStore.smoothValue = '1/48';
			vi.restoreAllMocks();
		});

		/** Every run's L sits inside the envelope, index for index. */
		function expectEnvelopeBounds(item: FRDataObject): void {
			const { samples, envelope } = item;
			expect(envelope!.L.upper.length).toBeGreaterThan(0);
			samples!.forEach((run) => {
				run.L!.data.forEach(([, db], k) => {
					expect(envelope!.L.upper[k][1]).toBeGreaterThanOrEqual(db);
					expect(envelope!.L.lower[k][1]).toBeLessThanOrEqual(db);
				});
			});
		}

		it('rebuilds the runs and envelope from the cached raw set', async () => {
			const raw = rawRuns();
			const rawChannels = makeFullChannelData(85);
			frStore.set(
				'p',
				makeFRDataObject('p', {
					...STALE,
					channels: rawChannels,
					_rawData: { channels: rawChannels, samples: raw }
				})
			);

			await dataProvider.reSmoothAll();

			const item = frStore.get('p')!;
			const expected = DataProcessor.processSamples(raw, PARAMS);
			expect(item.samples).toEqual(expected);
			expect(item.samples!.map((s) => s.label)).toEqual(['Run 0', 'Run 1', 'Run 2']);
			expect(item.samples![0].L!.metadata.smoothing).toBe(SMOOTH);
			expect(item.channels).toEqual(DataProcessor.processChannels(rawChannels, PARAMS));
			expectEnvelopeBounds(item);
			// The cache itself is untouched: re-smoothing must always start from raw.
			expect(item._rawData!.samples).toBe(raw);
		});

		it('leaves an item without runs without runs', async () => {
			const rawChannels = makeFullChannelData(85);
			frStore.set(
				'p',
				makeFRDataObject('p', { channels: rawChannels, _rawData: { channels: rawChannels } })
			);

			await dataProvider.reSmoothAll();

			expect(frStore.get('p')!.samples).toBeUndefined();
			expect(frStore.get('p')!.envelope).toBeUndefined();
		});

		it('fetches an item with no raw cache and rebuilds channels, runs, envelope and cache', async () => {
			const raw = rawRuns();
			const rawChannels = makeFullChannelData(90);
			const spy = vi
				.spyOn(FRParser, 'getFRDataFromMetadata')
				.mockResolvedValue({ ...rawChannels, _samples: raw } as FRParseResult);
			frStore.set('p', makeFRDataObject('p', { ...STALE, meta: META, dispSuffix: 'v2' }));

			await dataProvider.reSmoothAll();

			expect(spy).toHaveBeenCalledWith('phone', META, 'v2');
			const item = frStore.get('p')!;
			expect(item.channels).toEqual(DataProcessor.processChannels(rawChannels, PARAMS));
			expect(item.samples).toEqual(DataProcessor.processSamples(raw, PARAMS));
			expectEnvelopeBounds(item);
			expect(item._rawData!.channels).toEqual(rawChannels);
			expect(item._rawData!.samples).toBe(raw);
		});

		it('refreshes a target unadjustedChannels when it fetches an item with no raw cache', async () => {
			const rawChannels = makeFullChannelData(90);
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue(rawChannels as FRParseResult);
			const stale: ParsedFRData = {
				AVG: { data: [[1000, 1]], metadata: { minFreq: 20, maxFreq: 20000 } }
			};
			frStore.set(
				't',
				makeTargetObject('t', { meta: META, dispSuffix: 'v2', unadjustedChannels: stale })
			);

			await dataProvider.reSmoothAll();

			const item = frStore.get('t')!;
			const processed = DataProcessor.processChannels(rawChannels, PARAMS);
			expect(item.unadjustedChannels).toEqual(processed);
			expect(item.unadjustedChannels).toEqual(item.channels);
		});

		it('keeps the item as it was when the fallback fetch fails', async () => {
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockRejectedValue(new Error('404'));
			const original = makeFRDataObject('p', { ...STALE, meta: META });
			frStore.set('p', original);

			await expect(dataProvider.reSmoothAll()).resolves.toBeUndefined();

			expect(frStore.get('p')).toBe(original);
		});
	});

	// ── Baseline data consistency ────────────────────────────────────────

	describe('baseline data consistency', () => {
		it('baseline UUID can be set and cleared via graphStore', () => {
			graphStore.baselineUUID = 'target-1';
			graphStore.baselineMode = 'withoutAdjustment';
			expect(graphStore.baselineUUID).toBe('target-1');
			expect(graphStore.baselineMode).toBe('withoutAdjustment');

			graphStore.baselineUUID = null;
			graphStore.baselineMode = 'off';
			expect(graphStore.baselineUUID).toBeNull();
			expect(graphStore.baselineMode).toBe('off');
		});

		it('removing the baseline entry makes it dormant, and undoing the removal restores it', () => {
			frStore.set('t', makeTargetObject('t'));
			baseline.cycle('t');
			expect(baseline.uuid).toBe('t');
			expect(baseline.channelData).not.toBeNull();

			// Remove the baseline source
			dataProvider.removeFRDataWithUUID('target', 't');
			expect(frStore.has('t')).toBe(false);
			// Not in effect, but the selection is kept for the undo.
			expect(baseline.uuid).toBeNull();
			expect(baseline.channelData).toBeNull();
			expect(graphStore.baselineUUID).toBe('t');
			expect(graphStore.baselineMode).toBe('withoutAdjustment');

			commandHistory.undo(frStore);
			expect(frStore.has('t')).toBe(true);
			expect(baseline.uuid).toBe('t');
			expect(baseline.mode).toBe('withoutAdjustment');
			expect(baseline.channelData).not.toBeNull();
		});

		it('frStore update does not lose baseline-relevant data', () => {
			frStore.set('t', makeTargetObject('t'));
			graphStore.baselineUUID = 't';
			graphStore.baselineMode = 'withoutAdjustment';

			// Replace the target's channels (simulates TargetCustomizer adjustment)
			frStore.set(
				't',
				makeTargetObject('t', {
					channels: { AVG: { data: makeFRPoints(90), metadata: { minFreq: 20, maxFreq: 20000 } } }
				})
			);

			// Baseline entry should still exist and have updated data
			const updated = frStore.get('t')!;
			expect(updated.type).toBe('target');
			expect(updated.channels.AVG).toBeDefined();
		});
	});

	// ── insertRawFRData ──────────────────────────────────────────────────

	describe('insertRawFRData', () => {
		it('adds an entry typed `inserted-<sourceType>` with an `(Inserted)` suffix', async () => {
			dataProvider.insertRawFRData('phone', 'My Upload', makeFullChannelData());

			expect(frStore.size).toBe(1);
			const entry = [...frStore.entries.values()][0];
			expect(entry.type).toBe('inserted-phone');
			expect(entry.identifier).toBe('My Upload');
			expect(entry.dispSuffix).toBe('(Inserted)');
		});

		it('processes the raw channels rather than storing them verbatim', async () => {
			const raw = makeFullChannelData();
			dataProvider.insertRawFRData('phone', 'My Upload', raw);

			const entry = [...frStore.entries.values()][0];
			// Smoothing + normalization run, so the stored curve is not the input array.
			expect(entry.channels.AVG!.data).not.toBe(raw.AVG.data);
			expect(entry.channels.L).toBeDefined();
			expect(entry.channels.R).toBeDefined();
			expect(entry.channels.AVG).toBeDefined();
		});

		it('caches the untouched raw channels under `_rawData` for reSmoothAll', async () => {
			const raw = makeFullChannelData();
			dataProvider.insertRawFRData('phone', 'My Upload', raw);

			const entry = [...frStore.entries.values()][0];
			expect(entry._rawData!.channels.AVG!.data).toEqual(raw.AVG.data);
		});

		it('honours dispChannel and dispSuffix passed in the input metadata', async () => {
			dataProvider.insertRawFRData('phone', 'My Upload', makeFullChannelData(), {
				dispChannel: ['L', 'R'],
				dispSuffix: '(v2)'
			});

			const entry = [...frStore.entries.values()][0];
			expect(entry.dispChannel).toEqual(['L', 'R']);
			expect(entry.dispSuffix).toBe('(v2)');
		});

		it('assigns a solid dash for a non-target source', async () => {
			dataProvider.insertRawFRData('phone', 'My Upload', makeFullChannelData());
			expect([...frStore.entries.values()][0].dash).toBe('1 0');
		});

		it('is undoable as a single command', async () => {
			dataProvider.insertRawFRData('phone', 'My Upload', makeFullChannelData());
			expect(frStore.size).toBe(1);

			commandHistory.undo(frStore);
			expect(frStore.size).toBe(0);

			commandHistory.redo(frStore);
			expect(frStore.size).toBe(1);
		});

		it('gives each insert its own UUID, so the same name can be inserted twice', async () => {
			dataProvider.insertRawFRData('phone', 'My Upload', makeFullChannelData(80));
			dataProvider.insertRawFRData('phone', 'My Upload', makeFullChannelData(70));

			const uuids = [...frStore.entries.keys()];
			expect(uuids).toHaveLength(2);
			expect(uuids[0]).not.toBe(uuids[1]);
		});
	});

	// ── toggleFRData ─────────────────────────────────────────────────────

	describe('toggleFRData', () => {
		const PHONE_META: PhoneMetadata = {
			brand: 'Brand',
			name: 'Phone',
			identifier: 'Brand Phone',
			files: [phoneFile('Brand Phone', '')]
		};

		beforeEach(() => {
			vi.spyOn(MetadataParser, 'getFRMetadata').mockReturnValue(PHONE_META);
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue(
				makeFullChannelData() as FRParseResult
			);
		});

		afterEach(() => {
			vi.restoreAllMocks();
		});

		it('loads the unsuffixed variant beside another one', async () => {
			frStore.set('v2', makeFRDataObject('v2', { identifier: 'Brand Phone', dispSuffix: 'v2' }));
			expect(dataProvider.isFRDataLoaded('phone', 'Brand Phone', '')).toBe(false);
			await dataProvider.addFRData('phone', 'Brand Phone', { dispSuffix: '' });
			expect(frStore.size).toBe(2);
		});

		it('leaves an inserted curve of the same name alone', async () => {
			dataProvider.insertRawFRData('phone', 'Brand Phone', makeFullChannelData());
			await dataProvider.toggleFRData('phone', 'Brand Phone', true);
			expect(frStore.size).toBe(2);

			await dataProvider.toggleFRData('phone', 'Brand Phone', false);
			expect([...frStore.entries.values()].map((item) => item.type)).toEqual(['inserted-phone']);
		});

		it('keeps the channel picked for a phone when a target is added', async () => {
			frStore.set(
				'a',
				makeFRDataObject('a', { channels: makeFullChannelData(), dispChannel: ['L'] })
			);
			await dataProvider.addFRData('target', 'Test Target');
			expect(frStore.size).toBe(2);
			expect(frStore.get('a')!.dispChannel).toEqual(['L']);
		});

		it('adds the device when toggled on', async () => {
			await dataProvider.toggleFRData('phone', 'Brand Phone', true);

			expect(frStore.size).toBe(1);
			expect([...frStore.entries.values()][0].identifier).toBe('Brand Phone');
		});

		it('removes the device when toggled off', async () => {
			await dataProvider.toggleFRData('phone', 'Brand Phone', true);
			await dataProvider.toggleFRData('phone', 'Brand Phone', false);

			expect(frStore.size).toBe(0);
		});

		it('is a no-op when toggling on something already loaded', async () => {
			await dataProvider.toggleFRData('phone', 'Brand Phone', true);
			await dataProvider.toggleFRData('phone', 'Brand Phone', true);

			expect(frStore.size).toBe(1);
			expect(FRParser.getFRDataFromMetadata).toHaveBeenCalledTimes(1);
		});

		it('is a no-op when toggling off something that was never loaded', async () => {
			await dataProvider.toggleFRData('phone', 'Brand Phone', false);
			expect(frStore.size).toBe(0);
		});

		it('forwards dispSuffix so variants toggle independently', async () => {
			await dataProvider.toggleFRData('phone', 'Brand Phone', true, 'Sample 1');
			await dataProvider.toggleFRData('phone', 'Brand Phone', true, 'Sample 2');
			expect(frStore.size).toBe(2);

			await dataProvider.toggleFRData('phone', 'Brand Phone', false, 'Sample 1');

			expect(frStore.size).toBe(1);
			expect([...frStore.entries.values()][0].dispSuffix).toBe('Sample 2');
		});

		it('leaves the store untouched when the fetch fails', async () => {
			vi.mocked(FRParser.getFRDataFromMetadata).mockRejectedValueOnce(new Error('404'));

			await dataProvider.toggleFRData('phone', 'Brand Phone', true);

			expect(frStore.size).toBe(0);
		});

		// The startup load catches whatever addFRData throws, so it must report its own failures.
		it('reports a failure after the fetch instead of throwing it', async () => {
			const failure = new TypeError('crypto.randomUUID is not a function');
			const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
			const toasted = vi.spyOn(toast, 'error');
			vi.spyOn(commandHistory, 'execute').mockImplementationOnce(() => {
				throw failure;
			});

			await dataProvider.addFRData('phone', 'Brand Phone');

			expect(frStore.size).toBe(0);
			expect(logged).toHaveBeenCalledWith('Failed to load Brand Phone', failure);
			expect(toasted).toHaveBeenCalledOnce();
		});
	});

	// ── updateVariant ────────────────────────────────────────────────────

	describe('updateVariant', () => {
		const PHONE_META: PhoneMetadata = {
			brand: 'Brand',
			name: 'Phone',
			identifier: 'Brand Phone',
			files: [
				phoneFile('Brand Phone', ''),
				{ ...phoneFile('Brand Phone v2', 'v2'), sampleDescription: 'v2 fit variation' }
			]
		};

		function seedPhone(overrides: Partial<FRDataObject> = {}) {
			frStore.set(
				'p',
				makeFRDataObject('p', {
					identifier: 'Brand Phone',
					meta: PHONE_META,
					channels: makeFullChannelData(),
					dispChannel: ['AVG'],
					...overrides
				})
			);
		}

		function makeSamples(count: number): SampleData[] {
			return Array.from({ length: count }, (_, i) => ({
				L: { data: makeFRPoints(80 + i), metadata: { minFreq: 20, maxFreq: 20000 } },
				R: { data: makeFRPoints(78 + i), metadata: { minFreq: 20, maxFreq: 20000 } }
			}));
		}

		afterEach(() => {
			vi.restoreAllMocks();
		});

		it('throws when the UUID has no metadata to resolve the variant against', async () => {
			frStore.set('p', makeFRDataObject('p'));
			await expect(dataProvider.updateVariant('p', 'v2')).rejects.toThrow(/No data found/);
		});

		it('throws for a UUID that is not in the store', async () => {
			await expect(dataProvider.updateVariant('missing', 'v2')).rejects.toThrow(/No data found/);
		});

		it('swaps in the new variant channels and suffix', async () => {
			seedPhone();
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue(
				makeFullChannelData(90) as FRParseResult
			);

			await dataProvider.updateVariant('p', 'v2');

			const updated = frStore.get('p')!;
			expect(updated.dispSuffix).toBe('v2');
			expect(updated.identifier).toBe('Brand Phone');
			expect(updated.channels.AVG!.data.length).toBeGreaterThan(0);
		});

		it('caches the new variant raw channels for reSmoothAll', async () => {
			seedPhone();
			const raw = makeFullChannelData(90);
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue(raw as FRParseResult);

			await dataProvider.updateVariant('p', 'v2');

			expect(frStore.get('p')!._rawData!.channels.AVG!.data).toEqual(raw.AVG.data);
		});

		it('keeps the existing dispChannel when the variant still has those channels', async () => {
			seedPhone({ dispChannel: ['L', 'R'] });
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue(
				makeFullChannelData(90) as FRParseResult
			);

			await dataProvider.updateVariant('p', 'v2');

			expect(frStore.get('p')!.dispChannel).toEqual(['L', 'R']);
		});

		it('falls back to the first available channel when the variant drops one', async () => {
			seedPhone({ dispChannel: ['L', 'R'] });
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue({
				AVG: { data: makeFRPoints(90), metadata: { minFreq: 20, maxFreq: 20000 } }
			} as FRParseResult);

			await dataProvider.updateVariant('p', 'v2');

			expect(frStore.get('p')!.dispChannel).toEqual(['AVG']);
		});

		it('leaves the entry untouched and surfaces no throw when the fetch fails', async () => {
			seedPhone();
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockRejectedValue(new Error('404'));

			await expect(dataProvider.updateVariant('p', 'v2')).resolves.toBeUndefined();

			expect(frStore.get('p')!.dispSuffix).toBe('');
		});

		it('is undoable as one atomic command', async () => {
			seedPhone();
			const before = frStore.get('p')!.channels.AVG!.data;
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue(
				makeFullChannelData(90) as FRParseResult
			);

			await dataProvider.updateVariant('p', 'v2');
			expect(frStore.get('p')!.dispSuffix).toBe('v2');

			commandHistory.undo(frStore);
			const restored = frStore.get('p')!;
			expect(restored.dispSuffix).toBe('');
			expect(restored.channels.AVG!.data).toEqual(before);
		});

		it('attaches sample data when the variant has samples', async () => {
			seedPhone();
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue({
				...makeFullChannelData(90),
				_samples: makeSamples(2)
			} as FRParseResult);

			await dataProvider.updateVariant('p', 'v2');

			const updated = frStore.get('p')!;
			expect(updated.samples).toHaveLength(2);
		});

		it('clears sample data when the new variant has none', async () => {
			seedPhone({
				samples: makeSamples(2),
				dispSamples: ['sample0_L', 'sample0_R'],
				showFill: true,
				envelope: {
					L: { upper: [], lower: [] },
					R: { upper: [], lower: [] },
					AVG: { upper: [], lower: [] }
				}
			});
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue(
				makeFullChannelData(90) as FRParseResult
			);

			await dataProvider.updateVariant('p', 'v2');

			const updated = frStore.get('p')!;
			expect(updated.samples).toBeUndefined();
			expect(updated.dispSamples).toBeUndefined();
			expect(updated.envelope).toBeUndefined();
			expect(updated.showFill).toBeUndefined();
			expect(updated.showAvg).toBeUndefined();
		});

		it('builds the envelope and carries the set description', async () => {
			seedPhone();
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue({
				...makeFullChannelData(90),
				_samples: [
					{
						label: 'Fit A',
						L: { data: makeFRPoints(80), metadata: { minFreq: 20, maxFreq: 20000 } },
						R: { data: makeFRPoints(78), metadata: { minFreq: 20, maxFreq: 20000 } }
					},
					{
						label: 'Fit B',
						L: { data: makeFRPoints(84), metadata: { minFreq: 20, maxFreq: 20000 } },
						R: { data: makeFRPoints(82), metadata: { minFreq: 20, maxFreq: 20000 } }
					}
				],
				_sampleDisplay: ['avg', 'fill'],
				_sampleDescription: 'v2 fit variation'
			} as FRParseResult);

			await dataProvider.updateVariant('p', 'v2');

			const updated = frStore.get('p')!;
			expect(updated.samples!.map((s) => s.label)).toEqual(['Fit A', 'Fit B']);
			expect(updated.sampleDescription).toBe('v2 fit variation');
			expect(updated.showAvg).toBe(true);
			expect(updated.showFill).toBe(true);
			// Two runs means a real envelope; upper must sit at or above lower everywhere.
			expect(updated.envelope!.L.upper.length).toBeGreaterThan(0);
			expect(
				updated.envelope!.L.upper.every(([, db], i) => db >= updated.envelope!.L.lower[i][1])
			).toBe(true);
		});

		it('computes the envelope even when the variant is not drawn as a fill', async () => {
			// The user can turn the fill on at any time, so it cannot be conditional
			// on the declared display.
			seedPhone();
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue({
				...makeFullChannelData(90),
				_samples: makeSamples(3),
				_sampleDisplay: ['avg']
			} as FRParseResult);

			await dataProvider.updateVariant('p', 'v2');

			expect(frStore.get('p')!.showFill).toBe(false);
			expect(frStore.get('p')!.envelope!.L.upper.length).toBeGreaterThan(0);
		});

		it('seeds the run picks from a `curves` display', async () => {
			seedPhone();
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue({
				...makeFullChannelData(90),
				_samples: makeSamples(2),
				_sampleDisplay: ['fill', 'curves']
			} as FRParseResult);

			await dataProvider.updateVariant('p', 'v2');

			// One key per run — AVG, since both channels loaded.
			expect(frStore.get('p')!.dispSamples).toEqual(['sample0_AVG', 'sample1_AVG']);
			expect(frStore.get('p')!.showAvg).toBe(false);
		});

		it('drops carried-over run picks that no longer name a loaded run', async () => {
			// Switching to a shorter set must not leave a key pointing past its end.
			seedPhone({
				samples: makeSamples(4),
				dispSamples: ['sample0_AVG', 'sample3_AVG']
			});
			vi.spyOn(FRParser, 'getFRDataFromMetadata').mockResolvedValue({
				...makeFullChannelData(90),
				_samples: makeSamples(2),
				_sampleDisplay: ['avg']
			} as FRParseResult);

			await dataProvider.updateVariant('p', 'v2');

			expect(frStore.get('p')!.dispSamples).toEqual(['sample0_AVG']);
		});
	});

	// ── Download ─────────────────────────────────────────────────────────────

	describe('downloadFRDataWithUUID', () => {
		let saved: { name: string; blob: Blob }[];

		beforeEach(() => {
			saved = [];
			let pending: Blob | null = null;
			vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
				pending = blob as Blob;
				return 'blob:test';
			});
			vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
			vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
				this: HTMLAnchorElement
			) {
				saved.push({ name: this.download, blob: pending! });
			});
		});

		afterEach(() => {
			vi.restoreAllMocks();
		});

		const runs: SampleData[] = [
			{ L: { data: [[1000, 80]], metadata: { minFreq: 20, maxFreq: 20000 } } },
			{ L: { data: [[1000, 81]], metadata: { minFreq: 20, maxFreq: 20000 } } }
		];

		it('saves a single displayed channel as a plain .txt', async () => {
			frStore.set('a', makeFRDataObject('a'));
			await dataProvider.downloadFRDataWithUUID('a');
			expect(saved.map((s) => s.name)).toEqual(['Brand Phone-a AVG.txt']);
		});

		it('bundles several files into one .zip rather than a burst of downloads', async () => {
			frStore.set('a', makeFRDataObject('a', { dispChannel: ['L', 'R'] }));
			await dataProvider.downloadFRDataWithUUID('a');
			expect(saved.map((s) => s.name)).toEqual(['Brand Phone-a.zip']);
			expect(saved[0].blob.type).toBe('application/zip');
		});

		it("leaves a sample set's runs out unless asked", async () => {
			frStore.set('a', makeFRDataObject('a', { dispChannel: ['L'], samples: runs }));
			await dataProvider.downloadFRDataWithUUID('a');
			expect(saved.map((s) => s.name)).toEqual(['Brand Phone-a L.txt']);
		});

		it('adds every run when asked, as a .zip', async () => {
			frStore.set('a', makeFRDataObject('a', { dispChannel: ['L'], samples: runs }));
			await dataProvider.downloadFRDataWithUUID('a', { runs: true });
			expect(saved.map((s) => s.name)).toEqual(['Brand Phone-a.zip']);
		});
	});
});
