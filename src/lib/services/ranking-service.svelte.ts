import { browser } from '$app/env';
import { csvToRows } from '#lib/utils/csv.js';
import { trustedScriptUrl } from '#lib/utils/trusted-types.js';
import {
	adaptInlineSource,
	adaptSquigRankingConfig,
	buildRankIndex,
	getRankingSettings,
	lookupRank,
	type RankIndex,
	type RankingSettings,
	type ResolvedRank
} from './ranking-core.js';
import type { RankScaleEntry } from '#lib/types/data-types.js';

/**
 * Device ranks read from a published CSV.
 *
 * Opt-in: nothing runs without `RANKING.CONFIG_URL` or `RANKING.SOURCE`. A device the sheet has
 * no row for keeps its `phone_book.json` `reviewScore`. A sheet that fails to load is silent for
 * the visitor, with one console warning.
 */
export class RankingService {
	status: 'idle' | 'ready' | 'failed' = 'idle';

	/**
	 * Rank steps from the resolved source.
	 *
	 * Public because it also styles ranks that came from `phone_book.json`: a
	 * fallback `reviewScore` of `A+` should be the same badge as a sheet cell of
	 * `A+`, not a bare string next to one.
	 */
	scale = $state.raw<RankScaleEntry[]>([]);

	/** Never deep-mutated, only replaced — and it holds `Map`s a proxy can't help. */
	#index = $state.raw<RankIndex | null>(null);
	#loading: Promise<boolean> | null = null;
	#loadedAt = 0;
	#warned = false;

	/** The row for a device, or `null` when the sheet has none. Cheap to call per render. */
	lookup(brand: string, model: string): ResolvedRank | null {
		return lookupRank(this.#index, brand, model);
	}

	/**
	 * Fetch the sheet unless it is loaded and fresh. Called on every mount of the device list, which
	 * is what picks up an edited grade once `CACHE_TTL` has passed.
	 */
	load(): Promise<boolean> {
		if (!browser) return Promise.resolve(false);

		const settings = getRankingSettings();
		if (!settings.configUrl && !settings.source) return Promise.resolve(false);

		// A failure counts as fresh too, so flipping between panels doesn't retry
		// an unreachable sheet on every switch.
		const fresh = Date.now() - this.#loadedAt < settings.cacheTtlMs;
		if ((this.status === 'ready' || this.status === 'failed') && fresh) {
			return Promise.resolve(this.status === 'ready');
		}
		if (this.#loading) return this.#loading;

		this.#loading = this.#load(settings);
		return this.#loading;
	}

	async #load(settings: RankingSettings): Promise<boolean> {
		try {
			const source = settings.configUrl
				? adaptSquigRankingConfig(await loadRankingConfig(settings.configUrl), settings.type)
				: settings.source
					? adaptInlineSource(settings.source)
					: null;
			if (!source) throw new Error('no usable ranking source in the configuration');

			const response = await fetch(source.csvUrl, { cache: 'no-store' });
			if (!response.ok) throw new Error(`sheet responded ${response.status}`);

			this.#index = buildRankIndex(csvToRows(await response.text()), source, settings.match);
			this.scale = source.scale;
			this.status = 'ready';
			return true;
		} catch (error) {
			// Once per page: the operator needs to see it, the visitor can't act on it.
			if (!this.#warned) {
				this.#warned = true;
				console.warn(
					'[modernGraphTool] Ranking sheet could not be loaded — falling back to ' +
						'phone_book.json scores. Check RANKING.CONFIG_URL / RANKING.SOURCE.CSV_URL ' +
						'is reachable and served with CORS.',
					error
				);
			}
			this.status = 'failed';
			return false;
		} finally {
			this.#loadedAt = Date.now();
			this.#loading = null;
		}
	}
}

/**
 * Load a squigRanking `ranking-config.js` and hand back `window.RANKING_CONFIG`.
 *
 * Injected as a plain `<script>`, which is how the ranking page itself loads it
 * and how `app.html` loads our own `config.js`. That also sidesteps CORS: a
 * cross-origin script tag needs no headers, where `fetch()` of the same file
 * would need them and then an `eval` to mean anything.
 */
async function loadRankingConfig(url: string): Promise<unknown> {
	const existing = (window as { RANKING_CONFIG?: unknown }).RANKING_CONFIG;
	if (existing) return existing;

	await new Promise<void>((resolve, reject) => {
		const script = document.createElement('script');
		script.src = trustedScriptUrl(url);
		script.async = true;
		script.onload = () => resolve();
		script.onerror = () => reject(new Error(`could not load ranking config: ${url}`));
		document.head.appendChild(script);
	});

	return (window as { RANKING_CONFIG?: unknown }).RANKING_CONFIG ?? null;
}

export const rankingService = new RankingService();
