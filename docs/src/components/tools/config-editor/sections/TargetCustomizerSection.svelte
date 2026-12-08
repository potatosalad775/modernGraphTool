<script lang="ts">
	import Icon from '../../shared/Icon.svelte';
	import { configEditor } from '../config-store.svelte';
	import AccordionSection from '../shared/AccordionSection.svelte';
	import FilterListEditor from '../shared/FilterListEditor.svelte';
	import StringArrayEditor from '../shared/StringArrayEditor.svelte';
	import { isGainOutsideRange, resolveFilterRange } from '../../../../utils/filterRange';

	const FILTER_TYPES = ['TILT', 'LSQ', 'HSQ', 'PK'];

	let config = $derived(configEditor.config);
	let tc = $derived(config.TARGET_CUSTOMIZER);
	let filters = $derived(tc.FILTERS);
	const id = $props.id();

	/** Gain of `''` means "this preset does not touch this filter", so drop the key. */
	function setGain(filterObj: Record<string, number>, filterId: string, raw: string) {
		if (raw === '') {
			delete filterObj[filterId];
		} else {
			filterObj[filterId] = Number(raw);
		}
	}
</script>

<!--
	Shared by the preset and initial-filter cards. The React version declared
	this as a component inside the section body, which gave it a fresh identity
	on every render and made each keystroke remount the inputs; a snippet has no
	such problem.
-->
{#snippet filterGainEditor(filterObj: Record<string, number>, scope: string)}
	<div class="ceCardGrid">
		{#each filters as f (f.id)}
			{@const limits = resolveFilterRange(f).range}
			<div style="display: flex; align-items: center; gap: 0.375rem;">
				<label style="font-size: 0.75rem; min-width: 40px;" for="{scope}-gain-{f.id}">
					{f.name || f.id}
				</label>
				<input
					id="{scope}-gain-{f.id}"
					type="number"
					class="ceInput ceInputSmall"
					value={filterObj[f.id] ?? ''}
					oninput={(e) => setGain(filterObj, f.id, e.currentTarget.value)}
					placeholder="0"
					min={limits.min}
					max={limits.max}
					step={limits.step}
					style="width: 80px;"
				/>
			</div>
		{/each}
	</div>
	{#each filters as f (f.id)}
		{#if isGainOutsideRange(f, filterObj[f.id])}
			{@const limits = resolveFilterRange(f).range}
			<p class="ceWarnings">
				{f.name || f.id}: {filterObj[f.id]} is outside this filter's slider ({limits.min} to {limits.max}).
				The curve still gets it, but the slider cannot show it.
			</p>
		{/if}
	{/each}
{/snippet}

<AccordionSection
	id="section-target-customizer"
	title="Target Customizer"
	description="Per-target filter adjustments for specified target curves. Define available filters, presets, and initial filter values."
	learnMoreHref="./guide-for-admins/customize-page#target_customizer"
	optional
	bind:enabled={config.TARGET_CUSTOMIZER_ENABLED}
>
	<!-- Customizable Targets -->
	<div class="ceFieldGroup">
		<span class="ceLabel">Customizable Targets</span>
		<StringArrayEditor
			bind:items={tc.CUSTOMIZABLE_TARGETS}
			placeholder="Target file name"
			addLabel="Add target"
		/>
	</div>

	<!-- Filters -->
	<div class="ceSubSection">
		<div class="ceSubSectionTitle">Filters</div>
		<FilterListEditor bind:filters={tc.FILTERS} types={FILTER_TYPES} />
	</div>

	<!-- Filter Presets -->
	<div class="ceSubSection">
		<div class="ceSubSectionTitle">Filter Presets</div>
		{#each tc.FILTER_PRESET as p, i (i)}
			<div class="ceCard">
				<div class="ceCardHeader">
					<span class="ceCardTitle">{p.name || `Preset #${i + 1}`}</span>
					<button
						type="button"
						class="ceBtn ceBtnSmall ceBtnDanger"
						onclick={() => tc.FILTER_PRESET.splice(i, 1)}
					>
						Remove
					</button>
				</div>
				<div class="ceFieldGroup">
					<label class="ceLabel" for="{id}-p{i}-name">Name</label>
					<input
						id="{id}-p{i}-name"
						type="text"
						class="ceInput"
						bind:value={p.name}
						placeholder="Harman 2018"
					/>
				</div>
				<div class="ceFieldGroup">
					<span class="ceLabel">Gain Values</span>
					{@render filterGainEditor(p.filter, `${id}-p${i}`)}
				</div>
			</div>
		{/each}
		<button
			type="button"
			class="ceArrayAddBtn"
			onclick={() => tc.FILTER_PRESET.push({ name: '', filter: {} })}
		>
			<Icon name="plus" />
			Add preset
		</button>
	</div>

	<!-- Initial Target Filters -->
	<div class="ceSubSection">
		<div class="ceSubSectionTitle">Initial Target Filters</div>
		{#each tc.INITIAL_TARGET_FILTERS as entry, i (i)}
			<div class="ceCard">
				<div class="ceCardHeader">
					<span class="ceCardTitle">{entry.name || `Entry #${i + 1}`}</span>
					<button
						type="button"
						class="ceBtn ceBtnSmall ceBtnDanger"
						onclick={() => tc.INITIAL_TARGET_FILTERS.splice(i, 1)}
					>
						Remove
					</button>
				</div>
				<div class="ceFieldGroup">
					<label class="ceLabel" for="{id}-i{i}-name">Target Name</label>
					<input
						id="{id}-i{i}-name"
						type="text"
						class="ceInput"
						bind:value={entry.name}
						placeholder="KEMAR DF (KB006x)"
					/>
				</div>
				<div class="ceFieldGroup">
					<span class="ceLabel">Filter Values</span>
					{@render filterGainEditor(entry.filter, `${id}-i${i}`)}
				</div>
			</div>
		{/each}
		<button
			type="button"
			class="ceArrayAddBtn"
			onclick={() => tc.INITIAL_TARGET_FILTERS.push({ name: '', filter: {} })}
		>
			<Icon name="plus" />
			Add initial filter
		</button>
	</div>
</AccordionSection>
