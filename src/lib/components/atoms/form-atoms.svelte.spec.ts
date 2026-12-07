import { describe, it, expect, vi } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import NumberField from './NumberField.svelte';
import NativeSelect from './NativeSelect.svelte';
import Slider from './Slider.svelte';
import Checkbox from './Checkbox.svelte';

describe('NumberField', () => {
	it("lets a caller's class replace the size's conflicting utility", async () => {
		await render(NumberField, { 'aria-label': 'Gain', value: 3, size: 'xs', class: 'w-16 px-3' });

		const field = page.getByRole('spinbutton', { name: 'Gain' });
		await expect.element(field).toHaveValue(3);
		await expect.element(field).toHaveClass('w-16', 'px-3', 'h-(--control-xs)');
		await expect.element(field).not.toHaveClass('px-1');
	});

	it('keeps no copy of the value, so a box the caller resets by hand stays reset', async () => {
		const onchange = vi.fn((e: Event) => {
			// What a caller does after refusing an edit.
			(e.currentTarget as HTMLInputElement).value = '3';
		});
		await render(NumberField, { 'aria-label': 'Gain', value: 3, onchange });

		const field = page.getByRole('spinbutton', { name: 'Gain' });
		await field.fill('99');
		(field.element() as HTMLInputElement).blur();

		expect(onchange).toHaveBeenCalledOnce();
		await expect.element(field).toHaveValue(3);
	});
});

describe('NativeSelect', () => {
	const children = createRawSnippet(() => ({
		render: () => '<option value="a">Alpha</option>'
	}));

	it('puts the class on the wrapper and the value on the select', async () => {
		const onchange = vi.fn();
		const { container } = await render(NativeSelect, {
			'aria-label': 'Pick',
			value: 'a',
			class: 'w-full',
			onchange,
			children
		});

		const select = page.getByRole('combobox', { name: 'Pick' });
		await expect.element(select).toHaveValue('a');
		await expect.element(select).toHaveClass('h-(--control-sm)');
		expect(container.querySelector('span')?.className).toContain('w-full');
	});
});

describe('Slider', () => {
	it('reports a move through oninput and passes the value text on', async () => {
		const oninput = vi.fn();
		await render(Slider, {
			'aria-label': 'Volume',
			'aria-valuetext': '50%',
			min: 0,
			max: 100,
			value: 50,
			oninput
		});

		const slider = page.getByRole('slider', { name: 'Volume' });
		await expect.element(slider).toHaveAttribute('aria-valuetext', '50%');
		await slider.fill('80');

		expect(oninput).toHaveBeenCalled();
		await expect.element(slider).toHaveValue('80');
	});
});

describe('Checkbox', () => {
	it('toggles on a click and reports it', async () => {
		const onchange = vi.fn();
		await render(Checkbox, { 'aria-label': 'Quiet', checked: false, onchange });

		const box = page.getByRole('checkbox', { name: 'Quiet' });
		await box.click();

		await expect.element(box).toBeChecked();
		expect(onchange).toHaveBeenCalledOnce();
	});
});
