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
	carrySiteFilters,
	resolveSiteFilters,
	siteFilterBand,
	siteFilterDefs,
	siteFilterEdit,
	siteFilterGain,
	siteFiltersIn,
	type EqSiteFilterDef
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

/**
 * `filters` folded onto the active constraint, as a bulk replace lands it. Its site filters take
 * only the gain projection, as in `updateBand`: they stay the admin's, flagged until Fit.
 */
function conformReplacement(filters: EQFilter[]): EQFilter[] {
	const sites = siteFiltersIn(filters, siteFilterDefs());
	const fixed = new Set(filters.filter((_, i) => sites.has(i)));
	return conformFilters(filters, eqConstraintsStore.profile, fixed);
}

// ─── Update a single filter ──────────────────────────────────────────────────

export class UpdateEqFilterCommand implements Command {
	readonly uuid = EQ_COMMAND_UUID;
	readonly #index: number;
	readonly #oldFilter: EQFilter;
	readonly #newFilter: EQFilter;

	/**
	 * @param index Filter index in eqStore.filters
	 * @param newFilter The full new filter state
	 * @param oldFilter The pre-edit filter state. Defaults to the current
	 *   `eqStore.filters[index]` at construction time. For drag/burst flows,
	 *   pass a pre-captured snapshot taken before any direct mutations so the
	 *   command represents the whole drag rather than its final mid-drag tick.
	 */
	constructor(index: number, newFilter: EQFilter, oldFilter?: EQFilter) {
		this.#index = index;
		const cur = oldFilter ?? filterAt(index);
		if (!cur) {
			throw new Error(`UpdateEqFilterCommand: index ${index} out of range`);
		}
		this.#oldFilter = { ...cur };
		this.#newFilter = { ...newFilter };
	}

	execute(_store: FRStoreWriteAPI): void {
		const next = this.#newFilter;
		eqStore.filters = eqStore.filters.map((f, i) => (i === this.#index ? next : f));
	}

	undo(_store: FRStoreWriteAPI): void {
		const prev = this.#oldFilter;
		eqStore.filters = eqStore.filters.map((f, i) => (i === this.#index ? prev : f));
	}
}

// ─── Add a filter ────────────────────────────────────────────────────────────

export class AddEqFilterCommand implements Command {
	readonly uuid = EQ_COMMAND_UUID;
	readonly #filter: EQFilter;
	#insertedIndex = -1;

	constructor(filter: EQFilter) {
		this.#filter = { ...filter };
	}

	execute(_store: FRStoreWriteAPI): void {
		this.#insertedIndex = eqStore.filters.length;
		eqStore.filters = [...eqStore.filters, { ...this.#filter }];
	}

	undo(_store: FRStoreWriteAPI): void {
		if (this.#insertedIndex < 0) return;
		eqStore.filters = eqStore.filters.filter((_, i) => i !== this.#insertedIndex);
	}
}

// ─── Remove a filter ─────────────────────────────────────────────────────────

export class RemoveEqFilterCommand implements Command {
	readonly uuid = EQ_COMMAND_UUID;
	readonly #index: number;
	#removed: EQFilter | null = null;

	constructor(index: number) {
		this.#index = index;
	}

	execute(_store: FRStoreWriteAPI): void {
		const target = filterAt(this.#index);
		if (!target) return;
		this.#removed = { ...target };
		eqStore.filters = eqStore.filters.filter((_, i) => i !== this.#index);
	}

	undo(_store: FRStoreWriteAPI): void {
		if (!this.#removed) return;
		const restored = this.#removed;
		const next = [...eqStore.filters];
		next.splice(this.#index, 0, restored);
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
		// Computed once, so a redo lands the same list even if the profile has gone since.
		this.#newFilters ??= conformFilters(
			this.#incoming ?? eqStore.filters.filter((f) => f.channel == null),
			eqConstraintsStore.profile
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

interface PendingBurst {
	capturedOld: EQFilter;
	timer: ReturnType<typeof setTimeout> | null;
}

class EqEditCoalescer {
	#pending = new Map<number, PendingBurst>();

	/**
	 * Apply a partial update directly to the store and arm a deferred commit.
	 * Repeated calls to the same band within {@link COALESCE_WINDOW_MS}
	 * extend the deadline and merge into a single history entry.
	 */
	updateBand(index: number, partial: Partial<EQFilter>): void {
		const cur = filterAt(index);
		if (!cur) return;

		let pending = this.#pending.get(index);
		if (!pending) {
			pending = { capturedOld: { ...cur }, timer: null };
			this.#pending.set(index, pending);
		} else if (pending.timer) {
			clearTimeout(pending.timer);
		}

		// Apply directly to the store — live preview without history churn.
		eqStore.updateBandAt(index, partial);

		pending.timer = setTimeout(() => this.flushBand(index), COALESCE_WINDOW_MS);
	}

	/** Force-commit any pending burst for one band (e.g. on drag-end). */
	flushBand(index: number): void {
		const entry = this.#pending.get(index);
		if (!entry) return;
		this.#pending.delete(index);
		if (entry.timer) clearTimeout(entry.timer);

		const final = filterAt(index);
		if (!final) return;
		if (eqFiltersEqual(entry.capturedOld, final)) return; // no-op burst

		const cmd = new UpdateEqFilterCommand(index, final, entry.capturedOld);
		commandHistory.execute(cmd, frStore);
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
 * The gain a site filter's band ends on: `projected`, the device's answer to `band.gain`, where
 * that is still inside the site's limits. A device step coarser than the site's can round past
 * them (3.3 onto a 0.5 grid is 3.5), so from there the site's steps are tried inward until the
 * device's answer fits. Null when the two share no gain.
 */
function siteGainOnDevice(
	index: number,
	band: EQFilter,
	def: EqSiteFilterDef,
	projected: number | null
): number | null {
	const { min, max, step } = filterGainRange(def);
	const inside = (gain: number) => gain >= min && gain <= max;
	if (projected === null || band.gain === null || inside(projected)) return projected;
	const inward = projected > max ? -step : step;
	const steps = Math.ceil((max - min) / step);
	for (let n = 1; n <= steps; n++) {
		const asked = Number((band.gain + n * inward).toFixed(3));
		if (asked < min || asked > max) break;
		const answer = projectInPlace(eqStore.filters, index, { ...band, gain: asked }).gain;
		if (answer !== null && inside(answer)) return answer;
	}
	return null;
}

// ─── Public API ──────────────────────────────────────────────────────────────

/** Whether a band leaves the curve untouched: disabled, or no gain yet. */
function isFlat(f: EQFilter): boolean {
	return !f.enabled || !f.gain;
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
	 * A site filter takes only its switch and its gain, on the admin's grid, and only the gain is
	 * projected: its type, frequency and Q stay the admin's, flagged until Fit moves them.
	 */
	updateBand(index: number, partial: Partial<EQFilter>): void {
		const cur = filterAt(index);
		if (!cur) return;
		const site = liveSiteFilters().get(index);
		const edit = site ? siteFilterEdit(site, partial) : partial;
		const merged: EQFilter = { ...cur, ...edit };
		const projected = projectInPlace(eqStore.filters, index, merged);
		const clamped = site
			? { ...merged, gain: siteGainOnDevice(index, merged, site, projected.gain) ?? cur.gain }
			: projected;
		// Translate the clamped result back into a partial diff so the coalescer
		// only commits what actually changed.
		const diff: Partial<EQFilter> = {};
		(Object.keys(edit) as (keyof EQFilter)[]).forEach((k) => {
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
	 * Put back a gain the band at `index` held, exactly: a field's Escape undoing its own steps.
	 * `updateBand` would move it onto the constraint's grid, or a site filter's, though the band
	 * held it before the steps.
	 */
	restoreBandGain(index: number, gain: number): void {
		const cur = filterAt(index);
		if (cur && cur.gain !== gain) coalescer.updateBand(index, { gain });
	},

	/** Whether the band at `index` is a site filter, which takes only its switch and its gain. */
	isSiteFilter(index: number): boolean {
		return liveSiteFilters().has(index);
	},

	/** The site filter the band at `index` is, for the gain range and step it keeps to. */
	siteFilterAt(index: number): EqSiteFilterDef | undefined {
		return liveSiteFilters().get(index);
	},

	/** `gain` as a site filter at `index` would take it, on its grid; null for an ordinary band. */
	siteGain(index: number, gain: number): number | null {
		const site = liveSiteFilters().get(index);
		return site ? siteFilterGain(site, gain) : null;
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
	 * Toggle the enabled state of a single band. Bypasses the burst coalescer
	 * so the toggle is always its own distinct undo entry, independent of any
	 * concurrent gain/freq drag.
	 */
	toggleBandEnabled(index: number, enabled: boolean): void {
		const pre = filterAt(index);
		if (!pre || pre.enabled === enabled) return;
		coalescer.flushAll();
		const cur = filterAt(index);
		if (!cur) throw new Error(`toggleBandEnabled: index ${index} out of range`);
		commandHistory.execute(new UpdateEqFilterCommand(index, { ...cur, enabled }, cur), frStore);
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
		commandHistory.execute(new AddEqFilterCommand(clamped), frStore);
		return true;
	},

	/**
	 * Append site filter `def` at 0 dB, for both ears, whatever channel is in view. Unlike `addBand`
	 * it is not projected: under a constraint it is flagged like any band, and Fit moves it. Returns
	 * whether it was added: not when the list holds it already, or when it would pass the band cap.
	 */
	addSiteFilter(def: EqSiteFilterDef): boolean {
		coalescer.flushAll();
		if ([...liveSiteFilters().values()].some((d) => d.id === def.id)) return false;
		const band = siteFilterBand(def);
		const max = eqConstraintsStore.maxBands;
		if (max > 0 && countBandsPerOutput([...eqStore.filters, band]) > max) return false;
		commandHistory.execute(new AddEqFilterCommand(band), frStore);
		return true;
	},

	/** Remove the band at `index`. Pushes immediately to history. */
	removeBand(index: number): void {
		coalescer.flushAll();
		commandHistory.execute(new RemoveEqFilterCommand(index), frStore);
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
		const next = conformFilters(eqStore.filters, profile);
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
