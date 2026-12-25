import type { AutoEqOutcome, AutoEqReply, AutoEqRequest } from './autoeq-request.js';
import autoeqWorkerUrl from './autoeq.worker.ts?worker&url';
import { trustedScriptUrl } from '#lib/utils/trusted-types.js';

let worker: Worker | null = null;
let nextId = 0;

function createModuleWorker(url: URL | string): Worker {
	const href = typeof url === 'string' ? url : url.href;
	const sameOrigin =
		typeof window === 'undefined' ||
		new URL(href, window.location.href).origin === window.location.origin;

	if (sameOrigin) {
		return new Worker(trustedScriptUrl(href), { type: 'module' });
	}

	const shim = `import ${JSON.stringify(href)};`;
	const blob = new Blob([shim], { type: 'text/javascript' });
	const blobUrl = URL.createObjectURL(blob);
	try {
		return new Worker(trustedScriptUrl(blobUrl), { type: 'module' });
	} finally {
		URL.revokeObjectURL(blobUrl);
	}
}

function getWorker(): Worker {
	if (worker) return worker;
	const created = createModuleWorker(autoeqWorkerUrl);
	// A worker whose script failed to load never answers, so the next run needs a new one.
	created.addEventListener('error', () => {
		created.terminate();
		if (worker === created) worker = null;
	});
	worker = created;
	return created;
}

/**
 * Boot the worker and instantiate turboEQ ahead of the first run.
 *
 * Spawning the worker, fetching its chunk and compiling the wasm otherwise all
 * land on the first click of Run, which is a visible stall. Nothing comes back:
 * a failed load is not cached, here or in the worker, so the run that follows
 * retries it and falls back from there as usual. Cheap to repeat — the worker and the
 * module are both instantiated once.
 */
export function prewarmAutoEQ(): void {
	getWorker().postMessage({ type: 'prewarm' });
}

/**
 * Fit `source` to `target` off the main thread.
 *
 * `request` is in turboEQ's terms — peaking bands with the shelves outside the
 * count, per-band bounds the fit lands inside, and a graphic EQ as a pinned
 * bank rather than a free fit snapped onto the grid. See `autoeq-engine.ts`.
 *
 * The result says which optimizer produced it. `engine: 'typescript'` means
 * turboEQ failed and the fallback answered, which is a working EQ fitted by a
 * worse algorithm rather than an error. `engine: 'none'` means nothing could
 * fit it — a graphic EQ without turboEQ — and its empty `filters` are not a
 * result to write. `fallback` says whether turboEQ failed to load or refused.
 */
export function runAutoEQInWorker(
	source: [number, number][],
	target: [number, number][],
	request: AutoEqRequest
): Promise<AutoEqOutcome> {
	const w = getWorker();
	const id = ++nextId;

	return new Promise<AutoEqOutcome>((resolve, reject) => {
		function handler(e: MessageEvent<AutoEqReply>) {
			const data = e.data;
			if (data.id !== id) return;
			w.removeEventListener('message', handler);
			w.removeEventListener('error', errorHandler);
			if (data.type === 'autoeq-result') {
				console.debug(
					'[autoEQ] %s %sms%s',
					data.engine,
					data.elapsedMs.toFixed(1),
					data.rmse === undefined ? '' : ` RMSE ${data.rmse.toFixed(3)}`
				);
				if (data.fallback) {
					console.warn(
						data.engine === 'none'
							? '[autoEQ] turboEQ %s, and the TypeScript engine cannot fit this request:'
							: '[autoEQ] turboEQ %s, used the TypeScript engine:',
						data.fallback,
						data.fallbackReason
					);
				}
				resolve({
					filters: data.filters,
					engine: data.engine,
					rmse: data.rmse,
					preamp: data.preamp,
					fallback: data.fallback,
					fallbackReason: data.fallbackReason
				});
			} else {
				reject(new Error(data.error));
			}
		}

		function errorHandler(e: ErrorEvent) {
			w.removeEventListener('message', handler);
			w.removeEventListener('error', errorHandler);
			reject(new Error(e.message || 'Worker error'));
		}

		w.addEventListener('message', handler);
		w.addEventListener('error', errorHandler);
		w.postMessage({ type: 'run-autoeq', id, source, target, request });
	});
}
