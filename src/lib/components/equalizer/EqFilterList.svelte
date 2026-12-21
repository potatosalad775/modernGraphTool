<script lang="ts">
	import { untrack } from 'svelte';
	import { eqStore } from '#lib/stores/eq-store.svelte.js';
	import { frStore } from '#lib/stores/fr-store.svelte.js';
	import { eqHistoryStore } from '#lib/stores/eq-history-store.svelte.js';
	import { filtersMatch } from '#lib/utils/eq-snapshot.js';
	import {
		DEFAULT_CONSTRAINT_ID,
		eqConstraintsStore
	} from '#lib/stores/eq-constraints-store.svelte.js';
	import type { EQFilter } from '#lib/utils/equalizer.js';
	import {
		compareByChannelThenFreq,
		countBandsPerOutput,
		countSharedFilters,
		indexedFiltersInScope,
		type EqChannel
	} from '#lib/utils/eq-channel.js';
	import {
		eqFileLabel,
		graphicEqBands,
		graphicEqExport,
		importOutcome,
		parametricExport
	} from '#lib/utils/eq-file.js';
	import { eqCommands } from '#lib/services/eq-commands.js';
	import { allowsType } from '#lib/utils/eq-constraint.js';
	import {
		siteFilterDefs,
		siteFilterGroups,
		siteFilterParts,
		type EqSiteFilterDef
	} from '#lib/services/eq-site-filter.js';
	import { limitsSummaryOf } from '#lib/utils/eq-domain-hint.js';
	import { derivePreamp } from '#lib/utils/eq-preamp.js';
	import { toast } from '#lib/services/toast.js';
	import * as m from '#lib/paraglide/messages.js';
	import EqFilterCard from './EqFilterCard.svelte';
	import EqSiteFilterRow from './EqSiteFilterRow.svelte';
	import EqChannelSelect from './EqChannelSelect.svelte';
	import { linkStore } from '#lib/stores/link-store.svelte.js';
	import EqConstraintPicker from './EqConstraintPicker.svelte';
	import {
		ArrowDown01,
		ChevronDown,
		Download,
		Ellipsis,
		Plus,
		Settings2,
		Trash,
		TriangleAlert,
		Upload,
		X
	} from '@lucide/svelte';
	import Button from '../atoms/Button.svelte';
	import Menu, { type MenuGroup, type MenuItem } from '../atoms/Menu.svelte';
	import Dialog from '../atoms/Dialog.svelte';
	import RollingNumber from '../atoms/RollingNumber.svelte';
	import { downloadText } from '#lib/utils/download-text.js';
	import { eqSourceRun, sampleRunLabel } from '#lib/utils/eq-source.js';

	/** False where something above already says "Filters": the panel's Filters tab. */
	/**
	 * `expandedIndex` is bindable so the panel can hold it: the list remounts when the panel
	 * crosses its wide breakpoint, and the open band should survive that.
	 */
	let {
		titled = true,
		expandedIndex = $bindable(null)
	}: { titled?: boolean; expandedIndex?: number | null } = $props();

	const uid = $props.id();

	const scope = $derived(eqStore.channelScope);
	/** The admin's filters the Add menu offers. Config, so fixed for the page. */
	const siteDefs = siteFilterDefs();
	/** The site filters in the list, a row each. They reach both ears, so every scope lists them. */
	const siteRows = $derived(siteFilterGroups(eqStore.filters, siteDefs));
	/** Which bands are theirs, by flat index: one a filter, or the two shelves of a tilt. */
	const sites = $derived(new Set(siteRows.flatMap((row) => row.indices)));
	/** The other bands of the active bucket, still carrying their index in the flat array. */
	const visibleBands = $derived(
		indexedFiltersInScope(eqStore.filters, scope).filter(({ index }) => !sites.has(index))
	);
	/** Shared bands stack on top of whichever ear is being edited — say so. */
	const sharedBandCount = $derived(
		scope === 'BOTH'
			? 0
			: countSharedFilters(eqStore.filters.filter((f, i) => f.enabled && !sites.has(i)))
	);

	/** Whether the Graphic EQ export has a band to write (see `eq-file.ts`). */
	const canExportGraphicEq = $derived(graphicEqBands(eqStore.filters).length > 0);

	/** Derived from the filters by `eqCurve.installSync`, not here. */
	const preamp = $derived(eqStore.preamp);
	/** Linked, with uniPEQ's preamp fixed rather than Auto. */
	const preampFixed = $derived(eqStore.linkedPreamp?.auto === false);
	/**
	 * The preamp the bands need where a channel uniPEQ's device plays at a fixed preamp has less
	 * room than its own bands boost by, else null. Per channel: with them apart, the lower preamp
	 * this page plays can hide the other ear's.
	 */
	const neededPreamp = $derived.by(() => {
		const fixed = eqStore.linkedPreamp?.fixed;
		if (!fixed) return null;
		const short = (['L', 'R'] as const).flatMap((ch) => {
			const at = fixed[ch];
			if (at === null) return [];
			const needs = derivePreamp(eqStore.filters, ch);
			return at > needs + 0.05 ? [needs] : [];
		});
		return short.length > 0 ? Math.min(...short) : null;
	});

	/** Quiet time after the preamp last moved before a drop is said, ms: once a drag, not a step. */
	const PREAMP_SETTLE_MS = 800;
	/**
	 * What a screen reader is told once Auto has lowered the preamp: the roll is seen, not heard.
	 * Empty while the preamp is moving, so the same drop twice is still two announcements.
	 */
	let preampAnnouncement = $state('');
	let lastPreamp = untrack(() => eqStore.preamp);
	/** The preamp before the edits now settling, so a drag that dips and comes back says nothing. */
	let preampBefore: number | null = null;

	$effect(() => {
		const next = preamp;
		if (next === lastPreamp) return;
		preampBefore ??= lastPreamp;
		lastPreamp = next;
		preampAnnouncement = '';
		const timer = setTimeout(() => {
			const before = preampBefore;
			preampBefore = null;
			// Not Auto's doing: a preamp fixed in uniPEQ, or an A/B side restored with its own.
			const { aEntry, bEntry } = eqHistoryStore;
			const restored = [aEntry, bEntry].some((e) => e !== null && filtersMatch(e, eqStore.filters));
			if (before === null || next > before - 0.05 || preampFixed || restored) return;
			preampAnnouncement = m.eq_preamp_auto_reduced({ value: next.toFixed(1) });
		}, PREAMP_SETTLE_MS);
		return () => clearTimeout(timer);
	});

	function useAutoPreamp() {
		void import('#lib/services/link-service.svelte.js').then((mod) => mod.linkService.autoPreamp());
	}

	/**
	 * Whether `count` more bands for `channel`, or for both ears without one, pass the cap. Each
	 * costs a slot on one ear or on both, so the cap is measured against the busiest output.
	 */
	function overCap(channel?: EqChannel, count = 1): boolean {
		const max = eqConstraintsStore.maxBands;
		if (max <= 0) return false;
		const probe: EQFilter = { enabled: true, type: 'PK', freq: null, q: null, gain: null, channel };
		return countBandsPerOutput([...eqStore.filters, ...Array<EQFilter>(count).fill(probe)]) > max;
	}
	const atMaxBands = $derived(overCap(scope === 'BOTH' ? undefined : scope));
	/** Site filters reach both ears, whichever one is in view, and a tilt takes two bands. */
	function siteFull(def: EqSiteFilterDef): boolean {
		return overCap(undefined, siteFilterParts(def).length);
	}

	/** Graphic mode: the band list is fixed, so add/remove/sort/import are no-ops. */
	const isGraphic = $derived(eqConstraintsStore.isGraphic);

	const addDisabled = $derived(atMaxBands || isGraphic || linkStore.readOnly);
	const addHint = $derived(
		isGraphic
			? m.equalizer_filter_list_graphic_fixed()
			: atMaxBands
				? m.equalizer_filter_list_band_limit()
				: undefined
	);

	const limitsSummary = $derived(
		eqConstraintsStore.isLimiting ? limitsSummaryOf(eqConstraintsStore.profile) : ''
	);

	function addBand(type: EQFilter['type'] = 'PK') {
		// A new band joins the bucket the user is looking at.
		add(() =>
			eqCommands.addBand({
				enabled: true,
				type,
				freq: null,
				q: null,
				gain: null,
				...(scope === 'BOTH' ? {} : { channel: scope })
			})
		);
	}

	function addSiteFilter(def: EqSiteFilterDef) {
		add(() => eqCommands.addSiteFilter(def));
	}

	/** Run an add, then switch the EQ on for the first one, or say the cap refused it. */
	function add(run: () => boolean) {
		const first = eqStore.filters.length === 0;
		const ok = run();
		// Only the first add flips the master toggle. Adding a band to a stack
		// the user has deliberately bypassed is an edit, not a fresh start.
		if (ok && first) eqCommands.ensureEnabled();
		if (!ok && eqConstraintsStore.maxBands > 0) {
			toast.warning(
				m.eq_constraint_max_bands_reached({
					label: eqConstraintsStore.active.label,
					max: eqConstraintsStore.maxBands
				})
			);
		}
	}

	const BAND_TYPES: [EQFilter['type'], () => string][] = [
		['PK', m.equalizer_filter_list_peak],
		['LSQ', m.equalizer_filter_list_lowshelf],
		['HSQ', m.equalizer_filter_list_highshelf]
	];

	/** With site filters, Add is a menu: a band of each type, then the site's filters. */
	const addItems: MenuGroup[] = $derived.by(() => {
		const label = eqConstraintsStore.active.label;
		const added = new Set(siteRows.map((row) => row.def.id));
		return [
			{
				heading: m.equalizer_filter_list_bands(),
				items: BAND_TYPES.map(([type, name]): MenuItem => {
					const accepted = allowsType(eqConstraintsStore.profile, type);
					return {
						label: name(),
						hint: accepted ? undefined : m.equalizer_filter_list_type_unsupported({ label }),
						disabled: !accepted,
						onSelect: () => addBand(type)
					};
				})
			},
			{
				heading: m.equalizer_site_filters_title(),
				items: siteDefs.map((def): MenuItem => {
					const full = siteFull(def);
					return {
						label: def.name,
						hint: added.has(def.id)
							? m.equalizer_site_filter_added()
							: full
								? m.equalizer_filter_list_band_limit()
								: undefined,
						disabled: added.has(def.id) || full,
						onSelect: () => addSiteFilter(def)
					};
				})
			}
		];
	});

	/** Fold every band onto the active constraint, as one undo entry. */
	function fitToConstraint() {
		expandedIndex = null;
		const label = eqConstraintsStore.active.label;
		if (eqCommands.reclampToActiveConstraint()) {
			toast.success(m.eq_constraint_fitted({ label }));
		}
	}

	/** Back to unlimited. Nothing to fold: every band fits the default. */
	function clearConstraint() {
		eqConstraintsStore.setActive(DEFAULT_CONSTRAINT_ID);
	}

	function sortBands() {
		expandedIndex = null;
		// Sorts by frequency within each bucket and keeps the buckets contiguous,
		// so the flat array's order still matches what each scope shows.
		const sorted = [...eqStore.filters].sort(compareByChannelThenFreq);
		eqCommands.replaceFilters(sorted);
	}

	let deleteAllOpen = $state(false);
	let constraintOpen = $state(false);

	/**
	 * The dialog a More item asked for, opened a task after the menu has handed focus back to its
	 * trigger. Opened from `onSelect` it mounts first: on a keyboard pick the trigger's tooltip
	 * then opens over it and pauses its focus scope, so focus never enters the dialog and the
	 * first Escape only closes the tooltip; on a pointer pick, closing it leaves focus on the body.
	 */
	let openAfterMenu: (() => void) | null = null;

	function openQueuedDialog() {
		if (openAfterMenu) setTimeout(openAfterMenu);
		openAfterMenu = null;
	}

	/** How many of the constraint's bands the busiest output uses, or null with no cap. */
	const bandCount = $derived(
		eqConstraintsStore.maxBands > 0
			? { count: countBandsPerOutput(eqStore.filters), max: eqConstraintsStore.maxBands }
			: null
	);

	/** What a graphic EQ preset switches off, said on the item itself. */
	const fixedHint = $derived(isGraphic ? m.equalizer_filter_list_graphic_fixed() : undefined);

	const moreItems: MenuItem[] = $derived([
		{
			label: m.equalizer_filter_list_sort_bands(),
			hint: fixedHint,
			icon: ArrowDown01,
			disabled: isGraphic || linkStore.readOnly,
			onSelect: sortBands
		},
		{
			label: m.eq_constraint_button(),
			hint: m.eq_constraint_button_hint(),
			icon: Settings2,
			onSelect: () => (openAfterMenu = () => (constraintOpen = true))
		},
		{
			label: m.equalizer_filter_list_delete_all(),
			hint: fixedHint,
			icon: Trash,
			destructive: true,
			disabled: isGraphic || linkStore.readOnly || eqStore.filters.length === 0,
			onSelect: () => (openAfterMenu = () => (deleteAllOpen = true))
		}
	]);

	const exportItems: MenuItem[] = $derived([
		{ label: m.equalizer_filter_list_export_parametric(), onSelect: exportFilters },
		{
			label: m.equalizer_filter_list_export_graphic_eq(),
			disabled: !canExportGraphicEq,
			onSelect: exportGraphicEQ
		}
	]);

	/**
	 * The band list's columns, which every `EqFilterCard` row and the header share through
	 * `grid-cols-subgrid`: switch, type, frequency, gain, Q, actions; or for a graphic EQ, switch,
	 * frequency, the gain slider, gain, actions.
	 */
	const listColumns = $derived(
		isGraphic
			? 'grid-cols-[auto_4rem_minmax(0,1fr)_4rem_auto]'
			: 'grid-cols-[auto_auto_minmax(0,3fr)_minmax(0,2fr)_minmax(0,2fr)_auto]'
	);

	/**
	 * Every band in every bucket, not just the one in view: the request this
	 * answers is clearing what a dropped constraint left behind. One undo entry.
	 */
	function deleteAllBands() {
		deleteAllOpen = false;
		expandedIndex = null;
		eqCommands.replaceFilters([]);
	}

	/**
	 * Remove the band at `index`, or the bands of one site filter, keeping the open band open when
	 * it moves up the list.
	 */
	function removeBands(...indices: number[]) {
		const open = expandedIndex;
		if (open !== null) {
			expandedIndex = indices.includes(open)
				? null
				: open - indices.filter((index) => index < open).length;
		}
		eqCommands.removeBand(indices[0]);
	}

	function updateFilter(index: number, partial: Partial<EQFilter>) {
		// enabled-only toggle bypasses the coalescer so it's always its own undo
		// entry — a gain drag starting within 400 ms can't swallow the toggle.
		if (partial.enabled !== undefined && Object.keys(partial).length === 1) {
			eqCommands.toggleBandEnabled(index, partial.enabled);
			return;
		}
		// Number inputs and sliders flow through the coalescer so a slider
		// drag (60 oninput events/sec) collapses into one undo entry.
		eqCommands.updateBand(index, partial);
	}

	let importInputEl = $state<HTMLInputElement | undefined>(undefined);
	const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

	function openImportDialog() {
		importInputEl?.click();
	}

	async function handleImportFile(e: Event) {
		const input = e.target as HTMLInputElement;
		const file = input.files?.[0];
		if (!file) return;
		try {
			// An EQ preset is a few KB of text; anything this large is the wrong file, and
			// reading it would hold the whole thing in memory to find no filters.
			if (file.size > MAX_IMPORT_BYTES) {
				toast.error(
					m.graph_uploader_too_large({ name: file.name, size: MAX_IMPORT_BYTES / (1024 * 1024) })
				);
				return;
			}
			const outcome = importOutcome(await file.text());
			if (outcome.kind === 'filters') {
				const { filters, skipped } = outcome;
				// An imported parametric file is authored without a device
				// constraint in mind — applying it under a graphic preset
				// (e.g. Sony 10-band) would fold the filters into the wrong
				// shape. `importFilters` drops to unlimited PEQ so the import lands
				// faithfully, and undo brings the restriction back with the bands.
				eqCommands.importFilters(filters);
				eqCommands.ensureEnabled();
				toast.success(m.equalizer_filter_list_import(), {
					description: m.equalizer_filter_list_import_count({ count: filters.length })
				});
				// A filter type we can't model (band-pass, notch, …) is left out;
				// say so, or the EQ silently differs from the file.
				if (skipped > 0) {
					toast.warning(m.equalizer_filter_list_import_skipped({ count: skipped }));
				}
			} else {
				toast.error(m.equalizer_filter_list_import(), {
					description: m.equalizer_filter_list_import_none()
				});
			}
		} catch (err) {
			// The file could not be read at all (moved, permission, a dead network share).
			console.error('EqFilterList: failed to read the EQ file', err);
			toast.error(m.equalizer_filter_list_import(), {
				description: m.equalizer_filter_list_import_unreadable()
			});
		} finally {
			// Reset so picking the same file again fires `change`.
			input.value = '';
		}
	}

	/** The export file name's device part, or null with no EQ source selected. */
	function sourceDeviceLabel(): string | null {
		const source = eqStore.sourcePhoneUUID ? frStore.get(eqStore.sourcePhoneUUID) : null;
		const pick = eqStore.sourceSample;
		const run = source ? eqSourceRun(source, pick) : null;
		const runLabel = run && pick ? sampleRunLabel(run, pick.index) : null;
		return eqFileLabel(source ?? null, runLabel);
	}

	function exportFilters() {
		const file = parametricExport(eqStore.filters, preamp, sourceDeviceLabel());
		if (!file) {
			toast.warning(m.equalizer_filter_list_no_filter_export_alert());
			return;
		}
		downloadText(file.text, file.filename);
		toast.success(m.equalizer_filter_list_export());
	}

	function exportGraphicEQ() {
		const file = graphicEqExport(eqStore.filters, sourceDeviceLabel());
		if (!file) return;
		downloadText(file.text, file.filename);
		toast.success(m.equalizer_filter_list_export_graphic_eq());
		if (file.omitted > 0) {
			toast.warning(m.equalizer_filter_list_graphic_eq_channel_omitted({ count: file.omitted }));
		}
	}
</script>

<div class="flex flex-col gap-2">
	<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
		{#if titled}
			<h2 class="text-sm font-semibold text-base-content">{m.equalizer_filters_title()}</h2>
		{/if}
		<span class="text-xs text-muted {titled ? 'ml-auto' : 'mr-auto'}">
			{m.equalizer_filter_list_preamp()}:
			<span class="font-semibold text-base-content">
				<!-- The roll is all that shows Auto moved the preamp: there is no notification. -->
				<RollingNumber value={preamp.toFixed(1)} /> dB
			</span>
			<!-- Always rendered, as the clip warning below is: the readout itself stays out of it. -->
			<span class="sr-only" role="status">{preampAnnouncement}</span>
			{#if preampFixed}
				<!-- A device's own preamp, read in uniPEQ: the bands don't move it. -->
				· {m.link_preamp_fixed()}
				<button
					type="button"
					class="ml-1 font-medium text-primary underline-offset-2 hover:underline"
					disabled={linkStore.readOnly}
					onclick={useAutoPreamp}
				>
					{m.link_preamp_use_auto()}
				</button>
			{/if}
		</span>
		<!-- A split button where the site has site filters: Add adds a peak band, the chevron opens the rest. -->
		<div class="flex">
			<Button
				label={m.equalizer_filter_list_add()}
				aria-label={m.equalizer_filter_list_add_band()}
				hint={addHint}
				variant="outline"
				size="sm"
				class={siteDefs.length > 0 ? 'rounded-r-none' : ''}
				disabled={addDisabled}
				onclick={() => addBand()}
			>
				{#snippet icon()}<Plus class="mr-1 size-3.5" aria-hidden="true" />{/snippet}
			</Button>
			{#if siteDefs.length > 0}
				<Menu items={addItems} contentClass="max-w-54">
					{#snippet trigger({ props })}
						<Button
							{...props}
							title={m.equalizer_filter_list_add_menu()}
							aria-label={m.equalizer_filter_list_add_menu()}
							hint={addHint}
							variant="outline"
							size="icon-sm"
							class="ml-px rounded-l-none"
							disabled={addDisabled}
							activeOnOpen
						>
							{#snippet icon()}<ChevronDown class="size-3.5" aria-hidden="true" />{/snippet}
						</Button>
					{/snippet}
				</Menu>
			{/if}
		</div>
		<Menu items={moreItems} onCloseAutoFocus={openQueuedDialog}>
			{#snippet trigger({ props })}
				<Button
					{...props}
					title={m.equalizer_filter_list_more()}
					variant="outline"
					size="icon-sm"
					activeOnOpen
				>
					<Ellipsis class="size-4" aria-hidden="true" />
				</Button>
			{/snippet}
		</Menu>
	</div>

	<!--
		Channel scope — above the list because it scopes it: which bands are shown,
		and which bucket `addBand` fills.
	-->
	<EqChannelSelect />

	<!-- Always rendered: a live region has to exist before its text changes. Hidden while empty. -->
	<p
		class={neededPreamp === null ? 'sr-only' : 'flex items-start gap-1 text-xs text-base-content'}
		role="status"
	>
		{#if neededPreamp !== null}
			<TriangleAlert class="mt-px size-3.5 shrink-0 text-warning" aria-hidden="true" />
			<span>{m.link_preamp_clips({ needed: neededPreamp.toFixed(1) })}</span>
		{/if}
	</p>

	<!--
		Active constraint — always visible while one limits the list, so filters
		that won't move past a bound are never a mystery. Unlimited is one click.
	-->
	{#if eqConstraintsStore.isLimiting}
		<div
			class="flex items-center gap-2 rounded-md border border-line bg-base-200 px-2 py-1 text-xs"
		>
			<div class="min-w-0 flex-1">
				<p class="truncate text-base-content">
					{m.eq_constraint_active({ label: eqConstraintsStore.active.label })}
				</p>
				{#if limitsSummary}
					<p class="truncate text-muted">{limitsSummary}</p>
				{/if}
			</div>
			{#if eqConstraintsStore.violationCount > 0}
				<Button
					label={m.eq_constraint_fit({ count: eqConstraintsStore.violationCount })}
					hint={m.eq_constraint_fit_title({ label: eqConstraintsStore.active.label })}
					variant="outline"
					size="xs"
					class="border-error/40 text-error"
					onclick={fitToConstraint}
				/>
			{/if}
			<Button
				title={m.eq_constraint_clear()}
				variant="ghost"
				size="icon-xs"
				class="text-subtle hover:text-base-content"
				onclick={clearConstraint}
			>
				<X class="size-3" />
			</Button>
		</div>
	{/if}

	{#if linkStore.readOnly}
		<p class="text-xs text-muted" role="status">
			{linkStore.device ? m.link_read_only() : m.link_read_only_no_device()}
		</p>
	{/if}

	<!--
		The site filters: the admin's, by name, above the user's own bands and apart from them.
		The band count covers both lists, so it sits on whichever comes first.
	-->
	{#if siteRows.length > 0}
		<div class="mt-1 flex items-baseline justify-between">
			<span id="{uid}-sites" class="text-xs font-medium text-muted">
				{m.equalizer_site_filters_title()}
			</span>
			{#if bandCount}
				<span class="text-xs text-muted tabular-nums">
					{m.equalizer_filter_list_band_count(bandCount)}
				</span>
			{/if}
		</div>
		<fieldset
			class="m-0 min-w-0 border-0 p-0"
			disabled={linkStore.readOnly}
			aria-labelledby="{uid}-sites"
		>
			<div class="divide-y divide-line-subtle overflow-hidden rounded-lg border border-line">
				{#each siteRows as { def, indices } (def.id)}
					<EqSiteFilterRow
						{def}
						{indices}
						onGain={(gain) => eqCommands.setSiteFilterGain(indices[0], gain)}
						onEnabled={(enabled) => eqCommands.toggleBandEnabled(indices[0], enabled)}
						onRestoreGains={(gains) => eqCommands.restoreBandGains(indices, gains)}
						onCommitGain={() => eqCommands.flushBand(indices[0])}
						onRemove={() => removeBands(...indices)}
					/>
				{/each}
			</div>
		</fieldset>
	{/if}

	<!--
		The bands — only the active bucket's. `index` stays the band's position in the
		flat `eqStore.filters` array, which is what every command addresses; narrowing
		the view must never renumber it.

		A fieldset, so one `disabled` stops every row while linked uniPEQ takes no edits.
	-->
	{#if visibleBands.length > 0 || (bandCount && siteRows.length === 0)}
		<!-- With a band cap, shown over an empty bucket too: the other buckets' bands count against it. -->
		<div class="mt-1 flex items-baseline justify-between">
			<span class="text-xs font-medium text-muted">{m.equalizer_filter_list_bands()}</span>
			{#if bandCount && siteRows.length === 0}
				<span class="text-xs text-muted tabular-nums">
					{m.equalizer_filter_list_band_count(bandCount)}
				</span>
			{/if}
		</div>
	{/if}
	{#if visibleBands.length > 0}
		<fieldset class="m-0 min-w-0 border-0 p-0" disabled={linkStore.readOnly}>
			<div
				class="grid gap-x-2 divide-y divide-line-subtle overflow-hidden rounded-lg border border-line {listColumns}"
			>
				<!-- Seen, not read: every field carries the band and the column in its own name. -->
				<div
					class="col-span-full grid grid-cols-subgrid items-center bg-base-200 py-1 text-2xs font-medium text-muted"
					aria-hidden="true"
				>
					<span class="pl-2"></span>
					{#if isGraphic}
						<!-- Wider than its 4rem column, so it runs on over the slider's. -->
						<span class="col-span-2 truncate">{m.equalizer_filter_list_freq()}</span>
						<span class="truncate pr-1 text-right">{m.equalizer_filter_list_gain()}</span>
					{:else}
						<span class="truncate pl-1">{m.equalizer_filter_list_type_label()}</span>
						<span class="truncate pr-1 text-right">{m.equalizer_filter_list_freq()}</span>
						<span class="truncate pr-1 text-right">{m.equalizer_filter_list_gain()}</span>
						<span class="truncate pr-1 text-right">{m.equalizer_filter_list_q()}</span>
					{/if}
					<span class="pr-1"></span>
				</div>
				{#each visibleBands as { filter, index } (index)}
					<EqFilterCard
						{filter}
						{index}
						expanded={expandedIndex === index}
						onToggle={() => (expandedIndex = expandedIndex === index ? null : index)}
						onUpdate={(partial) => updateFilter(index, partial)}
						onRemove={() => removeBands(index)}
					/>
				{/each}
			</div>
		</fieldset>
	{/if}

	{#if scope !== 'BOTH' && sharedBandCount > 0}
		<p class="text-xs text-muted">
			{m.eq_channel_shared_hint({ count: sharedBandCount })}
		</p>
	{/if}

	<div class="flex justify-end gap-2">
		<Button
			label={m.equalizer_filter_list_import()}
			onclick={openImportDialog}
			variant="outline"
			size="sm"
		>
			{#snippet icon()}<Download class="mr-1.5 size-3.5" aria-hidden="true" />{/snippet}
		</Button>
		<Menu items={exportItems}>
			{#snippet trigger({ props })}
				<Button {...props} label={m.equalizer_filter_list_export()} variant="outline" size="sm">
					{#snippet icon()}<Upload class="mr-1.5 size-3.5" aria-hidden="true" />{/snippet}
					<ChevronDown class="ml-1 size-3.5" aria-hidden="true" />
				</Button>
			{/snippet}
		</Menu>
	</div>

	<input
		bind:this={importInputEl}
		type="file"
		accept=".txt,.cfg,.conf,text/plain"
		class="hidden"
		onchange={handleImportFile}
	/>
</div>

<EqConstraintPicker bind:open={constraintOpen} />

<Dialog
	bind:open={deleteAllOpen}
	title={m.equalizer_filter_list_delete_all_title()}
	description={m.equalizer_filter_list_delete_all_body({ count: eqStore.filters.length })}
>
	{#snippet actions()}
		<Button
			label={m.equalizer_filter_list_delete_all_cancel()}
			variant="ghost"
			size="sm"
			onclick={() => (deleteAllOpen = false)}
		/>
		<Button
			label={m.equalizer_filter_list_delete_all_confirm()}
			variant="destructive"
			size="sm"
			onclick={deleteAllBands}
		/>
	{/snippet}
</Dialog>
