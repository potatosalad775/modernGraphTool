import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { downloadBlob } from './download-text.js';
import { saveImage } from './save-image.js';

vi.mock('./download-text.js', () => ({ downloadBlob: vi.fn() }));

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) Chrome/140.0.0.0 Mobile Safari/537.36';

const png = new Blob(['png'], { type: 'image/png' });
const share = vi.fn<(data: ShareData) => Promise<void>>();

function browser(userAgent: string, maxTouchPoints: number, canShare = true) {
	vi.stubGlobal('navigator', { userAgent, maxTouchPoints, share, canShare: () => canShare });
}

describe('saveImage', () => {
	beforeEach(() => {
		share.mockReset().mockResolvedValue();
		vi.mocked(downloadBlob).mockClear();
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it.each([
		['an iPhone', IPHONE],
		['an iPad, which calls itself a Mac', MAC]
	])('opens the share sheet on %s', async (_, userAgent) => {
		browser(userAgent, 5);
		expect(await saveImage(png, 'graph.png')).toBe(true);
		const file = share.mock.calls[0][0].files?.[0];
		expect(file).toMatchObject({ name: 'graph.png', type: 'image/png' });
		expect(downloadBlob).not.toHaveBeenCalled();
	});

	it.each([
		['a Mac', MAC, 0, true],
		['Android', ANDROID, 5, true],
		['an iPhone that cannot share files', IPHONE, 5, false]
	])('downloads on %s', async (_, userAgent, touchPoints, canShare) => {
		browser(userAgent, touchPoints, canShare);
		expect(await saveImage(png, 'graph.png')).toBe(true);
		expect(share).not.toHaveBeenCalled();
		expect(downloadBlob).toHaveBeenCalledExactlyOnceWith(png, 'graph.png');
	});

	it('does not download after the visitor closes the sheet', async () => {
		browser(IPHONE, 5);
		share.mockRejectedValue(new DOMException('closed', 'AbortError'));
		expect(await saveImage(png, 'graph.png')).toBe(false);
		expect(downloadBlob).not.toHaveBeenCalled();
	});

	it('asks for another tap when drawing the image outlasted the first', async () => {
		browser(IPHONE, 5);
		share.mockRejectedValue(new DOMException('no tap', 'NotAllowedError'));
		const onTapExpired = vi.fn();
		expect(await saveImage(png, 'graph.png', onTapExpired)).toBe(false);
		expect(onTapExpired).toHaveBeenCalledOnce();
		expect(downloadBlob).not.toHaveBeenCalled();
	});

	it('downloads when the browser refuses to open the sheet', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		browser(IPHONE, 5);
		share.mockRejectedValue(new DOMException('no tap', 'NotAllowedError'));
		expect(await saveImage(png, 'graph.png')).toBe(true);
		expect(downloadBlob).toHaveBeenCalledOnce();
	});
});
