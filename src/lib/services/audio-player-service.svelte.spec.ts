import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { flushSync } from 'svelte';
import { audioPlayerService } from './audio-player-service.svelte.js';
import { clearTracks } from './audio-player-service.fixtures.js';
import { settingsStore } from '#lib/stores/settings-store.svelte.js';
import { devicePeqStore } from '#lib/stores/device-peq-store.svelte.js';
import type { DeviceConnection, PeqCapabilities } from '#lib/device-peq/types.js';
import { hardwareProfile } from '#lib/utils/__fixtures__/eq-profiles.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { audioRangeStore } from '#lib/stores/audio-range-store.svelte.js';
import { audioPlaybackStore } from '#lib/stores/audio-playback-store.svelte.js';
import { computeAbMatchDb, computeBypassMatchLinear } from '#lib/utils/loudness-match.js';
import { derivePreamp } from '#lib/utils/eq-preamp.js';
import type { EQFilter } from '#lib/utils/equalizer.js';
import { eqHistoryStore, type EqSnapshot } from '#lib/stores/eq-history-store.svelte.js';
import { rangeMakeupGain, RANGE_FILTER_Q } from '#lib/utils/listening-range.js';
import { emptyM4a, silentWav, TINY_PNG } from '#lib/utils/__fixtures__/audio-files.js';
import { toast } from './toast.js';

/**
 * The service is exercised against a recording fake AudioContext rather than the
 * browser's real one: the invariants worth protecting are about the *shape of
 * the node graph* (is the bandpass there, is the trim applied, what is the chain
 * order), and those are observable only if every `connect()` is recorded.
 */

// ── Fake Web Audio ───────────────────────────────────────────────────────────

class FakeParam {
	value: number;
	constructor(value = 0) {
		this.value = value;
	}
	cancelScheduledValues(): void {}
	setValueAtTime(v: number): void {
		this.value = v;
	}
	// The service ramps rather than assigning, so the ramp target is the value a
	// test needs to see.
	linearRampToValueAtTime(v: number): void {
		this.value = v;
	}
	exponentialRampToValueAtTime(v: number): void {
		this.value = v;
	}
	setTargetAtTime(v: number): void {
		this.value = v;
	}
}

class FakeNode {
	readonly outputs = new Set<FakeNode>();
	type = '';
	frequency = new FakeParam(0);
	Q = new FakeParam(0);
	gain = new FakeParam(1);
	buffer: unknown = null;
	loop = false;
	fftSize = 0;
	smoothingTimeConstant = 0;
	onended: (() => void) | null = null;
	started = false;
	stopped = false;

	constructor(readonly kind: string) {}

	connect(node: FakeNode): FakeNode {
		this.outputs.add(node);
		return node;
	}
	disconnect(): void {
		this.outputs.clear();
	}
	start(): void {
		this.started = true;
	}
	stop(): void {
		this.stopped = true;
	}
}

class FakeAudioContext {
	// Low rate keeps the 2-second noise buffer the service fills cheap to build.
	readonly sampleRate = 8000;
	currentTime = 0;
	readonly destination = new FakeNode('destination');
	readonly nodes: FakeNode[] = [];

	#make(kind: string): FakeNode {
		const node = new FakeNode(kind);
		this.nodes.push(node);
		return node;
	}
	createGain() {
		return this.#make('gain');
	}
	createBiquadFilter() {
		return this.#make('biquad');
	}
	createAnalyser() {
		return this.#make('analyser');
	}
	createOscillator() {
		return this.#make('oscillator');
	}
	createBufferSource() {
		return this.#make('buffersource');
	}
	/** A test file's first byte is its length in seconds; an empty file does not decode. */
	async decodeAudioData(data: ArrayBuffer) {
		const [seconds] = new Uint8Array(data);
		if (!seconds) throw new DOMException('Unable to decode audio data', 'EncodingError');
		return { duration: seconds };
	}
	createBuffer(channels: number, length: number, sampleRate: number) {
		return {
			duration: length / sampleRate,
			getChannelData: () => new Float32Array(length)
		};
	}
}

/** Records what the service tells the OS, and hands the specs the OS-side buttons. */
class FakeMediaSession {
	metadata: MediaMetadata | null = null;
	playbackState: MediaSessionPlaybackState = 'none';
	position: MediaPositionState | undefined = undefined;
	readonly handlers = new Map<string, MediaSessionActionHandler>();
	setActionHandler(action: string, handler: MediaSessionActionHandler | null): void {
		if (handler) this.handlers.set(action, handler);
		else this.handlers.delete(action);
	}
	setPositionState(state?: MediaPositionState): void {
		this.position = state;
	}
	press(action: string, details: Partial<MediaSessionActionDetails> = {}): void {
		this.handlers.get(action)!({ action, ...details } as MediaSessionActionDetails);
	}
}

let ctx: FakeAudioContext;
let mediaSession: FakeMediaSession;
let originalAudioContext: unknown;
// The service caches these three for the page lifetime, so they are captured
// once against a clean recording rather than searched for each test — creation
// order (master gain, analyser, bypass-match) makes positional lookup fragile.
let matchNode: FakeNode;
let masterGainNode: FakeNode;

// ── Graph inspection ─────────────────────────────────────────────────────────

function bypassMatchNode(): FakeNode {
	return matchNode;
}

/** Follow single-output edges from `start`, returning the node kinds in order. */
function chainFrom(start: FakeNode): FakeNode[] {
	const chain: FakeNode[] = [];
	let node: FakeNode | undefined = start;
	const seen = new Set<FakeNode>();
	while (node && !seen.has(node)) {
		seen.add(node);
		chain.push(node);
		node = [...node.outputs].at(0);
	}
	return chain;
}

function downstreamOfMatch(): FakeNode[] {
	return chainFrom(bypassMatchNode()).slice(1);
}

function kinds(nodes: FakeNode[]): string[] {
	return nodes.map((n) => n.kind);
}

function biquadsOfType(type: string): FakeNode[] {
	return downstreamOfMatch().filter((n) => n.kind === 'biquad' && n.type === type);
}

// ── Fixtures ─────────────────────────────────────────────────────────────────

const FILTERS = [
	{ enabled: true, type: 'PK', freq: 1000, q: 1.4, gain: 6 },
	{ enabled: true, type: 'LSQ', freq: 100, q: 0.7, gain: -4 },
	{ enabled: true, type: 'HSQ', freq: 8000, q: 0.7, gain: 3 }
];

function setFilters(filters: typeof FILTERS, preamp = 0) {
	eqStore.filters = structuredClone(filters) as typeof eqStore.filters;
	eqStore.preamp = preamp;
}

/** A hardware device with a bypass preset, which `devicePeqStore` reads as "EQ off". */
const DEVICE_CAPS: PeqCapabilities = {
	canRead: true,
	canWrite: true,
	readsPreamp: false,
	readsSlot: false,
	writesPreamp: true,
	writesSlot: false,
	readsCurrentSlot: true,
	readsEnabled: false,
	canEnable: true,
	slots: [
		{ id: 0, name: 'Jazz' },
		{ id: 160, name: 'USER1' },
		{ id: 240, name: 'BYPASS', bypass: true }
	],
	disconnectOnSave: false,
	experimental: false
};

/** Effects live in a `$effect.root`, so a write needs an explicit flush. */
function settle() {
	flushSync();
}

/** A file the fake context decodes to `seconds` long. */
function audioFile(name: string, seconds = 30): File {
	return new File([Uint8Array.of(seconds)], name);
}

const TAGS = { title: 'Take Five', artist: 'The Dave Brubeck Quartet', cover: TINY_PNG };
// The first read fetches the tag reader and its WAV parser, which can outlast a second in a full run.
const TAG_READ = { timeout: 5000 };

const titles = () => audioPlayerService.tracks.map((t) => t.title);
const current = () => audioPlayerService.currentTrack?.title;

/** The current track is decoded. */
async function loaded() {
	await vi.waitFor(() => expect(audioPlayerService.fileLoaded).toBe(true));
}

/** The buffer source started last: the one a file plays through. */
function fileSource(): FakeNode {
	return ctx.nodes.filter((n) => n.kind === 'buffersource').at(-1)!;
}

describe('AudioPlayerService', () => {
	beforeAll(() => {
		// The volume warning has its own specs; here play() starts at once.
		settingsStore.setVolumeWarning(false);
		// Before the priming play below: the bridge installs its action handlers once.
		mediaSession = new FakeMediaSession();
		Object.defineProperty(navigator, 'mediaSession', { value: mediaSession, configurable: true });
		originalAudioContext = (globalThis as Record<string, unknown>).AudioContext;
		ctx = new FakeAudioContext();
		(globalThis as Record<string, unknown>).AudioContext = function () {
			return ctx;
		};

		// One priming run to capture the long-lived nodes. White noise routes
		// straight into the bypass-match stage, so the source's only output is it.
		eqStore.isEnabled = true;
		setFilters(FILTERS);
		audioPlayerService.setAudioSource('white');
		audioPlayerService.play();
		flushSync();

		const source = ctx.nodes.find((n) => n.kind === 'buffersource')!;
		matchNode = [...source.outputs][0];
		masterGainNode = ctx.nodes.find((n) => [...n.outputs].includes(ctx.destination))!;
		audioPlayerService.stop();
	});

	afterAll(() => {
		(globalThis as Record<string, unknown>).AudioContext = originalAudioContext;
		settingsStore.setVolumeWarning(true);
		audioPlayerService.stop();
		// The own property shadows the real one on Navigator.prototype.
		delete (navigator as unknown as Record<string, unknown>).mediaSession;
	});

	beforeEach(() => {
		// The service caches its AudioContext for the page lifetime, so every test
		// shares one — reset the recording, not the singleton.
		audioPlayerService.stop();
		clearTracks();
		ctx.nodes.length = 0;

		eqStore.isEnabled = true;
		setFilters(FILTERS);
		audioPlayerService.setFiltersEnabled(true);
		audioRangeStore.isFrequencySelectionMode = false;
		audioRangeStore.reset();
		audioPlayerService.setAudioSource('white');
		settle();
	});

	// ── EQ bypass predicate ──────────────────────────────────────────────────

	describe('EQ bypass reaches the audio graph', () => {
		it('builds the filter chain when EQ is on', () => {
			audioPlayerService.play();
			settle();

			const chain = downstreamOfMatch();
			// preamp gain, then one biquad per filter.
			expect(chain.filter((n) => n.kind === 'biquad')).toHaveLength(FILTERS.length);
			expect(bypassMatchNode().gain.value).toBe(1);
		});

		it('maps each filter type to the right biquad type, frequency, Q and gain', () => {
			audioPlayerService.play();
			settle();

			const biquads = downstreamOfMatch().filter((n) => n.kind === 'biquad');
			expect(kinds(biquads)).toHaveLength(3);
			expect(biquads.map((n) => n.type)).toEqual(['peaking', 'lowshelf', 'highshelf']);
			expect(biquads.map((n) => n.frequency.value)).toEqual([1000, 100, 8000]);
			expect(biquads.map((n) => n.Q.value)).toEqual([1.4, 0.7, 0.7]);
			expect(biquads.map((n) => n.gain.value)).toEqual([6, -4, 3]);
		});

		it('applies the bypass-match trim when the master toggle turns EQ off', () => {
			// This is the `\` momentary-bypass key and the master "Equalizer" switch,
			// both of which write eqStore.isEnabled.
			audioPlayerService.play();
			settle();
			eqStore.isEnabled = false;
			settle();

			const expected = computeBypassMatchLinear(eqStore.filters, eqStore.preamp);
			expect(bypassMatchNode().gain.value).toBeCloseTo(expected, 6);
			expect(expected).not.toBe(1);
			expect(downstreamOfMatch().some((n) => n.kind === 'biquad')).toBe(false);
		});

		it("applies the same trim when the player's own EQ Effect switch turns EQ off", () => {
			audioPlayerService.play();
			settle();
			audioPlayerService.setFiltersEnabled(false);
			settle();

			const expected = computeBypassMatchLinear(eqStore.filters, eqStore.preamp);
			expect(bypassMatchNode().gain.value).toBeCloseTo(expected, 6);
			expect(downstreamOfMatch().some((n) => n.kind === 'biquad')).toBe(false);
		});

		it('restores unity gain and the filter chain when EQ comes back on', () => {
			audioPlayerService.play();
			settle();
			eqStore.isEnabled = false;
			settle();
			eqStore.isEnabled = true;
			settle();

			expect(bypassMatchNode().gain.value).toBe(1);
			expect(downstreamOfMatch().filter((n) => n.kind === 'biquad')).toHaveLength(3);
		});

		it('leaves the trim at unity when there is nothing to bypass', () => {
			setFilters([], 0);
			settle();
			audioPlayerService.play();
			settle();
			eqStore.isEnabled = false;
			settle();

			expect(bypassMatchNode().gain.value).toBe(1);
		});

		it('treats a preamp with no filters as something to apply', () => {
			// The preamp must survive on its own, and the bypass path has to match
			// its level.
			setFilters([], -6);
			settle();
			audioPlayerService.play();
			settle();

			const preampNode = downstreamOfMatch()[0];
			expect(preampNode.kind).toBe('gain');
			expect(preampNode.gain.value).toBeCloseTo(Math.pow(10, -6 / 20), 6);

			eqStore.isEnabled = false;
			settle();
			expect(bypassMatchNode().gain.value).not.toBe(1);
		});

		it('ignores disabled and half-filled filter bands', () => {
			// `null` is the "not filled in yet" state for a new band; gain 0 is a real
			// filter and must not be dropped, or the preamp goes with it.
			eqStore.filters = [
				{ enabled: false, type: 'PK', freq: 500, q: 1, gain: 5 },
				{ enabled: true, type: 'PK', freq: null, q: 1, gain: 5 },
				{ enabled: true, type: 'PK', freq: 2000, q: 1, gain: 0 }
			] as unknown as typeof eqStore.filters;
			settle();
			audioPlayerService.play();
			settle();

			const biquads = downstreamOfMatch().filter((n) => n.kind === 'biquad');
			expect(biquads).toHaveLength(1);
			expect(biquads[0].frequency.value).toBe(2000);
		});

		it('plays a site filter as one more band', () => {
			setFilters([
				...FILTERS,
				{ enabled: true, type: 'LSQ', freq: 105, q: 0.707, gain: 4, siteFilter: 'bass' }
			] as typeof FILTERS);
			settle();
			audioPlayerService.play();
			settle();

			const biquads = downstreamOfMatch().filter((n) => n.kind === 'biquad');
			expect(biquads).toHaveLength(4);
			expect(biquads[3].type).toBe('lowshelf');
			expect(biquads[3].frequency.value).toBe(105);
			expect(biquads[3].Q.value).toBe(0.707);
			expect(biquads[3].gain.value).toBe(4);
		});
	});

	// ── A device applying the EQ ─────────────────────────────────────────────

	describe('a device that applies the EQ', () => {
		const DEVICE = 'FiiO KA17';

		function connectDevice(
			opts: { connectionType?: DeviceConnection['connectionType']; slot?: number | null } = {}
		) {
			devicePeqStore.setConnected(
				{
					device: {
						capabilities: DEVICE_CAPS,
						pull: vi.fn(),
						push: vi.fn(),
						currentSlot: vi.fn(),
						eqEnabled: vi.fn(),
						setEnabled: vi.fn(),
						close: vi.fn()
					},
					connectionType: opts.connectionType ?? 'hid',
					name: DEVICE,
					profile: hardwareProfile('fiio-ka17', { bandCount: 10 }),
					profileSource: 'device',
					profileId: 'fiio-ka17',
					identity: {}
				},
				opts.slot === undefined ? 160 : opts.slot
			);
			settle();
		}

		function disconnectDevice() {
			devicePeqStore.setDisconnected();
			settle();
		}

		const biquadCount = () => downstreamOfMatch().filter((n) => n.kind === 'biquad').length;

		beforeEach(() => {
			devicePeqStore.audioPathChoice = null;
			devicePeqStore.setDisconnected();
			settle();
		});

		afterEach(() => {
			devicePeqStore.audioPathChoice = null;
			devicePeqStore.setDisconnected();
			settle();
		});

		it('measures a loudness-matched A/B at the derived preamps, whatever fixed headroom says', () => {
			// The device plays each side at its own derived preamp, so the mild boost is the
			// louder side. Measured at the fixed preamp, the trim would land on the other one.
			const A = [{ enabled: true, type: 'LSQ', freq: 105, q: 0.7, gain: 8 }];
			const B = [{ enabled: true, type: 'LSQ', freq: 105, q: 0.7, gain: 2 }];
			const snap = (id: string, filters: typeof FILTERS) =>
				({ id, timestamp: 0, filters, preamp: 0, summary: id }) as EqSnapshot;
			settingsStore.listeningHeadroom = true;
			eqHistoryStore.matchLoudness = true;
			eqHistoryStore.snapshots = [snap('h-a', A), snap('h-b', B)];
			eqHistoryStore.aSnapshotId = 'h-a';
			eqHistoryStore.bSnapshotId = 'h-b';
			const preamp = derivePreamp(B as EQFilter[]);
			setFilters(B, preamp);
			connectDevice();
			audioPlayerService.play();
			settle();

			const db = computeAbMatchDb(
				{ filters: B as EQFilter[], preamp },
				A as EQFilter[],
				B as EQFilter[]
			);
			expect(db).toBeLessThan(0);
			expect(bypassMatchNode().gain.value).toBeCloseTo(Math.pow(10, db / 20), 6);

			settingsStore.listeningHeadroom = false;
			eqHistoryStore.clear();
		});

		it('builds no EQ nodes and no preamp, even with a non-flat EQ', () => {
			setFilters(FILTERS, -6);
			connectDevice();
			audioPlayerService.play();
			settle();

			expect(devicePeqStore.playsEq).toBe(true);
			expect(biquadCount()).toBe(0);
			// The preamp is a gain node on the ordinary path; none may carry it here.
			const preamp = Math.pow(10, -6 / 20);
			expect(
				downstreamOfMatch().some((n) => n.kind === 'gain' && Math.abs(n.gain.value - preamp) < 1e-6)
			).toBe(false);
		});

		it('leaves the match stage at unity, not at the bypass-match trim', () => {
			audioPlayerService.play();
			settle();
			// What an ordinary bypass would do to this EQ, so the assertion below has teeth.
			eqStore.isEnabled = false;
			settle();
			const bypassTrim = computeBypassMatchLinear(eqStore.filters, eqStore.preamp);
			expect(bypassTrim).not.toBe(1);
			expect(bypassMatchNode().gain.value).toBeCloseTo(bypassTrim, 6);
			eqStore.isEnabled = true;
			settle();

			connectDevice();
			expect(bypassMatchNode().gain.value).toBe(1);
		});

		it('wires the same downstream chain as an ordinary bypass', () => {
			audioPlayerService.play();
			settle();
			eqStore.isEnabled = false;
			settle();
			const bypassKinds = kinds(downstreamOfMatch());
			eqStore.isEnabled = true;
			settle();

			connectDevice();
			expect(kinds(downstreamOfMatch())).toEqual(bypassKinds);
		});

		it('keeps unity even with the equalizer switched off, where a bypass would trim', () => {
			connectDevice();
			audioPlayerService.play();
			settle();
			eqStore.isEnabled = false;
			settle();

			expect(bypassMatchNode().gain.value).toBe(1);
			expect(biquadCount()).toBe(0);
		});

		it('builds no EQ nodes when playback starts after the device connected', () => {
			connectDevice();
			audioPlayerService.play();
			settle();

			expect(biquadCount()).toBe(0);
			expect(bypassMatchNode().gain.value).toBe(1);
		});

		it('takes the EQ off the chain mid-playback when a device connects', () => {
			audioPlayerService.play();
			settle();
			expect(biquadCount()).toBe(FILTERS.length);

			connectDevice();

			expect(biquadCount()).toBe(0);
			expect(bypassMatchNode().gain.value).toBe(1);
		});

		it('puts the EQ back mid-playback when the device disconnects', () => {
			connectDevice();
			audioPlayerService.play();
			settle();
			expect(biquadCount()).toBe(0);

			disconnectDevice();

			expect(biquadCount()).toBe(FILTERS.length);
			expect(bypassMatchNode().gain.value).toBe(1);
		});

		it('follows the device’s own EQ switch', () => {
			connectDevice();
			audioPlayerService.play();
			settle();
			expect(biquadCount()).toBe(0);

			devicePeqStore.played('off');
			settle();
			expect(biquadCount()).toBe(FILTERS.length);

			devicePeqStore.played(160);
			settle();
			expect(biquadCount()).toBe(0);
			expect(bypassMatchNode().gain.value).toBe(1);
		});

		it('follows the user saying the sound does not go through the device', () => {
			connectDevice();
			audioPlayerService.play();
			settle();
			expect(biquadCount()).toBe(0);

			devicePeqStore.setAudioThroughDevice(false);
			settle();
			expect(biquadCount()).toBe(FILTERS.length);

			devicePeqStore.setAudioThroughDevice(true);
			settle();
			expect(biquadCount()).toBe(0);
		});

		it('keeps the EQ here for a device held over the link until the user says otherwise', () => {
			connectDevice({ connectionType: 'link' });
			audioPlayerService.play();
			settle();
			expect(biquadCount()).toBe(FILTERS.length);

			devicePeqStore.setAudioThroughDevice(true);
			settle();
			expect(biquadCount()).toBe(0);
			expect(bypassMatchNode().gain.value).toBe(1);
		});
	});

	// ── Loudness-matched A/B ─────────────────────────────────────────────────

	describe('loudness-matched A/B', () => {
		// A big bass boost and a mild one. Each plays with its derived preamp, so the
		// big boost is cut harder and B is the louder side.
		const A = [{ enabled: true, type: 'LSQ', freq: 105, q: 0.7, gain: 8 }];
		const B = [{ enabled: true, type: 'LSQ', freq: 105, q: 0.7, gain: 2 }];
		const snap = (id: string, filters: typeof FILTERS) =>
			({
				id,
				timestamp: 0,
				filters: structuredClone(filters),
				preamp: derivePreamp(filters as EQFilter[]),
				summary: id
			}) as EqSnapshot;

		/** Pick A and B, then play `live` with its derived preamp. */
		function compare(live: typeof FILTERS, a = A, b = B) {
			eqHistoryStore.snapshots = [snap('h-a', a), snap('h-b', b)];
			eqHistoryStore.aSnapshotId = 'h-a';
			eqHistoryStore.bSnapshotId = 'h-b';
			setFilters(live, derivePreamp(live as EQFilter[]));
			settle();
			audioPlayerService.play();
			settle();
		}

		const expectedTrim = (live: typeof FILTERS, a = A, b = B) =>
			Math.pow(
				10,
				computeAbMatchDb(
					{ filters: live as EQFilter[], preamp: derivePreamp(live as EQFilter[]) },
					a as EQFilter[],
					b as EQFilter[]
				) / 20
			);

		beforeEach(() => {
			eqHistoryStore.matchLoudness = true;
		});

		afterEach(() => {
			eqHistoryStore.clear();
			eqHistoryStore.matchLoudness = true;
		});

		it('turns the louder side down to the quieter one on the EQ path', () => {
			compare(B);
			const trim = expectedTrim(B);
			expect(trim).toBeLessThan(1);
			expect(bypassMatchNode().gain.value).toBeCloseTo(trim, 6);
			expect(downstreamOfMatch().some((n) => n.kind === 'biquad')).toBe(true);
		});

		it('leaves the quieter side at unity', () => {
			compare(A);
			expect(bypassMatchNode().gain.value).toBe(1);
		});

		it('ends the comparison on an edit, and with the toggle off', () => {
			compare(B);
			setFilters([{ ...B[0], gain: 2.5 }], -2.5);
			settle();
			expect(bypassMatchNode().gain.value).toBe(1);

			setFilters(B, derivePreamp(B as EQFilter[]));
			settle();
			expect(bypassMatchNode().gain.value).toBeLessThan(1);
			eqHistoryStore.matchLoudness = false;
			settle();
			expect(bypassMatchNode().gain.value).toBe(1);
		});

		it('needs both sides set', () => {
			compare(B);
			eqHistoryStore.aSnapshotId = null;
			settle();
			expect(bypassMatchNode().gain.value).toBe(1);
		});

		it('matches a flat side too, which plays through the bypass path', () => {
			compare([], [], B);
			expect(downstreamOfMatch().some((n) => n.kind === 'biquad')).toBe(false);
			const trim = expectedTrim([], [], B);
			expect(trim).toBeLessThan(1);
			expect(bypassMatchNode().gain.value).toBeCloseTo(trim, 6);
		});

		it('keeps the bypass trim on top when EQ is switched off mid-comparison', () => {
			compare(B);
			eqStore.isEnabled = false;
			settle();
			const bypass = computeBypassMatchLinear(eqStore.filters, eqStore.preamp);
			expect(bypassMatchNode().gain.value).toBeCloseTo(bypass * expectedTrim(B), 6);
		});
	});

	// ── Fixed listening headroom ─────────────────────────────────────────────

	describe('fixed listening headroom', () => {
		const FIXED = Math.pow(10, -12 / 20);
		/** The preamp stage: the first node after the match stage on the EQ path. */
		const preampGain = () => downstreamOfMatch()[0].gain.value;

		beforeEach(() => {
			settingsStore.listeningHeadroom = true;
		});

		afterEach(() => {
			settingsStore.listeningHeadroom = false;
			eqHistoryStore.clear();
		});

		it('plays every EQ that fits at the same preamp, whatever the derived one is', () => {
			setFilters(FILTERS, -6.1);
			settle();
			audioPlayerService.play();
			settle();
			expect(preampGain()).toBeCloseTo(FIXED, 6);

			setFilters(FILTERS, -2);
			settle();
			expect(preampGain()).toBeCloseTo(FIXED, 6);
		});

		it('leaves the derived preamp, which is shown, exported and pushed, as it was', () => {
			setFilters(FILTERS, -6.1);
			settle();
			audioPlayerService.play();
			settle();
			expect(eqStore.preamp).toBe(-6.1);
		});

		it('follows an EQ that needs more than the headroom', () => {
			setFilters(FILTERS, -15);
			settle();
			audioPlayerService.play();
			settle();
			expect(preampGain()).toBeCloseTo(Math.pow(10, -15 / 20), 6);
		});

		it('plays a flat EQ at the fixed level too, so the first band does not drop it', () => {
			setFilters([], 0);
			settle();
			audioPlayerService.play();
			settle();
			expect(preampGain()).toBeCloseTo(FIXED, 6);

			eqStore.isEnabled = false;
			settle();
			expect(bypassMatchNode().gain.value).toBeCloseTo(FIXED, 6);
		});

		it('matches the bypass to the preamp that plays, not the derived one', () => {
			setFilters(FILTERS, -6.1);
			settle();
			audioPlayerService.play();
			settle();
			eqStore.isEnabled = false;
			settle();

			const expected = computeBypassMatchLinear(eqStore.filters, -12);
			expect(bypassMatchNode().gain.value).toBeCloseTo(expected, 6);
			expect(expected).not.toBeCloseTo(computeBypassMatchLinear(eqStore.filters, -6.1), 3);
		});

		it('switches mid-playback', () => {
			setFilters(FILTERS, -6);
			settle();
			audioPlayerService.play();
			settle();
			settingsStore.listeningHeadroom = false;
			settle();
			expect(preampGain()).toBeCloseTo(Math.pow(10, -6 / 20), 6);
		});

		it('measures a loudness-matched A/B at the fixed preamp', () => {
			// At one shared preamp the bigger boost is the louder side and gets the trim.
			const A = [{ enabled: true, type: 'LSQ', freq: 105, q: 0.7, gain: 8 }];
			const B = [{ enabled: true, type: 'LSQ', freq: 105, q: 0.7, gain: 2 }];
			const snap = (id: string, filters: typeof FILTERS) =>
				({
					id,
					timestamp: 0,
					filters: structuredClone(filters),
					preamp: 0,
					summary: id
				}) as EqSnapshot;
			eqHistoryStore.matchLoudness = true;
			eqHistoryStore.snapshots = [snap('h-a', A), snap('h-b', B)];
			eqHistoryStore.aSnapshotId = 'h-a';
			eqHistoryStore.bSnapshotId = 'h-b';
			setFilters(A, derivePreamp(A as EQFilter[]));
			settle();
			audioPlayerService.play();
			settle();

			const db = computeAbMatchDb(
				{ filters: A as EQFilter[], preamp: -12 },
				A as EQFilter[],
				B as EQFilter[],
				true
			);
			expect(db).toBeLessThan(0);
			expect(bypassMatchNode().gain.value).toBeCloseTo(Math.pow(10, db / 20), 6);
		});
	});

	// ── Listening-range gating ───────────────────────────────────────────────

	describe('listening-range gating applies to broadband sources only', () => {
		beforeEach(() => {
			audioRangeStore.isFrequencySelectionMode = true;
			audioRangeStore.setRange(200, 4000);
			settle();
		});

		it.each(['white', 'pink', 'file'] as const)('inserts the bandpass for %s', (source) => {
			audioPlayerService.setAudioSource(source);
			settle();
			audioPlayerService.play();
			settle();

			expect(biquadsOfType('highpass')).toHaveLength(1);
			expect(biquadsOfType('lowpass')).toHaveLength(1);
		});

		it.each(['tone', 'sweep'] as const)('does not insert the bandpass for %s', (source) => {
			// A tone has energy at one frequency; a bandpass could only attenuate it.
			audioPlayerService.setAudioSource(source);
			settle();
			audioPlayerService.play();
			settle();

			expect(biquadsOfType('highpass')).toHaveLength(0);
			expect(biquadsOfType('lowpass')).toHaveLength(0);
		});

		it('tunes the pair to the band with Butterworth Q and adds makeup gain', () => {
			audioPlayerService.play();
			settle();

			expect(biquadsOfType('highpass')[0].frequency.value).toBe(200);
			expect(biquadsOfType('lowpass')[0].frequency.value).toBe(4000);
			// Web Audio reads a highpass or lowpass Q in dB.
			for (const type of ['highpass', 'lowpass']) {
				expect(biquadsOfType(type)[0].Q.value).toBeCloseTo(20 * Math.log10(RANGE_FILTER_Q), 5);
			}

			const makeup = downstreamOfMatch().find(
				(n) => n.kind === 'gain' && n.gain.value === rangeMakeupGain(200, 4000)
			);
			expect(makeup).toBeDefined();
		});

		it('retunes the existing bandpass in place on a range drag', () => {
			audioPlayerService.play();
			settle();
			const hp = biquadsOfType('highpass')[0];
			const lp = biquadsOfType('lowpass')[0];

			audioRangeStore.setRange(500, 2000);
			settle();

			// Same node objects — a pointer-rate drag must not rebuild the chain.
			expect(biquadsOfType('highpass')[0]).toBe(hp);
			expect(hp.frequency.value).toBe(500);
			expect(lp.frequency.value).toBe(2000);
		});

		it('keeps the bandpass downstream even when EQ is bypassed', () => {
			audioPlayerService.play();
			settle();
			eqStore.isEnabled = false;
			settle();

			expect(biquadsOfType('highpass')).toHaveLength(1);
			expect(downstreamOfMatch().some((n) => n.kind === 'biquad' && n.type === 'peaking')).toBe(
				false
			);
		});

		it('removes the bandpass when frequency-selection mode is turned off', () => {
			audioPlayerService.play();
			settle();
			expect(biquadsOfType('highpass')).toHaveLength(1);

			audioRangeStore.isFrequencySelectionMode = false;
			settle();
			expect(biquadsOfType('highpass')).toHaveLength(0);
		});
	});

	// ── Clamping for single-frequency sources ────────────────────────────────

	describe('tone and sweep are clamped to the band instead of filtered', () => {
		it('clamps a tone set outside the band', () => {
			audioPlayerService.setAudioSource('tone');
			audioRangeStore.isFrequencySelectionMode = true;
			audioRangeStore.setRange(200, 1000);
			settle();

			audioPlayerService.setToneFreq(5000);
			expect(audioPlayerService.toneFreq).toBe(1000);

			audioPlayerService.setToneFreq(50);
			expect(audioPlayerService.toneFreq).toBe(200);
		});

		it('pulls a tone back inside when the band itself moves', () => {
			audioPlayerService.setAudioSource('tone');
			audioRangeStore.isFrequencySelectionMode = true;
			audioRangeStore.setRange(100, 10000);
			settle();
			audioPlayerService.setToneFreq(8000);
			expect(audioPlayerService.toneFreq).toBe(8000);

			audioRangeStore.setRange(100, 2000);
			settle();
			expect(audioPlayerService.toneFreq).toBe(2000);
		});

		it('makes the sweep span the band', () => {
			audioPlayerService.setAudioSource('sweep');
			audioRangeStore.isFrequencySelectionMode = true;
			audioRangeStore.setRange(300, 3000);
			settle();

			expect(audioPlayerService.sweepFromHz).toBe(300);
			expect(audioPlayerService.sweepToHz).toBe(3000);
		});

		it('re-spans the sweep when a later band clears the previous one', () => {
			// Regression: clamping each endpoint independently collapsed the sweep to
			// a fixed tone as soon as the new band sat entirely above (or below) the
			// old one — both endpoints landed on the same edge.
			audioPlayerService.setAudioSource('sweep');
			audioRangeStore.isFrequencySelectionMode = true;
			audioRangeStore.setRange(200, 500);
			settle();
			expect(audioPlayerService.sweepFromHz).toBe(200);
			expect(audioPlayerService.sweepToHz).toBe(500);

			// Entirely above the current sweep.
			audioRangeStore.setRange(2000, 5000);
			settle();
			expect(audioPlayerService.sweepFromHz).toBe(2000);
			expect(audioPlayerService.sweepToHz).toBe(5000);

			// Entirely below it again.
			audioRangeStore.setRange(30, 80);
			settle();
			expect(audioPlayerService.sweepFromHz).toBe(30);
			expect(audioPlayerService.sweepToHz).toBe(80);
		});

		it('starts the first sweep cycle on a band drawn before playback began', () => {
			// The clamp effects flush asynchronously, but play() reads the endpoints
			// synchronously — without an explicit sync the first cycle ran on the old
			// range and only the second one picked the band up.
			audioPlayerService.setAudioSource('sweep');
			audioRangeStore.isFrequencySelectionMode = true;
			audioRangeStore.setRange(400, 900);

			audioPlayerService.play();
			expect(audioPlayerService.sweepFromHz).toBe(400);
			expect(audioPlayerService.sweepToHz).toBe(900);
			settle();
		});

		it('keeps clamped values when the band is released — clamps are sticky', () => {
			audioPlayerService.setAudioSource('tone');
			audioRangeStore.isFrequencySelectionMode = true;
			audioRangeStore.setRange(200, 1000);
			settle();
			audioPlayerService.setToneFreq(5000);
			expect(audioPlayerService.toneFreq).toBe(1000);

			audioRangeStore.isFrequencySelectionMode = false;
			settle();

			// Leaving range mode does not restore the pre-clamp 5000 Hz.
			expect(audioPlayerService.toneFreq).toBe(1000);
		});

		it('does not clamp when frequency-selection mode is off', () => {
			audioPlayerService.setAudioSource('tone');
			audioRangeStore.setRange(200, 1000);
			settle();

			audioPlayerService.setToneFreq(12000);
			expect(audioPlayerService.toneFreq).toBe(12000);
		});

		it('bounds sweep endpoints to the audible band even with no range selected', () => {
			audioPlayerService.setAudioSource('sweep');
			settle();
			audioPlayerService.setSweepFromHz(1);
			audioPlayerService.setSweepToHz(99999);

			expect(audioPlayerService.sweepFromHz).toBe(20);
			expect(audioPlayerService.sweepToHz).toBe(20000);
		});

		it('leaves a tone alone while the source is a sweep and vice versa', () => {
			// #clampToneToRange bails unless the active source is a tone.
			audioPlayerService.setAudioSource('sweep');
			audioRangeStore.isFrequencySelectionMode = true;
			settle();
			audioPlayerService.setAudioSource('tone');
			audioPlayerService.setToneFreq(15000);
			settle();

			audioRangeStore.setRange(100, 500);
			settle();
			expect(audioPlayerService.toneFreq).toBe(500);
		});
	});

	// ── Playback state ───────────────────────────────────────────────────────

	describe('playback state', () => {
		it('stops playback before switching source', () => {
			audioPlayerService.play();
			settle();
			expect(audioPlayerService.isPlaying).toBe(true);

			audioPlayerService.setAudioSource('pink');
			expect(audioPlayerService.isPlaying).toBe(false);
			expect(audioPlayerService.audioSource).toBe('pink');
		});

		it('publishes the playing flag through audioPlaybackStore, its single source of truth', () => {
			expect(audioPlaybackStore.isPlaying).toBe(false);

			audioPlayerService.play();
			settle();
			expect(audioPlaybackStore.isPlaying).toBe(true);
			expect(audioPlayerService.isPlaying).toBe(true);

			audioPlayerService.pause();
			expect(audioPlaybackStore.isPlaying).toBe(false);
			expect(audioPlayerService.isPlaying).toBe(false);
		});

		it('starts an oscillator for tone and a buffer source for noise', () => {
			audioPlayerService.play();
			settle();
			expect(ctx.nodes.some((n) => n.kind === 'buffersource' && n.started)).toBe(true);

			audioPlayerService.setAudioSource('tone');
			settle();
			audioPlayerService.play();
			settle();
			const osc = ctx.nodes.find((n) => n.kind === 'oscillator');
			expect(osc?.started).toBe(true);
			expect(osc?.type).toBe('sine');
			expect(osc?.frequency.value).toBe(audioPlayerService.toneFreq);
		});

		it('glides the tone up to an octave and jumps further than that', () => {
			audioPlayerService.setAudioSource('tone');
			audioPlayerService.setToneFreq(1000);
			settle();
			audioPlayerService.play();
			settle();
			const f = ctx.nodes.find((n) => n.kind === 'oscillator')!.frequency;
			const cancel = vi.spyOn(f, 'cancelScheduledValues');
			const glide = vi.spyOn(f, 'setTargetAtTime');
			const jump = vi.spyOn(f, 'setValueAtTime');

			audioPlayerService.setToneFreq(1500);
			expect(glide).toHaveBeenCalledWith(1500, expect.any(Number), expect.any(Number));
			expect(cancel.mock.invocationCallOrder[0]).toBeLessThan(glide.mock.invocationCallOrder[0]);
			expect(jump).not.toHaveBeenCalled();

			// A glide in Hz would trail about 0.3 s on its way down to 20 Hz.
			audioPlayerService.setToneFreq(20);
			expect(jump).toHaveBeenCalledWith(20, expect.any(Number));
			expect(glide).toHaveBeenCalledTimes(1);
		});

		it('leaves a playing sweep alone when the tone frequency is set', () => {
			audioPlayerService.setAudioSource('sweep');
			settle();
			audioPlayerService.play();
			settle();
			const f = ctx.nodes.find((n) => n.kind === 'oscillator')!.frequency;
			const cancel = vi.spyOn(f, 'cancelScheduledValues');

			audioPlayerService.setToneFreq(500);
			expect(cancel).not.toHaveBeenCalled();
		});

		it('routes a sweep through a fade stage so the loop wraparound does not pop', () => {
			audioPlayerService.setAudioSource('sweep');
			settle();
			audioPlayerService.play();
			settle();

			const osc = ctx.nodes.find((n) => n.kind === 'oscillator')!;
			const fade = [...osc.outputs][0];
			expect(fade.kind).toBe('gain');
			expect(fade).not.toBe(bypassMatchNode());
			expect([...fade.outputs][0]).toBe(bypassMatchNode());
		});

		it('tracks the live sweep frequency for the readout', () => {
			// Regression: the display loop started before `isPlaying` was set, saw the
			// player as stopped on its first tick and never rescheduled — the readout
			// sat at its initial 20 Hz for the whole sweep.
			audioPlayerService.setAudioSource('sweep');
			audioPlayerService.setSweepFromHz(100);
			audioPlayerService.setSweepToHz(5000);
			settle();
			audioPlayerService.play();

			// The fake ramp lands on its target at once, so a live readout shows `to`.
			const osc = ctx.nodes.find((n) => n.kind === 'oscillator')!;
			expect(osc.frequency.value).toBe(5000);
			expect(audioPlayerService.sweepCurrentHz).toBe(5000);
		});

		it('does nothing on play when no source is selected', () => {
			audioPlayerService.setAudioSource('');
			settle();
			audioPlayerService.play();
			expect(audioPlayerService.isPlaying).toBe(false);
		});

		it('togglePlay is a no-op without a source', () => {
			audioPlayerService.setAudioSource('');
			settle();
			audioPlayerService.togglePlay();
			expect(audioPlayerService.isPlaying).toBe(false);
		});

		it('togglePlay starts then pauses', () => {
			audioPlayerService.togglePlay();
			settle();
			expect(audioPlayerService.isPlaying).toBe(true);
			audioPlayerService.togglePlay();
			expect(audioPlayerService.isPlaying).toBe(false);
		});

		it('pause is a no-op when already stopped', () => {
			audioPlayerService.pause();
			expect(audioPlayerService.isPlaying).toBe(false);
		});

		it('terminates the chain at the analyser, then the master gain, then the destination', () => {
			audioPlayerService.play();
			settle();

			const chain = kinds(downstreamOfMatch());
			expect(chain.slice(-3)).toEqual(['analyser', 'gain', 'destination']);
		});
	});

	// ── Simple setters ───────────────────────────────────────────────────────

	describe('setters', () => {
		it('setVolume writes through to the master gain node', () => {
			audioPlayerService.play();
			settle();
			audioPlayerService.setVolume(0.42);

			expect(audioPlayerService.volume).toBe(0.42);
			expect(masterGainNode.gain.value).toBe(0.42);
		});

		it('setSweepDurationSec clamps to the 0.5–60 s range', () => {
			audioPlayerService.setSweepDurationSec(0.1);
			expect(audioPlayerService.sweepDurationSec).toBe(0.5);
			audioPlayerService.setSweepDurationSec(600);
			expect(audioPlayerService.sweepDurationSec).toBe(60);
			audioPlayerService.setSweepDurationSec(12);
			expect(audioPlayerService.sweepDurationSec).toBe(12);
		});

		it('setSweepLoop toggles the loop flag', () => {
			audioPlayerService.setSweepLoop(false);
			expect(audioPlayerService.sweepLoop).toBe(false);
			audioPlayerService.setSweepLoop(true);
			expect(audioPlayerService.sweepLoop).toBe(true);
		});
	});

	// ── OS now-playing surfaces ──────────────────────────────────────────────

	describe('media session', () => {
		it('reports playing and paused to the OS', () => {
			audioPlayerService.play();
			settle();
			expect(mediaSession.playbackState).toBe('playing');
			expect(mediaSession.metadata?.title).toBe('White Noise');

			audioPlayerService.pause();
			expect(mediaSession.playbackState).toBe('paused');
		});

		it('remote play and pause drive the player', () => {
			audioPlayerService.play();
			settle();
			mediaSession.press('pause');
			expect(audioPlayerService.isPlaying).toBe(false);

			mediaSession.press('play');
			expect(audioPlayerService.isPlaying).toBe(true);

			mediaSession.press('stop');
			expect(audioPlayerService.isPlaying).toBe(false);
		});

		it('titles the tone by its frequency and follows the slider', () => {
			audioPlayerService.setAudioSource('tone');
			audioPlayerService.setToneFreq(1000);
			audioPlayerService.play();
			settle();
			expect(mediaSession.metadata?.title).toBe('Tone Generator · 1 kHz');

			audioPlayerService.setToneFreq(250);
			settle();
			expect(mediaSession.metadata?.title).toBe('Tone Generator · 250 Hz');

			audioPlayerService.setToneFreq(39.9);
			settle();
			expect(mediaSession.metadata?.title).toBe('Tone Generator · 39.9 Hz');
		});

		it('gives a file a timeline and seeks from the OS scrubber', async () => {
			expect(mediaSession.handlers.has('seekto')).toBe(false);

			audioPlayerService.setAudioSource('file');
			audioPlayerService.addFiles([audioFile('song.flac', 30)]);
			await loaded();
			audioPlayerService.play();
			settle();
			expect(mediaSession.metadata?.title).toBe('song.flac');
			expect(mediaSession.position).toEqual({ duration: 30, position: 0, playbackRate: 1 });

			mediaSession.press('seekto', { seekTime: 12 });
			expect(audioPlayerService.currentTime).toBe(12);
			expect(mediaSession.position?.position).toBe(12);

			// The skip buttons step from the anchor, which the seek above moved along.
			audioPlayerService.pause();
			mediaSession.press('seekforward', { seekOffset: 10 });
			expect(audioPlayerService.currentTime).toBe(22);
			mediaSession.press('seekbackward', {});
			expect(audioPlayerService.currentTime).toBe(12);
			mediaSession.press('seekforward', { seekOffset: 60 });
			expect(audioPlayerService.currentTime).toBe(30);
		});

		it('plays a generated signal as live, without a scrubber', async () => {
			audioPlayerService.setAudioSource('file');
			audioPlayerService.addFiles([audioFile('song.flac', 30)]);
			await loaded();
			expect(mediaSession.handlers.has('seekto')).toBe(true);

			audioPlayerService.setAudioSource('white');
			for (const action of ['seekto', 'seekforward', 'seekbackward']) {
				expect(mediaSession.handlers.has(action)).toBe(false);
			}
			expect(mediaSession.position?.duration).toBe(Infinity);
		});

		it('names the track, its artist and its cover', async () => {
			audioPlayerService.setAudioSource('file');
			audioPlayerService.addFiles([silentWav('take-5.wav', { tags: TAGS })]);
			await vi.waitFor(
				() => expect(audioPlayerService.currentTrack?.coverUrl).toBeTruthy(),
				TAG_READ
			);
			audioPlayerService.play();
			settle();

			expect(mediaSession.metadata?.title).toBe('Take Five');
			expect(mediaSession.metadata?.artist).toBe('The Dave Brubeck Quartet');
			expect(mediaSession.metadata?.artwork[0].src).toBe(audioPlayerService.currentTrack?.coverUrl);
		});

		it('offers Next only where there is a track to go to, and Previous for any track', async () => {
			audioPlayerService.setAudioSource('file');
			audioPlayerService.addFiles([audioFile('a.flac'), audioFile('b.flac')]);
			await loaded();
			audioPlayerService.play();
			settle();
			// Previous restarts the first track: the display clock that would say whether there is
			// anything to restart stands still in a hidden tab.
			expect(mediaSession.handlers.has('previoustrack')).toBe(true);

			mediaSession.press('nexttrack');
			await loaded();
			settle();
			expect(current()).toBe('b.flac');
			expect(mediaSession.handlers.has('nexttrack')).toBe(false);

			mediaSession.press('previoustrack');
			expect(current()).toBe('a.flac');
		});
	});

	// ── The track list ───────────────────────────────────────────────────────

	describe('the track list', () => {
		beforeEach(() => {
			audioPlayerService.setAudioSource('file');
		});

		afterEach(() => {
			vi.restoreAllMocks();
			// Closed, so the next spec's decode errors start a toast of their own.
			toast.dismiss();
		});

		it('lists files under their names, and decodes only the current one', async () => {
			const decode = vi.spyOn(ctx, 'decodeAudioData');
			audioPlayerService.addFiles([
				audioFile('a.flac', 10),
				audioFile('b.flac', 20),
				audioFile('c.flac', 30)
			]);

			expect(titles()).toEqual(['a.flac', 'b.flac', 'c.flac']);
			expect(current()).toBe('a.flac');
			await loaded();
			expect(audioPlayerService.duration).toBe(10);
			expect(decode).toHaveBeenCalledTimes(1);
		});

		it('adds each batch in name order, after the tracks already there', () => {
			audioPlayerService.addFiles([audioFile('b.flac')]);
			audioPlayerService.addFiles([audioFile('10 x.flac'), audioFile('2 y.flac')]);

			expect(titles()).toEqual(['b.flac', '2 y.flac', '10 x.flac']);
			expect(current()).toBe('b.flac');
		});

		it('takes 50 tracks, and says how many files were left out', () => {
			const warning = vi.spyOn(toast, 'warning');
			audioPlayerService.addFiles(Array.from({ length: 49 }, (_, i) => audioFile(`${i}.flac`)));
			audioPlayerService.addFiles([audioFile('x.flac'), audioFile('y.flac'), audioFile('z.flac')]);

			expect(audioPlayerService.tracks).toHaveLength(50);
			expect(titles().at(-1)).toBe('x.flac');
			expect(warning).toHaveBeenCalledTimes(1);
			expect(warning.mock.calls[0][0]).toBe('Left out 2 files: the list holds up to 50 tracks.');
		});

		it('plays on into the next track when one ends, and stops after the last', async () => {
			audioPlayerService.addFiles([audioFile('a.flac', 10), audioFile('b.flac', 20)]);
			await loaded();
			audioPlayerService.play();

			fileSource().onended!();
			expect(current()).toBe('b.flac');
			await loaded();
			expect(audioPlayerService.isPlaying).toBe(true);
			expect(fileSource().buffer).toEqual({ duration: 20 });
			expect(fileSource().started).toBe(true);

			fileSource().onended!();
			expect(audioPlayerService.isPlaying).toBe(false);
			expect(current()).toBe('b.flac');
			expect(audioPlayerService.currentTime).toBe(0);
		});

		it('ignores the end of a source it stopped itself', async () => {
			// A stopped source reports its end a task later, after a quick pause and play started another.
			audioPlayerService.addFiles([audioFile('a.flac'), audioFile('b.flac')]);
			await loaded();
			audioPlayerService.play();
			const first = fileSource();
			audioPlayerService.pause();
			audioPlayerService.play();

			first.onended!();
			expect(current()).toBe('a.flac');
			expect(audioPlayerService.isPlaying).toBe(true);
		});

		it('plays a track picked while playing, and only selects one picked while paused', async () => {
			audioPlayerService.addFiles([
				audioFile('a.flac', 10),
				audioFile('b.flac', 20),
				audioFile('c.flac', 30)
			]);
			await loaded();
			audioPlayerService.play();

			audioPlayerService.selectTrack(audioPlayerService.tracks[2].id);
			await loaded();
			expect(current()).toBe('c.flac');
			expect(audioPlayerService.isPlaying).toBe(true);
			expect(fileSource().buffer).toEqual({ duration: 30 });

			audioPlayerService.pause();
			const sources = ctx.nodes.filter((n) => n.kind === 'buffersource').length;
			audioPlayerService.selectTrack(audioPlayerService.tracks[1].id);
			await loaded();
			expect(current()).toBe('b.flac');
			expect(audioPlayerService.isPlaying).toBe(false);
			expect(ctx.nodes.filter((n) => n.kind === 'buffersource')).toHaveLength(sources);
		});

		it('drops a slow decode that finishes after a later pick', async () => {
			audioPlayerService.addFiles([audioFile('a.flac', 10), audioFile('b.flac', 20)]);
			await loaded();
			const decode = ctx.decodeAudioData.bind(ctx);
			let finishB!: (buffer: { duration: number }) => void;
			vi.spyOn(ctx, 'decodeAudioData').mockImplementation((data) =>
				new Uint8Array(data)[0] === 20
					? new Promise((resolve) => (finishB = resolve))
					: decode(data)
			);

			audioPlayerService.selectTrack(audioPlayerService.tracks[1].id);
			await vi.waitFor(() => expect(finishB).toBeDefined());
			audioPlayerService.selectTrack(audioPlayerService.tracks[0].id);
			finishB({ duration: 20 });
			await loaded();

			expect(current()).toBe('a.flac');
			expect(audioPlayerService.duration).toBe(10);
		});

		it('decodes only the track a run of skips lands on', async () => {
			audioPlayerService.addFiles(
				['a', 'b', 'c', 'd', 'e'].map((name, i) => audioFile(`${name}.flac`, 10 + i))
			);
			await loaded();
			const decode = vi.spyOn(ctx, 'decodeAudioData');

			for (let i = 0; i < 4; i++) audioPlayerService.next();
			await loaded();

			expect(current()).toBe('e.flac');
			expect(audioPlayerService.duration).toBe(14);
			expect(decode).toHaveBeenCalledTimes(1);
		});

		it('goes by the audio clock for Previous and the paused position, with no frame drawn', async () => {
			// A hidden tab draws no frames, so the display clock stands still.
			vi.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(0);
			audioPlayerService.addFiles([audioFile('a.flac'), audioFile('b.flac')]);
			await loaded();
			audioPlayerService.next();
			await loaded();
			audioPlayerService.play();
			const startedAt = ctx.currentTime;

			ctx.currentTime = startedAt + 5;
			audioPlayerService.previous();
			expect(current()).toBe('b.flac');

			ctx.currentTime += 4;
			audioPlayerService.pause();
			expect(audioPlayerService.currentTime).toBe(4);
			ctx.currentTime = startedAt;
		});

		it('stops on a seek to the end of a playing track, and stays on it', async () => {
			audioPlayerService.addFiles([audioFile('a.flac', 10), audioFile('b.flac')]);
			await loaded();
			audioPlayerService.play();

			audioPlayerService.seekTo(10);

			expect(audioPlayerService.isPlaying).toBe(false);
			expect(audioPlayerService.currentTime).toBe(0);
			expect(current()).toBe('a.flac');
			expect(audioPlayerService.fileLoaded).toBe(true);
		});

		it('steps with next and previous, and previous restarts a track 3 s in', async () => {
			audioPlayerService.addFiles([audioFile('a.flac'), audioFile('b.flac')]);
			await loaded();
			expect(audioPlayerService.canGoPrevious).toBe(false);
			expect(audioPlayerService.canGoNext).toBe(true);
			audioPlayerService.seekTo(5);
			expect(audioPlayerService.canGoPrevious).toBe(true);

			audioPlayerService.next();
			await loaded();
			expect(current()).toBe('b.flac');
			expect(audioPlayerService.canGoNext).toBe(false);
			audioPlayerService.next();
			expect(current()).toBe('b.flac');

			audioPlayerService.seekTo(12);
			audioPlayerService.previous();
			expect(current()).toBe('b.flac');
			expect(audioPlayerService.currentTime).toBe(0);

			audioPlayerService.previous();
			expect(current()).toBe('a.flac');
		});

		it('moves on from a removed current track, and after the last, stops on the one before', async () => {
			audioPlayerService.addFiles([audioFile('a.flac'), audioFile('b.flac'), audioFile('c.flac')]);
			await loaded();
			audioPlayerService.play();

			audioPlayerService.removeTrack(audioPlayerService.tracks[0].id);
			expect(titles()).toEqual(['b.flac', 'c.flac']);
			expect(current()).toBe('b.flac');
			await loaded();
			expect(audioPlayerService.isPlaying).toBe(true);

			audioPlayerService.next();
			await loaded();
			audioPlayerService.removeTrack(audioPlayerService.tracks[1].id);
			expect(current()).toBe('b.flac');
			expect(audioPlayerService.isPlaying).toBe(false);

			audioPlayerService.removeTrack(audioPlayerService.tracks[0].id);
			expect(audioPlayerService.tracks).toEqual([]);
			expect(audioPlayerService.canPlay).toBe(false);
			expect(audioPlayerService.title).toBe('Audio File');
		});

		it('drops a file that cannot be decoded, says so, and moves on', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			const error = vi.spyOn(toast, 'error');
			audioPlayerService.addFiles([new File([], 'a-broken.flac'), audioFile('b.flac')]);

			await loaded();
			expect(titles()).toEqual(['b.flac']);
			expect(current()).toBe('b.flac');
			await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1), TAG_READ);
			expect(error.mock.calls[0][0]).toContain('a-broken.flac');
		});

		it('counts the files that fail to decode in one toast, until it is closed', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			const error = vi.spyOn(toast, 'error');
			const broken = (name: string) => new File([], name);
			const errorToasts = () => toast.getActiveToasts().filter((t) => t.type === 'error');
			audioPlayerService.addFiles([broken('a.flac'), broken('b.flac'), broken('c.flac')]);

			await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(3), TAG_READ);
			expect(audioPlayerService.tracks).toEqual([]);
			expect(errorToasts()).toHaveLength(1);
			expect(errorToasts()[0].title).toBe(
				"Couldn't play 3 files. This browser may not support FLAC."
			);

			toast.dismiss();
			audioPlayerService.addFiles([broken('d.flac')]);
			await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(4), TAG_READ);
			expect(errorToasts()).toHaveLength(1);
			expect(errorToasts()[0].title).toContain('d.flac');
		});

		it('names the codec, from the header rather than the extension, once per codec', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			const error = vi.spyOn(toast, 'error');
			const message = () => error.mock.lastCall?.[0];

			audioPlayerService.addFiles([emptyM4a('a.m4a', 'alac')]);
			await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1), TAG_READ);
			expect(message()).toBe("Couldn't play a.m4a. This browser may not support ALAC.");

			audioPlayerService.addFiles([emptyM4a('b.m4a', 'alac')]);
			await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(2), TAG_READ);
			expect(message()).toBe("Couldn't play 2 files. This browser may not support ALAC.");

			audioPlayerService.addFiles([new File([], 'c.opus')]);
			await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(3), TAG_READ);
			expect(message()).toBe("Couldn't play 3 files. This browser may not support ALAC or OPUS.");
		});

		it('blames no format when neither the header nor the name gives one', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			const error = vi.spyOn(toast, 'error');
			const message = () => error.mock.lastCall?.[0];

			audioPlayerService.addFiles([new File([], 'song.backup')]);
			await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(1), TAG_READ);
			expect(message()).toBe(
				"Couldn't play song.backup. This browser may not support its audio format."
			);

			audioPlayerService.addFiles([new File([], 'track')]);
			await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(2), TAG_READ);
			expect(message()).toBe(
				"Couldn't play 2 files. This browser may not support their audio format."
			);

			audioPlayerService.addFiles([new File([], 'c.opus')]);
			await vi.waitFor(() => expect(error).toHaveBeenCalledTimes(3), TAG_READ);
			expect(message()).toBe("Couldn't play 3 files. This browser may not support OPUS.");
		});

		it('takes the title, artist and cover from the tags, and lets the cover go with its track', async () => {
			const revoke = vi.spyOn(URL, 'revokeObjectURL');
			audioPlayerService.addFiles([silentWav('take-5.wav', { tags: TAGS })]);
			expect(current()).toBe('take-5.wav');

			await vi.waitFor(() => expect(current()).toBe('Take Five'), TAG_READ);
			const [track] = audioPlayerService.tracks;
			expect(track.artist).toBe('The Dave Brubeck Quartet');
			expect(track.coverUrl).toMatch(/^blob:/);

			audioPlayerService.removeTrack(track.id);
			expect(revoke).toHaveBeenCalledWith(track.coverUrl);
		});
	});
});
