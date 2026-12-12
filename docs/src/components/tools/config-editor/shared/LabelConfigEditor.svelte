<script lang="ts">
	import type { LabelFormState } from '../../../../utils/configDefaults';
	import Checkbox from '../../shared/Checkbox.svelte';

	interface Props {
		label: string;
		value: LabelFormState & {
			MAX_ROWS?: number;
			BACKGROUND_OPACITY?: number;
			ENLARGE_ON_PHONE?: boolean;
		};
		/** The legend (`LABEL`): it alone has `MAX_ROWS`, `BACKGROUND_OPACITY` and `ENLARGE_ON_PHONE`, and an empty offset means its inset. */
		legend?: boolean;
	}

	let { label, value = $bindable(), legend = false }: Props = $props();

	const LOCATIONS = ['BOTTOM_LEFT', 'BOTTOM_RIGHT', 'TOP_LEFT', 'TOP_RIGHT'];
	/** 650 is the legend's default: its names are set against regular-weight key lines. */
	const WEIGHTS = ['100', '200', '300', '400', '500', '600', '650', '700', '800', '900'];
	const DIRECTIONS = ['LEFT', 'RIGHT', 'UP', 'DOWN'] as const;

	const id = $props.id();
</script>

<div class="ceSubSection">
	<div class="ceSubSectionTitle">{label}</div>

	<div class="ceCardGrid">
		<div class="ceFieldGroup">
			<label class="ceLabel" for="{id}-location">Location</label>
			<select id="{id}-location" class="ceSelect" bind:value={value.LOCATION}>
				{#each LOCATIONS as loc (loc)}
					<option value={loc}>{loc.replace(/_/g, ' ')}</option>
				{/each}
			</select>
		</div>

		<div class="ceFieldGroup">
			<label class="ceLabel" for="{id}-size">Text Size</label>
			<input
				id="{id}-size"
				type="text"
				class="ceInput ceInputSmall"
				bind:value={value.TEXT_SIZE}
				placeholder={legend ? '11px' : '14px'}
			/>
		</div>

		<div class="ceFieldGroup">
			<label class="ceLabel" for="{id}-weight">Font Weight</label>
			<select id="{id}-weight" class="ceSelect" bind:value={value.TEXT_WEIGHT}>
				{#each WEIGHTS as w (w)}
					<option value={w}>{w}</option>
				{/each}
			</select>
		</div>

		{#if legend}
			<div class="ceFieldGroup">
				<label class="ceLabel" for="{id}-rows">Max Rows</label>
				<input
					id="{id}-rows"
					type="number"
					min="1"
					step="1"
					class="ceInput ceInputSmall"
					bind:value={value.MAX_ROWS}
				/>
			</div>
			<div class="ceFieldGroup">
				<label class="ceLabel" for="{id}-opacity">Background Opacity</label>
				<input
					id="{id}-opacity"
					type="number"
					min="0"
					max="1"
					step="0.05"
					class="ceInput ceInputSmall"
					bind:value={value.BACKGROUND_OPACITY}
				/>
			</div>
		{/if}
	</div>

	{#if legend}
		<Checkbox
			bind:checked={() => value.ENLARGE_ON_PHONE ?? false, (on) => (value.ENLARGE_ON_PHONE = on)}
			label="Larger text on a phone-sized graph"
		/>
	{/if}

	<div class="ceFieldGroup">
		<span class="ceLabel">
			Position Offsets{#if legend}&nbsp;(empty: inset from the corner){/if}
		</span>
		<div class="ceCardGrid">
			{#each DIRECTIONS as dir (dir)}
				<div style="display: flex; align-items: center; gap: 0.375rem;">
					<label style="font-size: 0.75rem; min-width: 40px;" for="{id}-pos-{dir}">{dir}</label>
					<input
						id="{id}-pos-{dir}"
						type="text"
						class="ceInput ceInputSmall"
						bind:value={value.POSITION[dir]}
						placeholder={legend ? 'auto' : '0'}
					/>
				</div>
			{/each}
		</div>
	</div>
</div>
