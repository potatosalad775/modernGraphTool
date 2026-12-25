import type { FRDataObject } from '#lib/types/data-types.js';
import type { FRStoreWriteAPI } from './command-history.svelte.js';
import {
	targetAdjustmentStore,
	type TargetAdjustment
} from '#lib/stores/target-adjustment-store.svelte.js';

/** One undoable step. It captures enough state to fully reverse its effect. */
export interface Command {
	execute(store: FRStoreWriteAPI): void;
	undo(store: FRStoreWriteAPI): void;
	/**
	 * Optional. Called by `CommandHistory.execute` *before* `execute` when the previous entry is the
	 * top of the stack and was recorded moments ago (`MERGE_WINDOW_MS`, never across an undo or redo).
	 * Return true to take over from `previous` — this command must then undo to where `previous`
	 * would have — and the history replaces `previous` with this command instead of pushing a
	 * second entry. Return false (the usual answer for another kind of command or target) to push.
	 */
	mergeWith?(previous: Command): boolean;
}

// ─── Add ─────────────────────────────────────────────────────────────────────

export class AddFRDataCommand implements Command {
	#frObject: FRDataObject;

	constructor(frObject: FRDataObject) {
		// Deep-copy so the command owns its data independently
		this.#frObject = structuredClone(frObject);
	}

	execute(store: FRStoreWriteAPI): void {
		store.set(this.#frObject.uuid, this.#frObject);
	}

	undo(store: FRStoreWriteAPI): void {
		store.delete(this.#frObject.uuid);
	}
}

// ─── Remove ──────────────────────────────────────────────────────────────────

export class RemoveFRDataCommand implements Command {
	#uuid: string;
	#snapshot: FRDataObject | null = null;

	constructor(uuid: string) {
		this.#uuid = uuid;
	}

	execute(store: FRStoreWriteAPI): void {
		this.#snapshot = store.get(this.#uuid);
		store.delete(this.#uuid);
	}

	undo(store: FRStoreWriteAPI): void {
		if (this.#snapshot) store.set(this.#uuid, this.#snapshot);
	}
}

// ─── Update fields ───────────────────────────────────────────────────────────

/**
 * Sets some of an item's fields, and puts their old values back on undo. Pass a field as explicit
 * `undefined` to clear it. One UI interaction is one command, so undo and redo move every field it
 * touched together.
 */
export class UpdateFieldsCommand implements Command {
	#uuid: string;
	#fields: Partial<FRDataObject>;
	#old: Partial<FRDataObject> | null = null;

	constructor(uuid: string, fields: Partial<FRDataObject>) {
		this.#uuid = uuid;
		this.#fields = structuredClone(fields);
	}

	execute(store: FRStoreWriteAPI): void {
		const data = store.get(this.#uuid);
		if (!data) return;
		const keys = Object.keys(this.#fields) as (keyof FRDataObject)[];
		this.#old = structuredClone(Object.fromEntries(keys.map((key) => [key, data[key]])));
		store.set(this.#uuid, { ...data, ...this.#fields });
	}

	undo(store: FRStoreWriteAPI): void {
		const data = store.get(this.#uuid);
		if (!data || !this.#old) return;
		store.set(this.#uuid, { ...data, ...this.#old });
	}
}

// ─── Apply target adjustment ─────────────────────────────────────────────────

/**
 * A target's rebuilt curve together with the slider record that produced it. Undo and redo move
 * both, so the sliders never show a value the curve doesn't: the record is replaced wholesale on
 * every edit, and the curve alone would leave it at the edited value. `undefined` for either
 * record means the target had none.
 */
export class ApplyTargetAdjustmentCommand implements Command {
	#uuid: string;
	#curve: UpdateFieldsCommand;
	#prev: TargetAdjustment | undefined;
	#next: TargetAdjustment | undefined;

	constructor(
		uuid: string,
		updated: FRDataObject,
		prev: TargetAdjustment | undefined,
		next: TargetAdjustment | undefined
	) {
		this.#uuid = uuid;
		this.#curve = new UpdateFieldsCommand(uuid, updated);
		this.#prev = prev && structuredClone(prev);
		this.#next = next && structuredClone(next);
	}

	execute(store: FRStoreWriteAPI): void {
		this.#curve.execute(store);
		targetAdjustmentStore.restore(this.#uuid, this.#next);
	}

	undo(store: FRStoreWriteAPI): void {
		this.#curve.undo(store);
		targetAdjustmentStore.restore(this.#uuid, this.#prev);
	}
}

// ─── Update y-offset ──────────────────────────────────────────────────────────

export class UpdateYOffsetCommand implements Command {
	#uuid: string;
	#newOffset: number;
	#oldOffset: number | null = null;
	/** The offset from before the burst this command took over, when `mergeWith` accepted one. */
	#inheritedOld: number | null = null;

	constructor(uuid: string, newOffset: number) {
		this.#uuid = uuid;
		this.#newOffset = newOffset;
	}

	execute(store: FRStoreWriteAPI): void {
		const data = store.get(this.#uuid);
		if (!data) return;
		this.#oldOffset = this.#inheritedOld ?? data.yOffset ?? 0;
		store.set(this.#uuid, { ...data, yOffset: this.#newOffset });
	}

	/**
	 * A held +/- button or an arrow-key run fires one command per tick; folding them into the entry
	 * before keeps one press-and-hold as one undo step. Same curve only.
	 */
	mergeWith(previous: Command): boolean {
		if (!(previous instanceof UpdateYOffsetCommand) || previous.#uuid !== this.#uuid) return false;
		if (previous.#oldOffset === null) return false;
		this.#inheritedOld = previous.#oldOffset;
		return true;
	}

	undo(store: FRStoreWriteAPI): void {
		const data = store.get(this.#uuid);
		if (!data || this.#oldOffset === null) return;
		store.set(this.#uuid, { ...data, yOffset: this.#oldOffset });
	}
}
