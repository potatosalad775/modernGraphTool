import { describe, it, expect } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { createRawSnippet } from 'svelte';
import Tabs from './Tabs.svelte';

const panel = createRawSnippet((value: () => string) => ({
	render: () => `<p>Panel ${value()}</p>`
}));

const items = [
	{ value: 'history', label: 'History' },
	{ value: 'bookmarks', label: 'Bookmarks' }
];

describe('Tabs', () => {
	// bits-ui only hides an inactive panel, which would leave its rows in `getByRole` queries.
	it('renders only the selected panel', async () => {
		await render(Tabs, { value: 'history', items, label: 'Lists', panel });

		await expect.element(page.getByText('Panel history')).toBeVisible();
		await expect.element(page.getByText('Panel bookmarks')).not.toBeInTheDocument();

		await page.getByRole('tab', { name: 'Bookmarks' }).click();

		await expect.element(page.getByText('Panel bookmarks')).toBeVisible();
		await expect.element(page.getByText('Panel history')).not.toBeInTheDocument();
	});

	// A tab list may hold only tabs, or a screen reader miscounts "tab 1 of 2".
	it('puts the actions beside the tab list, not in it', async () => {
		const actions = createRawSnippet(() => ({
			render: () => '<button type="button">Settings</button>'
		}));
		await render(Tabs, { value: 'history', items, label: 'Lists', panel, actions });

		await expect.element(page.getByRole('button', { name: 'Settings' })).toBeVisible();
		expect(page.getByRole('tablist').getByRole('button').elements()).toHaveLength(0);
		expect(page.getByRole('tablist').getByRole('tab').elements()).toHaveLength(2);
	});

	it("lets the caller's panel classes replace the defaults", async () => {
		await render(Tabs, {
			value: 'history',
			items,
			label: 'Lists',
			panel,
			contentClass: 'mt-0 overflow-y-auto'
		});

		const tabpanel = page.getByRole('tabpanel');
		await expect.element(tabpanel).toHaveClass('mt-0', 'overflow-y-auto');
		await expect.element(tabpanel).not.toHaveClass('mt-2');
	});
});
