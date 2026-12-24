<script lang="ts">
	import NativeSelect from '#lib/components/atoms/NativeSelect.svelte';
	import Slider from '#lib/components/atoms/Slider.svelte';
	import { track } from '#lib/utils/track.js';
	import { coarsePointer } from '#lib/utils/media.svelte.js';
	import { untrack, onDestroy } from 'svelte';
	import { frStore } from '#lib/stores/fr-store.svelte.js';
	import { targetAdjustmentStore } from '#lib/stores/target-adjustment-store.svelte.js';
	import { filterGainRange, formatFilterGain } from '#lib/utils/filter-range.js';
	import { filterSummary } from '#lib/utils/filter-summary.js';
	import { dataProvider } from '#lib/services/data-provider.svelte.js';
	import type { FRDataObject } from '#lib/types/data-types.js';
	import * as m from '#lib/paraglide/messages.js';
	import PopoverPanel from '../atoms/PopoverPanel.svelte';
	import InfoPopover from '../atoms/InfoPopover.svelte';
	import FilterDescription from '../controls/FilterDescription.svelte';
	import Tooltip from '../atoms/Tooltip.svelte';
	import { mergeTooltipProps } from '../atoms/tooltip-tether.js';
	import Button from '../atoms/Button.svelte';
	import { Settings2, X } from '@lucide/svelte';

	// `name` is what a screen reader calls the curve; without it the buttons keep their generic names.
	let { uuid, item, name }: { uuid: string; item: FRDataObject; name?: string } = $props();

	// This component is UI only. Slider state lives in targetAdjustmentStore so it
	// survives the panel switches that unmount GraphPanel, and so DataProvider can
	// re-apply adjustments after a global re-smooth / re-normalize without needing
	// a mounted instance.
	const isCustomizable = $derived(targetAdjustmentStore.isCustomizable(item.identifier));
	const adjustment = $derived(targetAdjustmentStore.get(uuid));
	const availableFilters = $derived(targetAdjustmentStore.availableFilters);
	const filterPresets = $derived(targetAdjustmentStore.filterPresets);

	const activeFilters = $derived(
		availableFilters.filter((f) => adjustment.activeIds.includes(f.id))
	);
	const inactiveFilters = $derived(
		availableFilters.filter((f) => !adjustment.activeIds.includes(f.id))
	);

	// ── One-time registration ─────────────────────────────────────────────────
	// Seeds the slider stack from INITIAL_TARGET_FILTERS (no-op if this UUID already
	// has state from an earlier mount). Guarded by a plain flag — not $state — to
	// avoid a cycle with the apply effect below.

	let initialized = false;

	$effect(() => {
		const frObj = frStore.get(uuid);
		if (!frObj || initialized) return;
		initialized = true;

		untrack(() => {
			targetAdjustmentStore.ensure(uuid, item.identifier);
		});
	});

	onDestroy(() => {
		// Only clean up if the FR data itself has been removed — a panel switch
		// unmounts this component but must not discard the user's adjustments.
		if (!frStore.get(uuid)) targetAdjustmentStore.delete(uuid);
	});

	// ── Push adjustments into the curve ───────────────────────────────────────
	// Tracks the store record, which is replaced wholesale on every edit, and
	// delegates the math to DataProvider — the same entry point reSmoothAll uses,
	// so the mounted and unmounted paths can't drift. A global re-smooth re-applies
	// adjustments itself and a re-normalize keeps them baked in, so nothing here needs
	// to watch for either.

	// The first run after mount puts the stored stack on the curve: registration, not an edit,
	// so it leaves no undo entry. Plain flag, like `initialized`.
	let applied = false;

	$effect(() => {
		track(adjustment);
		untrack(() => {
			if (!frStore.get(uuid)?.unadjustedChannels) return;
			if (applied) {
				dataProvider.applyTargetAdjustment(uuid);
			} else {
				applied = true;
				dataProvider.applyTargetAdjustment(uuid, { undoable: false });
			}
		});
	});

	function handlePresetChange(e: Event) {
		targetAdjustmentStore.applyPreset(uuid, (e.target as HTMLSelectElement).value);
	}

	function handleAddFilterChange(e: Event) {
		const el = e.target as HTMLSelectElement;
		if (el.value) {
			targetAdjustmentStore.addFilter(uuid, el.value);
			el.value = '';
		}
	}
</script>

{#if isCustomizable}
	<!-- On a phone it is a sheet under the graph: the curve stays in view while a slider moves. -->
	<PopoverPanel
		contentClass="w-72"
		trapFocus={false}
		sheet={{
			title: name ?? item.identifier,
			subtitle: m.target_customizer_btn_view(),
			color: item.colors.AVG
		}}
	>
		{#snippet trigger({ props })}
			<Button
				{...props}
				title={m.target_customizer_btn_view()}
				aria-label={name ? m.target_customizer_btn_view_named({ name }) : undefined}
				variant="outline"
				size="icon"
				activeOnOpen
				class="mr-0.5"
			>
				<Settings2 class="h-4 w-4" />
			</Button>
		{/snippet}

		{#snippet children({ sheet })}
			<!-- Active filters -->
			{#if activeFilters.length === 0}
				<p class="text-center text-xs text-muted">
					{m.target_customizer_no_filters()}
				</p>
			{/if}

			<!-- One column in the sheet: a slider as wide as the screen is the point of it. -->
			<div
				class="grid gap-1.5"
				style:grid-template-columns={sheet ? undefined : 'repeat(auto-fit, minmax(160px, 1fr))'}
			>
				{#each activeFilters as def (def.id)}
					{const range = $derived(filterGainRange(def))}
					{const value = $derived(adjustment.values[def.id] ?? 0)}
					{const summary = $derived(filterSummary(def))}
					<div
						class="flex items-center gap-1.5 rounded-md border border-line bg-base-100 p-1.5 pb-2"
					>
						<div class="flex flex-1 flex-col gap-0.25">
							<div class="flex items-center justify-between">
								<div class="flex items-center">
									<!-- The name is cut to one line; the tooltip reads it whole, over what the filter is. -->
									<Tooltip text={def.name} hint={summary}>
										{#snippet trigger({ props })}
											<label
												{...mergeTooltipProps(
													{ for: `${uuid}-${def.id}`, class: 'line-clamp-1 text-xs font-medium' },
													props
												)}
											>
												{def.name}
											</label>
										{/snippet}
									</Tooltip>
									<!-- What the tooltip says, for touch and the keyboard, which never open one. -->
									{#if summary || def.description}
										<InfoPopover label={m.info_popover_about({ topic: def.name })} class="ml-0.5">
											{#if summary}<p class="font-medium">{summary}</p>{/if}
											{#if def.description}<FilterDescription text={def.description} />{/if}
										</InfoPopover>
									{/if}
								</div>
								<span class="min-w-8 text-right text-xs tabular-nums">
									{formatFilterGain(def, value)}
								</span>
							</div>
							<div>
								<Slider
									id="{uuid}-{def.id}"
									min={range.min}
									max={range.max}
									step={range.step}
									{value}
									roomy={coarsePointer.current}
									oninput={(e) =>
										targetAdjustmentStore.setValue(uuid, def.id, parseFloat(e.currentTarget.value))}
									class="w-full"
								/>
							</div>
						</div>
						<Button
							title={m.target_customizer_btn_remove()}
							aria-label={name
								? m.target_customizer_btn_remove_named({ filter: def.name, name })
								: undefined}
							onclick={() => targetAdjustmentStore.removeFilter(uuid, def.id)}
							variant="ghost"
							size="icon"
						>
							<X class="size-3" />
						</Button>
					</div>
				{/each}
			</div>

			<!-- Add filter + Preset + Reset row -->
			<div class="mt-2 flex flex-wrap items-center gap-1.5">
				{#if inactiveFilters.length > 0}
					<NativeSelect
						aria-label={m.target_customizer_add_filter()}
						onchange={handleAddFilterChange}
						class="flex-1"
					>
						<option value="">{m.target_customizer_add_filter()}</option>
						{#each inactiveFilters as def (def.id)}
							<option value={def.id}>{def.name}</option>
						{/each}
					</NativeSelect>
				{/if}

				{#if filterPresets.length > 0}
					<NativeSelect
						aria-label={m.target_customizer_preset()}
						value={adjustment.preset}
						onchange={handlePresetChange}
						class="flex-1"
					>
						<option value="">{m.target_customizer_preset()}</option>
						{#each filterPresets as preset (preset.name)}
							<option value={preset.name}>{preset.name}</option>
						{/each}
					</NativeSelect>
				{/if}

				<div class="ml-auto">
					<Button
						label={m.target_customizer_btn_reset()}
						onclick={() => targetAdjustmentStore.reset(uuid)}
						variant="destructive"
						size="sm"
					/>
				</div>
			</div>
		{/snippet}
	</PopoverPanel>
{/if}
