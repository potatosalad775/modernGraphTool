import { track } from '#lib/utils/track.js';
import { untrack } from 'svelte';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { eqHistoryStore } from '#lib/stores/eq-history-store.svelte.js';
import { audioPlaybackStore } from '#lib/stores/audio-playback-store.svelte.js';
import { audioSpectrumStore } from '#lib/stores/audio-spectrum-store.svelte.js';
import { audioRangeStore } from '#lib/stores/audio-range-store.svelte.js';
import { devicePeqStore } from '#lib/stores/device-peq-store.svelte.js';
import { settingsStore } from '#lib/stores/settings-store.svelte.js';
import { listeningPreamp } from '#lib/utils/eq-preamp.js';
import { abLoudnessTrimDb, computeBypassMatchLinear } from '#lib/utils/loudness-match.js';
import { rangeMakeupGain, clampToBand, RANGE_FILTER_Q } from '#lib/utils/listening-range.js';
import { hasPerChannelFilters } from '#lib/utils/eq-channel.js';
import { isPlayableBand, type CompleteBand, type EQFilter } from '#lib/utils/equalizer.js';
import {
	compareFilePaths,
	isAudioFile,
	readAudioCodec,
	readAudioTags,
	type AudioTags
} from '#lib/utils/audio-file.js';
import { volumeWarning } from './volume-warning.svelte.js';
import { MediaSessionBridge } from './media-session.js';
import { toast } from './toast.js';
import { noop } from '#lib/utils/noop.js';
import * as m from '#lib/paraglide/messages.js';
import { getLocale } from '#lib/paraglide/runtime.js';

// A new tone frequency is approached with this time constant and settles in about three of them.
// A slow drag sends one value per pixel, and an instant jump per pixel sounds like a staircase.
const TONE_GLIDE_SEC = 0.03;

const BIQUAD_TYPE: Record<EQFilter['type'], BiquadFilterType> = {
	PK: 'peaking',
	LSQ: 'lowshelf',
	HSQ: 'highshelf',
	LPQ: 'lowpass',
	HPQ: 'highpass',
	BP: 'bandpass',
	NO: 'notch',
	AP: 'allpass'
};

function formatHz(hz: number): string {
	return hz >= 1000 ? `${+(hz / 1000).toFixed(1)} kHz` : `${+hz.toFixed(1)} Hz`;
}

export type AudioSource = '' | 'white' | 'pink' | 'tone' | 'sweep' | 'file';

/** One file in the player's list. Its title is the file name until its tags are read. */
export interface AudioTrack {
	readonly id: number;
	readonly file: File;
	readonly title: string;
	/** Empty when the tags name none. */
	readonly artist: string;
	readonly album: string;
	/** An object URL, revoked when the track leaves the list. */
	readonly coverUrl: string | null;
}

export const MAX_TRACKS = 50;
/** Previous restarts a track that has played this long, as a CD player's does. */
const RESTART_AFTER_SEC = 3;
/** The seek slider's step. A seek this close to the end has nothing left to play. */
export const SEEK_STEP_SEC = 0.1;
const UNDECODABLE_TOAST = 'audio-player-undecodable';

interface UndecodableFile {
	readonly name: string;
	/**
	 * The codec, such as `ALAC`, or an audio file's extension when the tag reader can't name one.
	 * Null when neither names a format: the toast then blames none.
	 */
	readonly format: string | null;
}

async function undecodableFile(file: File): Promise<UndecodableFile> {
	const extension = isAudioFile(file) ? file.name.slice(file.name.lastIndexOf('.') + 1) : null;
	const format = (await readAudioCodec(file)) ?? extension?.toUpperCase() ?? null;
	return { name: file.name, format };
}

function undecodableMessage(files: readonly UndecodableFile[]): string {
	const [{ name }] = files;
	const count = files.length;
	const known = new Set(files.flatMap((f) => f.format ?? []));
	if (known.size === 0) {
		return count === 1
			? m.equalizer_player_file_decode_error_unknown({ name })
			: m.equalizer_player_files_decode_error_unknown({ count });
	}
	const formats = new Intl.ListFormat(getLocale(), { type: 'disjunction' }).format(known);
	return count === 1
		? m.equalizer_player_file_decode_error({ name, format: formats })
		: m.equalizer_player_files_decode_error({ count, formats });
}

/**
 * AudioPlayerService — module-level singleton owning the entire Web Audio engine
 * and playback state for the EQ audio player.
 *
 * Lives for the page lifetime so audio survives panel switches that unmount the
 * EqAudioPlayer view. Web Audio nodes are kept as plain non-reactive private
 * fields (the `$state` proxy interferes with mutable graph nodes); only the
 * fields the view binds to are wrapped in `$state`.
 */
class AudioPlayerService {
	// --- Non-reactive Web Audio resources ---
	#audioContext: AudioContext | null = null;
	#gainNode: GainNode | null = null;
	#analyserNode: AnalyserNode | null = null;
	// Static gain stage between source and filter chain. Carries the
	// K-weighted bypass-match trim when EQ is toggled off so the bypass path
	// matches the EQ-on path's perceived loudness. Stays at unity when EQ is on.
	#bypassMatchNode: GainNode | null = null;
	/**
	 * The match stage's gain is `#pathTrimLinear × #abTrimLinear`: the bypass
	 * trim (unity on the EQ path), times the loudness-matched A/B trim while a
	 * comparison runs (unity otherwise). The A/B part applies on both paths — a
	 * flat side has nothing to apply, so it plays through the bypass path. It is
	 * kept by its own effect, so a history commit (which changes what A/B
	 * resolve to) only ramps a gain instead of rebuilding the chain.
	 */
	#pathTrimLinear = 1;
	#abTrimLinear = 1;
	#sourceNode: AudioBufferSourceNode | null = null;
	#oscillatorNode: OscillatorNode | null = null;
	#filterNodes: AudioNode[] = [];
	// Listening-range bandpass pair plus its makeup-gain stage, kept addressable so
	// a range drag retunes them in place instead of rebuilding the whole chain per
	// pointer event.
	#rangeHighpass: BiquadFilterNode | null = null;
	#rangeLowpass: BiquadFilterNode | null = null;
	#rangeMakeup: GainNode | null = null;
	// The current track's samples. A decoded track costs about 21 MB a minute, so it is the only
	// one decoded: the others stay `File`s until they are picked.
	#audioBuffer: AudioBuffer | null = null;
	// Sweep-only nodes / timers — created when sweep starts, torn down on stop().
	#sweepFadeNode: GainNode | null = null;
	#sweepTimer: ReturnType<typeof setTimeout> | null = null;
	#sweepRafId: number | null = null;

	// --- Non-reactive bookkeeping ---
	#startTime = 0;
	#pausedAt = 0;
	#rafId: number | null = null;
	#filterEffectRootInstalled = false;
	#nextTrackId = 0;
	// Bumped whenever the decoded track is let go, so a decode that finishes after that is dropped.
	#loadSeq = 0;
	// Settles when the decode before this one has: one track is decoded at a time.
	#decoding: Promise<void> = Promise.resolve();
	// The files the decode-error toast counts.
	#undecodable: UndecodableFile[] = [];
	// Remote controls (Control Center, media keys, headset buttons) drive the same commands as
	// the view, so the OS and the page can never disagree about what is playing.
	#media = new MediaSessionBridge({
		play: () => this.play(),
		pause: () => this.pause(),
		stop: () => this.stop(),
		seekTo: (t) => this.seekTo(t),
		previousTrack: () => this.previous(),
		nextTrack: () => this.next()
	});

	// --- Reactive view-bound state ---
	// `isPlaying` lives in `audioPlaybackStore`, the single source of truth, so the boot bundle
	// can read it without importing this engine. These private accessors keep every `#isPlaying`
	// read and write below working unchanged.
	get #isPlaying(): boolean {
		return audioPlaybackStore.isPlaying;
	}
	set #isPlaying(value: boolean) {
		audioPlaybackStore.isPlaying = value;
	}
	#audioSource = $state<AudioSource>('');
	#filtersEnabled = $state(true);
	#volume = $state(0.1);
	#toneFreq = $state(1000);
	#currentTime = $state(0);
	#duration = $state(0);
	// The current track is decoded, ready to play.
	#fileLoaded = $state(false);
	#tracks = $state.raw<readonly AudioTrack[]>([]);
	// The current track: null only while the list is empty.
	#trackId = $state<number | null>(null);
	#trackIndex = $derived(this.#tracks.findIndex((t) => t.id === this.#trackId));
	// Derived, so the OS buttons are set again when these flip, not on every tick of the clock.
	#canGoPrevious = $derived(
		this.#audioSource === 'file' && (this.#trackIndex > 0 || this.#currentTime > RESTART_AFTER_SEC)
	);
	#canGoNext = $derived(
		this.#audioSource === 'file' &&
			this.#trackIndex >= 0 &&
			this.#trackIndex < this.#tracks.length - 1
	);

	// Sweep state — exponential sine sweep from `sweepFromHz` to `sweepToHz`
	// over `sweepDurationSec`. `sweepLoop` repeats the cycle until stopped.
	// `sweepCurrentHz` mirrors the live oscillator frequency for display.
	#sweepFromHz = $state(20);
	#sweepToHz = $state(20000);
	#sweepDurationSec = $state(6);
	#sweepLoop = $state(true);
	#sweepCurrentHz = $state(20);

	// --- Public reactive getters ---
	get isPlaying(): boolean {
		return this.#isPlaying;
	}
	get audioSource(): AudioSource {
		return this.#audioSource;
	}
	get filtersEnabled(): boolean {
		return this.#filtersEnabled;
	}
	get volume(): number {
		return this.#volume;
	}
	get toneFreq(): number {
		return this.#toneFreq;
	}
	get currentTime(): number {
		return this.#currentTime;
	}
	get duration(): number {
		return this.#duration;
	}
	get fileLoaded(): boolean {
		return this.#fileLoaded;
	}
	get tracks(): readonly AudioTrack[] {
		return this.#tracks;
	}
	get trackId(): number | null {
		return this.#trackId;
	}
	/** The current track, while the source is a file. */
	get currentTrack(): AudioTrack | null {
		if (this.#audioSource !== 'file') return null;
		return this.#tracks.find((t) => t.id === this.#trackId) ?? null;
	}
	get canGoPrevious(): boolean {
		return this.#canGoPrevious;
	}
	get canGoNext(): boolean {
		return this.#canGoNext;
	}
	get sweepFromHz(): number {
		return this.#sweepFromHz;
	}
	get sweepToHz(): number {
		return this.#sweepToHz;
	}
	get sweepDurationSec(): number {
		return this.#sweepDurationSec;
	}
	get sweepLoop(): boolean {
		return this.#sweepLoop;
	}
	get sweepCurrentHz(): number {
		return this.#sweepCurrentHz;
	}

	/** A file source has nothing to play until its current track is decoded. */
	get canPlay(): boolean {
		return this.#audioSource !== '' && (this.#audioSource !== 'file' || this.#fileLoaded);
	}

	/** Whether the listener hears the EQ: this player applies it, or a device downstream does. */
	get eqAudible(): boolean {
		return devicePeqStore.playsEq || this.#eqActive;
	}

	/** The source by name, as the OS now-playing surfaces show it. Empty with no source. */
	get title(): string {
		switch (this.#audioSource) {
			case 'white':
				return m.equalizer_player_option_white();
			case 'pink':
				return m.equalizer_player_option_pink();
			case 'tone':
				return `${m.equalizer_player_option_tone()} · ${formatHz(this.#toneFreq)}`;
			case 'sweep':
				return `${m.equalizer_player_option_sweep()} · ${formatHz(this.#sweepFromHz)}–${formatHz(this.#sweepToHz)}`;
			case 'file':
				return this.currentTrack?.title ?? m.equalizer_player_option_file();
			default:
				return '';
		}
	}

	// --- Setters / commands ---
	setAudioSource(src: AudioSource): void {
		if (this.#isPlaying) this.stop();
		this.#audioSource = src;
		this.#syncMediaPosition();
	}

	setFiltersEnabled(enabled: boolean): void {
		this.#filtersEnabled = enabled;
	}

	setVolume(v: number): void {
		this.#volume = v;
		if (this.#gainNode) this.#gainNode.gain.value = v;
	}

	setToneFreq(hz: number): void {
		this.#assignToneFreq(this.#clampToRange(hz));
	}

	setSweepFromHz(hz: number): void {
		this.#sweepFromHz = this.#clampSweepHz(hz);
	}

	setSweepToHz(hz: number): void {
		this.#sweepToHz = this.#clampSweepHz(hz);
	}

	setSweepDurationSec(sec: number): void {
		this.#sweepDurationSec = Math.max(0.5, Math.min(60, sec));
	}

	setSweepLoop(loop: boolean): void {
		this.#sweepLoop = loop;
	}

	// --- Internals ---
	#getAudioContext(): AudioContext {
		if (!this.#audioContext) {
			const ctx = new AudioContext();
			// iOS interrupts the context for a call or Siri and does not resume it on its own.
			// Pause rather than keep claiming to play into a dead context.
			ctx.onstatechange = () => {
				if (ctx.state !== 'running' && this.#isPlaying) this.pause();
			};
			this.#audioContext = ctx;
		}
		return this.#audioContext;
	}

	#ensureBypassMatchNode(ctx: AudioContext): GainNode {
		if (!this.#bypassMatchNode) {
			this.#bypassMatchNode = ctx.createGain();
			this.#bypassMatchNode.gain.value = 1;
		}
		return this.#bypassMatchNode;
	}

	/**
	 * Effective EQ state for the audio chain.
	 *
	 * The UI exposes three ways to bypass EQ and they must all reach the audio,
	 * not just the on-screen curve: the "EQ Effect" switch in this player
	 * (`#filtersEnabled`), the master "Equalizer" toggle, and the `\`
	 * momentary-bypass key — the latter two both write `eqStore.isEnabled`.
	 * Routing them through one predicate means every bypass affordance also
	 * gets the K-weighted bypass-match trim, so A/B stays level-matched
	 * whichever control the user reaches for.
	 */
	get #eqActive(): boolean {
		return eqStore.isEnabled && this.#filtersEnabled;
	}

	/**
	 * The preamp this player plays: the derived one, or the fixed listening headroom
	 * (`settingsStore.listeningHeadroom`). Everything that sets or matches a level reads this,
	 * never `eqStore.preamp`, or a bypass or an A/B switch would jump by the difference.
	 */
	get #preampDb(): number {
		return listeningPreamp(eqStore.preamp, this.#fixedHeadroom);
	}

	/** Off while a device applies the EQ: it plays its own derived preamp, not ours. */
	get #fixedHeadroom(): boolean {
		return settingsStore.listeningHeadroom && !devicePeqStore.playsEq;
	}

	/** The listening-range bandpass and its makeup stage, added at the head of the chain. */
	#addRangeFilters(ctx: AudioContext): void {
		// Read the bounds untracked. Entering or leaving range mode has to rebuild
		// the chain, but a drag must not: this method runs inside the $effect
		// installed by #installFilterEffectRoot, so tracking fromHz/toHz here would
		// subscribe that effect to them and rebuild every node on every pointer
		// event — exactly what #retuneRangeFilters exists to avoid.
		const { fromHz, toHz } = untrack(() => ({
			fromHz: audioRangeStore.fromHz,
			toHz: audioRangeStore.toHz
		}));
		// Web Audio reads a highpass or lowpass Q in dB.
		const qDb = 20 * Math.log10(RANGE_FILTER_Q);
		const hp = ctx.createBiquadFilter();
		hp.type = 'highpass';
		hp.frequency.value = fromHz;
		hp.Q.value = qDb;
		const lp = ctx.createBiquadFilter();
		lp.type = 'lowpass';
		lp.frequency.value = toHz;
		lp.Q.value = qDb;
		const makeup = ctx.createGain();
		makeup.gain.value = rangeMakeupGain(fromHz, toHz);
		this.#rangeHighpass = hp;
		this.#rangeLowpass = lp;
		this.#rangeMakeup = makeup;
		this.#filterNodes.push(hp, lp, makeup);
	}

	/** Bypass path: the match stage feeds the output through whatever range filters are in. */
	#wireBypass(match: GainNode, chainTail: AudioNode): void {
		// A range-mode bandpass may still sit downstream even with EQ off.
		if (this.#filterNodes.length === 0) {
			match.connect(chainTail);
		} else {
			match.connect(this.#filterNodes[0]);
			for (let i = 0; i < this.#filterNodes.length - 1; i++) {
				this.#filterNodes[i].connect(this.#filterNodes[i + 1]);
			}
			this.#filterNodes[this.#filterNodes.length - 1].connect(chainTail);
		}
	}

	#updateFilters(): void {
		const ctx = this.#audioContext;
		if (!ctx || !this.#gainNode) return;

		const match = this.#ensureBypassMatchNode(ctx);
		// Reset wiring downstream of the source: tear down old filter chain
		// and the bypass-match stage's outputs before rebuilding.
		match.disconnect();
		this.#filterNodes.forEach((n) => n.disconnect());
		this.#filterNodes = [];
		this.#rangeHighpass = null;
		this.#rangeLowpass = null;
		this.#rangeMakeup = null;

		// A gain-0 band must stay in: dropping it here used to make `filters.length` 0 and
		// silently strip the preamp along with it.
		const filters = eqStore.filters.filter(isPlayableBand);
		// A preamp with no filters is still something to apply — same rule the on-screen
		// EQ curve uses — and the bypass path has to match its level.
		const preampDb = this.#preampDb;
		const hasEqToApply = filters.length > 0 || preampDb !== 0;
		const chainTail = this.#analyserNode ?? this.#gainNode;

		// Listening-range bandpass — when frequency-selection mode is on, prepend
		// HPF + LPF biquads to the chain so playback is gated to [fromHz, toHz],
		// followed by a makeup stage that puts the band's center back at unity.
		if (audioRangeStore.isFrequencySelectionMode && this.#rangeGatingApplies) {
			this.#addRangeFilters(ctx);
		}

		// A device downstream is applying the EQ (`devicePeqStore.playsEq`): applying the list
		// here too would play it twice. Not a bypass, so no bypass-match trim either — the
		// device applies the bands and its own preamp.
		const onDevice = devicePeqStore.playsEq;
		if (onDevice || !this.#eqActive || !hasEqToApply) {
			// Bypass path. When EQ is toggled off but there is something to bypass,
			// apply the K-weighted bypass-match trim so listening A/B doesn't
			// change level.
			this.#pathTrimLinear =
				hasEqToApply && !onDevice ? computeBypassMatchLinear(eqStore.filters, preampDb) : 1;
			this.#rampGain(match.gain, this.#pathTrimLinear * this.#abTrimLinear);
			this.#wireBypass(match, chainTail);
			this.#reconnectSource();
			return;
		}

		// EQ path — the EQ chain produces the eq-on level; the match stage is unity
		// unless a loudness-matched A/B comparison is running.
		this.#pathTrimLinear = 1;
		this.#rampGain(match.gain, this.#abTrimLinear);

		// Preamp node
		const preampNode = ctx.createGain();
		preampNode.gain.value = Math.pow(10, preampDb / 20);
		this.#filterNodes.push(preampNode);

		// Shared bands run before the split — a BiquadFilterNode processes every
		// channel it is given, so one node per shared band covers both ears.
		for (const f of filters.filter((f) => f.channel == null)) {
			this.#filterNodes.push(this.#createBiquad(ctx, f));
		}

		// Chain so far: match → [bandpass pair if range mode] → preamp → shared bands
		match.connect(this.#filterNodes[0]);
		for (let i = 0; i < this.#filterNodes.length - 1; i++) {
			this.#filterNodes[i].connect(this.#filterNodes[i + 1]);
		}
		let tail: AudioNode = this.#filterNodes[this.#filterNodes.length - 1];

		if (hasPerChannelFilters(filters)) {
			tail = this.#buildPerChannelStage(ctx, tail, filters);
		}
		tail.connect(chainTail);

		this.#reconnectSource();
	}

	#createBiquad(ctx: AudioContext, f: CompleteBand): BiquadFilterNode {
		const node = ctx.createBiquadFilter();
		node.type = BIQUAD_TYPE[f.type];
		node.frequency.value = f.freq;
		// Web Audio reads a low or high pass's Q as resonance in dB; every other type's is linear.
		node.Q.value = f.type === 'LPQ' || f.type === 'HPQ' ? 20 * Math.log10(f.q) : f.q;
		node.gain.value = f.gain;
		return node;
	}

	/**
	 * Split into two mono chains, filter each ear separately, merge back.
	 *
	 * ```
	 * input → stereoForce → splitter ─┬─ L bands ─→ merger.in(0) ┐
	 *                                 └─ R bands ─→ merger.in(1) ┴→ (returned)
	 * ```
	 *
	 * Built **only** when a band is pinned to one ear, so an ordinary EQ keeps
	 * the single serial chain it always had — the split costs two extra nodes
	 * and a forced upmix, and nothing about a shared-only EQ needs them.
	 *
	 * `stereoForce` is not optional. Every generated source here — the noise
	 * buffer, the oscillator, a mono file — is one channel, and a splitter fed
	 * one channel leaves output 1 silent, so the right ear would go dead the
	 * moment the user pinned a band to the left. Declaring `channelCount = 2`
	 * with an explicit count mode makes Web Audio upmix to stereo first.
	 *
	 * An ear with no bands of its own still gets a unity `GainNode`: a merger
	 * input left unconnected is silence, not passthrough.
	 */
	#buildPerChannelStage(ctx: AudioContext, input: AudioNode, filters: CompleteBand[]): AudioNode {
		const stereoForce = ctx.createGain();
		stereoForce.channelCount = 2;
		stereoForce.channelCountMode = 'explicit';
		stereoForce.channelInterpretation = 'speakers';

		const splitter = ctx.createChannelSplitter(2);
		const merger = ctx.createChannelMerger(2);
		this.#filterNodes.push(stereoForce, splitter, merger);

		input.connect(stereoForce);
		stereoForce.connect(splitter);

		(['L', 'R'] as const).forEach((ch, outputIndex) => {
			const bands = filters.filter((f) => f.channel === ch);
			const entry = ctx.createGain();
			this.#filterNodes.push(entry);
			splitter.connect(entry, outputIndex);

			let sideTail: AudioNode = entry;
			for (const f of bands) {
				const node = this.#createBiquad(ctx, f);
				this.#filterNodes.push(node);
				sideTail.connect(node);
				sideTail = node;
			}
			sideTail.connect(merger, 0, outputIndex);
		});

		return merger;
	}

	/**
	 * Retune the existing listening-range bandpass. Called on every fromHz /
	 * toHz change (a graph drag emits them at pointer rate), so it must not
	 * rebuild the chain — a no-op when range mode is off.
	 */
	#retuneRangeFilters(fromHz: number, toHz: number): void {
		if (this.#rangeHighpass) this.#rangeHighpass.frequency.value = fromHz;
		if (this.#rangeLowpass) this.#rangeLowpass.frequency.value = toHz;
		// Band width changed, so the in-band loss did too.
		if (this.#rangeMakeup) this.#rangeMakeup.gain.value = rangeMakeupGain(fromHz, toHz);
	}

	/**
	 * Whether the listening-range bandpass is meaningful for the current source.
	 *
	 * Only for broadband material. A tone has energy at exactly one frequency and a
	 * sweep at one frequency per instant, so a bandpass can never *isolate* anything
	 * in them — it can only attenuate, which reads as "selecting a range turned the
	 * volume down". Both are constrained by clamping instead: the tone's frequency
	 * and the sweep's two endpoints are pulled into the band, so "the band is the
	 * region you're auditioning" holds for every source.
	 */
	get #rangeGatingApplies(): boolean {
		return this.#audioSource !== 'tone' && this.#audioSource !== 'sweep';
	}

	/** Constrain a frequency to the active listening range, if there is one. */
	#clampToRange(hz: number): number {
		if (!audioRangeStore.isFrequencySelectionMode) return hz;
		return clampToBand(hz, audioRangeStore.fromHz, audioRangeStore.toHz);
	}

	/** Sweep endpoints are bounded by the audible band, then by the listening range. */
	#clampSweepHz(hz: number): number {
		return this.#clampToRange(Math.max(20, Math.min(20000, hz)));
	}

	#assignToneFreq(hz: number): void {
		const from = this.#toneFreq;
		this.#toneFreq = hz;
		const ctx = this.#audioContext;
		if (!ctx || !this.#oscillatorNode || !this.#isPlaying || this.#audioSource !== 'tone') return;
		const f = this.#oscillatorNode.frequency;
		f.cancelScheduledValues(ctx.currentTime);
		// The glide eases in Hz, not in pitch: more than an octave down it trails for a third of a
		// second. A move that far (a click on the track, Home, End) jumps instead.
		if (Math.abs(Math.log2(hz / from)) > 1) f.setValueAtTime(hz, ctx.currentTime);
		else f.setTargetAtTime(hz, ctx.currentTime, TONE_GLIDE_SEC);
	}

	/** Pull the tone back inside the band after the range itself moved. */
	#clampToneToRange(): void {
		if (!audioRangeStore.isFrequencySelectionMode || this.#audioSource !== 'tone') return;
		const clamped = this.#clampToRange(this.#toneFreq);
		if (clamped !== this.#toneFreq) this.#assignToneFreq(clamped);
	}

	/**
	 * Make the sweep span the listening range after the range itself moved.
	 *
	 * The endpoints are taken from the band wholesale rather than clamped into it
	 * one at a time. Clamping independently collapses the sweep as soon as the new
	 * band sits entirely to one side of the old one — both endpoints land on the
	 * same edge, and a sweep with `from === to` is a fixed tone. Taking the span
	 * also matches what the band means for the other single-frequency source: the
	 * tone slider maps across the whole band, so the sweep traverses the whole band.
	 *
	 * A running sweep picks the new bounds up on its next cycle rather than jumping
	 * mid-glide — {@link #scheduleSweepCycle} reads these fields each time round.
	 */
	#syncSweepToRange(): void {
		if (!audioRangeStore.isFrequencySelectionMode || this.#audioSource !== 'sweep') return;
		// setRange() already bounds these to [20, 20000] and keeps them ≥ 1 Hz apart.
		const from = audioRangeStore.fromHz;
		const to = audioRangeStore.toHz;
		if (from !== this.#sweepFromHz) this.#sweepFromHz = from;
		if (to !== this.#sweepToHz) this.#sweepToHz = to;
	}

	/** Smooth a `GainNode.gain` ramp to avoid clicks on EQ on/off transitions. */
	#rampGain(param: AudioParam, target: number): void {
		const ctx = this.#audioContext;
		if (!ctx) {
			param.value = target;
			return;
		}
		const now = ctx.currentTime;
		param.cancelScheduledValues(now);
		// Hold current value as the ramp anchor, then linear-ramp over 20 ms.
		param.setValueAtTime(param.value, now);
		param.linearRampToValueAtTime(target, now + 0.02);
	}

	#reconnectSource(): void {
		const source: AudioNode | null = this.#sourceNode ?? this.#oscillatorNode ?? null;
		if (!source || !this.#bypassMatchNode) return;
		source.disconnect();
		// During a sweep the oscillator is routed via sweepFadeNode (which
		// masks the from→to wraparound click); for all other sources the
		// signal goes straight into the bypass-match stage.
		if (this.#audioSource === 'sweep' && this.#sweepFadeNode) {
			source.connect(this.#sweepFadeNode);
		} else {
			source.connect(this.#bypassMatchNode);
		}
	}

	// --- Sweep cycle ---
	/**
	 * Schedule one cycle of the exponential frequency sweep on the live
	 * oscillator, plus a short gain fade at the start and end of the cycle
	 * so the from→to wraparound on loop doesn't pop. Calls itself recursively
	 * via setTimeout when {@link sweepLoop} is true.
	 */
	#scheduleSweepCycle(): void {
		const ctx = this.#audioContext;
		const osc = this.#oscillatorNode;
		const fade = this.#sweepFadeNode;
		if (!ctx || !osc || !fade) return;

		const now = ctx.currentTime;
		// exponentialRampToValueAtTime requires positive non-zero endpoints
		const from = Math.max(1, Math.min(20000, this.#sweepFromHz));
		const to = Math.max(1, Math.min(20000, this.#sweepToHz));
		// Floor at 0.5 s so the ramp is meaningful; cap at 60 s.
		const dur = Math.max(0.5, Math.min(60, this.#sweepDurationSec));
		const fadeMs = 0.005;

		const f = osc.frequency;
		f.cancelScheduledValues(now);
		f.setValueAtTime(from, now);
		f.exponentialRampToValueAtTime(to, now + dur);

		const g = fade.gain;
		g.cancelScheduledValues(now);
		g.setValueAtTime(0, now);
		g.linearRampToValueAtTime(1, now + fadeMs);
		g.setValueAtTime(1, now + Math.max(fadeMs, dur - fadeMs));
		g.linearRampToValueAtTime(0, now + dur);

		if (this.#sweepTimer) clearTimeout(this.#sweepTimer);
		this.#sweepTimer = setTimeout(
			() => {
				this.#sweepTimer = null;
				if (!this.#isPlaying) return;
				if (this.#sweepLoop) this.#scheduleSweepCycle();
				else this.stop();
			},
			Math.max(50, dur * 1000)
		);
	}

	#tickSweepDisplay = (): void => {
		if (!this.#isPlaying || this.#audioSource !== 'sweep' || !this.#oscillatorNode) {
			this.#sweepRafId = null;
			return;
		}
		this.#sweepCurrentHz = Math.round(this.#oscillatorNode.frequency.value);
		this.#sweepRafId = requestAnimationFrame(this.#tickSweepDisplay);
	};

	#stopSweep(): void {
		if (this.#sweepTimer) {
			clearTimeout(this.#sweepTimer);
			this.#sweepTimer = null;
		}
		if (this.#sweepRafId) {
			cancelAnimationFrame(this.#sweepRafId);
			this.#sweepRafId = null;
		}
		if (this.#sweepFadeNode) {
			try {
				this.#sweepFadeNode.disconnect();
			} catch {
				/* already disconnected */
			}
			this.#sweepFadeNode = null;
		}
	}

	#createNoiseNode(type: 'white' | 'pink'): AudioBufferSourceNode {
		const ctx = this.#getAudioContext();
		const bufferSize = 2 * ctx.sampleRate;
		const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
		const output = buffer.getChannelData(0);

		if (type === 'white') {
			for (let i = 0; i < bufferSize; i++) output[i] = Math.random() * 2 - 1;
		} else {
			let b0 = 0,
				b1 = 0,
				b2 = 0,
				b3 = 0,
				b4 = 0,
				b5 = 0,
				b6;
			for (let i = 0; i < bufferSize; i++) {
				const w = Math.random() * 2 - 1;
				b0 = 0.99886 * b0 + w * 0.0555179;
				b1 = 0.99332 * b1 + w * 0.0750759;
				b2 = 0.969 * b2 + w * 0.153852;
				b3 = 0.8665 * b3 + w * 0.3104856;
				b4 = 0.55 * b4 + w * 0.5329522;
				b5 = -0.7616 * b5 - w * 0.016898;
				b6 = w * 0.115926;
				output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
			}
		}

		const node = ctx.createBufferSource();
		node.buffer = buffer;
		node.loop = true;
		return node;
	}

	#tickTimeDisplay = (): void => {
		if (!this.#isPlaying || !this.#audioContext || !this.#audioBuffer) return;
		this.#currentTime = Math.min(
			this.#audioContext.currentTime - this.#startTime + this.#pausedAt,
			this.#audioBuffer.duration
		);
		this.#rafId = requestAnimationFrame(this.#tickTimeDisplay);
	};

	// The `$effect.root` below is intentionally never disposed — this singleton
	// lives for the page lifetime, so its reactive subscription mirrors that.
	#installFilterEffectRoot(): void {
		if (this.#filterEffectRootInstalled) return;
		this.#filterEffectRootInstalled = true;
		$effect.root(() => {
			// Declared before the chain rebuild below, so a rebuild in the same flush
			// already ramps to this pass's trim.
			$effect(() => {
				const db = abLoudnessTrimDb({
					enabled: eqHistoryStore.matchLoudness,
					a: eqHistoryStore.aEntry,
					b: eqHistoryStore.bEntry,
					live: { filters: eqStore.filters, preamp: this.#preampDb },
					fixedHeadroom: this.#fixedHeadroom
				});
				this.#abTrimLinear = Math.pow(10, db / 20);
				untrack(() => {
					if (!this.#bypassMatchNode) return;
					this.#rampGain(this.#bypassMatchNode.gain, this.#pathTrimLinear * this.#abTrimLinear);
				});
			});
			$effect(() => {
				track(
					eqStore.filters,
					eqStore.preamp,
					settingsStore.listeningHeadroom,
					// Both bypass sources — the local switch and the master toggle /
					// `\` key — must retrigger the chain rebuild.
					eqStore.isEnabled,
					this.#filtersEnabled,
					// A device taking over the EQ, or handing it back, rewires the chain too.
					devicePeqStore.playsEq,
					audioRangeStore.isFrequencySelectionMode,
					// Whether the range bandpass applies at all depends on the source.
					this.#audioSource
				);
				this.#updateFilters();
			});
			$effect(() => {
				const track = this.currentTrack;
				this.#media.setMetadata(this.title, track?.artist ?? '', track?.coverUrl ?? null);
			});
			// Previous is offered for any track: `#canGoPrevious` follows the display clock, which
			// stands still in a hidden tab, where the OS buttons are the ones in use.
			$effect(() => {
				this.#media.setTrackActions(
					this.#audioSource === 'file' && this.#trackIndex >= 0,
					this.#canGoNext
				);
			});
			// Range bounds change continuously while the user drags the graph
			// overlay — retune the existing biquads rather than re-entering
			// #updateFilters() and rebuilding every node in the chain.
			$effect(() => {
				this.#retuneRangeFilters(audioRangeStore.fromHz, audioRangeStore.toHz);
			});
		});
	}

	// Tone and sweep are gated by moving them rather than by filtering them, so both have to
	// follow the band when the user redraws the range on the graph. From the start, not from the
	// first play: the dock names the tone and the sweep's span before anything has played.
	constructor() {
		$effect.root(() => {
			$effect(() => {
				track(
					audioRangeStore.fromHz,
					audioRangeStore.toHz,
					audioRangeStore.isFrequencySelectionMode,
					this.#audioSource
				);
				this.#clampToneToRange();
				this.#syncSweepToRange();
			});
		});
	}

	// --- Playback ---
	play(): void {
		// A test signal can start loud: the volume warning first, once per page. Its Continue is a
		// click, so the AudioContext still starts from a user gesture.
		if (volumeWarning.ask(() => this.play())) return;
		this.#installFilterEffectRoot();
		// The effects above flush asynchronously, so a band drawn before the very
		// first play has not reached the tone/sweep fields yet — and the oscillator
		// below reads them synchronously. Applying them here means the first cycle
		// starts on the band rather than a cycle late.
		this.#clampToneToRange();
		this.#syncSweepToRange();

		const ctx = this.#getAudioContext();
		// `interrupted` is WebKit's, outside the standard AudioContextState union.
		const state = ctx.state as string;
		if (state === 'suspended' || state === 'interrupted') void ctx.resume();

		if (!this.#gainNode) {
			this.#gainNode = ctx.createGain();
			this.#gainNode.gain.value = this.#volume;
			this.#gainNode.connect(ctx.destination);
		}

		if (!this.#analyserNode) {
			this.#analyserNode = ctx.createAnalyser();
			this.#analyserNode.fftSize = 4096;
			this.#analyserNode.smoothingTimeConstant = 0.8;
			this.#analyserNode.connect(this.#gainNode);
			audioSpectrumStore.analyserNode = this.#analyserNode;
		}

		// All sources route into bypassMatchNode; #updateFilters() wires the
		// rest of the chain (filters or bypass) downstream.
		const sourceTarget = this.#ensureBypassMatchNode(ctx);
		this.#updateFilters();

		if (this.#audioSource === 'white' || this.#audioSource === 'pink') {
			this.#sourceNode = this.#createNoiseNode(this.#audioSource);
			this.#sourceNode.connect(sourceTarget);
			this.#sourceNode.start();
		} else if (this.#audioSource === 'tone') {
			this.#oscillatorNode = ctx.createOscillator();
			this.#oscillatorNode.type = 'sine';
			this.#oscillatorNode.frequency.value = this.#toneFreq;
			this.#oscillatorNode.connect(sourceTarget);
			this.#oscillatorNode.start();
		} else if (this.#audioSource === 'sweep') {
			this.#oscillatorNode = ctx.createOscillator();
			this.#oscillatorNode.type = 'sine';
			this.#oscillatorNode.frequency.value = Math.max(1, this.#sweepFromHz);
			// Insert a fade gain stage between oscillator and the rest of the
			// chain so the sweep can fade in/out at cycle boundaries.
			this.#sweepFadeNode = ctx.createGain();
			this.#sweepFadeNode.gain.value = 0;
			this.#oscillatorNode.connect(this.#sweepFadeNode);
			this.#sweepFadeNode.connect(sourceTarget);
			this.#oscillatorNode.start();
			this.#scheduleSweepCycle();
		} else if (this.#audioSource === 'file' && this.#audioBuffer) {
			this.#startFile(ctx, this.#audioBuffer);
		} else return;

		this.#startTime = ctx.currentTime;
		this.#isPlaying = true;
		this.#media.playing();
		this.#syncMediaPosition();

		// Both display loops bail out on `!#isPlaying`, so they can only start once it is set.
		if (this.#audioSource === 'file') this.#tickTimeDisplay();
		else if (this.#audioSource === 'sweep') this.#tickSweepDisplay();
	}

	pause(): void {
		if (!this.#isPlaying) return;
		// Only file playback resumes via #pausedAt, from the time it played: noise or a tone would
		// pollute the next resume position, and so would a track still decoding.
		if (this.#audioSource === 'file' && this.#sourceNode && this.#audioContext) {
			this.#pausedAt += this.#audioContext.currentTime - this.#startTime;
			// The display clock stops in a hidden tab, and nothing ticks it again while paused.
			this.#currentTime = Math.min(this.#pausedAt, this.#duration);
		}
		this.#stopSweep();
		this.#sourceNode?.stop();
		this.#sourceNode?.disconnect();
		this.#sourceNode = null;
		this.#oscillatorNode?.stop();
		this.#oscillatorNode?.disconnect();
		this.#oscillatorNode = null;
		this.#isPlaying = false;
		if (this.#rafId) {
			cancelAnimationFrame(this.#rafId);
			this.#rafId = null;
		}
		this.#media.paused();
		this.#syncMediaPosition();
	}

	stop(): void {
		this.pause();
		this.#pausedAt = 0;
		this.#currentTime = 0;
		this.#syncMediaPosition();
	}

	togglePlay(): void {
		if (!this.#audioSource) return;
		if (this.#isPlaying) this.pause();
		else this.play();
	}

	seekTo(targetTime: number): void {
		if (!this.#audioBuffer) return;
		const wasPlaying = this.#isPlaying;
		// A source started at the end would end at once and hand over to the next track, with the
		// slider's thumb still held.
		if (wasPlaying && targetTime > this.#audioBuffer.duration - SEEK_STEP_SEC) {
			this.stop();
			return;
		}
		if (wasPlaying && this.#sourceNode) {
			this.#sourceNode.stop();
			this.#sourceNode.disconnect();
			this.#sourceNode = null;
		}
		this.#pausedAt = targetTime;
		this.#currentTime = targetTime;
		if (wasPlaying) this.#startFile(this.#getAudioContext(), this.#audioBuffer);
		this.#syncMediaPosition();
	}

	#startFile(ctx: AudioContext, buffer: AudioBuffer): void {
		const source = ctx.createBufferSource();
		source.buffer = buffer;
		source.connect(this.#ensureBypassMatchNode(ctx));
		source.start(0, this.#pausedAt);
		// `stop()` fires `ended` too, a task later: only the source still playing has reached the end.
		source.onended = () => {
			if (source !== this.#sourceNode) return;
			if (this.#canGoNext) this.next();
			else this.stop();
		};
		this.#sourceNode = source;
		this.#startTime = ctx.currentTime;
	}

	// --- Track list ---

	/**
	 * Adds files at the end of the list, each batch in name order, up to {@link MAX_TRACKS}. The
	 * first file into an empty list becomes the current track.
	 */
	addFiles(files: readonly File[]): void {
		const added = [...files]
			.sort(compareFilePaths)
			.slice(0, MAX_TRACKS - this.#tracks.length)
			.map((file) => ({
				id: this.#nextTrackId++,
				file,
				title: file.name,
				artist: '',
				album: '',
				coverUrl: null
			}));
		if (files.length > added.length) {
			toast.warning(
				m.equalizer_player_tracks_left_out({ count: files.length - added.length, max: MAX_TRACKS })
			);
		}
		if (added.length === 0) return;
		this.#tracks = [...this.#tracks, ...added];
		if (this.#trackId === null) void this.#select(added[0].id);
		void this.#readTags(added);
	}

	/** Playback that was running goes on with the picked track. */
	selectTrack(id: number): void {
		if (id !== this.#trackId) void this.#select(id);
	}

	next(): void {
		if (this.#canGoNext) void this.#select(this.#tracks[this.#trackIndex + 1].id);
	}

	/** Back to the start of the track, or to the track before when it has only just begun. */
	previous(): void {
		if (this.#audioSource !== 'file') return;
		// From the audio clock, not `#currentTime`: the display clock stands still in a hidden tab.
		const elapsed =
			this.#isPlaying && this.#sourceNode && this.#audioContext
				? this.#audioContext.currentTime - this.#startTime
				: 0;
		if (this.#pausedAt + elapsed > RESTART_AFTER_SEC || this.#trackIndex === 0) this.seekTo(0);
		else if (this.#trackIndex > 0) void this.#select(this.#tracks[this.#trackIndex - 1].id);
	}

	/**
	 * The current track gives way as if it had ended: to the next one, or after the last, with a
	 * stop, to the one before.
	 */
	removeTrack(id: number): void {
		const index = this.#tracks.findIndex((t) => t.id === id);
		if (index < 0) return;
		const { coverUrl } = this.#tracks[index];
		if (coverUrl) URL.revokeObjectURL(coverUrl);
		this.#tracks = this.#tracks.filter((t) => t.id !== id);
		if (id !== this.#trackId) return;
		const next = this.#tracks.at(index);
		if (next) {
			void this.#select(next.id);
			return;
		}
		if (this.#audioSource === 'file') this.stop();
		const previous = this.#tracks.at(-1);
		if (previous) {
			void this.#select(previous.id);
		} else {
			this.#releaseBuffer();
			this.#trackId = null;
		}
	}

	/** Decodes the track and makes it current. The latest call wins. */
	async #select(id: number): Promise<void> {
		const track = this.#tracks.find((t) => t.id === id);
		if (!track) return;
		this.#releaseBuffer();
		this.#trackId = id;
		const seq = this.#loadSeq;
		// Skipping through the list queues a decode per track passed. Each waits its turn, and by
		// then all but the last have been superseded and decode nothing.
		const before = this.#decoding;
		let done = noop;
		this.#decoding = new Promise((resolve) => (done = resolve));
		let buffer: AudioBuffer;
		try {
			await before;
			if (seq !== this.#loadSeq) return;
			buffer = await this.#getAudioContext().decodeAudioData(await track.file.arrayBuffer());
		} catch (err) {
			if (seq !== this.#loadSeq) return;
			console.error('Failed to decode audio file', err);
			void this.#reportUndecodable(track.file);
			this.removeTrack(id);
			return;
		} finally {
			done();
		}
		if (seq !== this.#loadSeq) return;
		this.#audioBuffer = buffer;
		this.#duration = buffer.duration;
		this.#fileLoaded = true;
		if (this.#isPlaying && this.#audioSource === 'file') {
			this.#startFile(this.#getAudioContext(), buffer);
			this.#tickTimeDisplay();
		}
		this.#syncMediaPosition();
	}

	/**
	 * Lets the decoded track go, before the next one is decoded. A player that was playing stays
	 * playing, with nothing to play until {@link #select} has the next track decoded.
	 */
	#releaseBuffer(): void {
		this.#loadSeq++;
		if (this.#audioSource === 'file' && this.#sourceNode) {
			this.#sourceNode.stop();
			this.#sourceNode.disconnect();
			this.#sourceNode = null;
		}
		if (this.#rafId) {
			cancelAnimationFrame(this.#rafId);
			this.#rafId = null;
		}
		this.#audioBuffer = null;
		this.#fileLoaded = false;
		this.#duration = 0;
		this.#pausedAt = 0;
		this.#currentTime = 0;
		this.#syncMediaPosition();
	}

	/**
	 * Adds the file to the decode-error toast. A file that fails while the toast is on screen joins
	 * its count: a folder that this browser can't play would otherwise stack a toast per file. Once
	 * the toast is closed, the count starts again.
	 */
	async #reportUndecodable(file: File): Promise<void> {
		const undecodable = await undecodableFile(file);
		if (!toast.getActiveToasts().some((t) => t.id === UNDECODABLE_TOAST)) this.#undecodable = [];
		this.#undecodable.push(undecodable);
		toast.error(undecodableMessage(this.#undecodable), { id: UNDECODABLE_TOAST });
	}

	/** One file at a time. A file without tags, or one the reader can't parse, keeps its name. */
	async #readTags(tracks: readonly AudioTrack[]): Promise<void> {
		for (const { id, file } of tracks) {
			let tags: AudioTags;
			try {
				tags = await readAudioTags(file);
			} catch {
				continue;
			}
			const coverUrl = tags.cover && URL.createObjectURL(tags.cover);
			if (!this.#tracks.some((t) => t.id === id)) {
				// Removed while its tags were read.
				if (coverUrl) URL.revokeObjectURL(coverUrl);
				continue;
			}
			this.#tracks = this.#tracks.map((t) =>
				t.id === id
					? { ...t, title: tags.title || t.title, artist: tags.artist, album: tags.album, coverUrl }
					: t
			);
		}
	}

	// --- Media session (OS now-playing surfaces) ---

	#syncMediaPosition(): void {
		const buffer = this.#audioSource === 'file' ? this.#audioBuffer : null;
		if (!buffer) {
			this.#media.setPosition(null);
			return;
		}
		const elapsed =
			this.#isPlaying && this.#audioContext ? this.#audioContext.currentTime - this.#startTime : 0;
		this.#media.setPosition({ duration: buffer.duration, position: this.#pausedAt + elapsed });
	}
}

export const audioPlayerService = new AudioPlayerService();
