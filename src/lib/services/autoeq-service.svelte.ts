import { track } from '#lib/utils/track.js';
import { untrack } from 'svelte';
import { toast } from '#lib/services/toast.js';
import * as m from '#lib/paraglide/messages.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { settingsStore } from '#lib/stores/settings-store.svelte.js';
import { eqConstraintsStore } from '#lib/stores/eq-constraints-store.svelte.js';
import { eqCommands, type ReplaceEqFiltersCommand } from '#lib/services/eq-commands.js';
import { runAutoEQInWorker } from '#lib/workers/autoeq-client.js';
import {
	MAX_BANDS,
	keepInPlace,
	keptBands,
	planBands,
	type AutoEqRequest,
	type FallbackCause,
	type KeptBand
} from '#lib/workers/autoeq-request.js';
import { getConfigValue } from '#lib/utils/config.js';
import {
	countBandsPerOutput,
	indexedFiltersInScope,
	type EqChannelScope
} from '#lib/utils/eq-channel.js';
import { Equalizer, type EQFilter } from '#lib/utils/equalizer.js';
import { allowsShelves, envelopeOf, graphicBandsOf } from '#lib/utils/eq-constraint.js';
import { siteFilterDefs, siteFiltersIn } from './eq-site-filter.js';
import type { ParsedFRData } from '#lib/types/data-types.js';
import {
	eqSourceChannels,
	eqSourceRun,
	sameEqSourceSample,
	type EqSourceSample
} from '#lib/utils/eq-source.js';

/** Bands generated when the filter list is empty. Operator-overridable via
 *  `EQUALIZER.AUTOEQ_DEFAULT_BAND_COUNT`, which ships commented out. */
const DEFAULT_BAND_COUNT = 8;

/** How long auto-apply waits for input to settle — a typed "12000" is five edits. */
const AUTO_APPLY_DEBOUNCE_MS = 250;

/** Why auto-apply switched itself off. The TypeScript fallback has its own notice. */
export type AutoApplyStop = 'edited' | 'input' | 'preset';

type Points = [number, number][];

interface RunInputs {
	source: Points;
	target: Points;
	request: AutoEqRequest;
	/** `request` serialized, so two runs compare by value. */
	key: string;
}

/**
 * What one Run (or Recalculate) pinned down. Auto-apply re-runs against this,
 * never against the live panel state: the band count and the scope are the
 * ones the user ran with, so a tilt nudge doesn't grow the stack by the band
 * they just added, and switching the list to L doesn't start fitting that ear.
 */
interface Session {
	source: string;
	/** The run of a sample set fitted to, or null for its average. */
	sample: EqSourceSample | null;
	target: string;
	scope: EqChannelScope;
	/** Bands of types AutoEQ doesn't make: fitted around, and put back where they were. */
	kept: KeptBand[];
	/** The bands to fit, the kept ones not counted. */
	bandCount: number;
	presetId: string;
	/** The inputs behind the result on screen; null until the first one lands. */
	inputs: RunInputs | null;
	/** The array that result wrote — any other means someone else edited the list. */
	written: EQFilter[] | null;
	/** The undo entry auto-applied results fold into. */
	command: ReplaceEqFiltersCommand | null;
}

/**
 * Graphic mode fits too, now that the optimizer takes a bank with fc and Q
 * pinned: every band lands on its own slider instead of being fitted freely
 * and dragged onto the nearest one. Only the frequency and Q inputs go away
 * with it — the grid is the preset's, not the user's.
 */
export function activeGraphicBands(): { freq: number; q: number }[] {
	return graphicBandsOf(eqConstraintsStore.profile);
}

/**
 * The flat indices of the bands a run in `scope` replaces: the bucket's, less its site filters.
 * AutoEQ fits the source to the target without them, and they go on top of the result.
 */
function replacedIndices(scope: EqChannelScope): Set<number> {
	const sites = siteFiltersIn(eqStore.filters, siteFilterDefs());
	return new Set(
		indexedFiltersInScope(eqStore.filters, scope)
			.map(({ index }) => index)
			.filter((index) => !sites.has(index))
	);
}

/**
 * How many bands to ask the optimizer for. A non-empty stack still wins, so
 * "add five bands, then Run" keeps working as the way to pick a count by
 * hand; the default only covers the empty case, which used to resolve to a
 * single band and made AutoEQ look broken on first use. 0 when the bands the
 * run leaves alone already fill the preset's cap: a band fitted then would
 * push one of them, a site filter included, off the end of the list.
 */
function resolveBandCount(replaced: Set<number>, kept: KeptBand[]): number {
	// Counted within the bands being replaced — the shared bands aren't
	// candidates for a run scoped to one ear, so they must not set its size.
	let count = replaced.size - kept.length;
	if (count === 0) {
		const raw = getConfigValue('EQUALIZER.AUTOEQ_DEFAULT_BAND_COUNT');
		count = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : NaN;
		if (!(count >= 1)) count = DEFAULT_BAND_COUNT;
	}
	// `replaceFiltersInScope` trims to the preset cap anyway, and truncating an
	// 8-band solution to 5 fits worse than optimizing for 5 in the first place.
	// The budget is what the busiest output has left once the bands this run
	// won't touch, and the bands it keeps, are accounted for. Not on a graphic EQ: the run fills
	// the preset's own rows, and a site filter after them takes none.
	const max = eqConstraintsStore.maxBands;
	if (max > 0 && activeGraphicBands().length === 0) {
		const untouched = [
			...eqStore.filters.filter((_, i) => !replaced.has(i)),
			...kept.map((k) => k.filter)
		];
		count = Math.min(count, Math.max(0, max - countBandsPerOutput(untouched)));
	}
	// A preset saying "unlimited" still has to name a number here: every band
	// is three more variables for the solver, and past this the fit stops
	// being something a listener can tell apart.
	return Math.min(count, MAX_BANDS);
}

interface Range {
	min: number;
	max: number;
}

/** The widest range over the slots that take a peaking band, else over every slot. */
function peakingEnvelope(field: 'freq' | 'q' | 'gain'): Range | null {
	const profile = eqConstraintsStore.profile;
	return envelopeOf(profile, field, ['PK']) ?? envelopeOf(profile, field);
}

/** `asked` narrowed to what the preset allows; to `fallback` where the preset has no range. */
function intersect(asked: Range, allowed: Range | null, fallback: Range = asked): Range {
	const within = allowed ?? fallback;
	return { min: Math.max(asked.min, within.min), max: Math.min(asked.max, within.max) };
}

/**
 * What to ask the optimizer for, in its terms rather than the old engine's.
 *
 * The user's frequency window bounds where a band may *sit*; it is not the
 * band the error is scored over, which stays the whole axis. Those were one
 * number under the previous optimizer, which is why a narrow window used to
 * make the treble worse rather than merely unequalized. Everything here is
 * the intersection of what the user asked for and what the preset allows;
 * turboEQ intersects again with AutoEq's own defaults.
 */
function buildRequest(bandCount: number): AutoEqRequest {
	const opts = settingsStore.autoEqOptions;
	const profile = eqConstraintsStore.profile;
	const fit = opts.exactMatch ? 'exact' : 'autoeq';
	const graphicBands = activeGraphicBands();
	if (graphicBands.length > 0) {
		const gain = envelopeOf(profile, 'gain');
		return {
			kind: 'graphic',
			bands: graphicBands,
			gain: { min: gain?.min, max: gain?.max },
			fit
		};
	}

	// The envelope over every slot that takes a peaking band. A profile whose
	// slots differ (a shelf-only first band, a treble-only last one) is
	// narrowed per slot afterwards, when the result is folded onto it.
	const askedGain = { min: opts.gainMin, max: opts.gainMax };
	const peakGain = peakingEnvelope('gain');
	const fc = intersect({ min: opts.freqMin, max: opts.freqMax }, peakingEnvelope('freq'), {
		min: 20,
		max: 20000
	});
	const q = intersect({ min: opts.qMin, max: opts.qMax }, peakingEnvelope('q'));
	const gain = intersect(askedGain, peakGain);
	const limits = {
		minFc: fc.min,
		maxFc: fc.max,
		minQ: q.min,
		maxQ: q.max,
		minGain: gain.min,
		maxGain: gain.max
	};
	// A profile with nowhere to put a low and a high shelf gets none, whatever
	// the switch says.
	const shelvesAllowed = opts.useShelfFilter && allowsShelves(profile);
	const { peaking, shelves } = planBands(bandCount, shelvesAllowed);
	// Only where the shelves' gain window differs from the peaking bands'.
	const shelfGain = envelopeOf(profile, 'gain', ['LSC', 'HSC']);
	const ownShelfGain =
		shelves && shelfGain && (shelfGain.min !== peakGain?.min || shelfGain.max !== peakGain.max)
			? intersect(askedGain, shelfGain)
			: null;
	return {
		kind: 'parametric',
		peaking,
		shelves,
		limits,
		...(ownShelfGain
			? { shelfLimits: { ...limits, minGain: ownShelfGain.min, maxGain: ownShelfGain.max } }
			: {}),
		fit
	};
}

/**
 * Optimize against the channel the user is editing. In `BOTH` scope that
 * stays the average, which is what preserves the unit's natural L/R
 * imbalance; scoping to one ear is how you correct it instead.
 * A target measured as a single curve has no L/R, hence the AVG fallback.
 */
function channelPoints(channels: ParsedFRData | undefined, scope: EqChannelScope): Points {
	if (!channels) return [];
	const scoped = scope === 'BOTH' ? undefined : channels[scope];
	if (scoped) return scoped.data;
	return channels.AVG?.data ?? channels.L?.data ?? channels.R?.data ?? [];
}

const equalizer = new Equalizer();

/** The source as the kept bands leave it: what the fitted bands have to correct. */
function withKept(source: Points, kept: KeptBand[]): Points {
	const live = kept.map((k) => k.filter).filter((f) => f.enabled);
	if (!live.length) return source;
	return equalizer.applyFilters(source, live);
}

function collectInputs(session: Session): RunInputs | null {
	const sourceItem = frStore.get(session.source);
	const sourceChannels = sourceItem ? eqSourceChannels(sourceItem, session.sample) : undefined;
	const source = withKept(channelPoints(sourceChannels, session.scope), session.kept);
	const target = channelPoints(frStore.get(session.target)?.channels, session.scope);
	if (!source.length || !target.length) return null;
	const request = buildRequest(session.bandCount);
	return { source, target, request, key: JSON.stringify(request) };
}

/**
 * By value once identity differs. `TargetCustomizer` re-applies the stored
 * adjustment every time the Graph panel mounts, which hands the target fresh
 * arrays holding the same numbers — by identity alone, opening that panel
 * re-ran AutoEQ.
 */
function sameCurve(a: Points, b: Points): boolean {
	if (a === b) return true;
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		if (a[i][0] !== b[i][0] || a[i][1] !== b[i][1]) return false;
	}
	return true;
}

function sameInputs(a: RunInputs, b: RunInputs): boolean {
	return a.key === b.key && sameCurve(a.source, b.source) && sameCurve(a.target, b.target);
}

/**
 * AutoEQ runs, and the auto-apply loop that re-runs them.
 *
 * A service rather than component state because auto-apply has to outlive
 * the Equalizer panel: tilting the target from the Graph panel is the main
 * thing it exists for, and panels unmount on every switch. Its effects are
 * installed lazily, the first time auto-apply is switched on, and never
 * disposed.
 *
 * Auto-apply fails closed. Anything that makes the pinned run ambiguous — a
 * different device or target, a different preset, a hand edit to the list,
 * the slow fallback optimizer — switches it off and says why, rather than
 * guessing and overwriting someone's work.
 */
class AutoEqService {
	/** A manual run is in flight. Auto-applied runs don't set it — the button would flicker. */
	isRunning = $state(false);
	/**
	 * Why the last run did not come from turboEQ, or null when it did. Only
	 * `'unavailable'` hides the fit mode: a `'rejected'` run is often fixed by
	 * switching it.
	 */
	fallback = $state<FallbackCause | null>(null);
	/** The last run fitted nothing — turboEQ failed on a graphic EQ, which the fallback can't fit. */
	unfitted = $state(false);
	autoApply = $state(false);
	stopReason = $state<AutoApplyStop | null>(null);

	#session = $state.raw<Session | null>(null);
	/** Bumped when a result lands, so the trigger re-checks for input that moved meanwhile. */
	#landed = $state(0);
	#token = 0;
	#timer: ReturnType<typeof setTimeout> | null = null;
	#installed = false;

	/** The last run came from the TypeScript fallback, or from nothing at all. */
	get fellBack(): boolean {
		return this.fallback !== null;
	}

	/** A result for the current device and target is on screen, so Run means Recalculate. */
	get hasResult(): boolean {
		track(this.#landed);
		const session = this.#session;
		return (
			session?.inputs != null &&
			session.source === eqStore.sourcePhoneUUID &&
			sameEqSourceSample(session.sample, eqStore.sourceSample) &&
			session.target === eqStore.autoEqTargetUUID
		);
	}

	/**
	 * Run against the current panel state and pin it as the new session. Returns
	 * false when there is nothing to run against, after telling the user why.
	 */
	run(): boolean {
		const sourceUUID = eqStore.sourcePhoneUUID;
		const targetUUID = eqStore.autoEqTargetUUID;

		if (!sourceUUID || !targetUUID) {
			toast.error(m.equalizer_autoeq_select_source_and_target());
			return false;
		}
		if (!frStore.get(sourceUUID) || !frStore.get(targetUUID)) {
			toast.error(m.equalizer_autoeq_data_not_found());
			return false;
		}

		const scope = eqStore.channelScope;
		const replaced = replacedIndices(scope);
		// A graphic EQ's run fills its own fixed bands; there is nothing to keep beside them.
		const kept =
			activeGraphicBands().length > 0
				? []
				: keptBands(eqStore.filters.filter((_, i) => replaced.has(i)));
		const bandCount = resolveBandCount(replaced, kept);
		if (bandCount === 0) {
			toast.error(m.equalizer_filter_list_band_limit());
			return false;
		}
		const session: Session = {
			source: sourceUUID,
			sample: eqStore.sourceSample,
			target: targetUUID,
			scope,
			kept,
			bandCount,
			presetId: eqConstraintsStore.activeId,
			inputs: null,
			written: null,
			command: null
		};
		const inputs = collectInputs(session);
		if (!inputs) {
			toast.error(m.equalizer_autoeq_no_response_data());
			return false;
		}

		this.#cancelPending();
		this.#session = session;
		this.stopReason = null;
		this.isRunning = true;
		void this.#execute(inputs, session, false).finally(() => {
			if (this.#session === session) this.isRunning = false;
		});
		return true;
	}

	/** Switching on is a Recalculate that keeps going; switching off just stops. */
	setAutoApply(on: boolean): void {
		if (!on) {
			this.#stop(null);
			return;
		}
		if (this.fellBack) return;
		this.#install();
		if (this.run()) this.autoApply = true;
	}

	/** Forget the session and every flag. For specs, which share this singleton. */
	reset(): void {
		this.#stop(null);
		this.#session = null;
		this.isRunning = false;
		this.fallback = null;
		this.unfitted = false;
	}

	async #execute(inputs: RunInputs, session: Session, auto: boolean): Promise<void> {
		const token = ++this.#token;
		let outcome;
		try {
			outcome = await runAutoEQInWorker(inputs.source, inputs.target, inputs.request);
		} catch (err) {
			console.error('AutoEQ failed:', err);
			return;
		}
		// A newer run, a new session or a stop all supersede this answer.
		if (token !== this.#token || this.#session !== session) return;
		if (auto && !this.autoApply) return;

		this.fallback = outcome.engine === 'turboeq' ? null : (outcome.fallback ?? 'rejected');
		this.unfitted = outcome.engine === 'none';
		if (this.unfitted) {
			// Its empty list is not an answer; writing it would wipe the EQ.
			if (this.autoApply) this.#stop(null);
			this.#landed++;
			return;
		}
		// Scoped, so running AutoEQ on one ear doesn't wipe the shared bands
		// or the other ear's solution.
		const command = eqCommands.replaceFiltersInScope(
			keepInPlace(outcome.filters, session.kept),
			session.scope,
			auto ? session.command : null
		);
		session.command = command;
		session.written = eqStore.filters;
		session.inputs = inputs;
		// Nobody runs AutoEQ wanting the graph to stay put. An auto-applied run
		// is not asked for, though, so it leaves an A/B bypass alone.
		if (!auto) eqCommands.ensureEnabled();
		// Too slow to chase every nudge, and it has already said so.
		if (this.fellBack && this.autoApply) this.#stop(null);
		this.#landed++;
	}

	#stop(reason: AutoApplyStop | null): void {
		this.autoApply = false;
		this.stopReason = reason;
		this.#cancelPending();
	}

	#cancelPending(): void {
		if (this.#timer) clearTimeout(this.#timer);
		this.#timer = null;
		// Drops an auto-applied answer still in flight.
		this.#token++;
	}

	#schedule(session: Session): void {
		if (this.#timer) clearTimeout(this.#timer);
		this.#timer = setTimeout(() => {
			this.#timer = null;
			if (!this.autoApply || this.#session !== session) return;
			const inputs = collectInputs(session);
			if (inputs) void this.#execute(inputs, session, true);
		}, AUTO_APPLY_DEBOUNCE_MS);
	}

	#install(): void {
		if (this.#installed) return;
		this.#installed = true;

		$effect.root(() => {
			// Guard: switch off the moment the pinned run stops describing the panel.
			$effect(() => {
				if (!this.autoApply) return;
				const session = this.#session;
				// Read up front: `written` is null until the first result lands, and a
				// short-circuit there would leave the list untracked for good.
				const filters = eqStore.filters;
				let reason: AutoApplyStop | null = null;
				if (
					eqStore.sourcePhoneUUID !== session?.source ||
					!sameEqSourceSample(eqStore.sourceSample, session.sample) ||
					// A variant switch retires the fitted run; refitting would quietly
					// move the EQ onto the average instead.
					(session.sample && !eqSourceRun(frStore.get(session.source), session.sample)) ||
					eqStore.autoEqTargetUUID !== session.target ||
					!frStore.get(session.source) ||
					!frStore.get(session.target)
				) {
					reason = 'input';
				} else if (eqConstraintsStore.activeId !== session.presetId) {
					reason = 'preset';
				} else if (session.written && filters !== session.written) {
					// Adding, removing, dragging, undoing, importing — any of them.
					reason = 'edited';
				}
				if (reason) untrack(() => this.#stop(reason));
			});

			// Trigger: re-run when the curves or options behind the result change.
			// Deliberately blind to `eqStore.filters`, which every run writes.
			$effect(() => {
				track(this.#landed);
				if (!this.autoApply) return;
				const session = this.#session;
				if (!session?.inputs) return;
				const inputs = collectInputs(session);
				if (!inputs || sameInputs(inputs, session.inputs)) return;
				untrack(() => this.#schedule(session));
			});
		});
	}
}

export const autoEqService = new AutoEqService();
