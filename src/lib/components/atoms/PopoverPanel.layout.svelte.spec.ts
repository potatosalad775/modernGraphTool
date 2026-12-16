/**
 * The sheet mode of `PopoverPanel`: a panel that opts in opens from the bottom edge of a phone
 * instead of beside its trigger. Which of the two it is, and where the sheet lies, is a matter
 * of the viewport and of the stylesheet, so this spec loads `layout.css` and sets the viewport.
 * It goes through `GraphColorPicker`, a real panel that opts in, and `InfoPopover`, one that
 * does not.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import '../../../routes/layout.css';
import GraphColorPicker from '../features/GraphColorPicker.svelte';
import InfoPopover from './InfoPopover.svelte';
import { dataProvider } from '#lib/services/data-provider.svelte.js';
import type { FRDataObject } from '#lib/types/data-types.js';

const NAME = 'Sennheiser HD 600';

const item = {
	uuid: 'p',
	type: 'phone',
	identifier: NAME,
	channels: {},
	dispChannel: ['AVG'],
	dispSuffix: '',
	colors: { L: 'oklch(0.6 0.1 230)', R: 'oklch(0.6 0.1 250)', AVG: 'oklch(0.6 0.1 240)' },
	dash: '1 0'
} as unknown as FRDataObject;

const sheet = () => document.querySelector<HTMLElement>('[data-sheet]');
const trigger = () => page.getByRole('button', { name: `Pick color for ${NAME}` });

async function openPicker() {
	await render(GraphColorPicker, { uuid: 'p', item, name: NAME });
	await trigger().click();
	await expect.element(page.getByLabelText('Curve color')).toBeVisible();
}

describe('PopoverPanel sheet mode', () => {
	afterEach(async () => {
		document.documentElement.style.removeProperty('--sheet-top');
		vi.restoreAllMocks();
		await page.viewport(1280, 800);
	});

	it('opens as a sheet across the bottom edge of a phone, headed by the trace', async () => {
		await page.viewport(390, 844);
		await openPicker();

		const el = sheet()!;
		expect(el).not.toBeNull();
		// The slide-in has ended once the box stops at the viewport's foot.
		await expect.poll(() => Math.round(el.getBoundingClientRect().bottom)).toBe(844);
		const box = el.getBoundingClientRect();
		expect(box.left).toBe(0);
		expect(box.width).toBe(390);

		await expect.element(page.getByRole('dialog', { name: NAME })).toBeVisible();
		await expect.element(page.getByText('Color and line')).toBeVisible();
		// One way out in the sheet: the header's button. The popover's own Close is left out.
		expect(page.getByRole('button', { name: 'Close' }).elements()).toHaveLength(1);
	});

	it('closes from its header button, and on Escape', async () => {
		await page.viewport(390, 844);
		await openPicker();

		await page.getByRole('button', { name: 'Close' }).click();
		await expect.poll(sheet).toBeNull();

		await trigger().click();
		await expect.element(page.getByLabelText('Curve color')).toBeVisible();
		await userEvent.keyboard('{Escape}');
		await expect.poll(sheet).toBeNull();
	});

	it('closes on a press outside, with no scrim over the page', async () => {
		await page.viewport(390, 844);
		const outside = document.createElement('button');
		outside.textContent = 'Outside';
		document.body.prepend(outside);
		try {
			await openPicker();
			expect(document.querySelector('[data-dialog-overlay], [data-popover-overlay]')).toBeNull();

			await page.getByRole('button', { name: 'Outside' }).click();
			await expect.poll(sheet).toBeNull();
		} finally {
			outside.remove();
		}
	});

	it('grows no taller than the room under the graph, and scrolls inside it', async () => {
		await page.viewport(390, 844);
		// As AppShell sets it: the graph's foot. 12rem is the least the sheet is given.
		document.documentElement.style.setProperty('--sheet-top', '700px');
		await openPicker();

		const el = sheet()!;
		await expect.poll(() => Math.round(el.getBoundingClientRect().bottom)).toBe(844);
		expect(el.getBoundingClientRect().height).toBeLessThanOrEqual(192);
		const body = el.lastElementChild as HTMLElement;
		expect(body.scrollHeight).toBeGreaterThan(body.clientHeight);
	});

	it('gives the three number fields one row in the sheet', async () => {
		await page.viewport(390, 844);
		await openPicker();

		const tops = ['L', 'C', 'H'].map((label) =>
			Math.round(page.getByLabelText(label, { exact: true }).element().getBoundingClientRect().top)
		);
		expect(new Set(tops).size).toBe(1);
	});

	it('fills the row with the three number fields in the popover', async () => {
		await openPicker();

		const box = (label: string) =>
			page.getByLabelText(label, { exact: true }).element().getBoundingClientRect();
		const row = box('Curve color');
		expect(box('L').left).toBeCloseTo(row.left, 0);
		expect(box('H').right).toBeCloseTo(row.right, 0);
	});

	it('stays a popover beside its trigger on a wide screen', async () => {
		await openPicker();

		expect(sheet()).toBeNull();
		await expect.element(page.getByRole('button', { name: 'Close' })).toBeVisible();
		await page.getByRole('button', { name: 'Close' }).click();
		await expect.element(page.getByLabelText('Curve color')).not.toBeInTheDocument();
	});

	it('leaves a panel that did not opt in a popover on a phone', async () => {
		await page.viewport(390, 844);
		await render(InfoPopover, {
			label: 'About the bass filter',
			children: createRawSnippet(() => ({ render: () => '<p>Low shelf at 105 Hz</p>' }))
		});

		await page.getByRole('button', { name: 'About the bass filter' }).click();
		await expect.element(page.getByText('Low shelf at 105 Hz')).toBeVisible();
		expect(sheet()).toBeNull();
	});

	it('still writes a color picked in the sheet', async () => {
		const updateColors = vi.spyOn(dataProvider, 'updateColors').mockImplementation(() => {});
		await page.viewport(390, 844);
		await openPicker();

		await page.getByLabelText('H', { exact: true }).fill('120');
		await expect.poll(() => updateColors.mock.calls.length).toBeGreaterThan(0);
	});

	it('stands on the on-screen keyboard, and stays at the foot under a pinch-zoom', async () => {
		await page.viewport(390, 844);
		const viewport = window.visualViewport!;
		// Both shrink the visual viewport; only a zoom changes its scale.
		const shrinkTo = (height: number, scale: number) => {
			Object.defineProperty(viewport, 'height', { configurable: true, get: () => height });
			Object.defineProperty(viewport, 'scale', { configurable: true, get: () => scale });
			viewport.dispatchEvent(new Event('resize'));
		};
		try {
			await openPicker();
			const el = sheet()!;

			shrinkTo(544, 1);
			await expect.poll(() => el.style.bottom).toBe('300px');

			shrinkTo(422, 2);
			await expect.poll(() => el.style.bottom).toBe('0px');
		} finally {
			Reflect.deleteProperty(viewport, 'height');
			Reflect.deleteProperty(viewport, 'scale');
		}
	});
});
