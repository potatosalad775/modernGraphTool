import { afterEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import GraphContainer from '../graph/GraphContainer.svelte';
import ScreenshotButton from './ScreenshotButton.svelte';
import { graphEngine } from '#lib/graph/GraphEngine.svelte.js';

describe('ScreenshotButton', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		document.querySelectorAll('style[data-spec]').forEach((el) => el.remove());
	});

	it('exports an SVG that carries the web font its text is drawn in (#180)', async () => {
		const style = document.createElement('style');
		style.dataset.spec = '';
		style.textContent = `
			@font-face { font-family: 'Spec Font'; src: url(https://fonts.test/a.woff2) format('woff2'); }
			svg text { font-family: 'Spec Font', sans-serif !important; }`;
		const realFetch = globalThis.fetch;
		vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) =>
			String(input) === 'https://fonts.test/a.woff2'
				? new Response(new Blob(['font'], { type: 'font/woff2' }))
				: realFetch(input, init)
		);
		// The PNG itself is not looked at, and must not land in the downloads folder.
		const download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
		const createObjectURL = vi.spyOn(URL, 'createObjectURL');

		await render(GraphContainer);
		await render(ScreenshotButton);
		await vi.waitFor(() => expect(graphEngine.isInitialized).toBe(true));
		document.head.append(style);
		const button = page.getByRole('button', { name: 'Screenshot' });
		await button.click();
		await expect.element(button).toHaveAttribute('aria-disabled', 'true');

		// The last thing the export does, so none of it runs on into the next spec.
		await vi.waitFor(() => expect(download).toHaveBeenCalledOnce(), { timeout: 5000 });
		await expect.element(button).not.toHaveAttribute('aria-disabled', 'true');
		const blobs = createObjectURL.mock.calls.map(([blob]) => blob as Blob);
		expect(blobs.at(-1)?.type).toBe('image/png');
		const exported = blobs.filter(({ type }) => type.startsWith('image/svg+xml')).at(-1);
		expect(await exported?.text()).toContain(`url("data:font/woff2;base64,${btoa('font')}")`);
	});
});
