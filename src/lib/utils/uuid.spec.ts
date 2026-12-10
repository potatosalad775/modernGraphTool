import { describe, it, expect, afterEach, vi } from 'vitest';
import { randomUuid } from './uuid.js';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('randomUuid', () => {
	afterEach(() => {
		vi.restoreAllMocks();
		vi.unstubAllGlobals();
	});

	it('uses the native generator where there is one', () => {
		const native = vi.fn(() => '00000000-0000-4000-8000-000000000000');
		vi.stubGlobal('crypto', { randomUUID: native });

		expect(randomUuid()).toBe('00000000-0000-4000-8000-000000000000');
		expect(native).toHaveBeenCalledOnce();
	});

	// As on a page served over plain HTTP from an address other than localhost.
	it('still gives a version 4 id outside a secure context, where there is none', () => {
		vi.stubGlobal('crypto', {
			getRandomValues: crypto.getRandomValues.bind(crypto)
		});

		const ids = Array.from({ length: 50 }, randomUuid);
		for (const id of ids) expect(id).toMatch(V4);
		expect(new Set(ids).size).toBe(ids.length);
	});
});
