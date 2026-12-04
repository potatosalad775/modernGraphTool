import { describe, it, expect, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import SelectMenu from './SelectMenu.svelte';

describe('SelectMenu', () => {
	// The name carries the current value, so a screen reader hears what is selected. The
	// trigger is a `<button aria-haspopup="listbox">`, which queries as a `combobox`.
	it('names its trigger by the label and the current value', async () => {
		await render(SelectMenu, {
			value: 'b',
			groups: [
				{
					id: 'devices',
					heading: 'Devices',
					items: [
						{ value: 'a', label: 'Alpha' },
						{ value: 'b', label: 'Beta' }
					]
				}
			],
			onValueChange: vi.fn(),
			label: 'EQ source',
			placeholder: 'Pick one'
		});

		await expect
			.element(page.getByRole('combobox', { name: 'EQ source Beta', exact: true }))
			.toBeVisible();
	});
});
