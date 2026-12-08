/**
 * The "preamp was lowered" toast: said once an edit has made Auto pull the preamp down.
 *
 * A service rather than part of `EqFilterList`: on a narrow Equalizer panel the list is mounted
 * only on its own tab, and an AutoEQ run or a History restore lowers the preamp from another.
 * Installed once from `AppShell.onMount`.
 */
import { untrack } from 'svelte';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { eqHistoryStore } from '#lib/stores/eq-history-store.svelte.js';
import { menuStore } from '#lib/stores/menu-store.svelte.js';
import { filtersMatch } from '#lib/utils/eq-snapshot.js';
import { toast } from './toast.js';
import * as m from '#lib/paraglide/messages.js';

/** Quiet time after the last edit before the toast may fire, ms. */
const SETTLE_MS = 800;

/**
 * Whether the live bands are an A/B pick's. Switching sides restores a
 * finished EQ, preamp and all, so the drop is the profile's own, not a
 * correction to an edit. Filters only: the stored preamp may be stale.
 */
function onCompareEntry(): boolean {
	const { aEntry, bEntry } = eqHistoryStore;
	return [aEntry, bEntry].some((e) => e !== null && filtersMatch(e, eqStore.filters));
}

class EqPreampToast {
	#installed = false;
	/**
	 * The preamp before the current burst of edits, or null when none is
	 * pending. A slider drag or a held arrow key moves the preamp dozens of
	 * times, so the toast waits for the edits to settle and compares where the
	 * burst ended with where it began: one toast per burst, and none for a burst
	 * that dipped and came back.
	 */
	#before: number | null = null;
	#timer: ReturnType<typeof setTimeout> | undefined;
	/** The last value seen, so the first pass after install starts no burst. */
	#last = 0;

	install(): void {
		if (this.#installed) return;
		this.#installed = true;
		this.#last = eqStore.preamp;
		$effect.root(() => {
			$effect(() => {
				const next = eqStore.preamp;
				if (next === this.#last) return;
				const before = this.#last;
				this.#last = next;
				// Only for edits made with the Equalizer open: a global undo or a uniPEQ change
				// that lands under another panel is not announced, and ends a burst still waiting,
				// which would otherwise report where that change left the preamp.
				if (untrack(() => menuStore.currentPanel) !== 'equalizer') {
					clearTimeout(this.#timer);
					this.#before = null;
					return;
				}
				this.#before ??= before;
				clearTimeout(this.#timer);
				this.#timer = setTimeout(() => this.#announce(), SETTLE_MS);
			});
		});
	}

	#announce(): void {
		const before = this.#before;
		this.#before = null;
		const now = eqStore.preamp;
		// Linked with uniPEQ's preamp fixed, the bands don't move it.
		const fixed = eqStore.linkedPreamp?.auto === false;
		if (before !== null && now < before - 0.05 && !fixed && !onCompareEntry()) {
			toast.info(m.eq_preamp_auto_reduced({ value: now.toFixed(1) }));
		}
	}

	/** Test-only: drop a pending burst and start from the preamp as it is now. */
	reset(): void {
		clearTimeout(this.#timer);
		this.#before = null;
		this.#last = eqStore.preamp;
	}
}

export const eqPreampToast = new EqPreampToast();
