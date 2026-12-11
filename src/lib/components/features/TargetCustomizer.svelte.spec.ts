/**
 * `TargetCustomizer` is the per-target slider stack — Tilt / Bass / Treble and
 * whatever else the operator declares under `TARGET_CUSTOMIZER`.
 *
 * The component itself holds no slider state: everything lives in
 * `targetAdjustmentStore` so it survives the panel switches that unmount this
 * subtree. So the assertions here are about the two directions of that wiring —
 * what the store puts on screen, and what each control writes back — plus the
 * mount-time bookkeeping (registering the target's slider record).
 *
 * `TARGET_CUSTOMIZER` config is read once and memoized inside the store, so it
 * is installed at module scope rather than per test.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import TargetCustomizer from './TargetCustomizer.svelte';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { targetAdjustmentStore } from '#lib/stores/target-adjustment-store.svelte.js';
import { dataProvider } from '#lib/services/data-provider.svelte.js';
import { commandHistory } from '#lib/services/command-history.svelte.js';
import type { FRDataObject } from '#lib/types/data-types.js';
import * as m from '#lib/paraglide/messages.js';

window.GRAPHTOOL_CONFIG = {
	TARGET_CUSTOMIZER: {
		CUSTOMIZABLE_TARGETS: ['Harman'],
		FILTERS: [
			{ id: 'tilt', name: 'Tilt (dB/oct)', type: 'TILT', freq: 0, q: 0 },
			{
				id: 'bass',
				name: 'Bass (dB)',
				type: 'LSQ',
				freq: 105,
				q: 0.707,
				description: 'Low shelf at 105 Hz'
			},
			{ id: 'treble', name: 'Treble (dB)', type: 'HSQ', freq: 2500, q: 0.42 },
			{ id: 'hrtf', name: 'HRTF (dB)', type: 'PK', freq: 8000, q: 2, min: -3, max: 3, step: 0.1 },
			// No frequency or Q: the curve could not take it, so it is skipped with a warning.
			{ id: 'broken', name: 'Broken (dB)', type: 'PK' }
		],
		FILTER_PRESET: [{ name: 'Bassy', filter: { bass: 4, treble: 0 } }],
		INITIAL_TARGET_FILTERS: [{ name: 'Harman', filter: { bass: 2 } }]
	}
} as never;

const UUID = 'target-uuid';

function makeTarget(overrides: Partial<FRDataObject> = {}): FRDataObject {
	const channels = {
		AVG: {
			data: [
				[20, 80],
				[1000, 80],
				[20000, 80]
			] as [number, number][],
			metadata: { minFreq: 20, maxFreq: 20000 }
		}
	};
	return {
		uuid: UUID,
		type: 'target',
		identifier: 'Harman',
		channels,
		// As every target built by the curve builders carries it.
		unadjustedChannels: channels,
		dispChannel: ['AVG'],
		dispSuffix: '',
		colors: { AVG: 'oklch(0.7 0.1 30)' },
		dash: '',
		...overrides
	};
}

/** Mount with the FR entry present, then open the popover. */
async function open(item: FRDataObject = makeTarget()) {
	frStore.set(item.uuid, item);
	const result = render(TargetCustomizer, { uuid: item.uuid, item });
	await page.getByRole('button', { name: m.target_customizer_btn_view() }).click();
	await expect
		.element(page.getByRole('button', { name: m.target_customizer_btn_reset() }))
		.toBeVisible();
	return result;
}

function slider(id: string) {
	return page.getByLabelText(new RegExp(`^${id}\\b`));
}

describe('TargetCustomizer', () => {
	let applyTargetAdjustment: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		frStore.delete(UUID);
		targetAdjustmentStore.delete(UUID);
		applyTargetAdjustment = vi
			.spyOn(dataProvider, 'applyTargetAdjustment')
			.mockImplementation(() => {});
	});

	afterEach(() => {
		vi.restoreAllMocks();
		frStore.delete(UUID);
		targetAdjustmentStore.delete(UUID);
	});

	// ── Gating ───────────────────────────────────────────────────────────────

	describe('gating', () => {
		it('renders nothing for a target the operator did not list', async () => {
			const item = makeTarget({ identifier: 'Diffuse Field' });
			frStore.set(UUID, item);
			await render(TargetCustomizer, { uuid: UUID, item });

			expect(page.getByRole('button', { name: m.target_customizer_btn_view() }).elements()).toEqual(
				[]
			);
		});

		it('renders the trigger for a listed target', async () => {
			frStore.set(UUID, makeTarget());
			await render(TargetCustomizer, { uuid: UUID, item: makeTarget() });

			await expect
				.element(page.getByRole('button', { name: m.target_customizer_btn_view() }))
				.toBeInTheDocument();
		});

		it('matches the config entry with or without the " Target" suffix', async () => {
			const item = makeTarget({ identifier: 'Harman Target' });
			frStore.set(UUID, item);
			await render(TargetCustomizer, { uuid: UUID, item });

			await expect
				.element(page.getByRole('button', { name: m.target_customizer_btn_view() }))
				.toBeInTheDocument();
		});
	});

	// ── Mount-time bookkeeping ───────────────────────────────────────────────

	describe('registration', () => {
		it('registers an adjustment record for the target', async () => {
			frStore.set(UUID, makeTarget());
			await render(TargetCustomizer, { uuid: UUID, item: makeTarget() });

			await vi.waitFor(() => expect(targetAdjustmentStore.has(UUID)).toBe(true));
		});

		it('seeds the sliders from INITIAL_TARGET_FILTERS', async () => {
			await open();

			await expect.element(slider('Bass')).toHaveValue('2');
		});

		it('does not apply an adjustment to an item without unadjusted channels', async () => {
			const item = makeTarget({ unadjustedChannels: undefined });
			frStore.set(UUID, item);
			await render(TargetCustomizer, { uuid: UUID, item });
			// Registration lands in the same flush as the apply effect's first run.
			await vi.waitFor(() => expect(targetAdjustmentStore.has(UUID)).toBe(true));

			expect(applyTargetAdjustment).not.toHaveBeenCalled();
		});

		it('keeps the adjustments when the component unmounts but the curve stays', async () => {
			const { unmount } = await open();
			await slider('Bass').fill('5');

			await unmount();

			expect(targetAdjustmentStore.get(UUID).values.bass).toBe(5);
			expect(frStore.get(UUID)!.unadjustedChannels).toBeDefined();
		});

		it('cleans up once the curve itself is gone', async () => {
			const { unmount } = await open();
			frStore.delete(UUID);

			await unmount();

			expect(targetAdjustmentStore.has(UUID)).toBe(false);
		});
	});

	// ── Undo history ─────────────────────────────────────────────────────────
	// The apply effect runs on every mount, and the panel remounts on every panel
	// switch. A mount that changes nothing must not leave an entry for Ctrl+Z to land on.

	describe('undo history', () => {
		it('adds no undo entry when the panel is reopened with nothing changed', async () => {
			// The real implementation, still spied so the calls can be awaited.
			applyTargetAdjustment.mockRestore();
			applyTargetAdjustment = vi.spyOn(dataProvider, 'applyTargetAdjustment');
			const item = makeTarget();
			frStore.set(UUID, item);

			const first = await render(TargetCustomizer, { uuid: UUID, item });
			await vi.waitFor(() => expect(applyTargetAdjustment).toHaveBeenCalledTimes(1));
			await first.unmount();
			commandHistory.clear();

			await render(TargetCustomizer, { uuid: UUID, item });
			await vi.waitFor(() => expect(applyTargetAdjustment).toHaveBeenCalledTimes(2));

			expect(commandHistory.canUndo).toBe(false);
		});

		// The first mount registers the target; it is not something the user did.
		it('adds no undo entry on the first mount of a target with no initial filters', async () => {
			applyTargetAdjustment.mockRestore();
			applyTargetAdjustment = vi.spyOn(dataProvider, 'applyTargetAdjustment');
			const item = makeTarget({ identifier: 'Diffuse Field' });
			frStore.set(UUID, item);

			await render(TargetCustomizer, { uuid: UUID, item });
			await vi.waitFor(() => expect(applyTargetAdjustment).toHaveBeenCalledTimes(1));

			expect(commandHistory.canUndo).toBe(false);
		});

		it('applies the initial filters on the first mount without an undo entry', async () => {
			applyTargetAdjustment.mockRestore();
			applyTargetAdjustment = vi.spyOn(dataProvider, 'applyTargetAdjustment');
			const item = makeTarget();
			frStore.set(UUID, item);

			await render(TargetCustomizer, { uuid: UUID, item });
			await vi.waitFor(() => expect(applyTargetAdjustment).toHaveBeenCalledTimes(1));

			const applied = frStore.get(UUID)!;
			expect(applied.adjustmentLabel).toBe('(Bass: +2.0dB)');
			expect(applied.channels).not.toEqual(item.channels);
			expect(commandHistory.canUndo).toBe(false);
		});

		it('records exactly one undo entry for a slider edit after mount', async () => {
			applyTargetAdjustment.mockRestore();
			applyTargetAdjustment = vi.spyOn(dataProvider, 'applyTargetAdjustment');
			await open();
			await vi.waitFor(() => expect(applyTargetAdjustment).toHaveBeenCalledTimes(1));
			expect(commandHistory.canUndo).toBe(false);

			await slider('Bass').fill('5');
			await vi.waitFor(() => expect(commandHistory.canUndo).toBe(true));
			expect(frStore.get(UUID)!.adjustmentLabel).toBe('(Bass: +5.0dB)');

			commandHistory.undo(frStore);
			expect(commandHistory.canUndo).toBe(false);
		});

		// The entry carries the slider record, so the sliders follow the curve through undo and redo.
		describe('undo and redo of a slider edit', () => {
			beforeEach(() => {
				applyTargetAdjustment.mockRestore();
				applyTargetAdjustment = vi.spyOn(dataProvider, 'applyTargetAdjustment');
			});

			async function editBassTo5() {
				await open();
				await vi.waitFor(() => expect(applyTargetAdjustment).toHaveBeenCalledTimes(1));
				const initial = frStore.get(UUID)!.channels;
				await slider('Bass').fill('5');
				await vi.waitFor(() => expect(commandHistory.canUndo).toBe(true));
				expect(frStore.get(UUID)!.adjustmentLabel).toBe('(Bass: +5.0dB)');
				return initial;
			}

			/** Undo, then wait for the apply effect's re-run on the record the undo wrote back. */
			async function undoAndSettle() {
				const calls = applyTargetAdjustment.mock.calls.length;
				commandHistory.undo(frStore);
				await vi.waitFor(() =>
					expect(applyTargetAdjustment.mock.calls.length).toBeGreaterThan(calls)
				);
			}

			it('shows the previous value on the slider and the previous curve after undo', async () => {
				const initial = await editBassTo5();

				commandHistory.undo(frStore);

				await expect.element(slider('Bass')).toHaveValue('2');
				expect(targetAdjustmentStore.get(UUID).values.bass).toBe(2);
				expect(frStore.get(UUID)!.adjustmentLabel).toBe('(Bass: +2.0dB)');
				expect(frStore.get(UUID)!.channels).toEqual(initial);
			});

			it('keeps the redo entry once the effect has re-applied the restored record', async () => {
				await editBassTo5();

				await undoAndSettle();

				expect(commandHistory.canRedo).toBe(true);
				expect(commandHistory.canUndo).toBe(false);
			});

			it('shows the edited value on the slider and the edited curve after redo', async () => {
				await editBassTo5();
				const edited = frStore.get(UUID)!.channels;
				await undoAndSettle();

				const calls = applyTargetAdjustment.mock.calls.length;
				commandHistory.redo(frStore);

				await expect.element(slider('Bass')).toHaveValue('5');
				expect(targetAdjustmentStore.get(UUID).values.bass).toBe(5);
				expect(frStore.get(UUID)!.adjustmentLabel).toBe('(Bass: +5.0dB)');
				expect(frStore.get(UUID)!.channels).toEqual(edited);
				// The effect re-applies the redone record; it must leave the entry as it was.
				await vi.waitFor(() =>
					expect(applyTargetAdjustment.mock.calls.length).toBeGreaterThan(calls)
				);
				expect(commandHistory.canUndo).toBe(true);
				expect(commandHistory.canRedo).toBe(false);
			});

			it('restores the record and the curve when undone with the panel closed', async () => {
				const { unmount } = await open();
				await vi.waitFor(() => expect(applyTargetAdjustment).toHaveBeenCalledTimes(1));
				const initial = frStore.get(UUID)!.channels;
				await slider('Bass').fill('5');
				await vi.waitFor(() => expect(commandHistory.canUndo).toBe(true));
				await unmount();

				commandHistory.undo(frStore);
				expect(targetAdjustmentStore.get(UUID).values.bass).toBe(2);
				expect(frStore.get(UUID)!.channels).toEqual(initial);

				commandHistory.redo(frStore);
				expect(targetAdjustmentStore.get(UUID).values.bass).toBe(5);
				expect(frStore.get(UUID)!.adjustmentLabel).toBe('(Bass: +5.0dB)');
			});
		});
	});

	// ── Sliders ──────────────────────────────────────────────────────────────

	describe('sliders', () => {
		it('writes the dragged value back to the store', async () => {
			await open();
			await slider('Bass').fill('-3.5');

			expect(targetAdjustmentStore.get(UUID).values.bass).toBe(-3.5);
		});

		it('re-applies the adjustment through dataProvider', async () => {
			await open();
			applyTargetAdjustment.mockClear();
			await slider('Bass').fill('6');

			await vi.waitFor(() => expect(applyTargetAdjustment).toHaveBeenCalledWith(UUID));
		});

		it('prints the current value to one decimal', async () => {
			await open();
			await slider('Bass').fill('-3.5');

			await expect.element(page.getByText('-3.5', { exact: true })).toBeInTheDocument();
		});

		it('gives a TILT filter the narrow dB/oct range', async () => {
			await open();
			await page.getByRole('combobox').first().selectOptions('tilt');

			const el = slider('Tilt').element() as HTMLInputElement;
			expect([el.min, el.max, el.step]).toEqual(['-2', '2', '0.1']);
		});

		it('gives a shelf filter the wide dB range', async () => {
			await open();

			const el = slider('Bass').element() as HTMLInputElement;
			expect([el.min, el.max, el.step]).toEqual(['-20', '20', '0.5']);
		});

		it('gives a filter the range its definition sets', async () => {
			await open();
			await page.getByRole('combobox').first().selectOptions('hrtf');

			const el = slider('HRTF').element() as HTMLInputElement;
			expect([el.min, el.max, el.step]).toEqual(['-3', '3', '0.1']);
		});

		it('explains a filter that carries a description', async () => {
			await open();
			await page
				.getByRole('button', { name: m.info_popover_about({ topic: 'Bass (dB)' }) })
				.click();

			await expect.element(page.getByText('Low shelf at 105 Hz')).toBeInTheDocument();
			await expect.element(page.getByText('Low Shelf, 105 Hz, Q 0.707')).toBeInTheDocument();
		});

		// The tooltip on the name is the pointer's alone: touch and the keyboard read it here.
		it('says what a filter is behind its info button, description or not', async () => {
			await open();
			await page.getByRole('combobox').first().selectOptions('treble');
			await page
				.getByRole('button', { name: m.info_popover_about({ topic: 'Treble (dB)' }) })
				.click();

			await expect.element(page.getByText('High Shelf, 2500 Hz, Q 0.42')).toBeInTheDocument();
		});

		it('has no info button for a tilt without a description, which has nothing to say', async () => {
			await open();
			await page.getByRole('combobox').first().selectOptions('tilt');

			await expect.element(slider('Tilt')).toBeInTheDocument();
			await expect
				.element(
					page.getByRole('button', { name: m.info_popover_about({ topic: 'Tilt (dB/oct)' }) })
				)
				.not.toBeInTheDocument();
		});
	});

	// ── Add / remove / preset / reset ────────────────────────────────────────

	describe('filter stack', () => {
		it('names both pickers', async () => {
			await open();

			await expect
				.element(page.getByRole('combobox', { name: m.target_customizer_add_filter() }))
				.toBeInTheDocument();
			await expect
				.element(page.getByRole('combobox', { name: m.target_customizer_preset() }))
				.toBeInTheDocument();
		});

		it('shows the empty note when nothing is active', async () => {
			const item = makeTarget({ identifier: 'Harman' });
			frStore.set(UUID, item);
			targetAdjustmentStore.ensure(UUID, 'Harman');
			targetAdjustmentStore.reset(UUID);
			await render(TargetCustomizer, { uuid: UUID, item });
			await page.getByRole('button', { name: m.target_customizer_btn_view() }).click();

			await expect.element(page.getByText(m.target_customizer_no_filters())).toBeInTheDocument();
		});

		it('adds a filter from the picker', async () => {
			await open();
			await page.getByRole('combobox').first().selectOptions('treble');

			expect(targetAdjustmentStore.get(UUID).activeIds).toContain('treble');
			await expect.element(slider('Treble')).toHaveValue('0');
		});

		it('offers no filter without a frequency and Q, which would be a slider that moves nothing', async () => {
			vi.spyOn(console, 'warn').mockImplementation(() => {});
			await open();

			const picker = page.getByRole('combobox').first().element() as HTMLSelectElement;
			const values = [...picker.options].map((o) => o.value);
			expect(values).toEqual(['', 'tilt', 'treble', 'hrtf']);
		});

		it('drops the added filter out of the picker', async () => {
			await open();
			const picker = page.getByRole('combobox').first();
			await picker.selectOptions('treble');

			const values = [...(picker.element() as HTMLSelectElement).options].map((o) => o.value);
			expect(values).not.toContain('treble');
		});

		it('removes a filter from its X button', async () => {
			await open();
			await page.getByRole('button', { name: 'Remove' }).click();

			expect(targetAdjustmentStore.get(UUID).activeIds).toEqual([]);
			expect(targetAdjustmentStore.get(UUID).values.bass).toBeUndefined();
		});

		it('names the trigger and each remove button after the curve when it is given one', async () => {
			const item = makeTarget();
			frStore.set(UUID, item);
			await render(TargetCustomizer, { uuid: UUID, item, name: 'Harman' });
			await page
				.getByRole('button', { name: m.target_customizer_btn_view_named({ name: 'Harman' }) })
				.click();

			await page
				.getByRole('button', {
					name: m.target_customizer_btn_remove_named({ filter: 'Bass (dB)', name: 'Harman' })
				})
				.click();
			expect(targetAdjustmentStore.get(UUID).activeIds).toEqual([]);
		});

		it('applies a preset from the preset picker', async () => {
			await open();
			await page.getByRole('combobox').last().selectOptions('Bassy');

			// The preset's zero-gain entries are dropped — only `bass` stays active.
			expect(targetAdjustmentStore.get(UUID).activeIds).toEqual(['bass']);
			await expect.element(slider('Bass')).toHaveValue('4');
		});

		it('clears every slider on Reset', async () => {
			await open();
			await page.getByRole('button', { name: m.target_customizer_btn_reset() }).click();

			expect(targetAdjustmentStore.get(UUID)).toEqual({ activeIds: [], values: {}, preset: '' });
			await expect.element(page.getByText(m.target_customizer_no_filters())).toBeInTheDocument();
		});
	});
});
