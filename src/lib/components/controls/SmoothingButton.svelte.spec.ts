/**
 * `SmoothingButton` cycles the graph-wide smoothing: the five octave fractions, then REW's
 * Variable and Psychoacoustic smoothing under REW's own labels.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import SmoothingButton from './SmoothingButton.svelte';
import { dataProvider } from '#lib/services/data-provider.svelte.js';
import { graphStore } from '#lib/stores/graph-store.svelte.js';

// Named by what it reads — "Smoothing" plus the current value — so match the fixed word.
const button = () => page.getByRole('button', { name: /smoothing/i });
// innerText, not textContent: the hint sits in the button as a hidden span.
const label = () => (button().element() as HTMLElement).innerText;

describe('SmoothingButton', () => {
	afterEach(() => {
		graphStore.smoothValue = '1/48';
		vi.restoreAllMocks();
	});

	it('cycles through the fractions, then Var and Psy, and back', async () => {
		const reSmooth = vi.spyOn(dataProvider, 'reSmoothAll').mockResolvedValue(undefined);
		await render(SmoothingButton);
		await expect.poll(label).toMatch(/1\/48oct/);

		const seen = [];
		for (let i = 0; i < 7; i++) {
			await button().click();
			seen.push(graphStore.smoothValue);
		}
		expect(seen).toEqual(['1/24', '1/12', '1/6', '1/3', 'Var', 'Psy', '1/48']);
		expect(reSmooth).toHaveBeenCalledTimes(7);
	});

	it('goes on from the smoothing in effect when it is mounted again', async () => {
		vi.spyOn(dataProvider, 'reSmoothAll').mockResolvedValue(undefined);
		graphStore.smoothValue = '1/3';
		await render(SmoothingButton);

		await expect.poll(label).toMatch(/1\/3oct/);
		await button().click();
		expect(graphStore.smoothValue).toBe('Var');
	});

	it('shows REW labels without "oct" and names them in the description', async () => {
		vi.spyOn(dataProvider, 'reSmoothAll').mockResolvedValue(undefined);
		await render(SmoothingButton);
		for (let i = 0; i < 5; i++) await button().click();

		await expect.poll(label).toMatch(/Var\s*$/);
		await expect.element(button()).toHaveAccessibleDescription('Variable smoothing');
		await button().click();
		await expect.poll(label).toMatch(/Psy\s*$/);
		await expect.element(button()).toHaveAccessibleDescription('Psychoacoustic smoothing');
	});
});
