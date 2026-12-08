/**
 * `eqPreampToast` says once that Auto lowered the preamp, after a burst of edits has settled.
 * It runs for the page's lifetime, so no Equalizer tab has to be showing the band list.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import { eqStore, type EQFilter } from '#lib/stores/eq-store.svelte.js';
import { eqHistoryStore } from '#lib/stores/eq-history-store.svelte.js';
import { menuStore } from '#lib/stores/menu-store.svelte.js';
import { eqCommands } from './eq-commands.js';
import { eqCurve } from './eq-curve.svelte.js';
import { eqPreampToast } from './eq-preamp-toast.svelte.js';
import { toast } from './toast.js';

vi.mock('./toast.js', () => ({
	toast: { info: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}));

function makeFilter(overrides: Partial<EQFilter> = {}): EQFilter {
	return { enabled: true, type: 'PK', freq: 1000, q: 1.0, gain: 0, ...overrides };
}

/** `filters` is read back from the store, as the link service does: the store holds a proxy. */
function fromUnipeq(filters: EQFilter[], preamp: number, auto: boolean) {
	const fixed = auto ? null : preamp;
	eqStore.filters = filters;
	eqStore.linkedPreamp = { preamp, auto, filters: eqStore.filters, fixed: { L: fixed, R: fixed } };
}

/** Walks one band's gain through `gains` the way a slider drag would. */
async function drag(gains: number[]) {
	for (const gain of gains) {
		eqStore.filters = [makeFilter({ gain })];
		await new Promise((resolve) => setTimeout(resolve, 30));
	}
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The state a test starts from is settled, so only its own edits make a burst. */
function settle() {
	flushSync();
	eqPreampToast.reset();
	vi.mocked(toast.info).mockClear();
}

describe('eqPreampToast', () => {
	beforeAll(() => {
		// The preamp is derived by this sync; the toast only follows it.
		eqCurve.installSync();
		eqPreampToast.install();
	});

	beforeEach(() => {
		eqStore.filters = [];
		eqStore.linkedPreamp = null;
		eqStore.preamp = 0;
		menuStore.currentPanel = 'equalizer';
		settle();
	});

	afterEach(() => {
		eqStore.filters = [];
		eqStore.linkedPreamp = null;
		menuStore.currentPanel = 'graph';
		settle();
	});

	it('announces a reduction once, after the edits stop', async () => {
		// Every step of a drag lowers the preamp; one toast should say where it
		// ended, not one per step.
		await drag([1, 2, 3, 4, 5, 6]);

		expect(eqStore.preamp).toBe(-6);
		expect(toast.info).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(toast.info).toHaveBeenCalledOnce(), { timeout: 2000 });
		expect(vi.mocked(toast.info).mock.calls[0][0]).toContain('-6.0');
	});

	it('stays quiet when a drag dips and comes back', async () => {
		await drag([3, 6, 3, 0]);
		await wait(1200);

		expect(toast.info).not.toHaveBeenCalled();
	});

	it('stays quiet when an A/B switch lowers it', async () => {
		// Switching sides restores a finished EQ; its preamp is part of it.
		const a = [makeFilter({ gain: 1 })];
		const b = [makeFilter({ gain: 6 })];
		eqHistoryStore.snapshots = [
			{ id: 'h-a', timestamp: 1, filters: a, preamp: -1, summary: '' },
			{ id: 'h-b', timestamp: 2, filters: b, preamp: -6, summary: '' }
		];
		eqHistoryStore.setA('h-a');
		eqHistoryStore.setB('h-b');
		eqStore.filters = a;
		settle();

		eqCommands.applySnapshot(b, -6);
		await vi.waitFor(() => expect(eqStore.preamp).toBe(-6));
		await wait(1200);

		expect(toast.info).not.toHaveBeenCalled();
		eqHistoryStore.snapshots = [];
		eqHistoryStore.setA(null);
		eqHistoryStore.setB(null);
	});

	it('stays quiet about an edit made with another panel open', async () => {
		menuStore.currentPanel = 'graph';

		await drag([3, 6]);
		await wait(1200);

		expect(eqStore.preamp).toBe(-6);
		expect(toast.info).not.toHaveBeenCalled();
	});

	it('drops a burst still waiting when another panel’s change moves the preamp on', async () => {
		await drag([3]);
		menuStore.currentPanel = 'graph';

		await drag([6]);
		await wait(1200);

		expect(eqStore.preamp).toBe(-6);
		expect(toast.info).not.toHaveBeenCalled();
	});

	describe('while linked with uniPEQ', () => {
		it('stays quiet when a fixed preamp lowers it', async () => {
			fromUnipeq([makeFilter()], 0, true);
			settle();

			fromUnipeq([makeFilter({ gain: 2 })], -3.5, false);
			await vi.waitFor(() => expect(eqStore.preamp).toBe(-3.5));
			await wait(1200);

			expect(toast.info).not.toHaveBeenCalled();
		});

		it('announces Auto lowering it after a boost', async () => {
			fromUnipeq([makeFilter()], 0, true);
			settle();

			fromUnipeq([makeFilter({ gain: 3.5 })], -3.5, true);

			await vi.waitFor(() => expect(toast.info).toHaveBeenCalledOnce(), { timeout: 2000 });
			expect(vi.mocked(toast.info).mock.calls[0][0]).toContain('-3.5');
		});

		it('announces Auto replacing a fixed preamp with a lower one', async () => {
			const bands = [makeFilter({ gain: 4.8 })];
			fromUnipeq(bands, -3.5, false);
			await vi.waitFor(() => expect(eqStore.preamp).toBe(-3.5));
			settle();

			fromUnipeq(bands, -4.8, true);

			await vi.waitFor(() => expect(toast.info).toHaveBeenCalledOnce(), { timeout: 2000 });
			expect(vi.mocked(toast.info).mock.calls[0][0]).toContain('-4.8');
		});
	});
});
