import { describe, it, expect } from 'vitest';
import { createRawSnippet } from 'svelte';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import NumberField from './NumberField.svelte';
import NativeSelect from './NativeSelect.svelte';

describe('NumberField', () => {
	it("lets a caller's class replace the size's conflicting utility", async () => {
		await render(NumberField, { 'aria-label': 'Gain', value: 3, size: 'xs', class: 'w-16 px-3' });

		const field = page.getByRole('spinbutton', { name: 'Gain' });
		await expect.element(field).toHaveValue(3);
		await expect.element(field).toHaveClass('w-16', 'px-3', 'h-(--control-xs)');
		await expect.element(field).not.toHaveClass('px-1');
	});
});

describe('NativeSelect', () => {
	const children = createRawSnippet(() => ({
		render: () => '<option value="a">Alpha</option>'
	}));

	it('puts the class on the wrapper', async () => {
		const { container } = await render(NativeSelect, {
			'aria-label': 'Pick',
			class: 'w-full',
			children
		});

		const select = page.getByRole('combobox', { name: 'Pick' });
		await expect.element(select).toHaveClass('h-(--control-sm)');
		expect(container.querySelector('span')?.className).toContain('w-full');
	});
});
