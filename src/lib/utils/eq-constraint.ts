import {
	assign,
	domainBounds,
	isKnownType,
	isGraphic,
	project,
	resolveSlot,
	validateList,
	validateProfile,
	type Domain,
	type EffectiveSlot,
	type Filter,
	type FilterType,
	type Profile
} from '@potatosalad775/eqcaps-core';
import { usesGain, type EQFilter } from './equalizer.js';
import {
	countBandsPerOutput,
	hasPerChannelFilters,
	indexedEffectiveFilters,
	trimToBandsPerOutput
} from './eq-channel.js';
import { isRecord } from './type-guards.js';

/**
 * Pure helpers between the app's `EQFilter` list and an eqcaps `Profile`.
 *
 * The engine (`fit`, `validateList`, `resolveSlot`, `project`) is eqcaps core's; this module only
 * translates. Two things need translating:
 *
 * - **Types.** The app writes `LSQ`/`HSQ`, eqcaps (Equalizer APO codes) `LSC`/`HSC`; every other
 *   eqcaps v1 type is spelled the same. An `x-` type has no app row.
 * - **Lists.** A profile describes one output's slots. With per-channel bands each ear realizes
 *   the shared bands plus its own, so every check runs once per ear.
 *
 * The store is the source of truth; everything here is stateless.
 */

// ─── Types ──────────────────────────────────────────────────────────────────

/** App type → eqcaps type. */
export function toCapsType(type: EQFilter['type']): FilterType {
	if (type === 'LSQ') return 'LSC';
	if (type === 'HSQ') return 'HSC';
	return type;
}

/** eqcaps type → app type, or null for a type the app has no row for (an `x-` type). */
export function fromCapsType(type: FilterType): EQFilter['type'] | null {
	if (type === 'LSC') return 'LSQ';
	if (type === 'HSC') return 'HSQ';
	return isKnownType(type) ? type : null;
}

/** A complete band in eqcaps units, or null while any field is still unset. */
export function toCapsFilter(f: EQFilter): Filter | null {
	if (f.freq == null || f.q == null || f.gain == null) return null;
	return { type: toCapsType(f.type), freq: f.freq, q: f.q, gain: f.gain };
}

/** A filter read from a device or produced by `fit`, or null for a type the app can't hold. */
export function fromCapsFilter(f: Filter): EQFilter | null {
	const type = fromCapsType(f.type);
	if (!type) return null;
	return { enabled: true, type, freq: f.freq, q: f.q, gain: usesGain(type) ? f.gain : 0 };
}

/** The app types a slot accepts, in the slot's preference order. */
export function appTypesOf(types: readonly FilterType[]): EQFilter['type'][] {
	const out: EQFilter['type'][] = [];
	for (const t of types) {
		const app = fromCapsType(t);
		if (app && !out.includes(app)) out.push(app);
	}
	return out;
}

// ─── Building profiles ──────────────────────────────────────────────────────

const APP_META: Profile['meta'] = { status: 'maintainer-verified', sources: [] };

/** A software profile whose every slot is the same — the shape of every non-device preset. */
export function uniformProfile(opts: {
	id: string;
	model: string;
	bandCount: number | null;
	types?: FilterType[];
	freq: Domain;
	q: Domain;
	gain: Domain;
}): Profile {
	return {
		schemaVersion: '1.0',
		id: opts.id,
		kind: 'software',
		device: { brand: 'modernGraphTool', model: opts.model },
		bandCount: opts.bandCount,
		band: {
			types: opts.types ?? ['PK', 'LSC', 'HSC'],
			freq: opts.freq,
			q: opts.q,
			gain: opts.gain
		},
		preamp: { mode: 'manual', gain: { min: -30, max: 30 } },
		meta: APP_META
	};
}

/** A graphic EQ: one PK slot per band, frequency and Q locked. */
export function graphicProfile(opts: {
	id: string;
	model: string;
	bands: { freq: number; q: number }[];
	gain: Domain;
}): Profile {
	return {
		schemaVersion: '1.0',
		id: opts.id,
		kind: 'software',
		device: { brand: 'modernGraphTool', model: opts.model },
		bandCount: opts.bands.length,
		band: {
			types: ['PK'],
			freq: { value: opts.bands[0]?.freq ?? 1000 },
			q: { value: opts.bands[0]?.q ?? 1 },
			gain: opts.gain
		},
		bands: opts.bands.map((b, index) => ({
			index,
			freq: { value: b.freq },
			q: { value: b.q }
		})),
		preamp: { mode: 'manual', gain: { min: -30, max: 30 } },
		meta: APP_META
	};
}

// ─── Reading profiles ───────────────────────────────────────────────────────

/** Band cap per output; 0 = unlimited. */
export function maxBandsOf(profile: Profile): number {
	return profile.bandCount ?? 0;
}

/**
 * A fixed-band graphic EQ: a bounded profile whose every slot has a locked frequency. The UI then
 * shows one row per band and only gain moves.
 */
export function isGraphicProfile(profile: Profile): boolean {
	return profile.bandCount !== null && isGraphic(profile);
}

/** Domains of slot `slot`, or the template when the profile has no such slot. */
export function slotOf(profile: Profile, slot: number, filter?: EQFilter): EffectiveSlot {
	const i = profile.bandCount === null ? Math.max(0, slot) : clampSlot(profile, slot);
	const full = filter ? toCapsFilter(filter) : null;
	return full ? resolveSlot(profile, i, full) : resolveSlot(profile, i);
}

function clampSlot(profile: Profile, slot: number): number {
	const n = profile.bandCount ?? 1;
	return Math.min(Math.max(0, slot), Math.max(0, n - 1));
}

/** The bands of a graphic profile, in slot order. Empty for anything else. */
export function graphicBandsOf(profile: Profile): { freq: number; q: number }[] {
	if (!isGraphicProfile(profile)) return [];
	const out: { freq: number; q: number }[] = [];
	for (let i = 0; i < (profile.bandCount ?? 0); i++) {
		const s = resolveSlot(profile, i);
		out.push({ freq: project(1000, s.freq, 'freq'), q: project(1.41, s.q, 'q') });
	}
	return out;
}

/** Smallest and largest value any slot allows for `field` — the envelope AutoEQ is bounded by. */
export function envelopeOf(
	profile: Profile,
	field: 'freq' | 'q' | 'gain',
	types?: readonly FilterType[]
): { min: number; max: number } | null {
	let min = Infinity;
	let max = -Infinity;
	const count = profile.bandCount ?? 1;
	for (let i = 0; i < count; i++) {
		const s = resolveSlot(profile, i);
		if (types && !s.types.some((t) => types.includes(t))) continue;
		const b = domainBounds(s[field]);
		min = Math.min(min, b.min);
		max = Math.max(max, b.max);
	}
	return min <= max ? { min, max } : null;
}

/** Whether some slot takes a low shelf and some slot a high shelf. */
export function allowsShelves(profile: Profile): boolean {
	const count = profile.bandCount ?? 1;
	let low = false;
	let high = false;
	for (let i = 0; i < count; i++) {
		const { types } = resolveSlot(profile, i);
		low ||= types.includes('LSC');
		high ||= types.includes('HSC');
	}
	return low && high;
}

/** Whether the profile accepts the app type in at least one slot. */
export function allowsType(profile: Profile, type: EQFilter['type']): boolean {
	const caps = toCapsType(type);
	const count = profile.bandCount ?? 1;
	for (let i = 0; i < count; i++) {
		if (resolveSlot(profile, i).types.includes(caps)) return true;
	}
	return false;
}

// ─── Per-output slot analysis ───────────────────────────────────────────────

/** Flat indices of the bands one output realizes: all of them, or the shared ones plus one ear. */
function outputs(filters: EQFilter[]): number[][] {
	if (!hasPerChannelFilters(filters)) return [filters.map((_, i) => i)];
	return (['L', 'R'] as const).map((ch) =>
		indexedEffectiveFilters(filters, ch).map(({ index }) => index)
	);
}

/**
 * The slot each band sits in, by flat index. Active, complete, enabled bands get the slot eqcaps'
 * `assign` gives them (a band that needs a low-shelf slot finds it); the rest take their position
 * among the output's bands, which is what any slot of a uniform profile would be anyway. A shared
 * band takes the slot it gets on the left ear.
 */
export function assignSlots(filters: EQFilter[], profile: Profile): number[] {
	const slots: (number | null)[] = filters.map(() => null);
	for (const indices of outputs(filters)) {
		const live: number[] = [];
		const caps: Filter[] = [];
		for (const i of indices) {
			const f = filters[i];
			const c = f.enabled ? toCapsFilter(f) : null;
			if (c) {
				live.push(i);
				caps.push(c);
			}
		}
		const assigned = caps.length && profile.bandCount !== null ? assign(profile, caps).slotOf : [];
		live.forEach((i, k) => {
			const s = assigned[k];
			if (slots[i] === null && s != null) slots[i] = s;
		});
		indices.forEach((i, position) => {
			slots[i] ??= position;
		});
	}
	return slots.map((s) => (profile.bandCount === null ? 0 : clampSlot(profile, s ?? 0)));
}

/** What's wrong with a band, per field. All `false` means it's valid. */
export interface FilterViolation {
	type: boolean;
	freq: boolean;
	q: boolean;
	gain: boolean;
}

const PASS: FilterViolation = { type: false, freq: false, q: false, gain: false };

/**
 * Per-band field flags from eqcaps' `validateList`, run once per output. Disabled and incomplete
 * bands are never flagged; neither is a band past the cap, which `isPastMaxBands` greys instead.
 * A broken cross-band rule (ascending frequency, minimum spacing) is a frequency problem.
 */
export function filterViolations(filters: EQFilter[], profile: Profile): FilterViolation[] {
	const out: FilterViolation[] = filters.map(() => ({ ...PASS }));
	for (const indices of outputs(filters)) {
		const live: number[] = [];
		const caps: Filter[] = [];
		for (const i of indices) {
			const f = filters[i];
			const c = f.enabled ? toCapsFilter(f) : null;
			if (c) {
				live.push(i);
				caps.push(c);
			}
		}
		if (!caps.length) continue;
		for (const v of validateList(profile, caps)) {
			if (v.filter === undefined || v.code === 'too-many-bands') continue;
			const flags = out[live[v.filter]];
			if (v.field === 'type') flags.type = true;
			else if (v.field === 'q') flags.q = true;
			else if (v.field === 'gain') flags.gain = true;
			else flags.freq = true;
		}
	}
	return out;
}

/** Whether any band breaks the profile. */
function hasViolations(violations: FilterViolation[]): boolean {
	return violations.some((v) => v.type || v.freq || v.q || v.gain);
}

/**
 * Whether the band at `index` is past the profile's band cap.
 *
 * Pass `filters` to count per output rather than by flat position: with per-channel bands the
 * array is longer than any one ear has to realise, so position alone greys out rows a device can
 * still take. Without it the answer is the plain positional one.
 */
export function isPastMaxBands(index: number, profile: Profile, filters?: EQFilter[]): boolean {
	const max = maxBandsOf(profile);
	if (max <= 0) return false;
	// A list that doesn't reach `index` isn't describing this band — fall back to the positional
	// answer rather than reporting an empty list as "fits".
	if (!filters || index >= filters.length) return index >= max;
	return countBandsPerOutput(filters.slice(0, index + 1)) > max;
}

/**
 * Whether a whole saved EQ (a history entry, a bookmark) can be used as it is under `profile`:
 * no band out of its domains, and no output over the band cap. Disabled bands cost nothing, as on
 * a device. Used to gate A/B instead of reshaping the bands — that would silently change what the
 * user saved.
 */
export function fitsProfile(filters: EQFilter[], profile: Profile): boolean {
	if (hasViolations(filterViolations(filters, profile))) return false;
	const max = maxBandsOf(profile);
	return max <= 0 || countBandsPerOutput(filters.filter((f) => f.enabled)) <= max;
}

// ─── Projection ─────────────────────────────────────────────────────────────

/**
 * Move one band onto slot `slot`'s domains (eqcaps `project`): the type to the slot's first type
 * the app can hold if its own isn't allowed, then frequency, Q and gain, each resolved against the
 * fields already settled so conditional domains apply. Null fields stay null. The input is not
 * mutated.
 */
export function projectFilter(filter: EQFilter, profile: Profile, slot: number): EQFilter {
	const out: EQFilter = { ...filter };
	const types = slotOf(profile, slot).types;
	if (!types.includes(toCapsType(out.type))) {
		const allowed = appTypesOf(types);
		if (allowed.length) out.type = allowed[0];
	}
	for (const field of ['freq', 'q', 'gain'] as const) {
		const value = out[field];
		if (value == null) continue;
		// A gainless band's gain is 0 by definition, whatever the slot's gain domain says.
		if (field === 'gain' && !usesGain(out.type)) {
			out.gain = 0;
			continue;
		}
		out[field] = project(value, slotOf(profile, slot, out)[field], field);
	}
	// A site filter moved off its type, frequency or Q is no longer the site's filter.
	if (out.type !== filter.type || out.freq !== filter.freq || out.q !== filter.q) {
		delete out.siteFilter;
	}
	return out;
}

/**
 * Fold a whole list onto the profile: trim it to the band cap (per output, the tail goes first),
 * then project every band onto the slot it sits in. Graphic profiles are a special case: the
 * result is always one row per band, in band order, each taking the gain of the nearest source
 * band within an octave. That keeps the 1:1 row-to-band mapping the UI relies on, and flattens
 * per-channel bands into shared ones, since a graphic EQ has no per-ear structure to keep.
 *
 * A band of `fixed` (by identity) takes only the projected gain: its type, frequency and Q stay.
 * On a graphic profile it is left out of the fold. One that is a row (its type, frequency and Q)
 * is that row, whatever the fold gave it; any other follows the rows, past the band cap.
 */
export function conformFilters(
	filters: EQFilter[],
	profile: Profile,
	fixed?: ReadonlySet<EQFilter>
): EQFilter[] {
	const gainOnly = (f: EQFilter, slot: number): EQFilter => ({
		...f,
		gain: projectFilter(f, profile, slot).gain
	});
	if (isGraphicProfile(profile)) {
		const placed = new Set<EQFilter>();
		const rows = foldOntoGraphicBands(
			filters.filter((f) => !fixed?.has(f)),
			profile
		).map((row, slot) => {
			const own = filters.find(
				(f) =>
					fixed?.has(f) &&
					!placed.has(f) &&
					f.type === row.type &&
					f.freq === row.freq &&
					f.q === row.q
			);
			if (!own) return row;
			placed.add(own);
			return gainOnly(own, slot);
		});
		const after = filters.filter((f) => fixed?.has(f) && !placed.has(f));
		return [...rows, ...after.map((f, i) => gainOnly(f, rows.length + i))];
	}
	const kept = trimToBandsPerOutput(filters, maxBandsOf(profile));
	const slots = assignSlots(kept, profile);
	return kept.map((f, i) =>
		fixed?.has(f) ? gainOnly(f, slots[i]) : projectFilter(f, profile, slots[i])
	);
}

const GRAPHIC_FOLD_LOG_THRESHOLD = Math.log(2); // ±1 octave

function foldOntoGraphicBands(filters: EQFilter[], profile: Profile): EQFilter[] {
	const bands = graphicBandsOf(profile);
	const sources = filters.filter(
		(f): f is EQFilter & { freq: number; gain: number } =>
			f.enabled && f.freq != null && f.gain != null
	);
	return bands.map((band, slot): EQFilter => {
		let bestGain = 0;
		let bestDelta = Infinity;
		for (const f of sources) {
			const delta = Math.abs(Math.log(f.freq / band.freq));
			if (delta < bestDelta && delta < GRAPHIC_FOLD_LOG_THRESHOLD) {
				bestDelta = delta;
				bestGain = f.gain;
			}
		}
		return projectFilter(
			{ enabled: true, type: 'PK', freq: band.freq, q: band.q, gain: bestGain },
			profile,
			slot
		);
	});
}

/** `validateProfile` codes that mean a profile can't be used to fit or check a band at all. */
const BROKEN_PROFILE =
	/^(schema|domain-|bands-|band-index-|slot-incomplete|dependency-cycle|variant-)/;

/**
 * The profile, or null when it isn't one eqcaps can use. It arrives over the wire, or back from
 * localStorage, which every app on the origin shares and which can hold anything. A profile that
 * throws in `resolveSlot` would break every band card.
 */
export function acceptProfile(value: unknown): Profile | null {
	if (!isRecord(value) || !isRecord(value.band)) return null;
	const count = value.bandCount;
	if (count !== null && !(Number.isInteger(count) && (count as number) >= 0)) return null;
	const profile = value as unknown as Profile;
	try {
		if (validateProfile(profile).some((issue) => BROKEN_PROFILE.test(issue.code))) return null;
		resolveSlot(profile, 0);
	} catch {
		return null;
	}
	return profile;
}
