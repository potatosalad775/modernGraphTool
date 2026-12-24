import type { Command } from './commands.js';
import type { FRStoreWriteAPI } from './command-history.svelte.js';
import { commandHistory } from './command-history.svelte.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import {
	DEFAULT_CONSTRAINT_ID,
	eqConstraintsStore
} from '#lib/stores/eq-constraints-store.svelte.js';
import { eqHistoryStore } from '#lib/stores/eq-history-store.svelte.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { eqFiltersEqual, type EQFilter } from '#lib/utils/equalizer.js';
import { filterGainRange } from '#lib/utils/filter-range.js';
import { assignSlots, conformFilters, projectFilter } from '#lib/utils/eq-constraint.js';
import { countBandsPerOutput } from '#lib/utils/eq-channel.js';
import type { EqChannelScope } from '#lib/utils/eq-channel.js';
import {
	TILT_PIVOT,
	carrySiteFilters,
	resolveSiteFilters,
	siteBandGains,
	siteFilterBands,
	siteFilterDefs,
	siteFilterGain,
	siteFilterGainIn,
	siteFilterGroups,
	siteFilterParts,
	siteFiltersIn,
	type EqSiteFilterDef,
	type SiteFilterGroup
} from './eq-site-filter.js';

/**
 * EQ-store commands — add/remove/update filter bands and bulk-replace the
 * filter list through the shared `commandHistory`. Each command implements
 * the FR `Command` interface but ignores the injected `FRStoreWriteAPI`
 * argument and mutates `eqStore` directly. The shared sentinel uuid
 * (`EQ_COMMAND_UUID`) lets consumers identify EQ-targeted commands without
 * a dedicated discriminator.
 *
 * Most user-visible filter edits should go through `eqCommands.*`. The
 * direct-mutation API on `eqStore` (addBand / removeBandAt / updateBandAt)
 * remains for boot-time restoration (url-provider) and tests, where the
 * change is not user-initiated and shouldn't enter undo history.
 */
export const EQ_COMMAND_UUID = '__eq__';

/** The band at `index`, or nothing when it is out of range. Not `.at()`: -1 must miss too. */
function filterAt(index: number): EQFilter | undefined {
	return eqStore.filters[index];
}

/** Which bands of the live list are site filters, by flat index (`siteFiltersIn`). */
function liveSiteFilters(): Map<number, EqSiteFilterDef> {
	return siteFiltersIn(eqStore.filters, siteFilterDefs());
}

/** The site filters of the live list, each with the flat index of its bands (`siteFilterGroups`). */
function liveSiteGroups(): SiteFilterGroup[] {
	return siteFilterGroups(eqStore.filters, siteFilterDefs());
}

/** The site filter the band at `index` is one of, with which of its bands it is. */
function siteBandAt(index: number): { group: SiteFilterGroup; part: number } | undefined {
	for (const group of liveSiteGroups()) {
		const part = group.indices.indexOf(index);
		if (part >= 0) return { group, part };
	}
	return undefined;
}

/**
 * `filters` folded onto the active constraint, as a bulk replace lands it. Its site filters take
 * only the gain projection, as in `updateBand`: they stay the admin's, flagged until Fit. A tilt
 * whose two shelves the fold left on different slopes comes out as two ordinary shelves.
 */
function conformReplacement(filters: EQFilter[]): EQFilter[] {
	const defs = siteFilterDefs();
	const sites = siteFiltersIn(filters, defs);
	const fixed = new Set(filters.filter((_, i) => sites.has(i)));
	return resolveSiteFilters(conformFilters(filters, eqConstraintsStore.profile, fixed), defs);
}

// ─── Update filters ──────────────────────────────────────────────────────────

/** One band of an update: where it is, and the band before and after. */
interface EqFilterChange {
	index: number;
	from: EQFilter;
	to: EQFilter;
}

/**
 * Update one band, or the bands of one site filter together. `from` is the band before the edit:
 * for drag/burst flows a snapshot taken before any direct mutation, so the command stands for the
 * whole drag rather than its final mid-drag tick.
 */
export class UpdateEqFiltersCommand implements Command {
	readonly uuid = EQ_COMMAND_UUID;
	readonly #changes: EqFilterChange[];

	constructor(changes: readonly EqFilterChange[]) {
		this.#changes = changes.map(({ index, from, to }) => ({
			index,
			from: { ...from },
			to: { ...to }
		}));
	}

	execute(_store: FRStoreWriteAPI): void {
		const next = new Map(this.#changes.map(({ index, to }) => [index, to]));
		eqStore.filters = eqStore.filters.map((f, i) => next.get(i) ?? f);
	}

	undo(_store: FRStoreWriteAPI): void {
		const prev = new Map(this.#changes.map(({ index, from }) => [index, from]));
		eqStore.filters = eqStore.filters.map((f, i) => prev.get(i) ?? f);
	}
}

// ─── Add filters ─────────────────────────────────────────────────────────────

/** Append one band, or the bands of one site filter. */
export class AddEqFiltersCommand implements Command {
	readonly uuid = EQ_COMMAND_UUID;
	readonly #filters: EQFilter[];
	#insertedIndex = -1;

	constructor(filters: readonly EQFilter[]) {
		this.#filters = filters.map((f) => ({ ...f }));
	}

	execute(_store: FRStoreWriteAPI): void {
		this.#insertedIndex = eqStore.filters.length;
		eqStore.filters = [...eqStore.filters, ...this.#filters.map((f) => ({ ...f }))];
	}

	undo(_store: FRStoreWriteAPI): void {
		if (this.#insertedIndex < 0) return;
		const end = this.#insertedIndex + this.#filters.length;
		eqStore.filters = eqStore.filters.filter((_, i) => i < this.#insertedIndex || i >= end);
	}
}

// ─── Remove filters ──────────────────────────────────────────────────────────

/** Remove one band, or the bands of one site filter. */
export class RemoveEqFiltersCommand implements Command {
	readonly uuid = EQ_COMMAND_UUID;
	readonly #indices: number[];
	#removed: [index: number, filter: EQFilter][] = [];

	constructor(indices: readonly number[]) {
		this.#indices = [...indices].sort((a, b) => a - b);
	}

	execute(_store: FRStoreWriteAPI): void {
		this.#removed = this.#indices.flatMap((index) => {
			const target = filterAt(index);
			return target ? [[index, { ...target }] as [number, EQFilter]] : [];
		});
		const gone = new Set(this.#indices);
		eqStore.filters = eqStore.filters.filter((_, i) => !gone.has(i));
	}

	undo(_store: FRStoreWriteAPI): void {
		const next = [...eqStore.filters];
		// Lowest first, so each band lands back on the index it left.
		for (const [index, filter] of this.#removed) next.splice(index, 0, filter);
		eqStore.filters = next;
	}
}

// ─── Bulk replace ─ AutoEQ result, file import, device pull, sort ─────────────

export class ReplaceEqFiltersCommand implements Command {
	readonly uuid = EQ_COMMAND_UUID;
	#newFilters: EQFilter[];
	#oldFilters: EQFilter[] | null = null;

	constructor(newFilters: EQFilter[]) {
		this.#newFilters = newFilters.map((f) => ({ ...f }));
	}

	execute(_store: FRStoreWriteAPI): void {
		this.#oldFilters = eqStore.filters.map((f) => ({ ...f }));
		eqStore.filters = this.#newFilters.map((f) => ({ ...f }));
	}

	undo(_store: FRStoreWriteAPI): void {
		if (!this.#oldFilters) return;
		eqStore.filters = this.#oldFilters.map((f) => ({ ...f }));
	}

	/**
	 * Swap in a newer result while keeping what undo restores. Only valid while
	 * this command is the latest in history — the caller checks that.
	 */
	amend(newFilters: EQFilter[]): void {
		this.#newFilters = newFilters.map((f) => ({ ...f }));
		eqStore.filters = this.#newFilters.map((f) => ({ ...f }));
	}
}

// ─── Apply EQ history snapshot ──────────────────────────────────────────────

/**
 * ApplyEqSnapshotCommand — apply a logged history snapshot's filters and
 * preamp as one undoable transition. Wraps ReplaceEqFiltersCommand and
 * also captures preamp so an A/B switch is fully reversible.
 */
export class ApplyEqSnapshotCommand implements Command {
	readonly uuid = EQ_COMMAND_UUID;
	readonly #newFilters: EQFilter[];
	readonly #newPreamp: number;
	#oldFilters: EQFilter[] | null = null;
	#oldPreamp = 0;

	constructor(filters: EQFilter[], preamp: number) {
		this.#newFilters = filters.map((f) => ({ ...f }));
		this.#newPreamp = preamp;
	}

	execute(_store: FRStoreWriteAPI): void {
		this.#oldFilters = eqStore.filters.map((f) => ({ ...f }));
		this.#oldPreamp = eqStore.preamp;
		eqStore.filters = this.#newFilters.map((f) => ({ ...f }));
		eqStore.preamp = this.#newPreamp;
	}

	undo(_store: FRStoreWriteAPI): void {
		if (!this.#oldFilters) return;
		eqStore.filters = this.#oldFilters.map((f) => ({ ...f }));
		eqStore.preamp = this.#oldPreamp;
	}
}

// ─── Apply a constraint, dropping per-ear bands ─────────────────────────────

/**
 * Make preset `id` the active constraint, removing the bands pinned to one ear (it drives both
 * ears with one list) and folding the rest onto it. Unlike a plain preset pick, the constraint
 * change is part of the command: undoing only the removal would bring per-ear bands back under a
 * restriction that can't hold them.
 *
 * With `filters` it lands that list instead of the current shared bands (a file import). The
 * constraint is set first, so the list is folded onto the new profile, never the one it replaces.
 */
export class ApplyConstraintCommand implements Command {
	readonly uuid = EQ_COMMAND_UUID;
	readonly #id: string;
	readonly #incoming: EQFilter[] | null;
	#prevId: string | null = null;
	#oldFilters: EQFilter[] | null = null;
	#newFilters: EQFilter[] | null = null;

	constructor(id: string, filters?: EQFilter[]) {
		this.#id = id;
		this.#incoming = filters ? filters.map((f) => ({ ...f })) : null;
	}

	execute(_store: FRStoreWriteAPI): void {
		this.#prevId = eqConstraintsStore.activeId;
		this.#oldFilters = eqStore.filters.map((f) => ({ ...f }));
		eqConstraintsStore.setActive(this.#id);
		// Computed once, so a redo lands the same list even if the profile has gone since. As in
		// `reclampToActiveConstraint`, a tilt the fold parted is two ordinary shelves.
		this.#newFilters ??= resolveSiteFilters(
			conformFilters(
				this.#incoming ?? eqStore.filters.filter((f) => f.channel == null),
				eqConstraintsStore.profile
			),
			siteFilterDefs()
		);
		eqStore.filters = this.#newFilters.map((f) => ({ ...f }));
	}

	undo(_store: FRStoreWriteAPI): void {
		if (!this.#oldFilters || this.#prevId === null) return;
		eqConstraintsStore.setActive(this.#prevId);
		eqStore.filters = this.#oldFilters.map((f) => ({ ...f }));
	}
}

// ─── Coalescing layer for rapid repeated edits ───────────────────────────────

const COALESCE_WINDOW_MS = 400;

/** A burst of edits to one band, or to the bands of one site filter: one history entry. */
interface PendingBurst {
	/** Each band of the burst as it was before it, by flat index. */
	capturedOld: Map<number, EQFilter>;
	timer: ReturnType<typeof setTimeout> | null;
}

class EqEditCoalescer {
	/** The burst each band is in. The bands of one site filter share theirs. */
	#pending = new Map<number, PendingBurst>();

	/**
	 * Apply a partial update directly to the store and arm a deferred commit.
	 * Repeated calls to the same band within {@link COALESCE_WINDOW_MS}
	 * extend the deadline and merge into a single history entry.
	 */
	updateBand(index: number, partial: Partial<EQFilter>): void {
		this.updateBands(new Map([[index, partial]]));
	}

	/** `updateBand` for several bands at once, as one history entry: the bands of a site filter. */
	updateBands(edits: ReadonlyMap<number, Partial<EQFilter>>): void {
		const indices = [...edits.keys()].filter((index) => filterAt(index));
		if (indices.length === 0) return;

		let pending = this.#pending.get(indices[0]);
		const same =
			pending?.capturedOld.size === indices.length &&
			indices.every((index) => pending?.capturedOld.has(index));
		if (!pending || !same) {
			// A burst over other bands ends here: an entry covers one set of bands.
			for (const index of indices) this.flushBand(index);
			pending = {
				capturedOld: new Map(indices.map((index) => [index, { ...eqStore.filters[index] }])),
				timer: null
			};
			for (const index of indices) this.#pending.set(index, pending);
		} else if (pending.timer) {
			clearTimeout(pending.timer);
		}

		// Apply directly to the store — live preview without history churn.
		eqStore.filters = eqStore.filters.map((f, i) => (edits.has(i) ? { ...f, ...edits.get(i) } : f));

		pending.timer = setTimeout(() => this.flushBand(indices[0]), COALESCE_WINDOW_MS);
	}

	/** Force-commit any pending burst the band at `index` is in (e.g. on drag-end). */
	flushBand(index: number): void {
		const entry = this.#pending.get(index);
		if (!entry) return;
		for (const i of entry.capturedOld.keys()) this.#pending.delete(i);
		if (entry.timer) clearTimeout(entry.timer);

		const changes = [...entry.capturedOld].flatMap(([i, from]) => {
			const to = filterAt(i);
			// A band that ended where it began is left out: a no-op burst commits nothing.
			return to && !eqFiltersEqual(from, to) ? [{ index: i, from, to }] : [];
		});
		if (changes.length === 0) return;

		commandHistory.execute(new UpdateEqFiltersCommand(changes), frStore);
	}

	/** Force-commit all pending bursts (e.g. on phone-source change). */
	flushAll(): void {
		for (const idx of [...this.#pending.keys()]) this.flushBand(idx);
	}

	/** Drop pending bursts without committing. Used when bands are bulk-replaced. */
	clear(): void {
		for (const entry of this.#pending.values()) {
			if (entry.timer) clearTimeout(entry.timer);
		}
		this.#pending.clear();
	}
}

const coalescer = new EqEditCoalescer();

/**
 * `band` projected onto the slot it would occupy at `index` of `filters` in the
 * active constraint. The slot is the one eqcaps' assignment gives it among the
 * bands of its output, so a band in a low-shelf-only slot stays a low shelf.
 */
function projectInPlace(filters: EQFilter[], index: number, band: EQFilter): EQFilter {
	const profile = eqConstraintsStore.profile;
	const list = [...filters];
	list[index] = band;
	return projectFilter(band, profile, assignSlots(list, profile)[index]);
}

/**
 * The gains the bands of a site filter end on with the filter asked to `gain`: the device's answer
 * for each band, where they are still one filter gain inside the site's limits. Null where they
 * are not, or a band has no answer.
 */
function siteAnswer(group: SiteFilterGroup, enabled: boolean, gain: number): number[] | null {
	const { def, indices } = group;
	const { min, max } = filterGainRange(def);
	const parts = siteFilterParts(def);
	const profile = eqConstraintsStore.profile;
	const asked = siteBandGains(def, gain);
	const list = [...eqStore.filters];
	for (const [part, index] of indices.entries()) {
		list[index] = { ...list[index], enabled, gain: asked[part] };
	}
	const slots = assignSlots(list, profile);
	const answers: number[] = [];
	for (const [part, index] of indices.entries()) {
		const answer = projectFilter(list[index], profile, slots[index]).gain;
		if (answer === null) return null;
		const held = answer / parts[part].per;
		if (held < min || held > max) return null;
		if (part > 0 && Math.abs(held - answers[0] / parts[0].per) > 1e-6) return null;
		answers.push(answer + 0);
	}
	return answers;
}

/**
 * The band gains a site filter at `from` ends on when asked to `gain`, on the active constraint.
 * A device step coarser than the site's can round past the site's limits (3.3 onto a 0.5 grid is
 * 3.5), and can round the two shelves of a tilt apart, so from there the site's steps around
 * `gain` are tried, nearest first, back towards `from` before onward: back alone would leave a
 * tilt that the device rounds apart at its first step stuck at 0. Null when no gain will do.
 */
function siteGainsOnDevice(
	group: SiteFilterGroup,
	enabled: boolean,
	from: number,
	gain: number
): number[] | null {
	const direct = siteAnswer(group, enabled, gain);
	if (direct || gain === from) return direct;
	const { min, max, step } = filterGainRange(group.def);
	const onward = gain > from ? step : -step;
	const steps = Math.ceil((max - min) / step);
	for (let n = 1; n <= steps; n++) {
		for (const moved of [gain - n * onward, gain + n * onward]) {
			const asked = Number(moved.toFixed(3));
			if (asked < min || asked > max || (asked - from) * onward <= 0) continue;
			const answer = siteAnswer(group, enabled, asked);
			if (answer) return answer;
		}
	}
	return null;
}

/** A site `TILT` in the band list, as the graph draws it. */
export interface SiteTilt {
	def: EqSiteFilterDef;
	/** The flat index of each of its shelves. */
	indices: number[];
	enabled: boolean;
	/** In dB/oct. */
	slope: number;
	/** The frequency the slope leaves alone, in Hz. */
	pivot: number;
}

// ─── Public API ──────────────────────────────────────────────────────────────

/** Whether a band leaves the curve untouched: disabled, or no gain yet. */
function isFlat(f: EQFilter): boolean {
	return !f.enabled || !f.gain;
}

/**
 * Edit a site filter: its switch, its gain (in its own unit, dB or dB/oct), or both. Every band of
 * it moves together, as one undo entry. Only the gain is projected onto the active constraint: its
 * type, frequency and Q stay the admin's, flagged until Fit moves them.
 */
function updateSiteFilter(
	group: SiteFilterGroup,
	edit: { enabled?: boolean; gain?: number }
): void {
	const { def, indices } = group;
	const enabled = edit.enabled ?? eqStore.filters[indices[0]].enabled;
	const from = siteFilterGainIn(eqStore.filters, group);
	const gains =
		edit.gain === undefined
			? null
			: siteGainsOnDevice(group, enabled, from, siteFilterGain(def, edit.gain));
	const edits = new Map<number, Partial<EQFilter>>();
	let changed = false;
	for (const [part, index] of indices.entries()) {
		const cur = eqStore.filters[index];
		const diff: Partial<EQFilter> = {};
		if (enabled !== cur.enabled) diff.enabled = enabled;
		if (gains && gains[part] !== cur.gain) diff.gain = gains[part];
		changed ||= Object.keys(diff).length > 0;
		// Every band of the filter, changed or not: its burst is the one set, whichever band moved.
		edits.set(index, diff);
	}
	if (!changed) return;
	const wasFlat = eqStore.filters.every(isFlat);
	coalescer.updateBands(edits);
	// As in `updateBand`: the first gain on an all-flat list switches the EQ on.
	if (wasFlat && !eqStore.filters.every(isFlat)) eqCommands.ensureEnabled();
}

export const eqCommands = {
	/**
	 * Update a single filter band. Repeated calls to the same band within
	 * ~400 ms coalesce into a single undo entry. Drag/scroll/slider flows
	 * should call this and then `flushBand(index)` on release.
	 *
	 * The partial is projected onto the band's slot in the active constraint
	 * before application — out-of-range entries get pinned to the bound (or
	 * the nearest grid step / listed value) rather than silently letting the
	 * store hold a value the target can't take.
	 *
	 * A band of a site filter takes only its switch and its gain, on the admin's grid
	 * (`updateSiteFilter`), and the filter's other band, where it has one, follows it.
	 */
	updateBand(index: number, partial: Partial<EQFilter>): void {
		const cur = filterAt(index);
		if (!cur) return;
		const site = siteBandAt(index);
		if (site) {
			const { per } = siteFilterParts(site.group.def)[site.part];
			updateSiteFilter(site.group, {
				enabled: partial.enabled,
				gain: partial.gain == null ? undefined : partial.gain / per
			});
			return;
		}
		const merged: EQFilter = { ...cur, ...partial };
		const clamped = projectInPlace(eqStore.filters, index, merged);
		// Translate the clamped result back into a partial diff so the coalescer
		// only commits what actually changed.
		const diff: Partial<EQFilter> = {};
		(Object.keys(partial) as (keyof EQFilter)[]).forEach((k) => {
			if (clamped[k] !== cur[k]) (diff[k] as unknown) = clamped[k];
		});
		// Also include any field that projection moved beyond the original partial
		// (e.g. a type change onto a slot whose Q is locked).
		(['type', 'freq', 'q', 'gain'] as (keyof EQFilter)[]).forEach((k) => {
			if (clamped[k] !== cur[k] && diff[k] === undefined) {
				(diff[k] as unknown) = clamped[k];
			}
		});
		if (Object.keys(diff).length === 0) return;
		const wasFlat = eqStore.filters.every(isFlat);
		coalescer.updateBand(index, diff);
		// The first gain on an all-flat list is a fresh start, like the first band added to an
		// empty one: a picked graphic preset leaves its bands flat, never an empty list.
		if (wasFlat && !isFlat(clamped)) eqCommands.ensureEnabled();
	},

	/**
	 * Set the gain of the site filter the band at `index` is one of, in the filter's own unit: dB,
	 * or dB/oct for a tilt. Coalesced like `updateBand`.
	 */
	setSiteFilterGain(index: number, gain: number): void {
		const site = siteBandAt(index);
		if (site) updateSiteFilter(site.group, { gain });
	},

	/**
	 * Put back the gains the bands at `indices` held, exactly: a field's Escape undoing its own
	 * steps. `updateBand` would move them onto the constraint's grid, or a site filter's, though the
	 * bands held them before the steps.
	 */
	restoreBandGains(indices: readonly number[], gains: readonly (number | null)[]): void {
		if (indices.every((index, i) => filterAt(index)?.gain === gains[i])) return;
		coalescer.updateBands(new Map(indices.map((index, i) => [index, { gain: gains[i] }])));
	},

	/** Whether the band at `index` is a site filter's, which takes only its switch and its gain. */
	isSiteFilter(index: number): boolean {
		return liveSiteFilters().has(index);
	},

	/**
	 * `gain` as the band at `index` would take it as a site filter's, on the filter's grid; null for
	 * an ordinary band.
	 */
	siteGain(index: number, gain: number): number | null {
		const site = siteBandAt(index);
		if (!site) return null;
		const { def } = site.group;
		const { per } = siteFilterParts(def)[site.part];
		return siteBandGains(def, siteFilterGain(def, gain / per))[site.part];
	},

	/** The site filters that are a tilt, on or off, in list order. */
	siteTilts(): SiteTilt[] {
		return liveSiteGroups()
			.filter(({ def }) => def.type === 'TILT')
			.map((group) => ({
				def: group.def,
				indices: group.indices,
				enabled: eqStore.filters[group.indices[0]].enabled,
				slope: siteFilterGainIn(eqStore.filters, group),
				pivot: TILT_PIVOT
			}));
	},

	/** The gain step of the band at `index` as a site filter's, in dB; null for an ordinary band. */
	siteGainStep(index: number): number | null {
		const site = siteBandAt(index);
		if (!site) return null;
		const { def } = site.group;
		return Math.abs(siteBandGains(def, filterGainRange(def).step)[site.part]);
	},

	/** Force-commit any pending burst for `index` (no-op if none pending). */
	flushBand(index: number): void {
		coalescer.flushBand(index);
	},

	/** Force-commit all pending bursts. */
	flushAll(): void {
		coalescer.flushAll();
	},

	/**
	 * Switch the master EQ toggle on because the user just did something that
	 * only makes sense with EQ live — importing a filter file, running AutoEQ,
	 * pulling a device's PEQ, or adding the first band to an empty stack.
	 * Without this the action lands silently and the graph never moves.
	 *
	 * Deliberately **not** a command: undo restores filters, not toggle state.
	 * And deliberately not called from `replaceFilters`, which undo/redo, the
	 * sort button and the History & Compare A/B switch all route through —
	 * re-enabling EQ on an undo would be worse than the problem it fixes.
	 *
	 * Editing an existing band is not on the list either, except the first
	 * edit that gives an all-flat list some gain (`updateBand`), which is the
	 * same fresh start as a first band. Toggling EQ off to compare against the
	 * raw curve while tweaking is a real workflow, and re-enabling under the
	 * user there would fight them on every keystroke.
	 */
	ensureEnabled(): void {
		// Mid-hold of the momentary A/B key, `setEnabled` sets the post-release state instead.
		eqStore.setEnabled(true);
	},

	/**
	 * Toggle the enabled state of a single band, or of a site filter by any band of it. Bypasses
	 * the burst coalescer so the toggle is always its own distinct undo entry, independent of any
	 * concurrent gain/freq drag.
	 */
	toggleBandEnabled(index: number, enabled: boolean): void {
		const pre = filterAt(index);
		if (!pre || pre.enabled === enabled) return;
		coalescer.flushAll();
		const changes = (siteBandAt(index)?.group.indices ?? [index]).map((i) => {
			const from = eqStore.filters[i];
			return { index: i, from, to: { ...from, enabled } };
		});
		commandHistory.execute(new UpdateEqFiltersCommand(changes), frStore);
	},

	/**
	 * Append a new filter band. Pushes immediately to history. The filter
	 * is projected onto its slot in the active constraint, and the call is
	 * rejected (no command pushed) if it would exceed the band cap.
	 * Returns whether the band was added.
	 */
	addBand(filter: EQFilter): boolean {
		coalescer.flushAll();
		const max = eqConstraintsStore.maxBands;
		// Counted per output: a shared band costs a slot on both ears, an L-only
		// band only on the left. Same number as `filters.length` until the user
		// pins a band to one ear.
		if (max > 0 && countBandsPerOutput([...eqStore.filters, filter]) > max) return false;
		const next = [...eqStore.filters, filter];
		const clamped = projectInPlace(next, next.length - 1, filter);
		commandHistory.execute(new AddEqFiltersCommand([clamped]), frStore);
		return true;
	},

	/**
	 * Append site filter `def` at 0, for both ears, whatever channel is in view: one band, or the
	 * two shelves of a tilt as one undo entry. Unlike `addBand` it is not projected: under a
	 * constraint it is flagged like any band, and Fit moves it. Returns whether it was added: not
	 * when the list holds it already, or when it would pass the band cap.
	 */
	addSiteFilter(def: EqSiteFilterDef): boolean {
		coalescer.flushAll();
		if (liveSiteGroups().some((group) => group.def.id === def.id)) return false;
		const bands = siteFilterBands(def);
		const max = eqConstraintsStore.maxBands;
		if (max > 0 && countBandsPerOutput([...eqStore.filters, ...bands]) > max) return false;
		commandHistory.execute(new AddEqFiltersCommand(bands), frStore);
		return true;
	},

	/**
	 * Remove the band at `index`, and with a band of a site filter the rest of that filter. Pushes
	 * immediately to history.
	 */
	removeBand(index: number): void {
		coalescer.flushAll();
		const indices = siteBandAt(index)?.group.indices ?? [index];
		commandHistory.execute(new RemoveEqFiltersCommand(indices), frStore);
	},

	/**
	 * Replace the entire filter list (sort, import, AutoEQ, device pull).
	 * Pushes immediately to history. Discards any pending burst-coalesced
	 * mid-edits since they would point at indices in the old list.
	 *
	 * The new list is folded onto the active constraint and trimmed to its
	 * band cap, so importing more filters than the preset allows drops the
	 * trailing rows rather than leaving them in an invalid state.
	 */
	replaceFilters(filters: EQFilter[]): void {
		coalescer.clear();
		const clamped = conformReplacement(filters);
		commandHistory.execute(new ReplaceEqFiltersCommand(clamped), frStore);
	},

	/**
	 * Replace only one channel bucket, leaving the other two untouched.
	 *
	 * AutoEQ and any other bulk producer has to go through this rather than
	 * `replaceFilters`: running AutoEQ on the left ear should not delete the
	 * shared bands or the right ear's. The incoming filters are stamped with
	 * the scope's channel, so a producer stays channel-blind and just hands
	 * over the bands it computed.
	 *
	 * Still one command, so it is one undo entry. In `BOTH` scope with no
	 * per-channel bands present it is exactly `replaceFilters`.
	 *
	 * Site filters stay too, after the shared bands: AutoEQ fits without them,
	 * and they go on top of what it fits.
	 *
	 * `amend` folds the result into an earlier replace instead of pushing a new
	 * entry, as long as that one is still the latest in history. AutoEQ's
	 * auto-apply re-runs on every tilt nudge, and an undo entry per nudge would
	 * bury everything else; this way one undo returns to before AutoEQ ran.
	 */
	replaceFiltersInScope(
		filters: EQFilter[],
		scope: EqChannelScope,
		amend?: ReplaceEqFiltersCommand | null
	): ReplaceEqFiltersCommand {
		const channel = scope === 'BOTH' ? undefined : scope;
		const stamped = filters.map((f) => ({ ...f, channel }));
		const sites = liveSiteFilters();
		const others = eqStore.filters.filter((f, i) =>
			scope === 'BOTH' ? f.channel != null || sites.has(i) : f.channel !== scope
		);
		const shared = others.filter((f) => f.channel == null);
		// Rebuilt in bucket order (shared, then L, then R) so the flat array's
		// order keeps matching what the scoped list shows.
		const next = [
			...(scope === 'BOTH' ? [...stamped, ...shared] : shared),
			...(scope === 'L' ? stamped : others.filter((f) => f.channel === 'L')),
			...(scope === 'R' ? stamped : others.filter((f) => f.channel === 'R'))
		];
		coalescer.clear();
		const clamped = conformReplacement(next);
		if (amend && commandHistory.isLatest(amend)) {
			amend.amend(clamped);
			return amend;
		}
		const command = new ReplaceEqFiltersCommand(clamped);
		commandHistory.execute(command, frStore);
		return command;
	},

	/**
	 * Take the list the uniPEQ link holds (`link-service.svelte.ts`). Not folded onto the
	 * constraint: uniPEQ already projected it onto its device's slots, and a fold here that came out
	 * different would go straight back to uniPEQ as an edit.
	 *
	 * A remote change is one undo step: `amend` folds the rest of the same burst into it while it
	 * is still the latest entry. A `fresh` list (uniPEQ read its device, or switched preset) is an
	 * undo barrier, so history is cleared: undoing past it would hand the device another device's
	 * or preset's bands.
	 *
	 * The link carries plain bands, so a site filter that is still the same band stays one.
	 */
	adoptLinked(
		linked: EQFilter[],
		{ amend, fresh = false }: { amend?: ReplaceEqFiltersCommand | null; fresh?: boolean } = {}
	): ReplaceEqFiltersCommand | null {
		const filters = carrySiteFilters(eqStore.filters, linked, siteFilterDefs());
		coalescer.clear();
		if (fresh) {
			eqStore.filters = filters.map((f) => ({ ...f }));
			commandHistory.clear();
			return null;
		}
		if (amend && commandHistory.isLatest(amend)) {
			amend.amend(filters);
			return amend;
		}
		const command = new ReplaceEqFiltersCommand(filters);
		commandHistory.execute(command, frStore);
		return command;
	},

	/**
	 * Apply a history snapshot's filters + preamp as one undoable command.
	 * Used by the History & Compare UI's A/B switch. Skips when the live
	 * bands, which of them are site filters, and the preamp already match
	 * the snapshot. A bookmark can outlive the site filters it was saved with: those
	 * bands come back as ordinary ones.
	 */
	applySnapshot(saved: EQFilter[], preamp: number): void {
		const filters = resolveSiteFilters(saved, siteFilterDefs());
		coalescer.flushAll();
		const sites = liveSiteFilters();
		const sameLength = eqStore.filters.length === filters.length;
		const samePreamp = eqStore.preamp === preamp;
		const sameContent =
			sameLength &&
			filters.every(
				(f, i) => eqFiltersEqual(eqStore.filters[i], f) && sites.get(i)?.id === f.siteFilter
			);
		if (samePreamp && sameContent) return;
		eqHistoryStore.suppressNext();
		commandHistory.execute(new ApplyEqSnapshotCommand(filters, preamp), frStore);
	},

	/**
	 * Fold every existing filter onto the active constraint and push the
	 * result as one undoable command. Called when the user picks a preset, and
	 * by "Fit to device" — folds in place rather than rejecting changes. It
	 * never adds bands: device slots the list leaves empty are filled flat at
	 * push time, from the device's own preset (`device-peq/push-plan.ts`).
	 * Returns whether anything changed.
	 */
	reclampToActiveConstraint(): boolean {
		coalescer.clear();
		const profile = eqConstraintsStore.profile;
		// A tilt with a shelf the fold moved is no tilt: its other shelf becomes an ordinary band too.
		const next = resolveSiteFilters(conformFilters(eqStore.filters, profile), siteFilterDefs());
		// Skip if nothing actually changes.
		if (
			next.length === eqStore.filters.length &&
			next.every((f, i) => eqFiltersEqual(f, eqStore.filters[i]))
		) {
			return false;
		}
		commandHistory.execute(new ReplaceEqFiltersCommand(next), frStore);
		return true;
	},

	/**
	 * Land an imported file's bands, as one undo entry. An imported parametric file is authored
	 * without a device in mind, so a limiting restriction is dropped first rather than folding the
	 * bands onto it; that drop is part of the entry, so undo brings back the old bands _and_ the
	 * restriction, and redo re-applies both. With no restriction in force it is `replaceFilters`.
	 *
	 * Does not call `ensureEnabled()` — the caller does, right after (see there).
	 */
	importFilters(filters: EQFilter[]): void {
		if (!eqConstraintsStore.isLimiting) {
			eqCommands.replaceFilters(filters);
			return;
		}
		coalescer.clear();
		commandHistory.execute(new ApplyConstraintCommand(DEFAULT_CONSTRAINT_ID, filters), frStore);
	},

	/** Activate preset `id` and drop the per-ear bands it can't hold, as one undo entry. */
	applyConstraintDroppingPerChannel(id: string): void {
		coalescer.clear();
		commandHistory.execute(new ApplyConstraintCommand(id), frStore);
	},

	/** Remove every band pinned to one ear, as one undo entry. */
	removePerChannelBands(): void {
		coalescer.clear();
		const next = eqStore.filters.filter((f) => f.channel == null);
		if (next.length === eqStore.filters.length) return;
		commandHistory.execute(new ReplaceEqFiltersCommand(next), frStore);
	}
};
