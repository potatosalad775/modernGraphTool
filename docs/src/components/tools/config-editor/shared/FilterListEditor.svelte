<script lang="ts">
	import Icon from '../../shared/Icon.svelte';
	import type { FilterForm } from '../../../../utils/configDefaults';
	import { filterRangeProblem, filterSkipReason } from '../../../../utils/filterRange';

	interface Props {
		/** A filter list of the config, bound and mutated in place. */
		filters: FilterForm[];
		/** The types this list takes, in the order the select offers them. */
		types: readonly string[];
	}

	let { filters = $bindable(), types }: Props = $props();
	const id = $props.id();

	/**
	 * `description` is optional and must disappear from the emitted config when
	 * blanked, not persist as `description: ''` — `configConverter` writes back
	 * whatever key is present.
	 */
	function setDescription(index: number, value: string) {
		if (value) {
			filters[index].description = value;
		} else {
			delete filters[index].description;
		}
	}

	/** Whether the description fits the field: a text, or none yet. */
	function isText(description: FilterForm['description']): description is string | undefined {
		return description == null || typeof description === 'string';
	}

	/** `min` / `max` / `step` are optional too: blank means "the type's default", so drop the key. */
	function setRange(index: number, key: 'min' | 'max' | 'step', raw: string) {
		if (raw === '') {
			delete filters[index][key];
		} else {
			filters[index][key] = Number(raw);
		}
	}
</script>

{#each filters as f, i (i)}
	<div class="ceCard">
		<div class="ceCardHeader">
			<span class="ceCardTitle">{f.name || `Filter #${i + 1}`}</span>
			<button
				type="button"
				class="ceBtn ceBtnSmall ceBtnDanger"
				onclick={() => filters.splice(i, 1)}
			>
				Remove
			</button>
		</div>
		<div class="ceCardGrid">
			<div class="ceFieldGroup">
				<label class="ceLabel" for="{id}-f{i}-id">ID</label>
				<input
					id="{id}-f{i}-id"
					type="text"
					class="ceInput ceInputSmall"
					bind:value={f.id}
					placeholder="bass"
				/>
			</div>
			<div class="ceFieldGroup">
				<label class="ceLabel" for="{id}-f{i}-name">Name</label>
				<input
					id="{id}-f{i}-name"
					type="text"
					class="ceInput ceInputSmall"
					bind:value={f.name}
					placeholder="Bass"
				/>
			</div>
			<div class="ceFieldGroup">
				<label class="ceLabel" for="{id}-f{i}-type">Type</label>
				<select id="{id}-f{i}-type" class="ceSelect" bind:value={f.type}>
					{#each types as t (t)}
						<option value={t}>{t}</option>
					{/each}
				</select>
			</div>
			<div class="ceFieldGroup">
				<label class="ceLabel" for="{id}-f{i}-freq">Freq (Hz)</label>
				<input
					id="{id}-f{i}-freq"
					type="number"
					class="ceInput ceInputSmall"
					bind:value={f.freq}
					min="0"
				/>
			</div>
			<div class="ceFieldGroup">
				<label class="ceLabel" for="{id}-f{i}-q">Q</label>
				<input
					id="{id}-f{i}-q"
					type="number"
					class="ceInput ceInputSmall"
					bind:value={f.q}
					min="0"
					step="0.001"
				/>
			</div>
			{#each ['min', 'max', 'step'] as const as key (key)}
				<div class="ceFieldGroup">
					<label class="ceLabel" for="{id}-f{i}-{key}">
						{key === 'step' ? 'Step' : key === 'min' ? 'Min gain' : 'Max gain'}
						<span class="ceLabelHint">optional</span>
					</label>
					<input
						id="{id}-f{i}-{key}"
						type="number"
						class="ceInput ceInputSmall"
						value={f[key] ?? ''}
						oninput={(e) => setRange(i, key, e.currentTarget.value)}
						placeholder={key === 'step'
							? f.type === 'TILT'
								? '0.1'
								: '0.5'
							: `${key === 'min' ? '-' : ''}${f.type === 'TILT' ? 2 : 20}`}
						step="any"
					/>
				</div>
			{/each}
		</div>
		{#if filterSkipReason(f, types)}
			<p class="ceWarnings">{filterSkipReason(f, types)}</p>
		{/if}
		{#if filterRangeProblem(f)}
			<p class="ceWarnings">
				{filterRangeProblem(f)} The app ignores a setting like this and uses its default.
			</p>
		{/if}
		<div class="ceFieldGroup">
			<label class="ceLabel" for="{id}-f{i}-desc">
				Description
				<span class="ceLabelHint">optional</span>
			</label>
			<!--
				A textarea, since a line break starts a paragraph. One text per language has no field
				here: it is kept, and exported as it came in.
			-->
			<textarea
				id="{id}-f{i}-desc"
				class="ceTextarea"
				value={isText(f.description) ? (f.description ?? '') : ''}
				oninput={(e) => setDescription(i, e.currentTarget.value)}
				placeholder={isText(f.description)
					? 'Low shelf at 105 Hz.'
					: 'Translated: edit it in config.js'}
				disabled={!isText(f.description)}></textarea>
		</div>
	</div>
{/each}
<button
	type="button"
	class="ceArrayAddBtn"
	onclick={() => filters.push({ id: '', name: '', type: 'PK', freq: 0, q: 0 })}
>
	<Icon name="plus" />
	Add filter
</button>
