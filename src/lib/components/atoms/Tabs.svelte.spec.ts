import { describe, it, expect } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import { createRawSnippet } from 'svelte';
import Tabs from './Tabs.svelte';

const panel = createRawSnippet((value: () => string) => ({
	render: () => `<p>Panel ${value()}</p>`
}));

describe('Tabs', () => {
	// bits-ui only hides an inactive panel, which would leave its rows in `getByRole` queries.
	it('renders only the selected panel', async () => {
		await render(Tabs, {
			value: 'history',
			items: [
				{ value: 'history', label: 'History' },
				{ value: 'bookmarks', label: 'Bookmarks' }
			],
			label: 'Lists',
			panel
		});

		await expect.element(page.getByText('Panel history')).toBeVisible();
		await expect.element(page.getByText('Panel bookmarks')).not.toBeInTheDocument();

		await page.getByRole('tab', { name: 'Bookmarks' }).click();

		await expect.element(page.getByText('Panel bookmarks')).toBeVisible();
		await expect.element(page.getByText('Panel history')).not.toBeInTheDocument();
	});
});
