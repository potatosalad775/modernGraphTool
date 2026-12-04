import { describe, it, expect, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import Button from './Button.svelte';

describe('Button', () => {
	it("lets a caller's class replace the size's conflicting utility", async () => {
		await render(Button, { label: 'Apply', size: 'md', class: 'px-3' });

		const button = page.getByRole('button', { name: 'Apply' });
		await expect.element(button).toHaveClass('px-3');
		await expect.element(button).not.toHaveClass('px-4');
	});

	it('stays focusable while blocked, says it is unavailable, and ignores a press', async () => {
		const onclick = vi.fn();
		await render(Button, { label: 'Read', blocked: true, onclick });

		const button = page.getByRole('button', { name: 'Read' });
		(button.element() as HTMLElement).focus();
		await button.click({ force: true });

		await expect.element(button).toHaveAttribute('aria-disabled', 'true');
		await expect.element(button).not.toHaveAttribute('disabled');
		await expect.element(button).toHaveFocus();
		expect(onclick).not.toHaveBeenCalled();
	});
});
