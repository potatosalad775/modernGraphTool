import { playwright, type PlaywrightBrowserProvider } from '@vitest/browser-playwright';
import type { Frame, Page } from 'playwright';

type PlaywrightProvider = ReturnType<typeof playwright>;

/**
 * Vitest's Playwright provider, with the test iframe looked up from the DOM.
 *
 * The stock lookup asks Playwright's client for a frame by name. That list lags behind the page
 * when Node is busy, so the first click or key press of a spec file can get the previous file's
 * iframe and fail with "Frame was detached" or `Cannot find "vitest-iframe"`. Asking the page for
 * the element always gives the current one.
 *
 * Drop this for plain `playwright()` once vitest-dev/vitest#11876 is fixed.
 */
export function playwrightWithCurrentFrame(): PlaywrightProvider {
	const provider = playwright();
	return {
		...provider,
		providerFactory(project) {
			const instance = provider.providerFactory(project);
			const getCommandsContext = instance.getCommandsContext.bind(instance);
			instance.getCommandsContext = (sessionId) => {
				const context = getCommandsContext(sessionId) as ReturnType<
					PlaywrightBrowserProvider['getCommandsContext']
				>;
				return Object.assign(context, { frame: () => currentTestFrame(context.page) });
			};
			return instance;
		}
	};
}

async function currentTestFrame(page: Page): Promise<Frame> {
	// No timeout of its own: on a busy machine this waits its turn, within the test's timeout.
	const iframe = await page.locator('iframe[data-vitest="true"]').last().elementHandle();
	try {
		const frame = await iframe?.contentFrame();
		if (frame) return frame;
	} finally {
		await iframe?.dispose();
	}
	throw new Error("Vitest's test iframe has no content frame");
}
