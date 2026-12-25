/** Apart from `autoeq-client.svelte.spec.ts`: it needs a client that has not started its worker. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { prewarmAutoEQ, runAutoEQInWorker } from './autoeq-client.js';

const RealWorker = window.Worker;

describe('a worker script that fails to load', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('is replaced for the next run', async () => {
		const failed = Promise.withResolvers<void>();
		let started = 0;
		vi.stubGlobal(
			'Worker',
			class extends RealWorker {
				constructor(url: string | URL, options?: WorkerOptions) {
					const isFirst = started++ === 0;
					super(isFirst ? '/no-such-worker.js' : url, options);
					if (isFirst) {
						this.addEventListener('error', () => {
							// A task later, so the client's own listener has run too.
							setTimeout(failed.resolve);
						});
					}
				}
			}
		);

		prewarmAutoEQ();
		await failed.promise;

		const freqs = Array.from({ length: 121 }, (_, i) => 20 * 2 ** (i / 12));
		const flat = freqs.map((freq): [number, number] => [freq, 80]);
		const bass = freqs.map((freq): [number, number] => [freq, freq < 200 ? 86 : 80]);
		const { filters } = await runAutoEQInWorker(bass, flat, {
			kind: 'parametric',
			peaking: 3,
			shelves: false
		});
		expect(filters.length).toBeGreaterThan(0);
	});
});
