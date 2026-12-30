import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { eqCurve } from './eq-curve.svelte.js';
import { dataProvider } from './data-provider.svelte.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { graphStore } from '#lib/stores/graph-store.svelte.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { settingsStore } from '#lib/stores/settings-store.svelte.js';
import type { Channel, FRDataObject, FRDataPoint } from '#lib/types/data-types.js';

/** A channel flat at `db`, on a 1/48-octave grid up from 20 Hz. */
function flat(db: number, smoothing?: string) {
	return {
		data: Array.from({ length: 480 }, (_, i): FRDataPoint => [20 * Math.pow(2, i / 48), db]),
		metadata: { minFreq: 20, maxFreq: 20000, ...(smoothing && { smoothing }) }
	};
}

function flatChannels(db: number, smoothing?: string) {
	return { L: flat(db, smoothing), R: flat(db, smoothing), AVG: flat(db, smoothing) };
}

describe('eqCurve', () => {
	beforeEach(() => {
		frStore.clear();
	});

	describe('rebuild', () => {
		/** Flat 0 dB on every channel by default, so a band's effect is the whole reading. */
		function seedEqSource(
			channels: FRDataObject['channels'] = flatChannels(0),
			dispChannel: Channel[] = ['L', 'R']
		): void {
			frStore.set('src', {
				uuid: 'src',
				type: 'phone',
				identifier: 'Brand Phone-src',
				channels,
				dispChannel,
				dispSuffix: '',
				colors: { L: '#ff0000', R: '#0000ff', AVG: '#00ff00' },
				dash: '1 0'
			});
			eqStore.sourcePhoneUUID = 'src';
			eqStore.isEnabled = true;
			eqStore.preamp = 0;
		}

		function band(gain: number, channel?: 'L' | 'R') {
			return {
				enabled: true,
				type: 'PK' as const,
				freq: 1000,
				q: 1,
				gain,
				...(channel ? { channel } : {})
			};
		}

		/** The EQ curve's dB at 1 kHz, per channel. */
		function eqDbAt1k(channel: Channel): number {
			const eqObj = frStore.get(eqStore.eqCurveUUID!)!;
			const raw = eqObj._rawData!.channels[channel]!.data;
			return raw.reduce((best, p) =>
				Math.abs(p[0] - 1000) < Math.abs(best[0] - 1000) ? p : best
			)[1];
		}

		beforeEach(() => {
			eqStore.filters = [];
			eqStore.preamp = 0;
			eqStore.isEnabled = false;
			eqStore.eqCurveUUID = null;
			eqStore.sourceSample = null;
			eqStore.eqModifiedData.clear();
			settingsStore.linkEqNormalization = true;
		});

		it('takes the name of a newly picked source', () => {
			seedEqSource();
			frStore.set('other', { ...frStore.get('src')!, uuid: 'other', identifier: 'Other Phone' });
			eqStore.filters = [band(6)];
			eqCurve.rebuild();

			eqStore.sourcePhoneUUID = 'other';
			eqCurve.rebuild();

			expect(frStore.get(eqStore.eqCurveUUID!)!.identifier).toBe('Other Phone');
		});

		it('applies a shared band to both channels equally', () => {
			seedEqSource();
			eqStore.filters = [band(6)];

			eqCurve.rebuild();

			expect(eqDbAt1k('L')).toBeCloseTo(eqDbAt1k('R'), 6);
			expect(eqDbAt1k('L')).toBeGreaterThan(4);
		});

		it('applies a pinned band to its own ear only', () => {
			seedEqSource();
			eqStore.filters = [band(6, 'L')];

			eqCurve.rebuild();

			expect(eqDbAt1k('L')).toBeGreaterThan(4);
			expect(eqDbAt1k('R')).toBeCloseTo(0, 6);
		});

		it('gives each ear the shared bands plus its own', () => {
			seedEqSource();
			eqStore.filters = [band(3), band(3, 'L')];

			eqCurve.rebuild();

			// Left gets both bands, right only the shared one.
			expect(eqDbAt1k('L')).toBeGreaterThan(eqDbAt1k('R') + 2);
			expect(eqDbAt1k('R')).toBeGreaterThan(2);
		});

		it('recomputes AVG as the mean of the EQd channels when a band is pinned', () => {
			seedEqSource();
			eqStore.filters = [band(6, 'L')];

			eqCurve.rebuild();

			expect(eqDbAt1k('AVG')).toBeCloseTo((eqDbAt1k('L') + eqDbAt1k('R')) / 2, 6);
		});

		it('keeps a channel picked on the EQ curve across a filter edit', () => {
			seedEqSource();
			eqStore.filters = [band(6)];
			eqCurve.rebuild();
			const eqUUID = eqStore.eqCurveUUID!;
			expect(frStore.get(eqUUID)!.dispChannel).toEqual(['L', 'R']);

			dataProvider.updateDisplayChannel(eqUUID, ['R']);
			eqStore.filters = [band(3)];
			eqCurve.rebuild();

			expect(frStore.get(eqUUID)!.dispChannel).toEqual(['R']);
		});

		it('follows the source when the source channel changes', () => {
			seedEqSource();
			eqStore.filters = [band(6)];
			eqCurve.rebuild();
			const eqUUID = eqStore.eqCurveUUID!;
			dataProvider.updateDisplayChannel(eqUUID, ['R']);

			dataProvider.updateDisplayChannel('src', ['AVG']);
			eqCurve.rebuild();

			expect(frStore.get(eqUUID)!.dispChannel).toEqual(['AVG']);
		});

		it('starts a new EQ curve at the source offset', () => {
			seedEqSource();
			frStore.set('src', { ...frStore.get('src')!, yOffset: 5 });
			eqStore.filters = [band(6)];

			eqCurve.rebuild();

			expect(frStore.get(eqStore.eqCurveUUID!)!.yOffset).toBe(5);
		});

		it('keeps the EQ curve own offset once it exists', () => {
			seedEqSource();
			eqStore.filters = [band(6)];
			eqCurve.rebuild();
			const eqUUID = eqStore.eqCurveUUID!;
			dataProvider.updateYOffset(eqUUID, 2);

			frStore.set('src', { ...frStore.get('src')!, yOffset: 5 });
			eqStore.filters = [band(3)];
			eqCurve.rebuild();

			expect(frStore.get(eqUUID)!.yOffset).toBe(2);
		});

		describe('with a run as the source', () => {
			/** The flat source plus two runs at +3 / +6 dB, so each is identifiable. */
			function seedRuns(): void {
				seedEqSource();
				const src = frStore.get('src')!;
				frStore.set('src', {
					...src,
					dispSuffix: 'Depths',
					samples: [
						{ label: 'Shallow', ...flatChannels(3) },
						{ label: 'Deep', ...flatChannels(6) }
					]
				});
			}

			it('EQs the picked run instead of the average', () => {
				seedRuns();
				eqStore.sourceSample = { index: 1, variant: 'Depths' };
				eqStore.filters = [band(6)];

				eqCurve.rebuild();

				// The run sits 6 dB up, the band adds roughly 6 more at 1 kHz.
				expect(eqDbAt1k('AVG')).toBeGreaterThan(10);
			});

			it('names the run in the EQ curve label', () => {
				seedRuns();
				eqStore.sourceSample = { index: 0, variant: 'Depths' };
				eqStore.filters = [band(6)];

				eqCurve.rebuild();
				expect(frStore.get(eqStore.eqCurveUUID!)!.dispSuffix).toBe('(EQ · Shallow)');

				eqStore.sourceSample = null;
				eqCurve.rebuild();
				expect(frStore.get(eqStore.eqCurveUUID!)!.dispSuffix).toBe('(EQ)');
			});

			it('falls back to the average once the source shows another variant', () => {
				seedRuns();
				eqStore.sourceSample = { index: 1, variant: 'Repeat Runs' };
				eqStore.filters = [band(6)];

				eqCurve.rebuild();

				expect(eqDbAt1k('AVG')).toBeLessThan(7);
				expect(frStore.get(eqStore.eqCurveUUID!)!.dispSuffix).toBe('(EQ)');
			});
		});

		describe('History & Compare: channelsFor / insertFrozen', () => {
			it('builds the same curve the live EQ would, without touching the stores', () => {
				seedEqSource();
				const filters = [band(6), band(-3, 'R')];
				const before = frStore.size;

				const built = eqCurve.channelsFor(filters)!;
				expect(frStore.size).toBe(before);
				expect(eqStore.eqCurveUUID).toBeNull();

				eqStore.filters = filters;
				eqCurve.rebuild();
				const live = frStore.get(eqStore.eqCurveUUID!)!;
				for (const ch of ['L', 'R', 'AVG'] as const) {
					expect(built[ch]!.data).toEqual(live.channels[ch]!.data);
				}
			});

			it('is null with no EQ source', () => {
				eqStore.sourcePhoneUUID = null;
				expect(eqCurve.channelsFor([band(6)])).toBeNull();
				expect(eqCurve.insertFrozen([band(6)], 'x')).toBe(false);
			});

			it('inserts a frozen curve named after the source and the entry', () => {
				seedEqSource();
				const source = frStore.get('src')!;

				expect(eqCurve.insertFrozen([band(6)], 'Bass-light v2')).toBe(true);

				const inserted = [...frStore.entries.values()].find((o) => o.type === 'inserted-phone')!;
				expect(inserted.identifier).toBe(source.identifier);
				expect(inserted.dispSuffix).toBe('(EQ · Bass-light v2)');
				expect(inserted.dispChannel).toEqual(['L', 'R']);
				const raw = inserted._rawData!.channels.L!.data;
				const at1k = raw.reduce((best, p) =>
					Math.abs(p[0] - 1000) < Math.abs(best[0] - 1000) ? p : best
				)[1];
				expect(at1k).toBeGreaterThan(4);
				// Frozen: the live EQ curve is not involved.
				expect(eqStore.eqCurveUUID).toBeNull();
			});

			it('names the EQ and frozen curves without a brand suffix the source hides', () => {
				seedEqSource();
				frStore.set('src', { ...frStore.get('src')!, dispName: 'Sivga Luan' });
				eqStore.filters = [band(6)];

				eqCurve.rebuild();
				eqCurve.insertFrozen([band(6)], 'x');

				expect(frStore.get(eqStore.eqCurveUUID!)!.dispName).toBe('Sivga Luan');
				const frozen = [...frStore.entries.values()].find((o) => o.type === 'inserted-phone')!;
				expect(frozen.dispName).toBe('Sivga Luan');
			});

			describe('smoothing', () => {
				afterEach(() => {
					graphStore.smoothValue = '1/48';
				});

				/**
				 * The flat source, drawn at 0 dB (smoothed, as drawn channels are) but cached
				 * raw 10 dB up — so the two are told apart.
				 */
				function seedWithRawCache(): void {
					seedEqSource();
					frStore.set('src', {
						...frStore.get('src')!,
						channels: flatChannels(0, '1/48'),
						_rawData: { channels: flatChannels(10) }
					});
				}

				it('freezes the source raw cache, not its drawn channels', () => {
					seedWithRawCache();
					eqCurve.insertFrozen([band(6)], 'x');

					const inserted = [...frStore.entries.values()].find((o) => o.type === 'inserted-phone')!;
					const raw = inserted._rawData!.channels.L!;
					expect(raw.metadata.smoothing).toBeUndefined();
					const at1k = raw.data.reduce((best, p) =>
						Math.abs(p[0] - 1000) < Math.abs(best[0] - 1000) ? p : best
					)[1];
					expect(at1k).toBeGreaterThan(14);
				});

				it('re-smooths a frozen curve when the smoothing changes', async () => {
					seedWithRawCache();
					eqCurve.insertFrozen([band(6)], 'x');

					graphStore.smoothValue = '1/3';
					await dataProvider.reSmoothAll();

					const inserted = [...frStore.entries.values()].find((o) => o.type === 'inserted-phone')!;
					expect(inserted.channels.L!.metadata.smoothing).toBe('1/3');
				});

				// The live curve's `_rawData` is the source's drawn, already smoothed channels: smoothing it
				// again throws in dev.
				it('rebuilds an unlinked live EQ curve from the source instead of re-smoothing it', async () => {
					settingsStore.linkEqNormalization = false;
					seedWithRawCache();
					eqStore.filters = [band(6)];
					eqCurve.rebuild();

					graphStore.smoothValue = '1/3';
					await expect(dataProvider.reSmoothAll()).resolves.toBeUndefined();

					const live = frStore.get(eqStore.eqCurveUUID!)!;
					expect(live.channels.L!.metadata.smoothing).toBe('1/3');
				});
			});
		});

		it('ignores per-channel bands on a source measured as a single curve', () => {
			seedEqSource({ AVG: flat(0) }, ['AVG']);
			eqStore.filters = [band(6, 'L')];

			eqCurve.rebuild();

			// No L/R to bind the band to, so AVG keeps only the shared set (empty).
			expect(eqDbAt1k('AVG')).toBeCloseTo(0, 6);
		});
	});
});
