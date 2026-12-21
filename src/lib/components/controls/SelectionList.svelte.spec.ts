/**
 * `SelectionList` is the loaded-curves list: one row per curve, each with its own colour
 * picker, baseline / visibility / remove buttons, channel select and Y-offset stepper.
 *
 * The spec seeds `frStore` directly and asserts the accessible names (a screen-reader user
 * must be able to tell the rows apart), the baseline toggle state, and the Y-offset steps:
 * once for a keyboard activation or a tap, tenths then whole dB for a held button.
 */
import { describe, it, expect, beforeEach, afterEach, vi, type MockInstance } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import SelectionList from './SelectionList.svelte';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { baseline } from '#lib/graph/baseline.js';
import { dataProvider } from '#lib/services/data-provider.svelte.js';
import { commandHistory } from '#lib/services/command-history.svelte.js';
import type { FRDataObject, PhoneFileVariant, PhoneMetadata } from '#lib/types/data-types.js';

function channel(db = 80) {
	return { data: [[1000, db]] as [number, number][], metadata: { minFreq: 20, maxFreq: 20000 } };
}

function makeItem(uuid: string, identifier: string, overrides: Partial<FRDataObject> = {}) {
	return {
		uuid,
		type: 'phone',
		identifier,
		channels: { L: channel(80), R: channel(78), AVG: channel(79) },
		dispChannel: ['AVG'],
		dispSuffix: '',
		colors: { L: '#f00', R: '#00f', AVG: '#0f0' },
		dash: '1 0',
		...overrides
	} as FRDataObject;
}

describe('SelectionList', () => {
	let updateYOffset: MockInstance<typeof dataProvider.updateYOffset>;

	beforeEach(() => {
		updateYOffset = vi.spyOn(dataProvider, 'updateYOffset').mockImplementation(() => {});
		frStore.set('a', makeItem('a', 'Alpha One'));
		frStore.set('b', makeItem('b', 'Beta Two', { dispSuffix: 'Foam' }));
	});

	afterEach(() => {
		baseline.restoreFromURL(null);
		frStore.clear();
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it('says so when no curve is loaded', async () => {
		frStore.clear();
		await render(SelectionList);
		await expect.element(page.getByText('No curves loaded.')).toBeVisible();
	});

	it('names every row control after its curve', async () => {
		await render(SelectionList);
		for (const name of ['Alpha One', 'Beta Two Foam']) {
			await expect.element(page.getByRole('button', { name: `Remove ${name}` })).toBeVisible();
			await expect.element(page.getByRole('button', { name: `Hide ${name}` })).toBeVisible();
			await expect
				.element(page.getByRole('button', { name: `Set ${name} as baseline` }))
				.toBeVisible();
			await expect
				.element(page.getByRole('button', { name: `Increase Y offset of ${name}` }))
				.toBeVisible();
			await expect
				.element(page.getByRole('button', { name: `Decrease Y offset of ${name}` }))
				.toBeVisible();
			await expect
				.element(page.getByRole('spinbutton', { name: `Y offset of ${name}` }))
				.toBeVisible();
			await expect
				.element(page.getByRole('combobox', { name: `Channel of ${name}` }))
				.toBeVisible();
			await expect
				.element(page.getByRole('button', { name: `Pick color for ${name}` }))
				.toBeVisible();
		}
	});

	it('keeps the baseline button name constant and exposes its state with aria-pressed', async () => {
		await render(SelectionList);
		const button = page.getByRole('button', { name: 'Set Alpha One as baseline' });
		await expect.element(button).toHaveAttribute('aria-pressed', 'false');
		await button.click();
		await expect
			.element(page.getByRole('button', { name: 'Set Alpha One as baseline' }))
			.toHaveAttribute('aria-pressed', 'true');
		// The other row is untouched.
		await expect
			.element(page.getByRole('button', { name: 'Set Beta Two Foam as baseline' }))
			.toHaveAttribute('aria-pressed', 'false');
	});

	it('steps the Y offset once on Enter, not once per key repeat of a click', async () => {
		await render(SelectionList);
		const plus = page.getByRole('button', { name: 'Increase Y offset of Alpha One' });
		(plus.element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		expect(updateYOffset).toHaveBeenCalledExactlyOnceWith('a', 0.1);
	});

	it.each([
		['Increase', 0.2, 0.3],
		['Decrease', 1.15, 1.05],
		['Decrease', -0.05, -0.15]
	])('%s from %s steps exactly a tenth, with no float noise', async (verb, from, to) => {
		frStore.set('a', makeItem('a', 'Alpha One', { yOffset: from }));
		await render(SelectionList);
		const button = page.getByRole('button', { name: `${verb} Y offset of Alpha One` });
		(button.element() as HTMLElement).focus();
		await userEvent.keyboard('{Enter}');
		expect(updateYOffset).toHaveBeenCalledExactlyOnceWith('a', to);
	});

	it.each([
		['Increase', 1],
		['Decrease', -1]
	])('%s held steps in tenths, then whole dB, as one undo step', async (verb, sign) => {
		// The real command history, so a wait past its merge window would split the hold.
		updateYOffset.mockRestore();
		const steps = vi.spyOn(dataProvider, 'updateYOffset');
		commandHistory.clear();
		await render(SelectionList);
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
		const button = page.getByRole('button', { name: `${verb} Y offset of Alpha One` }).element();
		const pointer = { bubbles: true, isPrimary: true, button: 0, pointerId: 1 };

		button.dispatchEvent(new PointerEvent('pointerdown', pointer));
		vi.advanceTimersByTime(300 + 150 * 8);
		button.dispatchEvent(new PointerEvent('pointerup', pointer));
		vi.advanceTimersByTime(1000);

		expect(steps.mock.calls.map(([, yOffset]) => yOffset)).toEqual(
			[0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 1, 2, 3].map((y) => y * sign)
		);
		commandHistory.undo(frStore);
		expect(frStore.get('a')?.yOffset).toBe(0);
	});

	it('steps once for a tap held shorter than the wait before repeating', async () => {
		await render(SelectionList);
		vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
		const plus = page.getByRole('button', { name: 'Increase Y offset of Alpha One' }).element();
		const pointer = { bubbles: true, isPrimary: true, button: 0, pointerId: 1 };

		plus.dispatchEvent(new PointerEvent('pointerdown', pointer));
		vi.advanceTimersByTime(250);
		plus.dispatchEvent(new PointerEvent('pointerup', pointer));
		vi.advanceTimersByTime(1000);

		expect(updateYOffset).toHaveBeenCalledExactlyOnceWith('a', 0.1);
	});

	describe('the info button of a device with a description', () => {
		const described: PhoneMetadata = {
			brand: 'Alpha',
			name: 'One',
			identifier: 'Alpha One',
			files: [],
			description:
				'Retail unit, <a href="https://example.com/note">measured twice</a><script>x</script>.',
			price: '$99',
			reviewLink: 'https://example.com/review'
		};

		it('opens the description, with its links and the price', async () => {
			frStore.set('a', makeItem('a', 'Alpha One', { meta: described }));
			await render(SelectionList);

			await page.getByRole('button', { name: 'About Alpha One' }).click();
			const card = page.getByRole('dialog', { name: 'About Alpha One' });
			await expect.element(card.getByText('Retail unit, measured twice.')).toBeVisible();
			await expect
				.element(card.getByRole('link', { name: 'measured twice' }))
				.toHaveAttribute('href', 'https://example.com/note');
			await expect.element(card.getByText('$99')).toBeVisible();
			await expect
				.element(card.getByRole('link', { name: 'Review' }))
				.toHaveAttribute('href', 'https://example.com/review');
		});

		it('is named with the variant, as the other buttons of its row are', async () => {
			frStore.set('a', makeItem('a', 'Alpha One', { meta: described }));
			frStore.set('c', makeItem('c', 'Alpha One', { meta: described, dispSuffix: 'Foam' }));
			await render(SelectionList);

			await expect
				.element(page.getByRole('button', { name: 'About Alpha One', exact: true }))
				.toBeVisible();
			await expect
				.element(page.getByRole('button', { name: 'About Alpha One Foam', exact: true }))
				.toBeVisible();
		});

		it('is left out when the device has no description', async () => {
			const { description: _description, ...plain } = described;
			frStore.set('a', makeItem('a', 'Alpha One', { meta: plain }));
			await render(SelectionList);

			await expect.element(page.getByRole('button', { name: 'Remove Alpha One' })).toBeVisible();
			await expect
				.element(page.getByRole('button', { name: 'About Alpha One' }))
				.not.toBeInTheDocument();
			// "Beta Two" has no `meta` at all, as an uploaded curve.
			await expect
				.element(page.getByRole('button', { name: 'About Beta Two' }))
				.not.toBeInTheDocument();
		});
	});

	describe('a variant whose suffix repeats another', () => {
		// As `_uniqueSuffixes` leaves a second "Foam" with a note: addressed as "Foam 2".
		const NOTE = 'insertion depth variance';
		const meta = (note: Partial<PhoneFileVariant>): PhoneMetadata => ({
			brand: 'Gamma',
			name: 'Three',
			identifier: 'Gamma Three',
			files: [
				{ suffix: 'Foam', fullName: 'Gamma Three Foam', fileName: 'A' },
				{ suffix: 'Foam 2', label: 'Foam', fullName: 'Gamma Three Foam 2', fileName: 'B', ...note }
			]
		});
		const load = (uuid: string, dispSuffix: string, extra: Partial<FRDataObject> = {}) =>
			frStore.set(
				uuid,
				makeItem(uuid, 'Gamma Three', { dispSuffix, meta: meta({ description: NOTE }), ...extra })
			);

		beforeEach(() => frStore.clear());

		it('shows the suffix as authored, and the note on the row that needs it', async () => {
			load('c', 'Foam 2');
			load('d', 'Foam');
			await render(SelectionList);
			await expect
				.element(page.getByRole('button', { name: `Remove Gamma Three Foam (${NOTE})` }))
				.toBeVisible();
			await expect
				.element(page.getByRole('button', { name: 'Remove Gamma Three Foam', exact: true }))
				.toBeVisible();
			expect(page.getByText(NOTE, { exact: true }).all()).toHaveLength(1);
			expect(page.getByText('Foam 2').all()).toHaveLength(0);
		});

		it('lists it as authored in the picker and still loads it by its address', async () => {
			const updateVariant = vi.spyOn(dataProvider, 'updateVariant').mockResolvedValue();
			const addFRData = vi.spyOn(dataProvider, 'addFRData').mockResolvedValue();
			load('d', 'Foam');
			await render(SelectionList);
			await page.getByRole('button').filter({ hasText: 'Gamma Three' }).click();

			const row = page.getByRole('button').filter({ hasText: NOTE });
			await expect.element(row).toBeVisible();
			expect(page.getByText('Foam 2').all()).toHaveLength(0);
			await page.getByRole('button', { name: `Add variant Foam (${NOTE})` }).click();
			expect(addFRData).toHaveBeenCalledExactlyOnceWith('phone', 'Gamma Three', {
				dispSuffix: 'Foam 2'
			});
			await row.click();
			expect(updateVariant).toHaveBeenCalledExactlyOnceWith('d', 'Foam 2');
		});

		it('prints a set caption that is also the note once', async () => {
			const caption = '(Insertion Depth)';
			const set = [{ label: 'Run 1', L: channel(80) }];
			load('c', 'Foam 2', {
				meta: meta({ sampleDescription: caption }),
				samples: set,
				sampleDescription: caption
			});
			load('d', 'Foam');
			await render(SelectionList);
			await expect
				.element(page.getByRole('button', { name: `Remove Gamma Three Foam ${caption}` }))
				.toBeVisible();
			expect(page.getByText(caption, { exact: true }).all()).toHaveLength(1);
		});
	});
});
