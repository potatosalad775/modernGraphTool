import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { eqStore, type EQFilter } from '#lib/stores/eq-store.svelte.js';
import { commandHistory } from './command-history.svelte.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import {
	eqConstraintsStore,
	BUILTIN_PRESETS,
	DEFAULT_CONSTRAINT_ID
} from '#lib/stores/eq-constraints-store.svelte.js';
import { graphicPreset, parametricPreset } from '#lib/utils/__fixtures__/eq-profiles.js';
import { eqCommands } from './eq-commands.js';
import { eqChannelConflict } from './eq-channel-conflict.svelte.js';
import { BASS_FILTER, EAR_FILTER, TILT_FILTER } from './eq-site-filter.fixtures.js';
import { flushSync } from 'svelte';

// No config.js runs in node: `EQUALIZER.FILTERS` is handed to `getConfigValue` here.
const siteFilters = vi.hoisted(() => ({ value: undefined as unknown }));
vi.mock('#lib/utils/config.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/utils/config.js')>()),
	getConfigValue: (path: string) => (path === 'EQUALIZER.FILTERS' ? siteFilters.value : undefined)
}));

function makeFilter(overrides: Partial<EQFilter> = {}): EQFilter {
	return { enabled: true, type: 'PK', freq: 1000, q: 1.0, gain: 0, ...overrides };
}

describe('eqCommands', () => {
	beforeEach(() => {
		eqStore.filters = [];
		eqStore.preamp = 0;
		eqStore.isEnabled = false;
		eqStore.momentaryOverride = null;
		eqStore.momentaryRestore = null;
		commandHistory.clear();
		eqCommands.flushAll();
	});

	describe('ensureEnabled', () => {
		it('switches the master toggle on', () => {
			eqCommands.ensureEnabled();
			expect(eqStore.isEnabled).toBe(true);
		});

		it('is idempotent and pushes nothing onto the undo stack', () => {
			eqStore.isEnabled = true;
			eqCommands.ensureEnabled();
			expect(eqStore.isEnabled).toBe(true);
			expect(commandHistory.canUndo).toBe(false);
		});

		// Mid-hold, `isEnabled` is whatever the momentary flip made it and keyup
		// overwrites it from `momentaryRestore`. Writing `isEnabled` here would be
		// silently reverted a moment later, so the post-release state is what gets set.
		it('redirects to the post-release state while the momentary key is held', () => {
			// `\` pressed with EQ off: auditioning, and keyup would turn it back off.
			eqStore.isEnabled = true;
			eqStore.momentaryOverride = 'audition';
			eqStore.momentaryRestore = false;

			eqCommands.ensureEnabled();

			expect(eqStore.momentaryRestore).toBe(true);
			// The hold itself is untouched — releasing the key is still what commits.
			expect(eqStore.momentaryOverride).toBe('audition');
			expect(eqStore.isEnabled).toBe(true);
		});

		it('leaves a bypass hold auditioning the raw curve until release', () => {
			// `\` pressed with EQ on: bypassed, and keyup already restores `true`.
			eqStore.isEnabled = false;
			eqStore.momentaryOverride = 'bypass';
			eqStore.momentaryRestore = true;

			eqCommands.ensureEnabled();

			expect(eqStore.isEnabled).toBe(false);
			expect(eqStore.momentaryRestore).toBe(true);
		});
	});

	describe('addBand', () => {
		it('appends a filter and is undoable', () => {
			eqCommands.addBand(makeFilter({ freq: 500, gain: 3 }));
			expect(eqStore.filters).toHaveLength(1);
			expect(eqStore.filters[0].freq).toBe(500);

			commandHistory.undo(frStore);
			expect(eqStore.filters).toHaveLength(0);

			commandHistory.redo(frStore);
			expect(eqStore.filters).toHaveLength(1);
			expect(eqStore.filters[0].gain).toBe(3);
		});

		it('preserves order across multiple adds and undos', () => {
			eqCommands.addBand(makeFilter({ freq: 100 }));
			eqCommands.addBand(makeFilter({ freq: 1000 }));
			eqCommands.addBand(makeFilter({ freq: 10000 }));
			expect(eqStore.filters.map((f) => f.freq)).toEqual([100, 1000, 10000]);

			commandHistory.undo(frStore);
			expect(eqStore.filters.map((f) => f.freq)).toEqual([100, 1000]);

			commandHistory.undo(frStore);
			expect(eqStore.filters.map((f) => f.freq)).toEqual([100]);
		});
	});

	describe('removeBand', () => {
		it('removes the band at index and undo restores it in place', () => {
			eqCommands.addBand(makeFilter({ freq: 100 }));
			eqCommands.addBand(makeFilter({ freq: 1000 }));
			eqCommands.addBand(makeFilter({ freq: 10000 }));

			eqCommands.removeBand(1);
			expect(eqStore.filters.map((f) => f.freq)).toEqual([100, 10000]);

			commandHistory.undo(frStore);
			expect(eqStore.filters.map((f) => f.freq)).toEqual([100, 1000, 10000]);
		});
	});

	describe('replaceFilters', () => {
		it('replaces the whole list and undo restores the prior list', () => {
			eqCommands.addBand(makeFilter({ freq: 100, gain: 1 }));
			eqCommands.addBand(makeFilter({ freq: 200, gain: 2 }));
			expect(eqStore.filters).toHaveLength(2);

			const incoming = [makeFilter({ freq: 5000, gain: -3 }), makeFilter({ freq: 8000, gain: 4 })];
			eqCommands.replaceFilters(incoming);
			expect(eqStore.filters.map((f) => f.freq)).toEqual([5000, 8000]);

			commandHistory.undo(frStore);
			expect(eqStore.filters.map((f) => f.freq)).toEqual([100, 200]);
			expect(eqStore.filters[1].gain).toBe(2);
		});

		// The sort button and other list rewrites go through here: `ensureEnabled()` belongs to the
		// call sites that start something (import, AutoEQ, a device pull), never to this.
		it('leaves the master toggle off', () => {
			eqCommands.replaceFilters([makeFilter({ freq: 5000, gain: -3 })]);
			expect(eqStore.isEnabled).toBe(false);
		});
	});

	describe('importFilters', () => {
		const strict = parametricPreset('strict', {
			label: 'Strict 2-band',
			maxBands: 2,
			types: ['PK'],
			freq: { min: 100, max: 10000 },
			gain: { min: -6, max: 6 },
			q: { min: 0.5, max: 5 }
		});
		const incoming = () => [
			makeFilter({ freq: 50, gain: 12, q: 0.2 }),
			makeFilter({ freq: 2000, gain: 3 }),
			makeFilter({ freq: 15000, gain: -12, q: 8 })
		];

		beforeEach(() => {
			eqConstraintsStore.presets = [...BUILTIN_PRESETS, strict];
			eqConstraintsStore.activeId = DEFAULT_CONSTRAINT_ID;
		});

		afterEach(() => {
			eqConstraintsStore.presets = [...BUILTIN_PRESETS];
			eqConstraintsStore.activeId = DEFAULT_CONSTRAINT_ID;
		});

		it('with no restriction is one undo entry, exactly replaceFilters', () => {
			eqStore.filters = [makeFilter({ freq: 500, gain: 1 })];
			const revision = commandHistory.revision;

			eqCommands.importFilters(incoming());
			expect(eqStore.filters.map((f) => f.freq)).toEqual([50, 2000, 15000]);
			expect(commandHistory.revision).toBe(revision + 1);

			commandHistory.undo(frStore);
			expect(eqStore.filters.map((f) => f.freq)).toEqual([500]);
			expect(eqConstraintsStore.activeId).toBe(DEFAULT_CONSTRAINT_ID);
			expect(commandHistory.canUndo).toBe(false);

			commandHistory.redo(frStore);
			expect(eqStore.filters.map((f) => f.freq)).toEqual([50, 2000, 15000]);
		});

		it('drops the restriction and lands the bands unfolded, as one undo entry', () => {
			eqConstraintsStore.setActive('strict');
			eqStore.filters = [makeFilter({ freq: 500, gain: 1 })];
			const before = eqStore.filters.map((f) => ({ ...f }));
			const revision = commandHistory.revision;

			eqCommands.importFilters(incoming());

			expect(eqConstraintsStore.activeId).toBe(DEFAULT_CONSTRAINT_ID);
			// Not clamped onto the restriction it replaced: out of its range, past its band cap.
			expect(eqStore.filters.map((f) => [f.freq, f.gain, f.q])).toEqual([
				[50, 12, 0.2],
				[2000, 3, 1],
				[15000, -12, 8]
			]);
			expect(commandHistory.revision).toBe(revision + 1);

			commandHistory.undo(frStore);
			expect(eqConstraintsStore.activeId).toBe('strict');
			expect(eqStore.filters).toEqual(before);
			expect(commandHistory.canUndo).toBe(false);

			commandHistory.redo(frStore);
			expect(eqConstraintsStore.activeId).toBe(DEFAULT_CONSTRAINT_ID);
			expect(eqStore.filters.map((f) => f.freq)).toEqual([50, 2000, 15000]);
			expect(commandHistory.canRedo).toBe(false);
		});

		it('leaves the master toggle to the caller', () => {
			eqConstraintsStore.setActive('strict');
			eqCommands.importFilters(incoming());
			expect(eqStore.isEnabled).toBe(false);
		});

		// The conflict watcher reacts to a restriction over per-ear bands. The command writes both
		// in one tick, so it only ever sees the pre-import state or the imported one.
		it('never shows the per-ear conflict question, through undo and redo', () => {
			eqChannelConflict.install();
			eqConstraintsStore.setActive('strict');
			eqStore.filters = [makeFilter({ freq: 500 })];
			flushSync();

			eqCommands.importFilters([
				makeFilter({ freq: 300 }),
				makeFilter({ freq: 400, channel: 'L' })
			]);
			flushSync();
			expect(eqChannelConflict.question).toBeNull();
			expect(eqStore.filters.map((f) => f.channel)).toEqual([undefined, 'L']);

			commandHistory.undo(frStore);
			flushSync();
			expect(eqChannelConflict.question).toBeNull();
			expect(eqConstraintsStore.activeId).toBe('strict');

			commandHistory.redo(frStore);
			flushSync();
			expect(eqChannelConflict.question).toBeNull();
			expect(eqConstraintsStore.activeId).toBe(DEFAULT_CONSTRAINT_ID);

			eqChannelConflict.reset();
			eqStore.filters = [];
			flushSync();
		});
	});

	describe('applySnapshot', () => {
		it('replaces filters + preamp and is undoable', () => {
			eqStore.filters = [makeFilter({ freq: 1000, gain: 5 })];
			eqStore.preamp = -1;

			eqCommands.applySnapshot([makeFilter({ freq: 500, gain: -3 })], -2.5);
			expect(eqStore.filters[0].freq).toBe(500);
			expect(eqStore.filters[0].gain).toBe(-3);
			expect(eqStore.preamp).toBe(-2.5);

			commandHistory.undo(frStore);
			expect(eqStore.filters[0].freq).toBe(1000);
			expect(eqStore.filters[0].gain).toBe(5);
			expect(eqStore.preamp).toBe(-1);
		});

		it('skips no-op applies (live state already matches the snapshot)', () => {
			eqStore.filters = [makeFilter({ freq: 1000, gain: 0 })];
			eqStore.preamp = 0;
			expect(commandHistory.canUndo).toBe(false);
			eqCommands.applySnapshot([makeFilter({ freq: 1000, gain: 0 })], 0);
			expect(commandHistory.canUndo).toBe(false);
		});
	});

	describe('updateBand on an all-flat list', () => {
		beforeEach(() => {
			eqStore.filters = [makeFilter({ freq: 100 }), makeFilter({ freq: 1000 })];
		});

		it('switches EQ on with the first gain, as a first band does', () => {
			eqCommands.updateBand(1, { gain: 3 });
			expect(eqStore.isEnabled).toBe(true);
		});

		it('leaves the toggle alone for an edit that stays flat', () => {
			eqCommands.updateBand(1, { freq: 2000 });
			expect(eqStore.isEnabled).toBe(false);
		});

		// Bypassing EQ to compare while tweaking: once the list has gain, the
		// toggle is the user's.
		it('leaves the toggle alone once any band has gain', () => {
			eqStore.filters = [makeFilter({ gain: -2 }), makeFilter({ freq: 2000 })];
			eqCommands.updateBand(1, { gain: 3 });
			expect(eqStore.isEnabled).toBe(false);
		});

		it('counts a disabled band with gain as flat', () => {
			eqStore.filters = [makeFilter({ gain: -2, enabled: false }), makeFilter({ freq: 2000 })];
			eqCommands.updateBand(1, { gain: 3 });
			expect(eqStore.isEnabled).toBe(true);
		});
	});

	describe('updateBand coalescing', () => {
		beforeEach(() => {
			vi.useFakeTimers();
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		it('multiple rapid edits to the same band collapse into one history entry', () => {
			eqCommands.addBand(makeFilter({ freq: 1000, gain: 0 }));

			// Simulate a drag — many quick updates
			eqCommands.updateBand(0, { gain: 1 });
			eqCommands.updateBand(0, { gain: 2 });
			eqCommands.updateBand(0, { gain: 3 });
			eqCommands.updateBand(0, { gain: 4 });
			eqCommands.updateBand(0, { gain: 5 });
			expect(eqStore.filters[0].gain).toBe(5);

			// Flush by dragend — pushes one history entry for the entire burst
			eqCommands.flushBand(0);

			// One undo should jump from gain=5 back to gain=0, not gain=4
			commandHistory.undo(frStore);
			expect(eqStore.filters[0].gain).toBe(0);

			// One more undo unwinds the addBand — history now empty
			commandHistory.undo(frStore);
			expect(eqStore.filters).toHaveLength(0);
			expect(commandHistory.canUndo).toBe(false);

			// Two redos restore the gain=5 state
			commandHistory.redo(frStore);
			commandHistory.redo(frStore);
			expect(eqStore.filters[0].gain).toBe(5);
		});

		it('auto-flushes after the coalesce window elapses', () => {
			eqCommands.addBand(makeFilter({ freq: 1000, gain: 0 }));

			eqCommands.updateBand(0, { gain: 7 });

			// Burst auto-commits after 400ms quiet period
			vi.advanceTimersByTime(500);

			commandHistory.undo(frStore);
			expect(eqStore.filters[0].gain).toBe(0);

			commandHistory.undo(frStore);
			expect(eqStore.filters).toHaveLength(0);
			expect(commandHistory.canUndo).toBe(false);
		});

		it('skips committing a no-op burst (capturedOld === final)', () => {
			eqCommands.addBand(makeFilter({ freq: 1000, gain: 5 }));

			eqCommands.updateBand(0, { gain: 5 }); // same value, after a roundtrip
			eqCommands.flushBand(0);

			// Only one history entry — the addBand. No phantom updateBand.
			commandHistory.undo(frStore);
			expect(eqStore.filters).toHaveLength(0);
			expect(commandHistory.canUndo).toBe(false);
		});
	});

	describe('toggleBandEnabled', () => {
		it('toggle is its own undo entry and is undoable', () => {
			eqCommands.addBand(makeFilter({ freq: 1000, gain: 3, enabled: true }));
			eqCommands.toggleBandEnabled(0, false);
			expect(eqStore.filters[0].enabled).toBe(false);

			commandHistory.undo(frStore);
			expect(eqStore.filters[0].enabled).toBe(true);
			expect(eqStore.filters[0].gain).toBe(3);
		});

		it('flushes a pending drag burst on another band before committing', () => {
			vi.useFakeTimers();
			eqCommands.addBand(makeFilter({ freq: 500, gain: 0 }));
			eqCommands.addBand(makeFilter({ freq: 1000, gain: 0 }));

			eqCommands.updateBand(1, { gain: 5 }); // pending burst for band 1
			eqCommands.toggleBandEnabled(0, false); // should flush band 1 first

			// history: [add0, add1, drag1, toggle0]
			commandHistory.undo(frStore); // undo toggle → enabled restored
			expect(eqStore.filters[0].enabled).toBe(true);
			expect(eqStore.filters[1].gain).toBe(5); // drag still committed

			vi.useRealTimers();
		});

		it('is a no-op when the band already has the target enabled state', () => {
			eqCommands.addBand(makeFilter({ freq: 1000, enabled: true }));
			eqCommands.toggleBandEnabled(0, true); // already true
			expect(commandHistory.canUndo).toBe(true); // only addBand in history
			commandHistory.undo(frStore);
			expect(commandHistory.canUndo).toBe(false);
		});
	});

	describe('active constraint enforcement', () => {
		const strict = parametricPreset('strict', {
			label: 'Strict 2-band',
			maxBands: 2,
			types: ['PK'],
			freq: { min: 100, max: 10000 },
			gain: { min: -6, max: 6 },
			q: { min: 0.5, max: 5 }
		});

		beforeEach(() => {
			eqConstraintsStore.presets = [strict];
			eqConstraintsStore.activeId = strict.id;
		});

		afterEach(() => {
			eqConstraintsStore.presets = [...BUILTIN_PRESETS];
			eqConstraintsStore.activeId = DEFAULT_CONSTRAINT_ID;
		});

		it('updateBand clamps the edit to the preset bounds before recording it', () => {
			eqStore.filters = [makeFilter({ freq: 1000, gain: 0 })];

			eqCommands.updateBand(0, { gain: 20 }); // beyond gainMax
			expect(eqStore.filters[0].gain).toBe(6);
			eqCommands.flushBand(0);

			commandHistory.undo(frStore);
			expect(eqStore.filters[0].gain).toBe(0);
		});

		it('updateBand pins a disallowed type to an allowed one', () => {
			eqStore.filters = [makeFilter({ freq: 1000 })];
			eqCommands.updateBand(0, { type: 'LSQ' }); // allowLsq is false
			eqCommands.flushBand(0);
			expect(eqStore.filters[0].type).toBe('PK');
		});

		it('addBand rejects additions past maxBands and creates no history entry', () => {
			expect(eqCommands.addBand(makeFilter({ freq: 500 }))).toBe(true);
			expect(eqCommands.addBand(makeFilter({ freq: 600 }))).toBe(true);
			expect(eqCommands.addBand(makeFilter({ freq: 700 }))).toBe(false);
			expect(eqStore.filters.map((f) => f.freq)).toEqual([500, 600]);

			// Exactly two entries in history — the rejected add pushed nothing.
			commandHistory.undo(frStore);
			commandHistory.undo(frStore);
			expect(eqStore.filters).toHaveLength(0);
			expect(commandHistory.canUndo).toBe(false);
		});

		it('addBand clamps the incoming filter into range', () => {
			eqCommands.addBand(makeFilter({ freq: 20, gain: -30, q: 9 }));
			expect(eqStore.filters[0]).toMatchObject({ freq: 100, gain: -6, q: 5 });
		});

		it('replaceFilters clamps values, trims to maxBands, and stays undoable', () => {
			eqStore.filters = [makeFilter({ freq: 1000, gain: 1 })];

			eqCommands.replaceFilters([
				makeFilter({ freq: 50, gain: 12, q: 0.2 }),
				makeFilter({ freq: 15000, gain: -12, q: 8 }),
				makeFilter({ freq: 2000, gain: 3 })
			]);

			expect(eqStore.filters).toHaveLength(2); // third row trimmed by maxBands
			expect(eqStore.filters[0]).toMatchObject({ freq: 100, gain: 6, q: 0.5 });
			expect(eqStore.filters[1]).toMatchObject({ freq: 10000, gain: -6, q: 5 });

			commandHistory.undo(frStore);
			expect(eqStore.filters).toHaveLength(1);
			expect(eqStore.filters[0].gain).toBe(1);
		});

		it('updateBand snaps onto a stepped grid', () => {
			eqConstraintsStore.presets = [
				parametricPreset('stepped', { gain: { min: -12, max: 12, step: 0.5 } })
			];
			eqConstraintsStore.activeId = 'stepped';
			eqStore.filters = [makeFilter()];
			eqCommands.updateBand(0, { gain: 3.3 });
			eqCommands.flushBand(0);
			expect(eqStore.filters[0].gain).toBe(3.5);
		});

		it('reclampToActiveConstraint folds the list in one undo entry, and says whether it did', () => {
			eqStore.filters = [makeFilter({ gain: 9 }), makeFilter({ freq: 2000, gain: 1 })];
			expect(eqCommands.reclampToActiveConstraint()).toBe(true);
			expect(eqStore.filters[0].gain).toBe(6);
			expect(eqCommands.reclampToActiveConstraint()).toBe(false);
			commandHistory.undo(frStore);
			expect(eqStore.filters[0].gain).toBe(9);
		});

		it('reclampToActiveConstraint lays a graphic EQ over the list, one row per band', () => {
			eqConstraintsStore.presets = [
				graphicPreset('three', [
					{ freq: 100, q: 1.4 },
					{ freq: 1000, q: 1.4 },
					{ freq: 10000, q: 1.4 }
				])
			];
			eqConstraintsStore.activeId = 'three';
			eqStore.filters = [makeFilter({ freq: 900, gain: 4 })];
			eqCommands.reclampToActiveConstraint();
			expect(eqStore.filters.map((f) => [f.freq, f.gain])).toEqual([
				[100, 0],
				[1000, 4],
				[10000, 0]
			]);
		});

		// The cap is what one output has to realise. 2 shared bands fill a 2-band
		// device; 1 shared + 1 L + 1 R also fills it, but 1 L + 1 R does not.
		it('counts maxBands per output, not per list', () => {
			expect(eqCommands.addBand(makeFilter({ freq: 500, channel: 'L' }))).toBe(true);
			expect(eqCommands.addBand(makeFilter({ freq: 600, channel: 'R' }))).toBe(true);
			expect(eqCommands.addBand(makeFilter({ freq: 700, channel: 'L' }))).toBe(true);
			// Left now needs 2 slots; a shared band would push it to 3.
			expect(eqCommands.addBand(makeFilter({ freq: 800 }))).toBe(false);
			expect(eqStore.filters).toHaveLength(3);
		});
	});

	describe('per-channel bands', () => {
		it('treats a channel change as a real edit rather than a no-op burst', () => {
			eqStore.filters = [makeFilter({ freq: 1000 })];

			eqCommands.updateBand(0, { channel: 'L' });
			eqCommands.flushBand(0);

			expect(eqStore.filters[0].channel).toBe('L');
			commandHistory.undo(frStore);
			expect(eqStore.filters[0].channel).toBeUndefined();
		});

		it('applySnapshot applies a state that differs only by channel', () => {
			eqStore.filters = [makeFilter({ freq: 1000 })];

			eqCommands.applySnapshot([makeFilter({ freq: 1000, channel: 'R' })], 0);

			expect(eqStore.filters[0].channel).toBe('R');
		});

		describe('replaceFiltersInScope', () => {
			const shared = makeFilter({ freq: 100 });
			const left = makeFilter({ freq: 200, channel: 'L' });
			const right = makeFilter({ freq: 300, channel: 'R' });

			beforeEach(() => {
				eqStore.filters = [shared, left, right];
			});

			it('replaces one bucket and leaves the others intact', () => {
				eqCommands.replaceFiltersInScope([makeFilter({ freq: 900 })], 'L');

				expect(eqStore.filters.map((f) => [f.channel ?? 'BOTH', f.freq])).toEqual([
					['BOTH', 100],
					['L', 900],
					['R', 300]
				]);
			});

			it('stamps the scope onto the incoming bands', () => {
				// The producer (AutoEQ) is channel-blind and hands over bare filters.
				eqCommands.replaceFiltersInScope([makeFilter({ freq: 900 })], 'R');
				expect(eqStore.filters.find((f) => f.freq === 900)?.channel).toBe('R');
			});

			it('replaces only the shared bucket in BOTH scope', () => {
				eqCommands.replaceFiltersInScope([makeFilter({ freq: 900 })], 'BOTH');

				expect(eqStore.filters.map((f) => [f.channel ?? 'BOTH', f.freq])).toEqual([
					['BOTH', 900],
					['L', 200],
					['R', 300]
				]);
			});

			it('empties a bucket without touching the rest', () => {
				eqCommands.replaceFiltersInScope([], 'L');
				expect(eqStore.filters.map((f) => f.freq)).toEqual([100, 300]);
			});

			it('is one undo entry', () => {
				eqCommands.replaceFiltersInScope([makeFilter({ freq: 900 })], 'L');
				commandHistory.undo(frStore);
				expect(eqStore.filters.map((f) => f.freq)).toEqual([100, 200, 300]);
			});

			// Auto-applied AutoEQ re-runs fold into the run that started them, so one
			// undo returns to before AutoEQ rather than to the previous nudge.
			it('folds an amended result into the same undo entry', () => {
				const first = eqCommands.replaceFiltersInScope([makeFilter({ freq: 900 })], 'L');
				const second = eqCommands.replaceFiltersInScope([makeFilter({ freq: 950 })], 'L', first);

				expect(second).toBe(first);
				expect(eqStore.filters.map((f) => f.freq)).toEqual([100, 950, 300]);
				commandHistory.undo(frStore);
				expect(eqStore.filters.map((f) => f.freq)).toEqual([100, 200, 300]);
				expect(commandHistory.canUndo).toBe(false);
			});

			it('pushes a new entry once something else has landed on top', () => {
				const first = eqCommands.replaceFiltersInScope([makeFilter({ freq: 900 })], 'L');
				eqCommands.addBand(makeFilter({ freq: 5000 }));
				const second = eqCommands.replaceFiltersInScope([makeFilter({ freq: 950 })], 'L', first);

				expect(second).not.toBe(first);
				commandHistory.undo(frStore);
				expect(eqStore.filters.map((f) => f.freq)).toEqual([100, 900, 300, 5000]);
			});
		});
	});

	describe('site filters', () => {
		const bass: EQFilter = {
			enabled: true,
			type: 'LSQ',
			freq: 105,
			q: 0.707,
			gain: 0,
			siteFilter: 'bass'
		};

		beforeEach(() => {
			siteFilters.value = [BASS_FILTER, EAR_FILTER];
		});

		afterEach(() => {
			siteFilters.value = undefined;
			eqStore.channelScope = 'BOTH';
			eqConstraintsStore.presets = [...BUILTIN_PRESETS];
			eqConstraintsStore.activeId = DEFAULT_CONSTRAINT_ID;
		});

		it('adds one at its own type, frequency and Q, flat, for both ears, and only once', () => {
			eqStore.channelScope = 'L';

			expect(eqCommands.addSiteFilter(BASS_FILTER)).toBe(true);
			expect(eqCommands.addSiteFilter(BASS_FILTER)).toBe(false);

			expect(eqStore.filters).toEqual([bass]);
		});

		it('is undone and redone like a band', () => {
			eqCommands.addSiteFilter(BASS_FILTER);
			eqCommands.updateBand(0, { gain: 4 });
			eqCommands.flushBand(0);

			commandHistory.undo(frStore);
			expect(eqStore.filters).toEqual([bass]);
			commandHistory.undo(frStore);
			expect(eqStore.filters).toEqual([]);
			commandHistory.redo(frStore);
			commandHistory.redo(frStore);
			expect(eqStore.filters).toEqual([{ ...bass, gain: 4 }]);
		});

		// A drag on the graph sends a frequency with the gain: only the gain lands.
		it('takes only a gain, on its own step and inside its own range', () => {
			eqStore.filters = [bass];

			eqCommands.updateBand(0, { type: 'PK', freq: 500, q: 3, gain: 3.3 });
			eqCommands.flushBand(0);
			expect(eqStore.filters).toEqual([{ ...bass, gain: 3.5 }]);

			eqCommands.updateBand(0, { gain: 50 });
			eqCommands.flushBand(0);
			expect(eqStore.filters[0].gain).toBe(20);
		});

		describe('under a constraint', () => {
			const strict = parametricPreset('strict', {
				maxBands: 2,
				types: ['PK'],
				gain: { min: -6, max: 6 }
			});

			beforeEach(() => {
				eqConstraintsStore.presets = [strict];
				eqConstraintsStore.activeId = strict.id;
			});

			it('take a band of the cap, and a full cap refuses one', () => {
				eqStore.filters = [makeFilter({ freq: 500 }), makeFilter({ freq: 600 })];
				expect(eqCommands.addSiteFilter(EAR_FILTER)).toBe(false);
				expect(eqStore.filters).toHaveLength(2);
			});

			it('keep their gain inside the constraint as well as their own range', () => {
				eqStore.filters = [{ ...bass, type: 'PK', freq: 2750, q: 1, siteFilter: 'ear' }];
				eqCommands.updateBand(0, { gain: 10 });
				eqCommands.flushBand(0);
				expect(eqStore.filters[0].gain).toBe(6);
			});

			// 3.3 on the device's 0.5 dB grid is 3.5, past the site's own limit.
			it('keep their gain inside their own range where the device’s step would round past it', () => {
				const stepped = parametricPreset('stepped', { gain: { min: -12, max: 12, step: 0.5 } });
				eqConstraintsStore.presets = [stepped];
				eqConstraintsStore.activeId = stepped.id;
				siteFilters.value = [{ ...EAR_FILTER, max: 3.3, step: 0.1 }];
				eqStore.filters = [{ ...bass, type: 'PK', freq: 2750, q: 1, siteFilter: 'ear' }];

				eqCommands.updateBand(0, { gain: 3.3 });
				eqCommands.flushBand(0);
				expect(eqStore.filters[0].gain).toBe(3);

				eqCommands.updateBand(0, { gain: 2.4 });
				eqCommands.flushBand(0);
				expect(eqStore.filters[0].gain).toBe(2.5);
			});

			// At 0 dB a band does nothing, and eqcaps checks none that does nothing.
			it('are added as the site defines them, flagged once turned up, and Fit makes one an ordinary band', () => {
				expect(eqCommands.addSiteFilter(BASS_FILTER)).toBe(true);
				expect(eqStore.filters).toEqual([bass]);
				eqCommands.updateBand(0, { gain: 4 });
				eqCommands.flushBand(0);
				expect(eqStore.filters).toEqual([{ ...bass, gain: 4 }]);
				expect(eqConstraintsStore.violations[0].type).toBe(true);

				eqCommands.reclampToActiveConstraint();

				expect(eqStore.filters[0].type).toBe('PK');
				expect(eqStore.filters[0].siteFilter).toBeUndefined();
			});

			// Only Fit moves one: a run or a sort that folded it would make it an ordinary band.
			it('stay as the site defines them through a run and a sort, their gain inside the constraint', () => {
				eqStore.filters = [makeFilter({ freq: 900 }), { ...bass, gain: 10 }];

				eqCommands.replaceFiltersInScope([makeFilter({ freq: 500 })], 'BOTH');
				expect(eqStore.filters).toEqual([makeFilter({ freq: 500 }), { ...bass, gain: 6 }]);

				eqCommands.replaceFilters([...eqStore.filters].reverse());
				expect(eqStore.filters).toEqual([{ ...bass, gain: 6 }, makeFilter({ freq: 500 })]);
			});
		});

		// A share link can open one under a graphic EQ, which has no row for it.
		it('stay through a run on a graphic EQ, after its rows, their gain inside its range', () => {
			const graphic = graphicPreset('two', [
				{ freq: 100, q: 1.4 },
				{ freq: 1000, q: 1.4 }
			]);
			eqConstraintsStore.presets = [graphic];
			eqConstraintsStore.activeId = graphic.id;
			eqStore.filters = [{ ...bass, gain: 15 }];
			const rows = [
				makeFilter({ freq: 100, q: 1.4, gain: 2 }),
				makeFilter({ freq: 1000, q: 1.4, gain: -3 })
			];

			eqCommands.replaceFiltersInScope(rows, 'BOTH');

			expect(eqStore.filters).toEqual([...rows, { ...bass, gain: 10 }]);
		});

		it('stay through a run that replaces the shared bands, after them', () => {
			const left = makeFilter({ freq: 200, channel: 'L' });
			eqStore.filters = [makeFilter({ freq: 100 }), bass, left];

			eqCommands.replaceFiltersInScope([makeFilter({ freq: 900 })], 'BOTH');

			expect(eqStore.filters).toEqual([makeFilter({ freq: 900 }), bass, left]);
		});

		it('come back from History as ordinary bands once the site no longer has them', () => {
			eqCommands.applySnapshot([{ ...bass, siteFilter: 'gone' }, bass], 0);

			expect(eqStore.filters[0]).not.toHaveProperty('siteFilter');
			expect(eqStore.filters[1]).toEqual(bass);
		});

		it('come back from History as site filters over the same band held as an ordinary one', () => {
			const { siteFilter: _siteFilter, ...plain } = bass;
			eqStore.filters = [plain];

			eqCommands.applySnapshot([bass], eqStore.preamp);

			expect(eqStore.filters).toEqual([bass]);
		});

		// One filter to the user, two shelves in the list: 5 dB each per dB/oct, the low one reversed.
		describe('a tilt', () => {
			const low: EQFilter = {
				enabled: true,
				type: 'LSQ',
				freq: 112,
				q: 0.35,
				gain: 0,
				siteFilter: 'tilt'
			};
			const high: EQFilter = { ...low, type: 'HSQ', freq: 3550 };
			const gains = () => eqStore.filters.map((f) => f.gain);

			beforeEach(() => {
				siteFilters.value = [TILT_FILTER];
			});

			it('is added as two shelves, and only once', () => {
				expect(eqCommands.addSiteFilter(TILT_FILTER)).toBe(true);
				expect(eqCommands.addSiteFilter(TILT_FILTER)).toBe(false);

				expect(eqStore.filters).toEqual([low, high]);
				commandHistory.undo(frStore);
				expect(eqStore.filters).toEqual([]);
			});

			it('takes a slope in dB/oct on both shelves, as one undo entry', () => {
				eqStore.filters = [low, high];

				eqCommands.setSiteFilterGain(0, -0.52);
				eqCommands.setSiteFilterGain(0, -1);
				eqCommands.flushBand(1);
				expect(gains()).toEqual([5, -5]);
				expect(eqStore.isEnabled).toBe(true);

				eqCommands.setSiteFilterGain(1, 9);
				eqCommands.flushBand(0);
				expect(gains()).toEqual([-10, 10]);

				commandHistory.undo(frStore);
				expect(gains()).toEqual([5, -5]);
				commandHistory.undo(frStore);
				expect(eqStore.filters).toEqual([low, high]);
				expect(commandHistory.canUndo).toBe(false);
			});

			// A node on the graph is one shelf: dragging it moves the slope, and the other shelf with it.
			it('moves both shelves with either, on the slope’s step', () => {
				eqStore.filters = [low, makeFilter(), high];

				eqCommands.updateBand(2, { freq: 900, gain: 3.3 });
				eqCommands.flushBand(2);
				expect(eqStore.filters).toEqual([
					{ ...low, gain: -3.5 },
					makeFilter(),
					{ ...high, gain: 3.5 }
				]);
				expect(eqCommands.siteGain(0, 3.3)).toBe(3.5);
				expect(eqCommands.siteGainStep(0)).toBe(0.5);
				expect(eqCommands.siteGainStep(1)).toBeNull();

				commandHistory.undo(frStore);
				expect(eqStore.filters).toEqual([low, makeFilter(), high]);
			});

			it('puts back the gains both shelves held, in the same undo entry as the steps', () => {
				const held = [
					{ ...low, gain: -1.2 },
					{ ...high, gain: 1.2 }
				];
				eqStore.filters = held;

				eqCommands.setSiteFilterGain(0, 0.5);
				expect(gains()).toEqual([-2.5, 2.5]);
				eqCommands.restoreBandGains([0, 1], [-1.2, 1.2]);
				eqCommands.flushAll();

				expect(eqStore.filters).toEqual(held);
				expect(commandHistory.canUndo).toBe(false);
			});

			it('is switched and removed whole, each as one undo entry', () => {
				eqStore.filters = [low, makeFilter(), high];

				eqCommands.toggleBandEnabled(2, false);
				expect(eqStore.filters.map((f) => f.enabled)).toEqual([false, true, false]);
				commandHistory.undo(frStore);
				expect(eqStore.filters).toEqual([low, makeFilter(), high]);

				eqCommands.removeBand(2);
				expect(eqStore.filters).toEqual([makeFilter()]);
				commandHistory.undo(frStore);
				expect(eqStore.filters).toEqual([low, makeFilter(), high]);
			});

			describe('under a constraint', () => {
				function constrain(gain: { min: number; max: number; step?: number }, maxBands = 0) {
					const preset = parametricPreset('device', { maxBands, gain });
					eqConstraintsStore.presets = [preset];
					eqConstraintsStore.activeId = preset.id;
				}

				it('takes two bands of the cap, and a cap with one left refuses it', () => {
					constrain({ min: -12, max: 12 }, 2);
					eqStore.filters = [makeFilter()];

					expect(eqCommands.addSiteFilter(TILT_FILTER)).toBe(false);
					expect(eqStore.filters).toEqual([makeFilter()]);
				});

				// 2 dB/oct asks for -10 and +10 dB: the steepest slope both shelves reach is 1.2.
				it('stops at the slope both shelves can reach', () => {
					constrain({ min: -12, max: 6 });
					eqStore.filters = [low, high];

					eqCommands.setSiteFilterGain(0, 2);

					expect(gains()).toEqual([-6, 6]);
				});

				// 0.1 dB/oct is half a dB a shelf, which a 1 dB grid rounds to 1 on one and 0 on the other.
				it('steps on to the next slope the device holds on both shelves', () => {
					constrain({ min: -12, max: 12, step: 1 });
					eqStore.filters = [low, high];

					eqCommands.setSiteFilterGain(0, 0.1);
					expect(gains()).toEqual([-1, 1]);

					eqCommands.setSiteFilterGain(0, 0.3);
					expect(gains()).toEqual([-2, 2]);
				});

				it('comes out of a fold that parts its shelves as two ordinary shelves', () => {
					constrain({ min: -12, max: 6 });
					const steep = [
						{ ...low, gain: -10 },
						{ ...high, gain: 10 }
					];

					eqCommands.replaceFilters(steep);

					expect(gains()).toEqual([-10, 6]);
					expect(eqStore.filters.some((f) => 'siteFilter' in f)).toBe(false);
				});

				it('comes out of a constraint picked over it that parts its shelves as two ordinary shelves', () => {
					const preset = parametricPreset('device', { gain: { min: -12, max: 6 } });
					eqConstraintsStore.presets = [preset];
					eqStore.filters = [
						{ ...low, gain: -10 },
						{ ...high, gain: 10 }
					];

					eqCommands.applyConstraintDroppingPerChannel(preset.id);

					expect(gains()).toEqual([-10, 6]);
					expect(eqStore.filters.some((f) => 'siteFilter' in f)).toBe(false);
				});

				// Most devices take whole hertz: Fit has nothing to move.
				it('sits as added on a device that takes whole hertz', () => {
					const preset = parametricPreset('device', { freq: { min: 20, max: 20000, step: 1 } });
					eqConstraintsStore.presets = [preset];
					eqConstraintsStore.activeId = preset.id;
					eqCommands.addSiteFilter(TILT_FILTER);

					expect(eqCommands.reclampToActiveConstraint()).toBe(false);
				});
			});

			it('comes back from History as two ordinary shelves with one of them gone', () => {
				eqCommands.applySnapshot([{ ...low, gain: -5 }, makeFilter()], 0);

				expect(eqStore.filters[0]).not.toHaveProperty('siteFilter');
			});
		});
	});
});
