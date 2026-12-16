import { afterEach, expect, it, vi } from 'vitest';
import { downloadBlob } from './download-text.js';

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

it('keeps the file readable while iOS Safari asks whether to view or download it', () => {
	vi.useFakeTimers();
	vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
	const revoke = vi.spyOn(URL, 'revokeObjectURL');

	downloadBlob(new Blob(['text']), 'a.txt');
	vi.advanceTimersByTime(30_000);
	expect(revoke).not.toHaveBeenCalled();
	vi.runAllTimers();
	expect(revoke).toHaveBeenCalledOnce();
});
