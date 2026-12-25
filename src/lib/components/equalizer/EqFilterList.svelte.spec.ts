/**
 * `EqFilterList` is the band editor: the preamp readout, Add and the More menu
 * (sort, constraint, delete all), the band list, and import/export.
 *
 * Covered here is the master-toggle rule the component owns, which the store
 * and command layer cannot express on their own: **the first** band added to an
 * empty stack switches EQ on, later ones do not. Adding a band to a stack the
 * user has deliberately bypassed is an edit, and re-enabling under them would
 * fight the `\` momentary-compare workflow.
 *
 * `eqCommands.ensureEnabled` itself is unit-tested in `services/eq-commands.spec.ts`,
 * and its momentary-hold redirect in `services/keyboard-shortcuts.spec.ts`.
 */
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import EqFilterList from './EqFilterList.svelte';
import { eqStore, type EQFilter } from '#lib/stores/eq-store.svelte.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { eqHistoryStore } from '#lib/stores/eq-history-store.svelte.js';
import type { ChannelData, FRDataObject } from '#lib/types/data-types.js';
import {
	eqConstraintsStore,
	BUILTIN_PRESETS,
	DEFAULT_CONSTRAINT_ID
} from '#lib/stores/eq-constraints-store.svelte.js';
import { commandHistory } from '#lib/services/command-history.svelte.js';
import { eqCommands } from '#lib/services/eq-commands.js';
import { eqCurve } from '#lib/services/eq-curve.svelte.js';
import { conformFilters } from '#lib/utils/eq-constraint.js';
import { toast } from '#lib/services/toast.js';
import { downloadText } from '#lib/utils/download-text.js';
import { parametricPreset } from '#lib/utils/__fixtures__/eq-profiles.js';
import {
	BASS_FILTER,
	EAR_FILTER,
	TILT_FILTER,
	setSiteFilters
} from '#lib/services/eq-site-filter.fixtures.js';
import { siteFilterBands } from '#lib/services/eq-site-filter.js';

vi.mock('#lib/services/toast.js', () => ({
	toast: { info: vi.fn(), success: vi.fn(), error: vi.fn(), warning: vi.fn() }
}));

vi.mock('#lib/utils/download-text.js', () => ({ downloadText: vi.fn(), downloadBlob: vi.fn() }));

function makeFilter(overrides: Partial<EQFilter> = {}): EQFilter {
	return { enabled: true, type: 'PK', freq: 1000, q: 1.0, gain: 0, ...overrides };
}

/** `filters` is read back from the store, as the link service does: the store holds a proxy. */
function fromUnipeq(filters: EQFilter[], preamp: number, auto: boolean) {
	const fixed = auto ? null : preamp;
	eqStore.filters = filters;
	eqStore.linkedPreamp = { preamp, auto, filters: eqStore.filters, fixed: { L: fixed, R: fixed } };
}

/**
 * The preamp as its rolling columns show it, digits only. The screen-reader copy beside them
 * would still be in the document with the columns hidden or wrong.
 */
async function expectPreampShown(digits: string) {
	await vi.waitFor(() => {
		const columns = [...document.querySelectorAll<HTMLElement>('[data-rolling-digit]')];
		expect(columns.map((column) => column.dataset.rollingDigit).join('')).toBe(digits);
		for (const column of columns) {
			expect(column.parentElement).toBeVisible();
			expect(column.parentElement!.getBoundingClientRect().height).toBeGreaterThan(0);
		}
	});
}

const addButton = () => page.getByRole('button', { name: 'Add band' });
/** The X on a band's own row; `band` is its 1-based number in the flat array. */
const removeButton = (band = 1) => page.getByRole('button', { name: `Remove filter ${band}` });

/** Open the menu behind `trigger` and hand back the item called `name`. */
async function menuItem(trigger: string, name: string) {
	await page.getByRole('button', { name: trigger, exact: true }).click();
	return page.getByRole('menuitem', { name, exact: true });
}

describe('EqFilterList', () => {
	// The preamp is derived by the page-lifetime sync AppShell installs, not by
	// this component; the readout only follows it.
	beforeAll(() => eqCurve.installSync());

	beforeEach(() => {
		eqStore.filters = [];
		eqStore.preamp = 0;
		eqStore.isEnabled = false;
		eqStore.channelScope = 'BOTH';
		eqStore.momentaryOverride = null;
		eqStore.momentaryRestore = null;
		eqConstraintsStore.presets = [...BUILTIN_PRESETS];
		eqConstraintsStore.activeId = DEFAULT_CONSTRAINT_ID;
		commandHistory.clear();
	});

	afterEach(() => {
		vi.restoreAllMocks();
		eqStore.filters = [];
		eqStore.linkedPreamp = null;
		eqStore.isEnabled = false;
		eqStore.channelScope = 'BOTH';
		delete window.GRAPHTOOL_CONFIG;
	});

	describe('the preamp', () => {
		it('covers the full peak of a narrow boost that falls between grid points', async () => {
			// 2070 Hz sits halfway between two points of the old 100-point grid,
			// which read this +6 dB, Q 6 peak as about +5.1 dB and let it clip.
			eqStore.filters = [makeFilter({ freq: 2070, q: 6, gain: 6 })];
			await render(EqFilterList);

			await vi.waitFor(() => expect(eqStore.preamp).toBe(-6));
		});

		it('is read out as a plain number', async () => {
			eqStore.filters = [makeFilter({ freq: 1000, q: 1, gain: 3 })];
			await render(EqFilterList);

			await expect.element(page.getByText('-3.0', { exact: true })).toBeInTheDocument();
			await expectPreampShown('30');
		});

		describe('lowered by Auto', () => {
			const announcement = () => page.getByRole('status').filter({ hasText: 'auto-reduced' });
			const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

			/** Walks one band's gain through `gains` the way a slider drag would. */
			async function drag(gains: number[]) {
				for (const gain of gains) {
					eqStore.filters = [makeFilter({ gain })];
					await wait(30);
				}
			}

			it('is announced once to a screen reader, after the edits stop, with no device linked', async () => {
				await render(EqFilterList);
				const regions = page.getByRole('status').elements();

				await drag([1, 2, 3, 4, 5, 6]);

				expect(eqStore.preamp).toBe(-6);
				expect(announcement().elements()).toHaveLength(0);
				await expect
					.element(announcement(), { timeout: 3000 })
					.toHaveTextContent('Preamp auto-reduced to -6.0 dB to prevent clipping');
				// A region that was there before it had anything to say, and not the readout's own text.
				expect(regions).toContain(announcement().element());
				expect(announcement().element().querySelector('[data-rolling-digit]')).toBeNull();
				expect(toast.info).not.toHaveBeenCalled();
			});

			it('is not announced when a drag dips and comes back, or raises it', async () => {
				// Settled before the list mounts, as it is under the page's own sync.
				eqStore.filters = [makeFilter({ gain: 3 })];
				await vi.waitFor(() => expect(eqStore.preamp).toBe(-3));
				await render(EqFilterList);

				await drag([6, 3, 1]);
				await wait(1200);

				expect(announcement().elements()).toHaveLength(0);
			});

			it('is not announced for a preamp fixed in uniPEQ', async () => {
				fromUnipeq([makeFilter({ gain: 1 })], -1, false);
				await render(EqFilterList);

				fromUnipeq([makeFilter({ gain: 1 })], -6, false);
				await expectPreampShown('60');
				await wait(1200);

				expect(announcement().elements()).toHaveLength(0);
			});

			it('is not announced when an A/B switch restores a lower one', async () => {
				const a = [makeFilter({ gain: 1 })];
				const b = [makeFilter({ gain: 6 })];
				eqHistoryStore.snapshots = [
					{ id: 'h-a', timestamp: 1, filters: a, preamp: -1, summary: '' },
					{ id: 'h-b', timestamp: 2, filters: b, preamp: -6, summary: '' }
				];
				eqHistoryStore.setA('h-a');
				eqHistoryStore.setB('h-b');
				eqStore.filters = a;
				await render(EqFilterList);
				await expectPreampShown('10');

				eqCommands.applySnapshot(b, -6);
				await expectPreampShown('60');
				await wait(1200);

				expect(announcement().elements()).toHaveLength(0);
				eqHistoryStore.snapshots = [];
				eqHistoryStore.setA(null);
				eqHistoryStore.setB(null);
			});
		});

		describe('while linked with uniPEQ', () => {
			const clipWarning = () => page.getByText(/may clip/);

			it('warns when a fixed preamp leaves less room than the bands boost by', async () => {
				fromUnipeq([makeFilter({ gain: 4.8 })], -3.5, false);
				await render(EqFilterList);

				await expect
					.element(page.getByText('This preamp may clip: the bands need -4.8 dB or lower.'))
					.toBeVisible();
			});

			it('does not warn when a fixed preamp leaves enough room', async () => {
				fromUnipeq([makeFilter({ gain: 4.8 })], -6, false);
				await render(EqFilterList);

				await expect.element(page.getByText('-6.0', { exact: true })).toBeInTheDocument();
				await expectPreampShown('60');
				expect(clipWarning().elements()).toHaveLength(0);
			});

			it('does not warn under Auto', async () => {
				fromUnipeq([makeFilter({ gain: 4.8 })], -3.5, true);
				await render(EqFilterList);

				await expect.element(page.getByText('-3.5', { exact: true })).toBeInTheDocument();
				await expectPreampShown('35');
				expect(clipWarning().elements()).toHaveLength(0);
			});

			it('warns for a channel apart whose own bands need more room than its fixed preamp', async () => {
				// Left fixed at -1 dB under a +4 dB boost; right on Auto at -6 dB for its +6 dB.
				eqStore.filters = [
					makeFilter({ gain: 4, channel: 'L' }),
					makeFilter({ gain: 6, channel: 'R' })
				];
				eqStore.linkedPreamp = {
					preamp: -6,
					auto: false,
					filters: eqStore.filters,
					fixed: { L: -1, R: null }
				};
				await render(EqFilterList);

				await expect
					.element(page.getByText('This preamp may clip: the bands need -4.0 dB or lower.'))
					.toBeVisible();
			});

			it('says what to lower a preamp that boosts to, over bands that only cut', async () => {
				fromUnipeq([makeFilter({ gain: -3 })], 2, false);
				await render(EqFilterList);

				await expect
					.element(page.getByText('This preamp may clip: the bands need 0.0 dB or lower.'))
					.toBeVisible();
			});

			it('keeps the warning’s live region in place before it has anything to say', async () => {
				fromUnipeq([makeFilter({ gain: 4.8 })], -6, false);
				await render(EqFilterList);
				const before = page.getByRole('status').elements();

				fromUnipeq([makeFilter({ gain: 4.8 })], -3.5, false);

				await expect.element(clipWarning()).toBeVisible();
				expect(before).toContain(clipWarning().element().closest('[role="status"]'));
			});
		});
	});

	describe('the master toggle', () => {
		it('switches on when the first band is added to an empty stack', async () => {
			await render(EqFilterList);

			await addButton().click();

			await vi.waitFor(() => expect(eqStore.filters).toHaveLength(1));
			expect(eqStore.isEnabled).toBe(true);
		});

		it('stays off when a band joins a stack the user has bypassed', async () => {
			eqStore.filters = [makeFilter()];
			await render(EqFilterList);

			await addButton().click();

			await vi.waitFor(() => expect(eqStore.filters).toHaveLength(2));
			expect(eqStore.isEnabled).toBe(false);
		});

		// Emptying the stack and adding again is a fresh start, so the rule is
		// "the stack was empty", not "this is the first add of the session".
		it('switches on again after the stack has been emptied', async () => {
			eqStore.filters = [makeFilter()];
			await render(EqFilterList);

			await removeButton().click();
			await vi.waitFor(() => expect(eqStore.filters).toHaveLength(0));
			expect(eqStore.isEnabled).toBe(false);

			await addButton().click();

			await vi.waitFor(() => expect(eqStore.filters).toHaveLength(1));
			expect(eqStore.isEnabled).toBe(true);
		});
	});

	// ── Channel scoping ──────────────────────────────────────────────────────

	describe('the Graphic EQ export', () => {
		const exportItem = () => menuItem('Export EQ', 'Export as Graphic EQ (Wavelet)');

		/** The `<freq> <gain>` pairs of the one file written. */
		function exportedCurve(): [number, number][] {
			expect(downloadText).toHaveBeenCalledOnce();
			const text = vi.mocked(downloadText).mock.calls[0][0];
			expect(text.startsWith('GraphicEQ: ')).toBe(true);
			return text
				.slice('GraphicEQ: '.length)
				.split('; ')
				.map((pair) => pair.split(' ').map(Number) as [number, number]);
		}

		/** Peak-to-trough of a curve, dB. Flat is 0 — the export normalizes its top to 0. */
		const spread = (curve: [number, number][]) =>
			Math.max(...curve.map(([, g]) => g)) - Math.min(...curve.map(([, g]) => g));

		beforeEach(() => {
			vi.mocked(downloadText).mockClear();
			vi.mocked(toast.warning).mockClear();
		});

		// A GraphicEQ line has no per-band ON/OFF, so a disabled band can only be
		// honoured by leaving it out of the summed curve.
		it('leaves disabled bands out of the curve', async () => {
			eqStore.filters = [
				makeFilter({ freq: 1000, gain: 6 }),
				makeFilter({ freq: 100, gain: -12, enabled: false })
			];
			await render(EqFilterList);
			await (await exportItem()).click();

			const curve = exportedCurve();
			// Only the +6 dB peak remains: well short of the 18 dB a −12 dB
			// band would add, and the bass sits at the flat floor of the curve.
			expect(spread(curve)).toBeCloseTo(6, 0);
			const bass = curve.find(([f]) => f >= 100)!;
			expect(bass[1]).toBeCloseTo(-6, 0);
		});

		it('is unavailable while no shared band is on', async () => {
			eqStore.filters = [makeFilter({ gain: 6, enabled: false })];
			await render(EqFilterList);
			const item = await exportItem();
			await expect.element(item).toHaveAttribute('data-disabled');

			eqStore.filters = [makeFilter({ gain: 6, enabled: false }), makeFilter({ gain: 3 })];
			await expect.element(item).not.toHaveAttribute('data-disabled');
		});

		// Wavelet applies one curve to both ears, so an L/R-only band has nowhere
		// to go. It is dropped — with a warning — rather than split into files.
		it('writes one file of the shared bands and warns about L/R-only ones', async () => {
			eqStore.filters = [
				makeFilter({ freq: 1000, gain: 6 }),
				makeFilter({ freq: 100, gain: -12, channel: 'L' }),
				makeFilter({ freq: 5000, gain: 4, channel: 'R', enabled: false })
			];
			await render(EqFilterList);
			await (await exportItem()).click();

			expect(spread(exportedCurve())).toBeCloseTo(6, 0);
			expect(toast.warning).toHaveBeenCalledOnce();
			// The disabled R band was never going to be written; only the live L one counts.
			expect(vi.mocked(toast.warning).mock.calls[0][0]).toContain('1');
		});

		it('stays unavailable when every live band is per-channel', async () => {
			eqStore.filters = [makeFilter({ gain: 6, channel: 'L' })];
			await render(EqFilterList);
			await expect.element(await exportItem()).toHaveAttribute('data-disabled');
		});

		it('does not warn when there is nothing per-channel to drop', async () => {
			eqStore.filters = [makeFilter({ gain: 6 })];
			await render(EqFilterList);
			await (await exportItem()).click();

			expect(downloadText).toHaveBeenCalledOnce();
			expect(toast.warning).not.toHaveBeenCalled();
		});
	});

	describe('the EQ export file name', () => {
		const exportItem = () => menuItem('Export EQ', 'Export as Parametric EQ');

		const channel: ChannelData = {
			data: [
				[20, 0],
				[20000, 0]
			],
			metadata: { minFreq: 20, maxFreq: 20000 }
		};

		function sourceItem(overrides: Partial<FRDataObject> = {}): FRDataObject {
			return {
				uuid: 'src',
				type: 'phone',
				identifier: 'Name',
				channels: { AVG: channel },
				dispChannel: ['AVG'],
				dispSuffix: '',
				colors: { AVG: '#000' },
				dash: '1 0',
				samples: [{ label: 'Center', AVG: channel }],
				...overrides
			};
		}

		function exportedName(): string {
			expect(downloadText).toHaveBeenCalledOnce();
			return vi.mocked(downloadText).mock.calls[0][1];
		}

		beforeEach(() => {
			vi.mocked(downloadText).mockClear();
			eqStore.filters = [makeFilter({ gain: 3 })];
		});

		afterEach(() => {
			eqStore.sourcePhoneUUID = null;
			eqStore.sourceSample = null;
			frStore.clear();
		});

		it('warns and writes nothing when no band is complete', async () => {
			vi.mocked(toast.warning).mockClear();
			vi.mocked(toast.success).mockClear();
			eqStore.filters = [makeFilter({ freq: null })];
			await render(EqFilterList);
			await (await exportItem()).click();

			expect(toast.warning).toHaveBeenCalledOnce();
			expect(downloadText).not.toHaveBeenCalled();
			expect(toast.success).not.toHaveBeenCalled();
		});

		it('is a bare "filters.txt" with no EQ source', async () => {
			await render(EqFilterList);
			await (await exportItem()).click();

			expect(exportedName()).toBe('filters.txt');
		});

		it('names the source and its variant', async () => {
			frStore.set('src', sourceItem({ dispSuffix: 'Suffix' }));
			eqStore.sourcePhoneUUID = 'src';
			await render(EqFilterList);
			await (await exportItem()).click();

			expect(exportedName()).toBe('Name Suffix filters.txt');
		});

		it('adds a picked run after the variant', async () => {
			frStore.set('src', sourceItem({ dispSuffix: 'Suffix' }));
			eqStore.sourcePhoneUUID = 'src';
			eqStore.sourceSample = { index: 0, variant: 'Suffix' };
			await render(EqFilterList);
			await (await exportItem()).click();

			expect(exportedName()).toBe('Name Suffix Center filters.txt');
		});

		it('uses single spaces for a picked run when the source has no variant', async () => {
			frStore.set('src', sourceItem());
			eqStore.sourcePhoneUUID = 'src';
			eqStore.sourceSample = { index: 0, variant: '' };
			await render(EqFilterList);
			await (await exportItem()).click();

			expect(exportedName()).toBe('Name Center filters.txt');
		});
	});

	describe('importing a filter file', () => {
		/** Hand the hidden file input a file, the way the picker would. */
		function importText(text: string) {
			const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
			const transfer = new DataTransfer();
			transfer.items.add(new File([text], 'filters.txt', { type: 'text/plain' }));
			input.files = transfer.files;
			input.dispatchEvent(new Event('change', { bubbles: true }));
		}

		beforeEach(() => {
			vi.mocked(toast.success).mockClear();
			vi.mocked(toast.warning).mockClear();
			vi.mocked(toast.error).mockClear();
		});

		it('says how many filters it imported, singular for one', async () => {
			await render(EqFilterList);
			importText('Filter 1: ON PK Fc 100 Hz Gain 3.0 dB Q 1.000');
			await vi.waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
			expect(vi.mocked(toast.success).mock.calls[0][1]).toMatchObject({
				description: '1 filter'
			});

			vi.mocked(toast.success).mockClear();
			importText(
				[
					'Filter 1: ON PK Fc 100 Hz Gain 3.0 dB Q 1.000',
					'Filter 2: ON PK Fc 200 Hz Gain 2.0 dB Q 1.000'
				].join('\n')
			);
			await vi.waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
			expect(vi.mocked(toast.success).mock.calls[0][1]).toMatchObject({
				description: '2 filters'
			});
		});

		it('switches the equalizer on', async () => {
			expect(eqStore.isEnabled).toBe(false);
			await render(EqFilterList);
			importText('Filter 1: ON PK Fc 100 Hz Gain 3.0 dB Q 1.000');

			await vi.waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
			expect(eqStore.isEnabled).toBe(true);
		});

		// An imported parametric file is authored without a device constraint in
		// mind, so a limiting preset would fold it into the wrong shape.
		it('drops a limiting constraint before replacing the bands', async () => {
			eqConstraintsStore.setActive('generic-10-band');
			expect(eqConstraintsStore.isLimiting).toBe(true);
			await render(EqFilterList);
			importText('Filter 1: ON PK Fc 123 Hz Gain 3.0 dB Q 1.000');

			await vi.waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
			expect(eqConstraintsStore.activeId).toBe(DEFAULT_CONSTRAINT_ID);
			expect(eqStore.filters).toHaveLength(1);
			expect(eqStore.filters[0].freq).toBe(123);
		});

		// The drop is part of the import, so it has to come back with the old bands: undoing only
		// the bands would leave the user's restriction silently lifted.
		it('is one undo entry that restores the bands and the restriction it dropped', async () => {
			eqConstraintsStore.setActive('generic-10-band');
			eqStore.filters = conformFilters(
				[makeFilter({ freq: 1000, gain: 3 })],
				eqConstraintsStore.profile
			);
			const before = eqStore.filters.map((f) => ({ ...f }));
			commandHistory.clear();
			await render(EqFilterList);
			importText('Filter 1: ON PK Fc 123 Hz Gain 3.0 dB Q 1.000');
			await vi.waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
			expect(eqConstraintsStore.activeId).toBe(DEFAULT_CONSTRAINT_ID);

			eqCommands.flushAll();
			commandHistory.undo(frStore);
			expect(eqConstraintsStore.activeId).toBe('generic-10-band');
			expect(eqStore.filters).toEqual(before);
			expect(commandHistory.canUndo).toBe(false);

			commandHistory.redo(frStore);
			expect(eqConstraintsStore.activeId).toBe(DEFAULT_CONSTRAINT_ID);
			expect(eqStore.filters).toHaveLength(1);
			expect(eqStore.filters[0].freq).toBe(123);
		});

		it('is still one undo entry with no restriction in force', async () => {
			eqStore.filters = [makeFilter({ freq: 500 })];
			commandHistory.clear();
			await render(EqFilterList);
			importText('Filter 1: ON PK Fc 123 Hz Gain 3.0 dB Q 1.000');
			await vi.waitFor(() => expect(toast.success).toHaveBeenCalledOnce());

			eqCommands.flushAll();
			commandHistory.undo(frStore);
			expect(eqStore.filters.map((f) => f.freq)).toEqual([500]);
			expect(eqConstraintsStore.activeId).toBe(DEFAULT_CONSTRAINT_ID);
			expect(commandHistory.canUndo).toBe(false);
		});

		it('reports a file with no usable filter and leaves the EQ alone', async () => {
			eqStore.filters = [makeFilter({ freq: 500 })];
			await render(EqFilterList);
			importText('Preamp: -3 dB\nFilter: ON NO Fc 200 Hz');

			await vi.waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
			expect(vi.mocked(toast.error).mock.calls[0][1]).toMatchObject({
				description: 'No valid filters found in file'
			});
			expect(toast.success).not.toHaveBeenCalled();
			expect(toast.warning).not.toHaveBeenCalled();
			expect(eqStore.filters).toHaveLength(1);
			expect(eqStore.filters[0].freq).toBe(500);
			expect(eqStore.isEnabled).toBe(false);
		});

		it('reports a file that cannot be read, and still resets the input', async () => {
			eqStore.filters = [makeFilter({ freq: 500 })];
			vi.spyOn(console, 'error').mockImplementation(() => {});
			await render(EqFilterList);
			const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
			const unreadable = new File(['x'], 'filters.txt', { type: 'text/plain' });
			vi.spyOn(unreadable, 'text').mockRejectedValue(new DOMException('gone', 'NotFoundError'));
			const transfer = new DataTransfer();
			transfer.items.add(unreadable);
			input.files = transfer.files;
			input.dispatchEvent(new Event('change', { bubbles: true }));

			await vi.waitFor(() => expect(toast.error).toHaveBeenCalledOnce());
			expect(vi.mocked(toast.error).mock.calls[0][1]).toMatchObject({
				description: 'The file could not be read'
			});
			await vi.waitFor(() => expect(input.value).toBe(''));
			expect(eqStore.filters).toHaveLength(1);
		});

		it('offers the extensions EQ files travel under', async () => {
			await render(EqFilterList);
			const accept = document.querySelector<HTMLInputElement>('input[type="file"]')!.accept;
			expect(accept.split(',')).toEqual(expect.arrayContaining(['.txt', '.cfg', '.conf']));
		});

		// A band the EQ can't model is left out; without a word, the EQ on
		// screen would quietly differ from the file the user chose.
		it('warns how many filter lines it had to skip', async () => {
			await render(EqFilterList);
			importText(
				[
					'Filter: ON PK Fc 100 Hz Gain 3.0 dB Q 1.000',
					// No Q: nothing to build. A notch with one would import.
					'Filter: ON NO Fc 200 Hz',
					'Filter: ON LS 6dB Fc 300 Hz Gain 3.0 dB'
				].join('\n')
			);

			await vi.waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
			expect(eqStore.filters).toHaveLength(1);
			expect(toast.warning).toHaveBeenCalledOnce();
			expect(vi.mocked(toast.warning).mock.calls[0][0]).toContain('2');
		});

		it('does not warn when the whole file imports', async () => {
			await render(EqFilterList);
			importText('Filter 1: ON PK Fc 100 Hz Gain 3.0 dB Q 1.000');

			await vi.waitFor(() => expect(toast.success).toHaveBeenCalledOnce());
			expect(toast.warning).not.toHaveBeenCalled();
		});
	});

	describe('channel scope', () => {
		/** Number-input triples, one per rendered band card. */
		const cardCount = () => document.querySelectorAll('input[type="number"]').length / 3;

		/** The scope segments are the only radio items in this component. */
		const scopeButton = (label: string) =>
			[...document.querySelectorAll<HTMLButtonElement>('button[role="radio"]')].find((b) =>
				b.textContent!.trim().startsWith(label)
			)!;

		// The switch lives on the list, not in the panel header: it scopes this
		// list and decides which bucket `+` fills, and in the header it both read
		// as part of "what am I equalizing" and wrapped that row on a phone.
		it('renders the channel switch at the head of the list', async () => {
			await render(EqFilterList);

			await vi.waitFor(() => expect(scopeButton('L+R')).toBeTruthy());
			expect(scopeButton('L+R').getAttribute('aria-checked')).toBe('true');
			expect(scopeButton('R').getAttribute('aria-checked')).toBe('false');
		});

		it('switches scope from the list and shows each bucket count', async () => {
			eqStore.filters = [makeFilter({ freq: 100 }), makeFilter({ freq: 200, channel: 'R' })];
			await render(EqFilterList);

			await vi.waitFor(() => expect(cardCount()).toBe(1));
			expect(scopeButton('L+R').textContent!.trim()).toBe('L+R (1)');
			expect(scopeButton('R').textContent!.trim()).toBe('R (1)');

			scopeButton('R').click();

			await vi.waitFor(() => expect(eqStore.channelScope).toBe('R'));
			expect(document.querySelector<HTMLInputElement>('input[type="number"]')!.value).toBe('200');
		});

		it('renders only the active bucket', async () => {
			eqStore.filters = [
				makeFilter({ freq: 100 }),
				makeFilter({ freq: 200, channel: 'L' }),
				makeFilter({ freq: 300, channel: 'R' })
			];
			eqStore.channelScope = 'L';
			await render(EqFilterList);

			await vi.waitFor(() => expect(cardCount()).toBe(1));
			expect(document.querySelector<HTMLInputElement>('input[type="number"]')!.value).toBe('200');
		});

		it('says how many shared bands also reach the scoped ear', async () => {
			eqStore.filters = [
				makeFilter({ freq: 100 }),
				makeFilter({ freq: 150 }),
				makeFilter({ freq: 200, channel: 'L' })
			];
			eqStore.channelScope = 'L';
			await render(EqFilterList);

			await expect.element(page.getByText(/2 shared band/)).toBeInTheDocument();
		});

		it('does not show the hint in the shared bucket', async () => {
			eqStore.filters = [makeFilter({ freq: 100 })];
			await render(EqFilterList);

			await vi.waitFor(() => expect(cardCount()).toBe(1));
			expect(document.body.textContent).not.toMatch(/shared band/);
		});

		it('stamps the active scope onto a newly added band', async () => {
			eqStore.channelScope = 'R';
			await render(EqFilterList);

			await addButton().click();

			await vi.waitFor(() => expect(eqStore.filters).toHaveLength(1));
			expect(eqStore.filters[0].channel).toBe('R');
		});

		// Cards are addressed by their index in the flat array; if narrowing the
		// view renumbered them, an edit in the R bucket would hit an L band.
		it('edits the right band when the view is narrowed', async () => {
			eqStore.filters = [
				makeFilter({ freq: 100, channel: 'L' }),
				makeFilter({ freq: 200, channel: 'R' })
			];
			eqStore.channelScope = 'R';
			await render(EqFilterList);

			await vi.waitFor(() => expect(cardCount()).toBe(1));
			const freqBox = document.querySelector<HTMLInputElement>('input[type="number"]')!;
			freqBox.focus();
			await page.getByRole('spinbutton').first().fill('250');
			freqBox.blur();

			await vi.waitFor(() => expect(eqStore.filters[1].freq).toBe(250));
			expect(eqStore.filters[0].freq).toBe(100);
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
		const addMenu = () => page.getByRole('button', { name: 'Add a band or a site filter' });
		const siteGroup = () => page.getByRole('group', { name: 'Site filters' });
		const gainBox = () => page.getByRole('spinbutton', { name: 'Bass (dB) gain, dB' });
		const gainSlider = () => page.getByRole('slider', { name: 'Bass (dB) gain, dB' });

		beforeEach(() => setSiteFilters());

		// The target customizer's filters are not the Equalizer's, whatever their ids.
		it('offers none without EQUALIZER.FILTERS: Add adds a band, and a named band stays a band', async () => {
			window.GRAPHTOOL_CONFIG = { TARGET_CUSTOMIZER: { FILTERS: [BASS_FILTER] } };
			eqStore.filters = [{ ...bass, gain: 3 }];
			await render(EqFilterList);

			await vi.waitFor(() =>
				expect(document.querySelectorAll('input[type="number"]')).toHaveLength(3)
			);
			expect(siteGroup().query()).toBeNull();
			expect(addMenu().query()).toBeNull();

			await addButton().click();
			await vi.waitFor(() => expect(eqStore.filters).toHaveLength(2));
			expect(eqStore.filters[1].type).toBe('PK');
			expect(page.getByRole('menu').query()).toBeNull();
		});

		/** Type `value` into the Bass gain box and leave it, as a user would. */
		async function typeGain(value: string) {
			const box = gainBox().element() as HTMLInputElement;
			box.focus();
			await gainBox().fill(value);
			box.blur();
		}

		it('adds one from the Add menu, for both ears, and offers it only once', async () => {
			eqStore.channelScope = 'L';
			await render(EqFilterList);

			await addMenu().click();
			await page.getByRole('menuitem', { name: 'Bass (dB)', exact: true }).click();

			await vi.waitFor(() => expect(eqStore.filters).toEqual([bass]));
			expect(eqStore.isEnabled).toBe(true);
			await expect.element(siteGroup().getByText('Bass (dB)')).toBeVisible();
			expect((gainBox().element() as HTMLInputElement).value).toBe('0.0');

			await addMenu().click();
			await expect
				.element(page.getByRole('menuitem', { name: 'Bass (dB)', exact: true }))
				.toHaveAttribute('data-disabled');
		});

		it('keeps a typed gain on the site’s step and inside its range', async () => {
			eqStore.filters = [bass];
			await render(EqFilterList);

			await typeGain('3.3');
			await vi.waitFor(() => expect(eqStore.filters[0].gain).toBe(3.5));
			expect((gainBox().element() as HTMLInputElement).value).toBe('3.5');

			await typeGain('50');
			await vi.waitFor(() => expect(eqStore.filters[0].gain).toBe(20));
			expect((gainBox().element() as HTMLInputElement).value).toBe('20.0');
		});

		it('moves the gain with its slider, on the admin’s range and step, and the box follows', async () => {
			setSiteFilters([{ ...BASS_FILTER, min: -6, max: 12, step: 1 }]);
			eqStore.filters = [bass];
			await render(EqFilterList);

			const slider = gainSlider().element() as HTMLInputElement;
			expect([slider.min, slider.max, slider.step]).toEqual(['-6', '12', '1']);
			await expect.element(gainSlider()).toHaveAttribute('aria-valuetext', '0.0 dB');

			await gainSlider().fill('3');

			await vi.waitFor(() => expect(eqStore.filters[0].gain).toBe(3));
			await expect.element(gainBox()).toHaveValue(3);
			await expect.element(gainSlider()).toHaveAttribute('aria-valuetext', '3.0 dB');
		});

		it('makes a slider drag one undo entry as soon as the slider is let go', async () => {
			eqStore.filters = [bass];
			await render(EqFilterList);
			commandHistory.clear();
			const slider = gainSlider().element() as HTMLInputElement;

			slider.value = '3';
			slider.dispatchEvent(new Event('input', { bubbles: true }));
			expect(slider.value).toBe('3');
			expect(commandHistory.canUndo).toBe(false);

			slider.dispatchEvent(new Event('change', { bubbles: true }));
			expect(commandHistory.canUndo).toBe(true);
			commandHistory.undo(frStore);
			expect(eqStore.filters[0].gain).toBe(0);
		});

		// A share link or uniPEQ can leave a gain off the site's grid: the box shows what plays.
		it('shows the gain the band holds, off the site’s grid or not', async () => {
			eqStore.filters = [{ ...bass, gain: 25.3 }];
			await render(EqFilterList);

			await expect.element(gainBox()).toHaveValue(25.3);
		});

		it('puts back the gain it held, off the site’s grid or not, when Escape undoes arrow steps', async () => {
			eqStore.filters = [{ ...bass, gain: 1.23 }];
			await render(EqFilterList);
			const box = gainBox().element() as HTMLInputElement;
			box.focus();

			box.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
			await vi.waitFor(() => expect(eqStore.filters[0].gain).toBe(1.5));
			box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

			await vi.waitFor(() => expect(eqStore.filters[0].gain).toBe(1.23));
		});

		it('lists them apart from the bands, in every channel view', async () => {
			eqStore.filters = [makeFilter({ freq: 100 }), bass, makeFilter({ freq: 200, channel: 'R' })];
			eqStore.channelScope = 'R';
			await render(EqFilterList);

			await expect.element(siteGroup().getByText('Bass (dB)')).toBeVisible();
			// The R band alone among the bands; the shared one is counted below them.
			await expect.element(page.getByText(/1 shared band/)).toBeVisible();
			expect(document.querySelectorAll('input[type="number"]')).toHaveLength(1 + 3);
		});

		// The fixture's filters have no description: the info button is there for the summary.
		it('says what the filter is behind its info button, and the admin’s description with it', async () => {
			setSiteFilters([{ ...BASS_FILTER, description: 'Tilts the bass.' }, EAR_FILTER]);
			eqStore.filters = [bass, { ...bass, type: 'PK', freq: 2750, q: 1, siteFilter: 'ear' }];
			await render(EqFilterList);

			await page.getByRole('button', { name: 'About Ear (dB)' }).click();
			await expect.element(page.getByText('Peak, 2750 Hz, Q 1')).toBeVisible();
			await userEvent.keyboard('{Escape}');

			await page.getByRole('button', { name: 'About Bass (dB)' }).click();
			await expect.element(page.getByText('Low Shelf, 105 Hz, Q 0.707')).toBeVisible();
			await expect.element(page.getByText('Tilts the bass.')).toBeVisible();
		});

		it('shows a description’s formatting, links and paragraphs, and nothing else of its markup', async () => {
			const description =
				'Tilts the <b>bass</b>. <a href="https://example.com/bass" onclick="alert(1)">Why</a>\n' +
				'Second paragraph.<script>alert(1)</script>';
			setSiteFilters([{ ...BASS_FILTER, description }]);
			eqStore.filters = [bass];
			await render(EqFilterList);

			await page.getByRole('button', { name: 'About Bass (dB)' }).click();
			const link = page.getByRole('link', { name: 'Why' });
			await expect.element(link).toHaveAttribute('href', 'https://example.com/bass');
			await expect.element(link).toHaveAttribute('target', '_blank');
			await expect.element(link).not.toHaveAttribute('onclick');

			const first = link.element().closest('p')!;
			expect(first.querySelector('b')?.textContent).toBe('bass');
			expect(first.nextElementSibling?.outerHTML).toMatch(/^<p[^>]*>Second paragraph\.<\/p>$/);
		});

		it('removes one with its own X, and Undo brings it back', async () => {
			eqStore.filters = [bass];
			await render(EqFilterList);

			await page.getByRole('button', { name: 'Remove Bass (dB)' }).click();
			await vi.waitFor(() => expect(eqStore.filters).toEqual([]));
			await expect.element(siteGroup()).not.toBeInTheDocument();

			commandHistory.undo(frStore);
			await expect.element(siteGroup().getByText('Bass (dB)')).toBeVisible();
		});

		// Two shelves in the list, one row here: the slope, in dB/oct.
		describe('a tilt', () => {
			const [low, high] = siteFilterBands(TILT_FILTER);
			const slopeBox = () => page.getByRole('spinbutton', { name: 'Tilt slope, dB/oct' });

			beforeEach(() => setSiteFilters([TILT_FILTER]));

			it('is one row over its two shelves, and says behind its info button what they are', async () => {
				eqStore.filters = [low, high];
				await render(EqFilterList);

				await expect.element(siteGroup().getByText('Tilt', { exact: true })).toBeVisible();
				expect(document.querySelectorAll('input[type="number"]')).toHaveLength(1);

				const box = slopeBox().element() as HTMLInputElement;
				box.focus();
				await slopeBox().fill('-1');
				box.blur();
				await vi.waitFor(() => expect(eqStore.filters.map((f) => f.gain)).toEqual([5, -5]));
				expect(box.value).toBe('-1.0');

				await page.getByRole('button', { name: 'About Tilt' }).click();
				await expect.element(page.getByText('Low Shelf, 112 Hz, Q 0.35')).toBeVisible();
				await expect.element(page.getByText('High Shelf, 3550 Hz, Q 0.35')).toBeVisible();
			});

			it('is added and removed whole', async () => {
				await render(EqFilterList);

				await addMenu().click();
				await page.getByRole('menuitem', { name: 'Tilt', exact: true }).click();
				await vi.waitFor(() => expect(eqStore.filters).toEqual([low, high]));
				expect(eqStore.isEnabled).toBe(true);

				await page.getByRole('button', { name: 'Remove Tilt' }).click();
				await vi.waitFor(() => expect(eqStore.filters).toEqual([]));
			});
		});

		it('shows a band named for a filter the site does not have as an ordinary band', async () => {
			eqStore.filters = [{ ...bass, siteFilter: 'gone' }];
			await render(EqFilterList);

			await vi.waitFor(() =>
				expect(document.querySelectorAll('input[type="number"]')).toHaveLength(3)
			);
			expect(siteGroup().query()).toBeNull();
		});

		describe('under a constraint', () => {
			const strict = parametricPreset('strict', {
				label: 'Strict 2-band',
				maxBands: 2,
				types: ['PK']
			});

			beforeEach(() => {
				eqConstraintsStore.presets = [...BUILTIN_PRESETS, strict];
				eqConstraintsStore.activeId = strict.id;
			});

			it('count toward the band limit', async () => {
				eqStore.filters = [makeFilter({ freq: 1000 })];
				await render(EqFilterList);

				await addMenu().click();
				await page.getByRole('menuitem', { name: 'Ear (dB)', exact: true }).click();

				await expect.element(page.getByText('2 of 2')).toBeVisible();
				await expect.element(addMenu()).toBeDisabled();
			});

			// The store does not change, so nothing re-renders the box: it is written from the store.
			it('show the gain the constraint left when it refuses a typed one', async () => {
				eqConstraintsStore.presets = [
					...BUILTIN_PRESETS,
					parametricPreset('strict', { label: 'Strict 2-band', gain: { min: -3, max: 3 } })
				];
				eqStore.filters = [{ ...bass, gain: 3 }];
				await render(EqFilterList);

				await typeGain('5');

				expect(eqStore.filters[0].gain).toBe(3);
				expect((gainBox().element() as HTMLInputElement).value).toBe('3.0');
			});

			// As for the box: nothing re-renders the slider, so its thumb would rest where it was left.
			it('put the slider back on the gain the constraint left when it refuses a dragged one', async () => {
				eqConstraintsStore.presets = [
					...BUILTIN_PRESETS,
					parametricPreset('strict', { label: 'Strict 2-band', gain: { min: -3, max: 3 } })
				];
				eqStore.filters = [{ ...bass, gain: 3 }];
				await render(EqFilterList);
				const slider = gainSlider().element() as HTMLInputElement;

				slider.value = '5';
				slider.dispatchEvent(new Event('input', { bubbles: true }));

				expect(eqStore.filters[0].gain).toBe(3);
				expect(slider.value).toBe('3');
			});

			it('are flagged like a band, and Fit makes one an ordinary band it accepts', async () => {
				eqStore.filters = [{ ...bass, gain: 4 }];
				await render(EqFilterList);

				// On the ringed info button itself, not only inside its closed popover.
				await expect
					.element(page.getByRole('button', { name: 'About Bass (dB)' }))
					.toHaveAccessibleDescription(/Strict 2-band doesn't accept this filter's type/);
				await page.getByRole('button', { name: 'Fit 1 band' }).click();

				await vi.waitFor(() => expect(eqStore.filters[0].type).toBe('PK'));
				expect(eqStore.filters[0].siteFilter).toBeUndefined();
				await expect.element(siteGroup()).not.toBeInTheDocument();
				expect(document.querySelectorAll('input[type="number"]')).toHaveLength(3);
			});
		});
	});

	describe('deleting all bands', () => {
		const deleteAllItem = () => menuItem('More filter actions', 'Delete all bands');
		const mixedBands = () => [
			makeFilter({ freq: 100 }),
			makeFilter({ freq: 200, channel: 'L' }),
			makeFilter({ freq: 300, channel: 'R' })
		];

		it('is disabled with no bands to delete', async () => {
			await render(EqFilterList);

			await expect.element(await deleteAllItem()).toHaveAttribute('data-disabled');
		});

		// Unlike a row's own X, this one is not scoped: it clears the buckets
		// the channel switch is hiding too, and the dialog states the full count.
		it('asks first, then deletes every bucket as one undo entry', async () => {
			eqStore.filters = mixedBands();
			eqStore.channelScope = 'L';
			await render(EqFilterList);

			await (await deleteAllItem()).click();
			await expect.element(page.getByRole('dialog', { name: 'Delete all bands?' })).toBeVisible();
			await expect.element(page.getByText(/all 3 bands/)).toBeVisible();
			expect(eqStore.filters).toHaveLength(3);

			await page.getByRole('button', { name: 'Delete all', exact: true }).click();

			await vi.waitFor(() => expect(eqStore.filters).toHaveLength(0));
			await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();

			commandHistory.undo(frStore);
			expect(eqStore.filters).toHaveLength(3);
		});

		it('deletes nothing on Cancel', async () => {
			eqStore.filters = mixedBands();
			await render(EqFilterList);

			await (await deleteAllItem()).click();
			await page.getByRole('button', { name: 'Cancel', exact: true }).click();

			await expect.element(page.getByRole('dialog')).not.toBeInTheDocument();
			expect(eqStore.filters).toHaveLength(3);
		});
	});
});
