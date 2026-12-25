/**
 * `URLProvider` is the half of share-URL handling that touches the browser —
 * `window.location`, `document`, `goto` and the stores. The pure
 * encode/decode half lives in `url-state.ts` and has its own spec.
 *
 * Runs in the `client` project because it needs a real `document`, a real
 * `history` to drive `window.location.search`, and real store reactivity.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { goto } from '$app/navigation';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { graphStore } from '#lib/stores/graph-store.svelte.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { graphEngine } from '#lib/graph/GraphEngine.svelte.js';
import { baseline } from '#lib/graph/baseline.js';
import Base62 from '#lib/utils/base62.js';
import { urlProvider } from './url-provider.js';
import { BASS_FILTER, setSiteFilters } from './eq-site-filter.fixtures.js';
import type { URLState } from '#lib/utils/url-state.js';
import type { FRDataObject } from '#lib/types/data-types.js';

// `goto` throws outside a mounted SvelteKit router, which no component test
// has. Stubbing it lets the navigation branch be asserted directly.
vi.mock('$app/navigation', () => ({ goto: vi.fn(() => Promise.resolve()) }));

const ORIGINAL_SEARCH = window.location.search;
// `init()` snapshots `document.title` as the base that device names get appended
// to, and `updateURL()` writes the combined title back. Without a reset between
// tests each `init()` would treat the previous test's decorated title as its base.
const ORIGINAL_TITLE = document.title;

function setSearch(search: string) {
	history.replaceState(null, '', window.location.pathname + search);
}

function makeEntry(uuid: string, overrides: Partial<FRDataObject> = {}): FRDataObject {
	return {
		uuid,
		type: 'phone',
		identifier: `Phone ${uuid}`,
		channels: {
			AVG: { data: [[1000, 80]], metadata: { minFreq: 20, maxFreq: 20000 } }
		},
		dispChannel: ['AVG'],
		dispSuffix: '',
		colors: { AVG: '#00ff00' },
		dash: '1 0',
		...overrides
	};
}

/** Encode a `state=` value the same way `buildQueryString` does. */
function encodeState(state: URLState): string {
	return Base62.encode(JSON.stringify(state));
}

describe('URLProvider', () => {
	beforeEach(() => {
		vi.mocked(goto).mockClear();
		frStore.clear();
		graphStore.baselineUUID = null;
		graphStore.baselineMode = 'off';
		graphStore.yScale = 50;
		eqStore.filters = [];
		eqStore.preamp = 0;
		eqStore.isEnabled = false;
		eqStore.momentaryOverride = null;
		eqStore.momentaryRestore = null;
		eqStore.sourcePhoneUUID = null;
		graphEngine.isInitialized = false;
		window.GRAPHTOOL_CONFIG = {
			URL: { AUTO_UPDATE_URL: true, COMPRESS_URL: false },
			VISUALIZATION: { DEFAULT_Y_SCALE: '50' }
		} as never;
		document.title = ORIGINAL_TITLE;
		setSearch('');
	});

	afterEach(() => {
		document.title = ORIGINAL_TITLE;
		setSearch(ORIGINAL_SEARCH);
		delete (window as { GRAPHTOOL_CONFIG?: unknown }).GRAPHTOOL_CONFIG;
	});

	// ── init + reads ─────────────────────────────────────────────────────────

	describe('init', () => {
		it('parses device names out of `?share=`', () => {
			setSearch('?share=Phone_A,Phone_B');
			urlProvider.init();
			expect(urlProvider.phoneDataFromURL).toEqual(['Phone A', 'Phone B']);
		});

		it('keeps a parenthesised variant as one name', () => {
			setSearch(`?share=${encodeURIComponent('Phone A (V2, black),Phone B')}`);
			urlProvider.init();
			expect(urlProvider.phoneDataFromURL).toEqual(['Phone A (V2, black)', 'Phone B']);
		});

		it('yields an empty list when there is no `share=`', () => {
			urlProvider.init();
			expect(urlProvider.phoneDataFromURL).toEqual([]);
			expect(urlProvider.stateFromURL).toBeNull();
		});

		it('decodes a `?state=` payload', () => {
			setSearch(`?state=${encodeState({ yScale: 80 })}`);
			urlProvider.init();
			expect(urlProvider.stateFromURL).toEqual({ yScale: 80 });
		});

		it('treats a malformed `?state=` as absent rather than throwing', () => {
			setSearch('?state=!!!not-base62!!!');
			urlProvider.init();
			expect(urlProvider.stateFromURL).toBeNull();
		});
	});

	// ── URL building ─────────────────────────────────────────────────────────

	describe('getCurrentURL', () => {
		beforeEach(() => urlProvider.init());

		it('returns the bare base URL when nothing is loaded', () => {
			expect(urlProvider.getCurrentURL()).not.toContain('?');
		});

		it('lists every loaded device in `share=`', () => {
			frStore.set('a', makeEntry('a'));
			frStore.set('b', makeEntry('b'));

			const params = new URLSearchParams(new URL(urlProvider.getCurrentURL()).search);
			expect(params.get('share')).toBe('Phone a,Phone b');
		});

		it('appends dispSuffix to the shared name', () => {
			frStore.set('a', makeEntry('a', { dispSuffix: 'V2' }));

			const params = new URLSearchParams(new URL(urlProvider.getCurrentURL()).search);
			expect(params.get('share')).toBe('Phone a V2');
		});

		it('escapes `&` in a device name so the parameter survives a round trip', () => {
			frStore.set('a', makeEntry('a', { identifier: 'Sennheiser HD 6XX & Friends' }));

			const url = urlProvider.getCurrentURL();
			expect(url).not.toContain('& Friends');

			const params = new URLSearchParams(new URL(url).search);
			expect(params.get('share')).toBe('Sennheiser HD 6XX & Friends');
		});

		it('omits `state=` while the graph sits at operator defaults', () => {
			frStore.set('a', makeEntry('a'));
			expect(urlProvider.getCurrentURL()).not.toContain('state=');
		});

		it('emits `state=` once yScale differs from the configured default', () => {
			frStore.set('a', makeEntry('a'));
			graphStore.yScale = 80;

			const params = new URLSearchParams(new URL(urlProvider.getCurrentURL()).search);
			expect(JSON.parse(Base62.decode(params.get('state')!))).toMatchObject({ yScale: 80 });
		});

		it('records the baseline by name and mode', () => {
			frStore.set('a', makeEntry('a', { dispSuffix: 'V2' }));
			graphStore.baselineUUID = 'a';
			graphStore.baselineMode = 'withoutAdjustment';

			const params = new URLSearchParams(new URL(urlProvider.getCurrentURL()).search);
			expect(JSON.parse(Base62.decode(params.get('state')!)).baseline).toEqual({
				key: 'Phone a V2',
				mode: 'withoutAdjustment'
			});
		});

		it('omits a baseline whose item has been removed, and writes it again when it returns', () => {
			const item = makeEntry('a');
			frStore.set('a', item);
			frStore.set('b', makeEntry('b'));
			graphStore.baselineUUID = 'a';
			graphStore.baselineMode = 'withAdjustment';
			frStore.delete('a');

			expect(urlProvider.getCurrentURL()).not.toContain('state=');

			frStore.set('a', item);
			const params = new URLSearchParams(new URL(urlProvider.getCurrentURL()).search);
			expect(JSON.parse(Base62.decode(params.get('state')!)).baseline).toEqual({
				key: 'Phone a',
				mode: 'withAdjustment'
			});
		});

		it('ignores a baseline UUID that is no longer in the store', () => {
			frStore.set('a', makeEntry('a'));
			graphStore.baselineUUID = 'gone';

			expect(urlProvider.getCurrentURL()).not.toContain('state=');
		});

		it('records non-zero y-offsets and skips zero ones', () => {
			frStore.set('a', makeEntry('a', { yOffset: 3 }));
			frStore.set('b', makeEntry('b', { yOffset: 0 }));

			const params = new URLSearchParams(new URL(urlProvider.getCurrentURL()).search);
			expect(JSON.parse(Base62.decode(params.get('state')!)).yOffsets).toEqual({ 'Phone a': 3 });
		});

		it('records the whole sample-display state for any entry with a sample set', () => {
			frStore.set(
				'a',
				makeEntry('a', {
					samples: [{}, {}],
					dispSamples: ['sample0_L', 'sample0_R'],
					showFill: true,
					showAvg: false
				})
			);

			const params = new URLSearchParams(new URL(urlProvider.getCurrentURL()).search);
			expect(JSON.parse(Base62.decode(params.get('state')!)).sampleDisplay).toEqual({
				'Phone a': { keys: ['sample0_L', 'sample0_R'], fill: true, avg: false }
			});
		});

		it('never writes the legacy hptfDisplay key', () => {
			frStore.set('a', makeEntry('a', { samples: [{}], showFill: true }));

			const params = new URLSearchParams(new URL(urlProvider.getCurrentURL()).search);
			expect(JSON.parse(Base62.decode(params.get('state')!)).hptfDisplay).toBeUndefined();
		});

		it('skips entries with no sample set', () => {
			frStore.set('a', makeEntry('a'));

			expect(urlProvider.getCurrentURL()).not.toContain('state=');
		});

		it('omits EQ state — that is `getCurrentURLWithEQ`', () => {
			frStore.set('a', makeEntry('a'));
			eqStore.filters = [{ enabled: true, type: 'PK', freq: 1000, q: 1, gain: 3 }];
			eqStore.preamp = -3;

			expect(urlProvider.getCurrentURL()).not.toContain('state=');
		});
	});

	describe('getCurrentURLWithEQ', () => {
		beforeEach(() => urlProvider.init());

		it('embeds the filter stack and preamp', () => {
			frStore.set('a', makeEntry('a'));
			eqStore.filters = [{ enabled: true, type: 'PK', freq: 1000, q: 1, gain: 3 }];
			eqStore.preamp = -3;

			const params = new URLSearchParams(new URL(urlProvider.getCurrentURLWithEQ()).search);
			const state = JSON.parse(Base62.decode(params.get('state')!));
			expect(state.eq.preamp).toBe(-3);
			expect(state.eq.filters).toHaveLength(1);
			expect(state.eq.filters[0]).toMatchObject({ type: 'PK', freq: 1000, gain: 3 });
		});

		it('adds nothing when the filter stack is empty', () => {
			frStore.set('a', makeEntry('a'));
			expect(urlProvider.getCurrentURLWithEQ()).not.toContain('state=');
		});

		// A build without site filters reads the band and passes over the key it doesn't know.
		it('writes a site filter as a whole band, with the filter it is beside it', () => {
			frStore.set('a', makeEntry('a'));
			eqStore.filters = [
				{ enabled: true, type: 'LSQ', freq: 105, q: 0.707, gain: 4, siteFilter: 'bass' }
			];

			const params = new URLSearchParams(new URL(urlProvider.getCurrentURLWithEQ()).search);
			const state = JSON.parse(Base62.decode(params.get('state')!));
			expect(state.eq.filters[0]).toEqual({
				enabled: true,
				type: 'LSQ',
				freq: 105,
				q: 0.707,
				gain: 4,
				siteFilter: 'bass'
			});
		});
	});

	describe('toggleBase62', () => {
		beforeEach(() => urlProvider.init());

		afterEach(() => urlProvider.toggleBase62(false));

		it('switches `share=` to the compressed form and back', () => {
			frStore.set('a', makeEntry('a'));

			urlProvider.toggleBase62(true);
			const compressed = new URLSearchParams(new URL(urlProvider.getCurrentURL()).search).get(
				'share'
			)!;
			expect(compressed.startsWith('b62_')).toBe(true);
			expect(Base62.decode(compressed.slice(4))).toBe('Phone a');

			urlProvider.toggleBase62(false);
			expect(new URLSearchParams(new URL(urlProvider.getCurrentURL()).search).get('share')).toBe(
				'Phone a'
			);
		});
	});

	// ── Navigation + document side effects ───────────────────────────────────

	describe('updateURL', () => {
		beforeEach(() => urlProvider.init());

		it('pushes the new query through a shallow goto', () => {
			frStore.set('a', makeEntry('a'));
			urlProvider.updateURL(true);

			expect(goto).toHaveBeenCalledTimes(1);
			expect(vi.mocked(goto).mock.calls[0][0]).toContain('share=Phone%20a');
			expect(vi.mocked(goto).mock.calls[0][1]).toEqual({ shallow: true, replace: true });
		});

		it('does not navigate when the URL already matches', () => {
			urlProvider.updateURL(true); // nothing loaded → path is already current
			expect(goto).not.toHaveBeenCalled();
		});

		it('updates the document title with the loaded devices', () => {
			frStore.set('a', makeEntry('a'));
			frStore.set('b', makeEntry('b'));
			urlProvider.updateURL(false);

			expect(document.title).toContain('Phone a, Phone b');
		});

		it('addresses a repeated suffix by its counter but titles it as the UI names it', () => {
			const files = [
				{ suffix: 'Foam', fullName: 'Phone a Foam', fileName: 'A' },
				{ suffix: 'Foam 2', label: 'Foam', description: 'Deep', fullName: '', fileName: 'B' }
			];
			const meta = { brand: 'B', name: 'a', identifier: 'Phone a', files };
			frStore.set('a', makeEntry('a', { dispSuffix: 'Foam 2', meta }));
			urlProvider.updateURL(false);

			const params = new URLSearchParams(new URL(urlProvider.getCurrentURL()).search);
			expect(params.get('share')).toBe('Phone a Foam 2');
			expect(document.title).toContain('Phone a Foam (Deep)');
		});

		it('leaves the title bare when nothing is loaded', () => {
			urlProvider.updateURL(false);
			expect(document.title).not.toContain(' - ');
		});

		it('skips navigation entirely when called with changeURL=false', () => {
			frStore.set('a', makeEntry('a'));
			urlProvider.updateURL(false);
			expect(goto).not.toHaveBeenCalled();
		});

		it('rewrites the canonical link and meta description when present', () => {
			const canonical = document.createElement('link');
			canonical.setAttribute('rel', 'canonical');
			const description = document.createElement('meta');
			description.setAttribute('name', 'description');
			document.head.append(canonical, description);

			try {
				frStore.set('a', makeEntry('a'));
				urlProvider.updateURL();

				// `goto` changes the address later, so the link must not be read off the location.
				expect(canonical.getAttribute('href')).toBe(urlProvider.getCurrentURL());
				expect(description.getAttribute('content')).toContain('Phone a');

				frStore.clear();
				urlProvider.updateURL(false);

				expect(description.getAttribute('content')).not.toContain('Phone a');
			} finally {
				canonical.remove();
				description.remove();
			}
		});
	});

	describe('autoUpdate', () => {
		it('navigates when URL.AUTO_UPDATE_URL is on', () => {
			urlProvider.init();
			frStore.set('a', makeEntry('a'));
			urlProvider.autoUpdate();
			expect(goto).toHaveBeenCalled();
		});

		it('stays put when the operator disabled URL.AUTO_UPDATE_URL', () => {
			window.GRAPHTOOL_CONFIG = {
				URL: { AUTO_UPDATE_URL: false },
				VISUALIZATION: { DEFAULT_Y_SCALE: '50' }
			} as never;
			urlProvider.init();
			frStore.set('a', makeEntry('a'));
			urlProvider.autoUpdate();
			expect(goto).not.toHaveBeenCalled();
		});
	});

	// ── Reload hand-over ─────────────────────────────────────────────────────

	describe('keepAcrossReload', () => {
		beforeEach(() => {
			// The address bar carries nothing, as an operator with this off asked.
			window.GRAPHTOOL_CONFIG = {
				URL: { AUTO_UPDATE_URL: false },
				VISUALIZATION: { DEFAULT_Y_SCALE: '50' }
			} as never;
			urlProvider.init();
		});

		afterEach(() => sessionStorage.clear());

		it('gives the next load the devices and the EQ', () => {
			frStore.set('a', makeEntry('a'));
			eqStore.filters = [{ enabled: true, type: 'PK', freq: 1000, q: 1, gain: 3 }];
			urlProvider.keepAcrossReload();

			urlProvider.init();

			expect(urlProvider.phoneDataFromURL).toEqual(['Phone a']);
			expect(urlProvider.stateFromURL?.eq?.filters).toHaveLength(1);
			expect(window.location.search).toBe('');
		});

		it('is read by one load only', () => {
			frStore.set('a', makeEntry('a'));
			urlProvider.keepAcrossReload();
			urlProvider.init();

			urlProvider.init();

			expect(urlProvider.phoneDataFromURL).toEqual([]);
		});

		it('wins over a `?share=` the session has since moved on from', () => {
			setSearch('?share=Phone_Old');
			frStore.set('a', makeEntry('a'));
			urlProvider.keepAcrossReload();

			urlProvider.init();

			expect(urlProvider.phoneDataFromURL).toEqual(['Phone a']);
		});

		it('tells an emptied session from an ordinary visit', () => {
			expect(urlProvider.restoresSession).toBe(false);
			urlProvider.keepAcrossReload();

			urlProvider.init();

			expect(urlProvider.restoresSession).toBe(true);
			expect(urlProvider.phoneDataFromURL).toEqual([]);
		});

		it('keeps an EQ that has no device under it', () => {
			eqStore.filters = [{ enabled: true, type: 'PK', freq: 1000, q: 1, gain: 3 }];
			urlProvider.keepAcrossReload();
			eqStore.filters = [];

			urlProvider.init();
			urlProvider.applyStateFromURL();

			expect(eqStore.filters).toHaveLength(1);
		});

		it('leaves the equalizer off when it was off', () => {
			frStore.set('a', makeEntry('a'));
			eqStore.filters = [{ enabled: true, type: 'PK', freq: 1000, q: 1, gain: 3 }];
			eqStore.isEnabled = false;
			urlProvider.keepAcrossReload();
			eqStore.filters = [];

			urlProvider.init();
			urlProvider.applyStateFromURL();

			expect(eqStore.filters).toHaveLength(1);
			expect(eqStore.isEnabled).toBe(false);
		});

		it('ignores an entry it cannot read', () => {
			setSearch('?share=Phone_A');
			sessionStorage.setItem('gt-kept-session', '{not json');

			urlProvider.init();

			expect(urlProvider.restoresSession).toBe(false);
			expect(urlProvider.phoneDataFromURL).toEqual(['Phone A']);
		});
	});

	// ── State restoration ────────────────────────────────────────────────────

	describe('applyStateFromURL', () => {
		function initWith(state: URLState) {
			setSearch(`?state=${encodeState(state)}`);
			urlProvider.init();
		}

		it('does nothing when the URL carried no state', () => {
			urlProvider.init();
			graphStore.yScale = 50;
			urlProvider.applyStateFromURL();
			expect(graphStore.yScale).toBe(50);
		});

		it('switches the equalizer on for a restored EQ, and that survives a backslash hold in progress', () => {
			initWith({
				eq: { filters: [{ enabled: true, type: 'PK', freq: 1000, q: 1, gain: 3 }], preamp: -3 }
			});
			// The page opened with the key held while the EQ was still off: auditioning.
			eqStore.sourcePhoneUUID = 'source';
			eqStore.holdMomentary();

			urlProvider.applyStateFromURL();
			eqStore.releaseMomentary();

			expect(eqStore.filters).toHaveLength(1);
			expect(eqStore.isEnabled).toBe(true);
		});

		it('restores yScale', () => {
			initWith({ yScale: 80 });
			urlProvider.applyStateFromURL();
			expect(graphStore.yScale).toBe(80);
		});

		it('resolves the baseline by name and stores the UUID when the engine is cold', () => {
			initWith({ baseline: { key: 'Phone a V2', mode: 'withoutAdjustment' } });
			frStore.set('a', makeEntry('a', { dispSuffix: 'V2' }));

			urlProvider.applyStateFromURL();

			expect(graphStore.baselineMode).toBe('withoutAdjustment');
			expect(graphStore.baselineUUID).toBe('a');
		});

		it('puts the baseline in effect with its data whether or not the engine is initialized', () => {
			initWith({ baseline: { key: 'Phone a', mode: 'withoutAdjustment' } });
			frStore.set('a', makeEntry('a'));

			for (const initialized of [false, true]) {
				graphStore.baselineUUID = null;
				graphStore.baselineMode = 'off';
				graphEngine.isInitialized = initialized;

				urlProvider.applyStateFromURL();

				expect(baseline.uuid).toBe('a');
				expect(baseline.mode).toBe('withoutAdjustment');
				expect(baseline.channelData).toEqual([[1000, 80]]);
			}
		});

		it('ignores a baseline whose mode is not an active one', () => {
			initWith({ baseline: { key: 'Phone a', mode: 'bogus' as never } });
			frStore.set('a', makeEntry('a'));

			urlProvider.applyStateFromURL();

			expect(graphStore.baselineUUID).toBeNull();
			expect(graphStore.baselineMode).toBe('off');
		});

		it('ignores a baseline whose device never loaded', () => {
			initWith({
				baseline: { key: 'Some Other Phone', mode: 'withoutAdjustment' }
			});

			frStore.set('a', makeEntry('a'));
			urlProvider.applyStateFromURL();

			expect(graphStore.baselineUUID).toBeNull();
			expect(graphStore.baselineMode).toBe('off');
		});

		it('restores y-offsets onto the matching entries only', () => {
			initWith({ yOffsets: { 'Phone a': 4 } });
			frStore.set('a', makeEntry('a'));
			frStore.set('b', makeEntry('b'));

			urlProvider.applyStateFromURL();

			expect(frStore.get('a')!.yOffset).toBe(4);
			expect(frStore.get('b')!.yOffset).toBeUndefined();
		});

		it('restores sample display only for entries that actually have samples', () => {
			initWith({
				sampleDisplay: {
					'Phone a': { keys: ['sample0_L'], fill: true, avg: false },
					'Phone b': { keys: ['sample0_L'], fill: true, avg: false }
				}
			});
			frStore.set('a', makeEntry('a', { samples: [{}] }));
			frStore.set('b', makeEntry('b'));

			urlProvider.applyStateFromURL();

			expect(frStore.get('a')!.dispSamples).toEqual(['sample0_L']);
			expect(frStore.get('a')!.showFill).toBe(true);
			expect(frStore.get('a')!.showAvg).toBe(false);
			expect(frStore.get('b')!.dispSamples).toBeUndefined();
		});

		// Links minted before multi-sample and HpTF were unified. Neither shape
		// fails loudly when its read path is dropped — the page just comes up with
		// the wrong curves — so both get an end-to-end restore case here.

		it('restores a legacy flat sampleDisplay array', () => {
			initWith({ sampleDisplay: { 'Phone a': ['L1', 'R2'] } });
			frStore.set('a', makeEntry('a', { samples: [{}, {}] }));

			urlProvider.applyStateFromURL();

			expect(frStore.get('a')!.dispSamples).toEqual(['sample0_L', 'sample1_R']);
			expect(frStore.get('a')!.showAvg).toBe(true);
		});

		it('restores a legacy hptfDisplay entry onto the sample fields', () => {
			initWith({
				hptfDisplay: { 'Phone a': { keys: ['sample0_AVG'], fill: true } }
			});

			frStore.set('a', makeEntry('a', { samples: [{}] }));
			urlProvider.applyStateFromURL();

			expect(frStore.get('a')!.dispSamples).toEqual(['sample0_AVG']);
			expect(frStore.get('a')!.showFill).toBe(true);
		});

		it('restores the EQ stack and switches the equalizer on', () => {
			initWith({
				eq: {
					preamp: -2,
					filters: [{ enabled: true, type: 'PK', freq: 1000, q: 1, gain: 3 }]
				}
			});

			urlProvider.applyStateFromURL();

			expect(eqStore.isEnabled).toBe(true);
			expect(eqStore.preamp).toBe(-2);
			expect(eqStore.filters).toHaveLength(1);
		});

		describe('site filters', () => {
			const bass = { enabled: true, type: 'LSQ', freq: 105, q: 0.707, gain: 4 } as const;
			const peak = { enabled: true, type: 'PK', freq: 1000, q: 1, gain: 3 } as const;

			beforeEach(() => setSiteFilters([BASS_FILTER]));

			it('come back as the same site filters from a link this site wrote', () => {
				urlProvider.init();
				frStore.set('a', makeEntry('a'));
				eqStore.filters = [{ ...peak }, { ...bass, siteFilter: 'bass' }];
				const link = new URL(urlProvider.getCurrentURLWithEQ());
				eqStore.filters = [];

				setSearch(link.search);
				urlProvider.init();
				urlProvider.applyStateFromURL();

				expect(eqStore.filters).toEqual([{ ...peak }, { ...bass, siteFilter: 'bass' }]);
			});

			it('open as ordinary bands when this site has no such filter', () => {
				initWith({ eq: { preamp: 0, filters: [{ ...peak, siteFilter: 'elsewhere' }] } });

				urlProvider.applyStateFromURL();

				expect(eqStore.filters).toEqual([peak]);
			});

			it('open as ordinary bands when the site has since moved the filter', () => {
				initWith({ eq: { preamp: 0, filters: [{ ...bass, freq: 120, siteFilter: 'bass' }] } });

				urlProvider.applyStateFromURL();

				expect(eqStore.filters).toEqual([{ ...bass, freq: 120 }]);
			});

			it('are not made from a link that never named one', () => {
				initWith({ eq: { preamp: 0, filters: [bass] } });

				urlProvider.applyStateFromURL();

				expect(eqStore.filters).toEqual([bass]);
			});
		});

		describe('malformed state', () => {
			function initRaw(json: string) {
				setSearch(`?state=${Base62.encode(json)}`);
				urlProvider.init();
			}
			const band = { enabled: true, type: 'PK', freq: 1000, q: 1, gain: 3 };

			it('does not throw for `eq: {}` and leaves the EQ alone', () => {
				initRaw('{"yScale":80,"eq":{}}');
				expect(() => urlProvider.applyStateFromURL()).not.toThrow();
				expect(graphStore.yScale).toBe(80);
				expect(eqStore.filters).toEqual([]);
				expect(eqStore.isEnabled).toBe(false);
			});

			it('does not throw when eq.filters is not a list', () => {
				initRaw('{"eq":{"filters":"x","preamp":-3}}');
				expect(() => urlProvider.applyStateFromURL()).not.toThrow();
				expect(eqStore.filters).toEqual([]);
				expect(eqStore.preamp).toBe(0);
			});

			it('applies at most 32 bands from a thousand', () => {
				const filters = Array.from({ length: 1000 }, () => band);
				initRaw(JSON.stringify({ eq: { filters, preamp: -1 } }));
				urlProvider.applyStateFromURL();
				expect(eqStore.filters).toHaveLength(32);
				expect(eqStore.preamp).toBe(-1);
			});

			it('ignores non-numeric yScale and offsets and keeps valid bands', () => {
				initRaw(
					JSON.stringify({
						yScale: 'big',
						yOffsets: { 'Phone a': 'x', 'Phone b': 2 },
						eq: { filters: [band, { ...band, freq: 'x' }], preamp: 'loud' }
					})
				);
				frStore.set('a', makeEntry('a'));
				frStore.set('b', makeEntry('b'));

				urlProvider.applyStateFromURL();

				expect(graphStore.yScale).toBe(50);
				expect(frStore.get('a')!.yOffset).toBeUndefined();
				expect(frStore.get('b')!.yOffset).toBe(2);
				expect(eqStore.filters).toHaveLength(1);
				expect(eqStore.preamp).toBe(0);
			});

			it('does not read a device named `constructor` or `__proto__` off the prototype chain', () => {
				initRaw('{"yOffsets":{"a":1},"sampleDisplay":{"a":["L1"]}}');
				for (const name of ['constructor', '__proto__', 'toString']) {
					frStore.set(name, makeEntry(name, { identifier: name, samples: [{}] }));
				}

				urlProvider.applyStateFromURL();

				for (const name of ['constructor', '__proto__', 'toString']) {
					expect(frStore.get(name)!.yOffset).toBeUndefined();
					expect(frStore.get(name)!.dispSamples).toBeUndefined();
				}
			});

			it('still restores a device whose name is `constructor` when the link names it', () => {
				initRaw('{"yOffsets":{"constructor":3}}');
				frStore.set('c', makeEntry('c', { identifier: 'constructor' }));

				urlProvider.applyStateFromURL();

				expect(frStore.get('c')!.yOffset).toBe(3);
			});
		});

		it('leaves the equalizer off when the shared stack was empty', () => {
			initWith({ eq: { preamp: -2, filters: [] } });

			urlProvider.applyStateFromURL();

			expect(eqStore.isEnabled).toBe(false);
			expect(eqStore.preamp).toBe(0);
		});
	});
});
