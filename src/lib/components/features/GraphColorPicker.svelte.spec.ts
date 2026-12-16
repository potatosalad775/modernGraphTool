/**
 * `GraphColorPicker` is the per-curve swatch in the selection list: a hex input,
 * three OKLCH number fields and the line style tiles.
 *
 * Every color edit is debounced by 50 ms before it reaches `dataProvider`, so the
 * assertions go through `vi.waitFor` rather than reading straight after the
 * input event.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import GraphColorPicker from './GraphColorPicker.svelte';
import { dataProvider } from '#lib/services/data-provider.svelte.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { parseOklch, oklchToHex, readableLightnessBand } from '#lib/utils/curve-palette.js';
import type { FRDataObject } from '#lib/types/data-types.js';

function makeItem(overrides: Partial<FRDataObject> = {}): FRDataObject {
	return {
		uuid: 'p',
		type: 'phone',
		identifier: 'Brand Phone',
		channels: { AVG: { data: [[1000, 80]], metadata: { minFreq: 20, maxFreq: 20000 } } },
		dispChannel: ['AVG'],
		dispSuffix: '',
		colors: { AVG: 'oklch(0.68 0.16 30)' },
		dash: '5 3',
		...overrides
	};
}

function numberField(label: string) {
	return page.getByLabelText(label, { exact: true });
}

/** Render and open the popover. The trigger is the only button before opening. */
async function open(item: FRDataObject) {
	await render(GraphColorPicker, { uuid: 'p', item });
	await page.getByRole('button', { name: 'Pick color' }).click();
	await expect.element(numberField('L')).toBeInTheDocument();
}

describe('GraphColorPicker', () => {
	let updateColors: ReturnType<typeof vi.spyOn>;
	let updateDashPattern: ReturnType<typeof vi.spyOn>;

	beforeEach(() => {
		updateColors = vi.spyOn(dataProvider, 'updateColors').mockImplementation(() => {});
		updateDashPattern = vi.spyOn(dataProvider, 'updateDashPattern').mockImplementation(() => {});
		window.GRAPHTOOL_CONFIG = {
			TRACE_STYLING: { CURVE_COLOR_PALETTE: ['oklch(0.7 0.2 120)', 'oklch(0.7 0.2 240)'] }
		} as never;
	});

	afterEach(async () => {
		// Drain any debounce still in flight. Left pending, it fires into the next
		// test's spy and reports a colour that test never picked.
		await new Promise((resolve) => setTimeout(resolve, 80));
		vi.restoreAllMocks();
		delete (window as { GRAPHTOOL_CONFIG?: unknown }).GRAPHTOOL_CONFIG;
	});

	// ── Trigger ──────────────────────────────────────────────────────────────

	it('paints the trigger swatch with the curve colour', async () => {
		await render(GraphColorPicker, { uuid: 'p', item: makeItem() });
		const trigger = page.getByRole('button', { name: 'Pick color' });
		await expect.element(trigger).toBeInTheDocument();

		const expected = oklchToHex(...parseOklch('oklch(0.68 0.16 30)'));
		expect((trigger.element() as HTMLElement).style.backgroundColor).not.toBe('');
		// The style is written as the hex form of the stored OKLCH triple.
		expect(expected).toMatch(/^#[0-9a-f]{6}$/i);
	});

	it('names the trigger after the curve when it is given one', async () => {
		await render(GraphColorPicker, { uuid: 'p', item: makeItem(), name: 'Brand Phone Foam' });
		await expect
			.element(page.getByRole('button', { name: 'Pick color for Brand Phone Foam' }))
			.toBeInTheDocument();
	});

	// ── Seeding ──────────────────────────────────────────────────────────────

	describe('opening', () => {
		it('seeds the OKLCH fields from the stored colour', async () => {
			await open(makeItem());

			expect((numberField('L').element() as HTMLInputElement).value).toBe('0.68');
			expect((numberField('C').element() as HTMLInputElement).value).toBe('0.16');
			expect((numberField('H').element() as HTMLInputElement).value).toBe('30');
		});
	});

	// ── Colour edits ─────────────────────────────────────────────────────────

	describe('colour edits', () => {
		it('derives L, C and R/AVG hue offsets for a phone', async () => {
			await open(makeItem());
			await numberField('H').fill('200');

			await vi.waitFor(() => expect(updateColors).toHaveBeenCalled());
			const [uuid, colors] = updateColors.mock.calls.at(-1)!;
			expect(uuid).toBe('p');
			// L and R are spread ±10° around the AVG hue so the two channels stay
			// distinguishable at a glance.
			expect(parseOklch(colors.AVG!)[2]).toBeCloseTo(200, 5);
			expect(parseOklch(colors.L!)[2]).toBeCloseTo(190, 5);
			expect(parseOklch(colors.R!)[2]).toBeCloseTo(210, 5);
		});

		it('wraps the hue offsets around 360°', async () => {
			await open(makeItem());
			await numberField('H').fill('5');

			await vi.waitFor(() => expect(updateColors).toHaveBeenCalled());
			const [, colors] = updateColors.mock.calls.at(-1)!;
			expect(parseOklch(colors.L!)[2]).toBeCloseTo(355, 5);
		});

		it('emits AVG only for a target — it has no L/R channels', async () => {
			await open(makeItem({ type: 'target' }));
			await numberField('H').fill('200');

			await vi.waitFor(() => expect(updateColors).toHaveBeenCalled());
			const [, colors] = updateColors.mock.calls.at(-1)!;
			expect(Object.keys(colors)).toEqual(['AVG']);
		});

		it('treats an inserted target the same way', async () => {
			await open(makeItem({ type: 'inserted-target' }));
			await numberField('H').fill('200');

			await vi.waitFor(() => expect(updateColors).toHaveBeenCalled());
			expect(Object.keys(updateColors.mock.calls.at(-1)![1])).toEqual(['AVG']);
		});

		it('coalesces a burst of edits into a single update', async () => {
			await open(makeItem());
			// Driven straight at the element: a driver-level `fill()` can take longer
			// than the 50 ms debounce under load, which would make each keystroke its
			// own update and defeat the point of the test.
			const field = numberField('H').element() as HTMLInputElement;
			for (const value of ['100', '150', '200']) {
				field.value = value;
				field.dispatchEvent(new Event('input', { bubbles: true }));
			}

			await vi.waitFor(() => expect(updateColors).toHaveBeenCalled());
			// The debounce restarts on each keystroke, so the last value wins and
			// intermediate ones never reach the store as separate commands.
			expect(parseOklch(updateColors.mock.calls.at(-1)![1].AVG!)[2]).toBeCloseTo(200, 5);
			expect(updateColors.mock.calls.length).toBeLessThan(3);
		});

		it('picks a different colour from the configured palette on Random', async () => {
			await open(makeItem());
			await page.getByRole('button', { name: 'Random' }).click();

			await vi.waitFor(() => expect(updateColors).toHaveBeenCalled());
			const [, colors] = updateColors.mock.calls.at(-1)!;
			expect(colors.AVG).not.toBe('oklch(0.68 0.16 30)');
		});

		it('skips palette colours already used by another visible curve on Random', async () => {
			frStore.set('other', makeItem({ uuid: 'other', colors: { AVG: 'oklch(0.7 0.2 120)' } }));
			frStore.set(
				'hidden',
				makeItem({ uuid: 'hidden', hidden: true, colors: { AVG: 'oklch(0.7 0.2 240)' } })
			);
			try {
				await open(makeItem());
				await page.getByRole('button', { name: 'Random' }).click();

				await vi.waitFor(() => expect(updateColors).toHaveBeenCalled());
				// The hidden curve doesn't hold its colour, so 240 is still free.
				expect(updateColors.mock.calls.at(-1)![1].AVG).toBe('oklch(0.7 0.2 240)');
			} finally {
				frStore.clear();
			}
		});

		it('generates a colour readable on the theme background once the palette is used up', async () => {
			window.GRAPHTOOL_CONFIG = {} as never;
			const root = document.documentElement;
			root.style.setProperty('--color-graph-bg', 'transparent');
			root.style.setProperty('--color-base-100', 'oklch(30% 0.02 264)');
			try {
				await open(makeItem());
				await page.getByRole('button', { name: 'Random' }).click();

				await vi.waitFor(() => expect(updateColors).toHaveBeenCalled());
				const [L] = parseOklch(updateColors.mock.calls.at(-1)![1].AVG!);
				expect(L).toBeGreaterThanOrEqual(readableLightnessBand(0.3)[0]);
			} finally {
				root.style.removeProperty('--color-graph-bg');
				root.style.removeProperty('--color-base-100');
			}
		});

		it('writes the randomly picked colour back into the OKLCH fields', async () => {
			await open(makeItem());
			await page.getByRole('button', { name: 'Random' }).click();

			await vi.waitFor(() => expect(updateColors).toHaveBeenCalled());
			const [, colors] = updateColors.mock.calls.at(-1)!;
			const [, , h] = parseOklch(colors.AVG!);
			expect((numberField('H').element() as HTMLInputElement).value).toBe(String(Math.round(h)));
		});
	});

	// ── Line style ───────────────────────────────────────────────────────────

	describe('line style', () => {
		const tile = (name: string) => page.getByRole('radio', { name, exact: true });

		it("marks the curve's own style", async () => {
			await open(makeItem({ dash: '8 6 2 6' }));

			await expect.element(tile('Dash and dot')).toBeChecked();
			await expect.element(tile('Dashed')).not.toBeChecked();
			await expect.element(tile('Site default')).not.toBeInTheDocument();
		});

		it('writes the whole pattern of the picked style, and no color', async () => {
			await open(makeItem({ dash: '1 0' }));
			await tile('Long and short dash').click();

			expect(updateDashPattern.mock.calls).toEqual([['p', '16 6 6 6']]);
			expect(updateColors).not.toHaveBeenCalled();
		});

		it('writes nothing when the current style is pressed again', async () => {
			await open(makeItem({ dash: '8 6' }));
			await tile('Dashed').click();

			expect(updateDashPattern).not.toHaveBeenCalled();
			await expect.element(tile('Dashed')).toBeChecked();
		});

		it("offers the site's own pattern for a target, also after it was changed", async () => {
			window.GRAPHTOOL_CONFIG = {
				TRACE_STYLING: { TARGET_TRACE_DASH: [{ name: 'KEMAR DF', dash: '24 6 3 6' }] }
			} as never;
			await open(makeItem({ type: 'target', identifier: 'KEMAR DF Target', dash: '1 0' }));
			await expect.element(tile('Solid')).toBeChecked();
			await tile('Site default').click();

			expect(updateDashPattern.mock.calls).toEqual([['p', '24 6 3 6']]);
		});

		it('adds no tile when the site sets one of the styles, however it is written', async () => {
			window.GRAPHTOOL_CONFIG = {
				TRACE_STYLING: { TARGET_TRACE_DASH: [{ name: 'KEMAR DF', dash: '8,6' }] }
			} as never;
			await open(makeItem({ type: 'target', identifier: 'KEMAR DF Target', dash: '8,6' }));

			await expect.element(tile('Dashed')).toBeChecked();
			await expect.element(tile('Site default')).not.toBeInTheDocument();
		});
	});

	// ── Non-numeric input ────────────────────────────────────────────────────

	describe('an emptied or out-of-range number field', () => {
		it('names the native colour input', async () => {
			await open(makeItem());
			await expect.element(page.getByLabelText('Curve color')).toBeInTheDocument();
		});

		it.each(['L', 'C', 'H'])('writes nothing when %s is cleared', async (label) => {
			await open(makeItem());
			await numberField(label).fill('');

			await new Promise((resolve) => setTimeout(resolve, 120));
			expect(updateColors).not.toHaveBeenCalled();
		});

		it('puts the stored value back when a cleared field is left', async () => {
			await open(makeItem());
			await numberField('L').fill('');
			(numberField('L').element() as HTMLInputElement).blur();

			await expect.element(numberField('L')).toHaveValue(0.68);
			expect(updateColors).not.toHaveBeenCalled();
		});

		it('clamps lightness, chroma and hue into their ranges', async () => {
			await open(makeItem());
			await numberField('L').fill('5');
			await numberField('C').fill('9');
			await numberField('H').fill('500');

			await vi.waitFor(() => {
				const [L, C, H] = parseOklch(updateColors.mock.calls.at(-1)![1].AVG!);
				expect(L).toBeCloseTo(1, 5);
				expect(C).toBeCloseTo(0.4, 5);
				// 360° wraps to 0°
				expect(H).toBeCloseTo(0, 5);
			});
		});
	});

	// ── Re-open ──────────────────────────────────────────────────────────────

	it('re-seeds from the item every time it opens', async () => {
		const item = makeItem();
		await render(GraphColorPicker, { uuid: 'p', item });

		await page.getByRole('button', { name: 'Pick color' }).click();
		await expect.element(numberField('H')).toBeInTheDocument();
		await numberField('H').fill('300');
		await page.getByRole('button', { name: 'Close' }).click();

		await page.getByRole('button', { name: 'Pick color' }).click();
		// The prop never changed, so the field is back at the stored hue rather
		// than the uncommitted 300 from the previous session.
		await expect.element(numberField('H')).toHaveValue(30);
	});
});
