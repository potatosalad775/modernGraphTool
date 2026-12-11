<script lang="ts">
	import Icon from '../../shared/Icon.svelte';
	import { configEditor } from '../config-store.svelte';
	import AccordionSection from '../shared/AccordionSection.svelte';

	let config = $derived(configEditor.config);
	let dashes = $derived(config.TRACE_STYLING.TARGET_TRACE_DASH);
	let colors = $derived(config.TRACE_STYLING.TARGET_TRACE_COLOR);
	const id = $props.id();
</script>

<AccordionSection
	id="section-trace-styling"
	title="Trace Styling"
	description="Line thickness for graph traces, and a dash pattern and a starting color per target. Dash values follow the SVG stroke-dasharray format; a color is a hex value, a plain oklch(L C H), rgb(), hsl() or a color name."
	learnMoreHref="./guide-for-admins/customize-page#trace_styling"
>
	<div class="ceCardGrid">
		<div class="ceFieldGroup">
			<label class="ceLabel" for="{id}-phone-thickness">Phone Trace Thickness</label>
			<input
				id="{id}-phone-thickness"
				type="number"
				class="ceInput ceInputSmall"
				bind:value={config.TRACE_STYLING.PHONE_TRACE_THICKNESS}
				min="0.5"
				max="10"
				step="0.5"
			/>
		</div>

		<div class="ceFieldGroup">
			<label class="ceLabel" for="{id}-target-thickness">Target Trace Thickness</label>
			<input
				id="{id}-target-thickness"
				type="number"
				class="ceInput ceInputSmall"
				bind:value={config.TRACE_STYLING.TARGET_TRACE_THICKNESS}
				min="0.5"
				max="10"
				step="0.5"
			/>
		</div>
	</div>

	<div class="ceFieldGroup">
		<span class="ceLabel">Target Trace Dash Patterns</span>
		<div class="ceArrayList">
			{#each dashes as dash, i (i)}
				<div class="ceArrayItem">
					<input
						type="text"
						class="ceInput"
						bind:value={dash.name}
						placeholder="Target name"
						aria-label="Target name {i + 1}"
						style="flex: 1;"
					/>
					<input
						type="text"
						class="ceInput ceInputSmall"
						bind:value={dash.dash}
						placeholder="10 10"
						aria-label="Dash pattern {i + 1}"
						style="width: 100px;"
					/>
					<button
						type="button"
						class="ceArrayRemoveBtn"
						onclick={() => dashes.splice(i, 1)}
						aria-label="Remove dash pattern {i + 1}"
					>
						<Icon name="close" />
					</button>
				</div>
			{/each}
		</div>
		<button type="button" class="ceArrayAddBtn" onclick={() => dashes.push({ name: '', dash: '' })}>
			<Icon name="plus" />
			Add dash pattern
		</button>
	</div>

	<div class="ceFieldGroup">
		<span class="ceLabel">Target Trace Colors</span>
		<div class="ceArrayList">
			{#each colors as color, i (i)}
				<div class="ceArrayItem">
					<input
						type="text"
						class="ceInput"
						bind:value={color.name}
						placeholder="Target name"
						aria-label="Target name for color {i + 1}"
						style="flex: 1;"
					/>
					<input
						type="text"
						class="ceInput ceInputSmall"
						bind:value={color.color}
						placeholder="#7a8ea8"
						aria-label="Color {i + 1}"
						style="width: 100px;"
					/>
					<button
						type="button"
						class="ceArrayRemoveBtn"
						onclick={() => colors.splice(i, 1)}
						aria-label="Remove target color {i + 1}"
					>
						<Icon name="close" />
					</button>
				</div>
			{/each}
		</div>
		<button
			type="button"
			class="ceArrayAddBtn"
			onclick={() => colors.push({ name: '', color: '' })}
		>
			<Icon name="plus" />
			Add target color
		</button>
	</div>
</AccordionSection>
