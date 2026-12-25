/**
 * `GraphEngine` drives the D3 side of the graph: scales, curve drawing, the
 * baseline compensation applied to every path, and the sample-set envelope fill.
 *
 * Runs in the `client` project against a real `<svg>` attached to the document,
 * initialized the same way `GraphContainer` does it — `init(svgEl)` with a bound
 * element, never `d3.select('#fr-graph')`. Transitions are driven to duration 0
 * so path attributes settle synchronously where the assertion needs them.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// The engine asks `utils/motion.svelte.ts` how long to tween; the OS setting itself is
// not reachable from a spec, so the answer is switched here (`motion.svelte.spec.ts` covers the
// helper against a mocked `svelte/motion`).
const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('#lib/utils/motion.svelte.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/utils/motion.svelte.js')>()),
	motionDuration: (ms: number) => (motion.reduced ? 0 : ms)
}));

import { graphEngine } from './GraphEngine.svelte.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { graphStore } from '#lib/stores/graph-store.svelte.js';
import { baseline } from './baseline.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { sampleFillOpacity } from '#lib/utils/sample-config.js';
import FRParser from '#lib/utils/fr-parser.js';
import FRSmoother from '#lib/utils/fr-smoother.js';
import { dataProvider } from '#lib/services/data-provider.svelte.js';
import type { Channel, FRDataObject, FRDataPoint, SampleEnvelope } from '#lib/types/data-types.js';

let svgEl: SVGSVGElement;

/** The datum d3 bound to a drawn path. */
function datumOf(el: Element): FRDataPoint[] {
	return (el as Element & { __data__: FRDataPoint[] }).__data__;
}

/** Log-spaced points at a constant level. */
function flat(db = 80, from = 20, to = 20000): FRDataPoint[] {
	const points: FRDataPoint[] = [];
	const step = Math.pow(2, 1 / 24);
	for (let f = from; f <= to; f *= step) points.push([f, db]);
	return points;
}

function channel(db = 80) {
	return { data: flat(db), metadata: { minFreq: 20, maxFreq: 20000 } };
}

function makePhone(uuid: string, overrides: Partial<FRDataObject> = {}): FRDataObject {
	return {
		uuid,
		type: 'phone',
		identifier: `Phone ${uuid}`,
		channels: { L: channel(80), R: channel(78), AVG: channel(79) },
		dispChannel: ['AVG'],
		dispSuffix: '',
		colors: { L: '#ff0000', R: '#0000ff', AVG: '#00ff00' },
		dash: '1 0',
		...overrides
	};
}

function makeTarget(uuid: string, overrides: Partial<FRDataObject> = {}): FRDataObject {
	return {
		uuid,
		type: 'target',
		identifier: `${uuid} Target`,
		channels: { AVG: channel(75) },
		dispChannel: ['AVG'],
		dispSuffix: '',
		colors: { AVG: '#666666' },
		dash: '4 4',
		...overrides
	};
}

function envelope(upperDb: number, lowerDb: number): SampleEnvelope {
	return { upper: flat(upperDb), lower: flat(lowerDb) };
}

function paths(selector = "path[class*='fr-graph-']") {
	return Array.from(svgEl.querySelectorAll(selector));
}

/** Every `x,y` coordinate pair in an SVG path's `d`. d3 rounds to 3 decimals. */
function coords(d: string): Array<[number, number]> {
	return [...d.matchAll(/(-?[\d.]+),(-?[\d.]+)/g)].map(
		(m) => [parseFloat(m[1]), parseFloat(m[2])] as [number, number]
	);
}

describe('GraphEngine', () => {
	beforeEach(() => {
		frStore.clear();
		// Drawing binds stored channels as-is; this only resets what a test changed.
		graphStore.smoothValue = 'none';
		graphStore.yScale = 50;
		graphStore.baselineMode = 'off';
		graphStore.baselineUUID = null;
		eqStore.isEnabled = false;
		eqStore.sourcePhoneUUID = null;

		svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
		svgEl.style.width = '800px';
		svgEl.style.height = '450px';
		document.body.appendChild(svgEl);

		graphEngine.init(svgEl);
		// Assertions read path attributes right after the call that writes them.
		graphEngine.transitionDuration = 0;
	});

	afterEach(() => {
		svgEl.remove();
	});

	// ── init ─────────────────────────────────────────────────────────────────

	describe('init', () => {
		it('marks itself initialized and sets the viewBox', () => {
			expect(graphEngine.isInitialized).toBe(true);
			expect(svgEl.getAttribute('viewBox')).toBe('0 0 800 450');
		});

		it('builds a log x-scale spanning the audible band', () => {
			const { xScale } = graphEngine.getScales();
			expect(xScale.domain()).toEqual([20, 20000]);
			expect(xScale(20)).toBeLessThan(xScale(200));
			// Log scale: an octave is the same pixel distance wherever it sits.
			expect(xScale(200) - xScale(100)).toBeCloseTo(xScale(2000) - xScale(1000), 6);
		});

		it('builds a y-scale centred on 0 dB and inverted for screen coordinates', () => {
			const { yScale } = graphEngine.getScales();
			const half = graphEngine.getYScale() / 2;
			expect(yScale.domain()).toEqual([-half, half]);
			expect(yScale(10)).toBeLessThan(yScale(-10));
		});

		it('creates the y-axis group and the curve container', () => {
			expect(svgEl.querySelectorAll('.fr-graph-y-axis')).toHaveLength(1);
			expect(svgEl.querySelectorAll('.fr-graph-curve-container')).toHaveLength(1);
		});

		it('is idempotent — a second init does not duplicate the containers', () => {
			graphEngine.init(svgEl);
			expect(svgEl.querySelectorAll('.fr-graph-curve-container')).toHaveLength(1);
			expect(svgEl.querySelectorAll('.fr-graph-y-axis')).toHaveLength(1);
		});
	});

	// ── Curve drawing ────────────────────────────────────────────────────────

	describe('drawFRCurve', () => {
		it('draws one path per displayed channel', () => {
			frStore.set('p', makePhone('p', { dispChannel: ['L', 'R'] }));
			graphEngine.drawFRCurve('p');

			const drawn = paths('.fr-graph-phone-curve');
			expect(drawn).toHaveLength(2);
			expect(drawn.map((p) => p.getAttribute('channel'))).toEqual(['L', 'R']);
		});

		it('tags each path with uuid, type and identifier for later lookup', () => {
			frStore.set('p', makePhone('p'));
			graphEngine.drawFRCurve('p');

			const path = paths('.fr-graph-phone-curve')[0];
			expect(path.getAttribute('uuid')).toBe('p');
			expect(path.getAttribute('type')).toBe('phone');
			expect(path.getAttribute('identifier')).toBe('Phone p');
		});

		it('uses the per-channel color and the entry dash', () => {
			frStore.set('p', makePhone('p', { dispChannel: ['L'], dash: '4 2' }));
			graphEngine.drawFRCurve('p');

			const path = paths('.fr-graph-phone-curve')[0];
			expect(path.getAttribute('stroke')).toBe('#ff0000');
			expect(path.getAttribute('stroke-dasharray')).toBe('4 2');
		});

		it('produces a non-empty `d` for real channel data', () => {
			frStore.set('p', makePhone('p'));
			graphEngine.drawFRCurve('p');
			expect(paths('.fr-graph-phone-curve')[0].getAttribute('d')).toMatch(/^M/);
		});

		it('redraws rather than accumulating when called twice', () => {
			frStore.set('p', makePhone('p'));
			graphEngine.drawFRCurve('p');
			graphEngine.drawFRCurve('p');
			expect(paths('.fr-graph-phone-curve')).toHaveLength(1);
		});

		it('does nothing for a UUID that is not in the store', () => {
			graphEngine.drawFRCurve('missing');
			expect(paths()).toHaveLength(0);
		});

		it('draws a target as a single AVG curve', () => {
			frStore.set('t', makeTarget('t'));
			graphEngine.drawFRCurve('t');

			const drawn = paths('.fr-graph-target-curve');
			expect(drawn).toHaveLength(1);
			expect(drawn[0].getAttribute('stroke')).toBe('#666666');
		});

		it('dims the curve while it is the active EQ source', () => {
			eqStore.isEnabled = true;
			eqStore.sourcePhoneUUID = 'p';
			frStore.set('p', makePhone('p'));
			graphEngine.drawFRCurve('p');

			expect(paths('.fr-graph-phone-curve')[0].getAttribute('opacity')).toBe('0.35');
		});

		// The EQ'd curve is the run plus the bands, so the "before" has to be the run.
		it('ghosts the EQ source run in place of the average', () => {
			const run = { label: 'Deep', L: channel(70), R: channel(70), AVG: channel(70) };
			eqStore.isEnabled = true;
			eqStore.sourcePhoneUUID = 'p';
			eqStore.sourceSample = { index: 0, variant: '' };
			frStore.set('p', makePhone('p', { samples: [run], showAvg: false, dispSamples: [] }));
			graphEngine.drawFRCurve('p');

			const drawn = paths('.fr-graph-phone-curve');
			expect(drawn).toHaveLength(1);
			expect(datumOf(drawn[0])).toBe(run.AVG.data);
			expect(drawn[0].getAttribute('opacity')).toBe('0.35');
		});

		it('draws an uploaded target as one AVG curve whatever dispChannel names', () => {
			frStore.set(
				't',
				makeTarget('t', {
					type: 'inserted-target',
					channels: { AVG: channel(75), L: channel(70) },
					dispChannel: ['L', 'R'],
					dash: ''
				})
			);
			graphEngine.drawFRCurve('t');

			const drawn = paths('.fr-graph-inserted-target-curve');
			expect(drawn).toHaveLength(1);
			expect(drawn[0].getAttribute('channel')).toBe('AVG');
			expect(drawn[0].getAttribute('stroke-dasharray')).toBe('1 0');
		});

		it('skips a displayed channel that has no data instead of throwing', () => {
			frStore.set(
				'e',
				makePhone('e', {
					type: 'eq',
					dispChannel: ['AVG', 'L'],
					channels: {
						AVG: channel(79)
					}
				})
			);
			graphEngine.drawFRCurve('e');

			expect(paths('.fr-graph-eq-curve')).toHaveLength(1);
		});

		it('draws the average again with EQ off', () => {
			const run = { label: 'Deep', AVG: channel(70) };
			const phone = makePhone('p', { samples: [run], dispSamples: [] });
			eqStore.sourcePhoneUUID = 'p';
			eqStore.sourceSample = { index: 0, variant: '' };
			frStore.set('p', phone);
			graphEngine.drawFRCurve('p');

			expect(datumOf(paths('.fr-graph-phone-curve')[0])).toBe(phone.channels.AVG!.data);
		});

		it('applies a stored y-offset as a transform', () => {
			frStore.set('p', makePhone('p', { yOffset: 5 }));
			graphEngine.drawFRCurve('p');

			expect(paths('.fr-graph-phone-curve')[0].getAttribute('transform')).toMatch(
				/^translate\(0, -?[\d.]+\)$/
			);
		});
	});

	// ── Stored data binding ──────────────────────────────────────────────────
	//
	// Every frStore channel is already smoothed at graphStore.smoothValue, so
	// paths bind the stored arrays as-is. These guard both directions: no
	// draw-time smoothing pass creeping back in, and no code assuming one exists.

	describe('stored data binding', () => {
		beforeEach(() => {
			// A real octave, so a second smoothing pass would change the datum.
			graphStore.smoothValue = '1/3';
		});

		it('binds each main channel array as its path datum', () => {
			frStore.set('p', makePhone('p', { dispChannel: ['L', 'R'] }));
			graphEngine.drawFRCurve('p');

			const [l, r] = paths('.fr-graph-phone-curve').map(datumOf);
			expect(l).toBe(frStore.get('p')!.channels.L!.data);
			expect(r).toBe(frStore.get('p')!.channels.R!.data);
		});

		it('binds a sample run array as its path datum', () => {
			frStore.set(
				'p',
				makePhone('p', {
					samples: [{ L: channel(81) }],
					dispSamples: ['sample0_L'],
					showAvg: false
				})
			);
			graphEngine.drawFRCurve('p');

			expect(datumOf(paths('.fr-graph-sample-curve')[0])).toBe(
				frStore.get('p')!.samples![0].L!.data
			);
		});

		it('binds an EQ curve channel array as its path datum', () => {
			frStore.set('eq', makePhone('eq', { type: 'eq' }));
			graphEngine.drawFRCurve('eq');

			expect(datumOf(paths('.fr-graph-eq-curve')[0])).toBe(frStore.get('eq')!.channels.AVG!.data);
		});

		it('draws at the new smoothing once reSmoothAll has rebuilt the store', async () => {
			const raw = FRParser.standardFrequencies.map(
				(f, i) => [f, 80 + Math.sin(i * 0.3) * 5] as FRDataPoint
			);
			frStore.set(
				'p',
				makePhone('p', {
					_rawData: { channels: { AVG: { data: raw, metadata: { minFreq: 20, maxFreq: 20000 } } } }
				})
			);

			for (const octave of ['1/3', '1/12']) {
				graphStore.smoothValue = octave;
				await dataProvider.reSmoothAll();
				graphEngine.drawFRCurve('p');

				const drawn = datumOf(paths('.fr-graph-phone-curve')[0]);
				expect(drawn).toBe(frStore.get('p')!.channels.AVG!.data);
				expect(drawn).toHaveLength(FRSmoother.smooth(raw, octave).length);
			}
		});
	});

	// ── Sample sets ──────────────────────────────────────────────────────────
	//
	// One draw path, three independent layers: envelope fill, per-run curves,
	// averaged main channels. Before unification these were three code paths
	// gated on which of two mutually-exclusive schemas the item came from.

	describe('sample set rendering', () => {
		function samplePhone(overrides: Partial<FRDataObject> = {}): FRDataObject {
			return makePhone('p', {
				samples: [
					{ label: 'Fit A', L: channel(81), R: channel(79), AVG: channel(80) },
					{ label: 'Fit B', L: channel(83), R: channel(81), AVG: channel(82) }
				],
				envelope: {
					L: envelope(83, 81),
					R: envelope(81, 79),
					AVG: envelope(82, 80)
				},
				showFill: true,
				showAvg: true,
				...overrides
			});
		}

		it('draws a thin trace per selected run key', () => {
			frStore.set('p', samplePhone({ showFill: false, dispSamples: ['sample0_L', 'sample1_R'] }));
			graphEngine.drawFRCurve('p');

			const runs = paths('[sample="true"]');
			expect(runs).toHaveLength(2);
			expect(runs.map((p) => p.getAttribute('channel'))).toEqual(['sample0_L', 'sample1_R']);
			expect(runs[0].getAttribute('opacity')).toBe('0.5');
		});

		it('draws the runs solid once the average is off', () => {
			frStore.set('p', samplePhone({ showAvg: false, dispSamples: ['sample0_L', 'sample1_L'] }));
			graphEngine.drawFRCurve('p');

			const runs = paths('[sample="true"]');
			expect(runs).toHaveLength(2);
			expect(runs.every((p) => !p.hasAttribute('opacity'))).toBe(true);
		});

		it('keeps the runs dimmed while the item is the EQ source, average off or not', () => {
			eqStore.isEnabled = true;
			eqStore.sourcePhoneUUID = 'p';
			frStore.set('p', samplePhone({ showAvg: false, dispSamples: ['sample0_L'] }));
			graphEngine.drawFRCurve('p');

			expect(paths('[sample="true"]')[0].getAttribute('opacity')).toBe('0.5');
		});

		it('skips a run key whose slot has no data on that channel', () => {
			frStore.set(
				'p',
				samplePhone({
					samples: [{ L: channel(81) }],
					dispSamples: ['sample0_L', 'sample0_R']
				})
			);
			graphEngine.drawFRCurve('p');

			expect(paths('[sample="true"]')).toHaveLength(1);
		});

		it('ignores a run key pointing past the end of the set, or unparseable', () => {
			frStore.set('p', samplePhone({ dispSamples: ['sample9_L', 'nonsense' as never] }));
			graphEngine.drawFRCurve('p');

			expect(paths('[sample="true"]')).toHaveLength(0);
		});

		it('draws the envelope as one closed filled path behind the curves', () => {
			frStore.set('p', samplePhone());
			graphEngine.drawFRCurve('p');

			const fill = paths('.fr-graph-sample-fill');
			expect(fill).toHaveLength(1);
			expect(fill[0].getAttribute('d')!.endsWith('Z')).toBe(true);
			// Inserted as first child so it sits under the stroked curves.
			expect(fill[0].previousElementSibling).toBeNull();
		});

		it('leaves the AVG color alone and carries the opacity as an attribute', () => {
			// Transparency used to be folded into the color string, which only knew
			// how to rewrite `oklch()` and `hsl()`. A hex — what CURVE_COLOR_PALETTE
			// hands out by default — fell through and the band drew fully opaque.
			frStore.set('p', samplePhone());
			graphEngine.drawFRCurve('p');

			const fill = paths('.fr-graph-sample-fill')[0];
			expect(fill.getAttribute('fill')).toBe('#00ff00');
			expect(fill.getAttribute('stroke')).toBe('#00ff00');
			const opacity = String(sampleFillOpacity());
			expect(fill.getAttribute('fill-opacity')).toBe(opacity);
			expect(fill.getAttribute('stroke-opacity')).toBe(opacity);
			expect(parseFloat(fill.getAttribute('fill-opacity')!)).toBeLessThan(1);
		});

		it('omits the fill when showFill is off', () => {
			frStore.set('p', samplePhone({ showFill: false }));
			graphEngine.drawFRCurve('p');
			expect(paths('.fr-graph-sample-fill')).toHaveLength(0);
		});

		it('draws both the averaged line and the fill for display ["avg","fill"]', () => {
			// The configuration that was inexpressible before: a mean curve with a
			// variance band around it.
			frStore.set('p', samplePhone({ showAvg: true, showFill: true }));
			graphEngine.drawFRCurve('p');

			expect(paths('.fr-graph-sample-fill')).toHaveLength(1);
			expect(
				paths('.fr-graph-phone-curve').filter(
					(p) => !p.classList.contains('fr-graph-sample-fill') && !p.hasAttribute('sample')
				)
			).toHaveLength(1);
		});

		it('draws no main curve when showAvg is off', () => {
			frStore.set('p', samplePhone({ showAvg: false }));
			graphEngine.drawFRCurve('p');

			expect(
				paths('.fr-graph-phone-curve').filter(
					(p) => !p.classList.contains('fr-graph-sample-fill') && !p.hasAttribute('sample')
				)
			).toHaveLength(0);
			// The fill is still there — that is the whole point of the mode.
			expect(paths('.fr-graph-sample-fill')).toHaveLength(1);
		});

		it('draws the main curve for an item with no sample set at all', () => {
			// `showAvg` absent must mean "drawn", or every ordinary phone vanishes.
			frStore.set('p', makePhone('p'));
			graphEngine.drawFRCurve('p');
			expect(paths('.fr-graph-phone-curve')).toHaveLength(1);
		});
	});

	// ── Envelope maths ───────────────────────────────────────────────────────

	describe('_combineEnvelopes', () => {
		it('returns an empty envelope when nothing is usable', () => {
			expect(graphEngine._combineEnvelopes([])).toEqual({ upper: [], lower: [] });
			expect(graphEngine._combineEnvelopes([{ upper: [], lower: [] }])).toEqual({
				upper: [],
				lower: []
			});
		});

		it('passes a single envelope through untouched', () => {
			const only = envelope(6, -6);
			expect(graphEngine._combineEnvelopes([only])).toBe(only);
		});

		it('takes the widest spread at each index', () => {
			const combined = graphEngine._combineEnvelopes([envelope(4, -2), envelope(2, -6)]);
			expect(combined.upper[0][1]).toBe(4);
			expect(combined.lower[0][1]).toBe(-6);
		});
	});

	describe('_buildEnvelopePath channel selection', () => {
		function withEnvelopes(
			dispChannel: Channel[],
			env: Partial<Record<Channel, SampleEnvelope>>
		): FRDataObject {
			return makePhone('p', {
				dispChannel,
				envelope: {
					L: { upper: [], lower: [] },
					R: { upper: [], lower: [] },
					AVG: { upper: [], lower: [] },
					...env
				}
			});
		}

		it('returns null without an envelope', () => {
			expect(graphEngine._buildEnvelopePath(makePhone('p'))).toBeNull();
		});

		it('returns null when the picked envelope is empty', () => {
			expect(graphEngine._buildEnvelopePath(withEnvelopes(['AVG'], {}))).toBeNull();
		});

		it('uses only L when L is the sole displayed channel', () => {
			const obj = withEnvelopes(['L'], { L: envelope(3, -3), R: envelope(9, -9) });
			const d = graphEngine._buildEnvelopePath(obj)!;
			// Upper edge is L's +3 dB, not R's +9 dB.
			expect(coords(d)[0][1]).toBeCloseTo(graphEngine.getScales().yScale(3), 2);
		});

		it('combines L and R for an AVG display rather than using envelope.AVG', () => {
			const combined = graphEngine._buildEnvelopePath(
				withEnvelopes(['AVG'], { L: envelope(3, -1), R: envelope(1, -3), AVG: envelope(2, -2) })
			)!;
			const avgOnly = graphEngine._buildEnvelopePath(
				withEnvelopes(['AVG'], { AVG: envelope(2, -2) })
			)!;
			// The true spread (+3/-3) is wider than envelope.AVG (+2/-2), so the
			// paths must differ — this is the case the comment in the source guards.
			expect(combined).not.toBe(avgOnly);
			expect(combined.length).toBeGreaterThan(0);
		});

		it('falls back to envelope.AVG when neither L nor R has data', () => {
			const d = graphEngine._buildEnvelopePath(withEnvelopes(['AVG'], { AVG: envelope(2, -2) }));
			expect(d).toMatch(/^M/);
			expect(d!.endsWith('Z')).toBe(true);
		});
	});

	// ── Baseline ─────────────────────────────────────────────────────────────

	describe('baseline', () => {
		beforeEach(() => {
			frStore.set('p', makePhone('p'));
			frStore.set('t', makeTarget('t'));
		});

		it('subtracts the baseline from every drawn curve', () => {
			graphEngine.drawFRCurve('p');
			const before = paths('.fr-graph-phone-curve')[0].getAttribute('d');

			baseline.cycle('t');
			graphEngine.repositionCurves();

			expect(paths('.fr-graph-phone-curve')[0].getAttribute('d')).not.toBe(before);
		});

		it('flattens a curve baselined against itself', () => {
			baseline.cycle('p');
			graphEngine.drawFRCurve('p');

			// dispChannel is AVG at 79 dB against a 79 dB baseline → 0 dB everywhere.
			const zeroY = graphEngine.getScales().yScale(0);
			const ys = coords(paths('.fr-graph-phone-curve')[0].getAttribute('d')!).map(([, y]) => y);
			expect(ys.length).toBeGreaterThan(0);
			for (const y of ys) expect(y).toBeCloseTo(zeroY, 2);
		});

		it('compensates the curves of a baseline set before the graph was initialised', () => {
			// The cold boot: `applyStateFromURL` runs before the graph mounts, so the
			// store holds the baseline when `init` is called.
			svgEl.remove();
			baseline.cycle('p');
			svgEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
			svgEl.style.width = '800px';
			svgEl.style.height = '450px';
			document.body.appendChild(svgEl);
			graphEngine.init(svgEl);
			graphEngine.transitionDuration = 0;

			graphEngine.drawFRCurve('p');

			const zeroY = graphEngine.getScales().yScale(0);
			const ys = coords(paths('.fr-graph-phone-curve')[0].getAttribute('d')!).map(([, y]) => y);
			expect(ys.length).toBeGreaterThan(0);
			for (const y of ys) expect(y).toBeCloseTo(zeroY, 2);
		});

		it('draws a curve uncompensated while its baseline item is absent, and compensated again when it returns', () => {
			baseline.cycle('t');
			const target = frStore.get('t')!;
			graphEngine.drawFRCurve('p');
			const compensated = paths('.fr-graph-phone-curve')[0].getAttribute('d');

			frStore.delete('t');
			graphEngine.drawFRCurve('p');
			expect(paths('.fr-graph-phone-curve')[0].getAttribute('d')).not.toBe(compensated);

			frStore.set('t', target);
			graphEngine.drawFRCurve('p');
			expect(paths('.fr-graph-phone-curve')[0].getAttribute('d')).toBe(compensated);
		});
	});

	// ── Path helpers + per-curve updates ─────────────────────────────────────

	describe('_getCompensatedPath', () => {
		it('maps data straight through the scales with no baseline', () => {
			const { xScale, yScale } = graphEngine.getScales();
			const d = graphEngine._getCompensatedPath([
				[100, 5],
				[1000, 5]
			])!;
			const [first] = coords(d);
			expect(first[0]).toBeCloseTo(xScale(100), 2);
			expect(first[1]).toBeCloseTo(yScale(5), 2);
		});

		it('returns null for an empty data array', () => {
			expect(graphEngine._getCompensatedPath([])).toBeNull();
		});

		it('interpolates the baseline between its surrounding points', () => {
			frStore.set(
				'x',
				makePhone('x', {
					channels: {
						AVG: {
							data: [
								[100, 0],
								[1000, 10]
							],
							metadata: { minFreq: 20, maxFreq: 20000 }
						}
					}
				})
			);
			baseline.cycle('x');

			const { yScale } = graphEngine.getScales();
			const d = graphEngine._getCompensatedPath([[1000, 10]])!;
			// Baseline is 10 dB at 1 kHz, so the compensated value is 0.
			expect(coords(d)[0][1]).toBeCloseTo(yScale(0), 2);
		});
	});

	describe('updateVisibility', () => {
		it('hides and re-shows every path for a UUID', () => {
			frStore.set('p', makePhone('p', { dispChannel: ['L', 'R'] }));
			graphEngine.drawFRCurve('p');

			graphEngine.updateVisibility('p', false);
			expect(
				paths('.fr-graph-phone-curve').every((p) => p.getAttribute('visibility') === 'hidden')
			).toBe(true);

			graphEngine.updateVisibility('p', true);
			expect(
				paths('.fr-graph-phone-curve').every((p) => p.getAttribute('visibility') === 'visible')
			).toBe(true);
		});
	});

	describe('applyYOffset', () => {
		beforeEach(() => {
			frStore.set('p', makePhone('p'));
			graphEngine.drawFRCurve('p');
		});

		it('translates the curve up for a positive offset', () => {
			graphEngine.applyYOffset('p', 5);
			const transform = paths('.fr-graph-phone-curve')[0].getAttribute('transform')!;
			expect(parseFloat(/translate\(0, ([-\d.]+)\)/.exec(transform)![1])).toBeLessThan(0);
		});

		it('translates the other way for a negative offset', () => {
			graphEngine.applyYOffset('p', -5);
			const transform = paths('.fr-graph-phone-curve')[0].getAttribute('transform')!;
			expect(parseFloat(/translate\(0, ([-\d.]+)\)/.exec(transform)![1])).toBeGreaterThan(0);
		});

		it('removes the transform entirely at zero', () => {
			graphEngine.applyYOffset('p', 5);
			graphEngine.applyYOffset('p', 0);
			expect(paths('.fr-graph-phone-curve')[0].hasAttribute('transform')).toBe(false);
		});
	});

	describe('eraseFRCurve', () => {
		it('removes only the requested entry', () => {
			frStore.set('a', makePhone('a'));
			frStore.set('b', makePhone('b'));
			graphEngine.drawFRCurve('a');
			graphEngine.drawFRCurve('b');

			graphEngine.eraseFRCurve('a');

			const left = paths('.fr-graph-phone-curve');
			expect(left).toHaveLength(1);
			expect(left[0].getAttribute('uuid')).toBe('b');
		});
	});

	describe('channelUpdateRunner', () => {
		it('redraws a phone with its new displayed channels', () => {
			frStore.set('p', makePhone('p', { dispChannel: ['AVG'] }));
			graphEngine.drawFRCurve('p');
			expect(paths('.fr-graph-phone-curve')).toHaveLength(1);

			frStore.set('p', makePhone('p', { dispChannel: ['L', 'R'] }));
			graphEngine.channelUpdateRunner('p', 'phone');

			expect(paths('.fr-graph-phone-curve').map((p) => p.getAttribute('channel'))).toEqual([
				'L',
				'R'
			]);
		});

		it('leaves the graph empty when the entry is gone', () => {
			frStore.set('p', makePhone('p'));
			graphEngine.drawFRCurve('p');
			frStore.delete('p');

			graphEngine.channelUpdateRunner('p', 'phone');
			expect(paths('.fr-graph-phone-curve')).toHaveLength(0);
		});
	});

	describe('updateYScale', () => {
		it('rescales the domain around the new span', () => {
			graphEngine.updateYScale('30');
			expect(graphEngine.getYScale()).toBe(30);
			expect(graphEngine.getScales().yScale.domain()).toEqual([-15, 15]);
			expect(graphStore.yScale).toBe(30);
		});
	});

	describe('reduced motion', () => {
		// d3 keeps a running tween on the node as `__transition`.
		const tweening = (el: Element) =>
			Boolean((el as Element & { __transition?: unknown }).__transition);

		beforeEach(() => {
			graphEngine.transitionDuration = 300;
			frStore.set('p', makePhone('p'));
			graphEngine.drawFRCurve('p');
		});

		afterEach(() => {
			motion.reduced = false;
		});

		it('tweens the curves to a new y scale when motion is allowed', () => {
			graphEngine.updateYScale('30');
			expect(tweening(paths('.fr-graph-phone-curve')[0])).toBe(true);
		});

		it('writes a y-scale change straight through under reduced motion', () => {
			motion.reduced = true;
			const before = paths('.fr-graph-phone-curve')[0].getAttribute('d');

			graphEngine.updateYScale('30');

			const curve = paths('.fr-graph-phone-curve')[0];
			expect(tweening(curve)).toBe(false);
			expect(curve.getAttribute('d')).not.toBe(before);
			const y = graphEngine.getScales().yScale;
			expect(coords(curve.getAttribute('d')!)[0][1]).toBeCloseTo(y(79), 2);
		});

		it('moves the curves to a new baseline at once under reduced motion', () => {
			motion.reduced = true;
			frStore.set('t', makeTarget('t'));
			graphEngine.drawFRCurve('t');
			baseline.cycle('t');

			graphEngine.updateBaseline(true);

			const curve = paths('.fr-graph-phone-curve')[0];
			expect(tweening(curve)).toBe(false);
			// 79 dB against a 75 dB baseline sits 4 dB above zero.
			const y = graphEngine.getScales().yScale;
			expect(coords(curve.getAttribute('d')!)[0][1]).toBeCloseTo(y(4), 2);
		});

		it('moves a sample-set fill to a new y scale at once under reduced motion', () => {
			motion.reduced = true;
			const band = envelope(81, 77);
			frStore.set(
				's',
				makePhone('s', { envelope: { L: band, R: band, AVG: band }, showFill: true })
			);
			graphEngine.drawFRCurve('s');
			const before = paths('.fr-graph-sample-fill')[0].getAttribute('d');

			graphEngine.updateYScale('30');

			const fill = paths('.fr-graph-sample-fill')[0];
			expect(tweening(fill)).toBe(false);
			expect(fill.getAttribute('d')).not.toBe(before);
		});

		it('tweens a baseline change when motion is allowed', () => {
			frStore.set('t', makeTarget('t'));
			graphEngine.drawFRCurve('t');
			baseline.cycle('t');
			graphEngine.updateBaseline(true);
			expect(tweening(paths('.fr-graph-phone-curve')[0])).toBe(true);
		});

		it('redraws the y axis without a tween under reduced motion', () => {
			motion.reduced = true;
			graphEngine.updateYScale('30');
			const lines = Array.from(svgEl.querySelectorAll('.y-grid-line'));
			expect(lines.length).toBeGreaterThan(0);
			expect(lines.some(tweening)).toBe(false);
		});
	});

	describe('orderOverlayLayers', () => {
		it('raises the curve container above the axes', () => {
			graphEngine.orderOverlayLayers();
			const children = Array.from(svgEl.children);
			expect(children.indexOf(svgEl.querySelector('.fr-graph-curve-container')!)).toBeGreaterThan(
				children.indexOf(svgEl.querySelector('.fr-graph-y-axis')!)
			);
		});
	});
});
