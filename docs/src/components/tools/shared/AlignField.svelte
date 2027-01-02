<script lang="ts">
	import type { SampleAlign } from '../../../utils/sampleAlign';

	interface Props {
		value: SampleAlign | undefined;
		/** Offer "Use the default", which leaves `value` undefined. */
		inheritable?: boolean;
	}

	let { value = $bindable(), inheritable = false }: Props = $props();

	const id = $props.id();

	let mode = $derived(typeof value === 'number' ? 'hz' : (value ?? 'default'));

	function setMode(next: string) {
		value = next === 'hz' ? 1000 : next === 'none' || next === 'mid' ? next : undefined;
	}

	/** On `change`, not `input`: clamping each keystroke would turn the "1" of "1000" into 20.
	 *  A cleared field goes back to the value it had. */
	function setFrequency(input: HTMLInputElement) {
		const typed = input.valueAsNumber;
		if (Number.isFinite(typed)) value = Math.min(20000, Math.max(20, typed));
		input.value = String(value);
	}
</script>

<div class="ceFieldGroup">
	<label class="ceLabel" for="{id}-align">
		Run Alignment
		<span class="ceLabelHint">levels the runs with each other</span>
	</label>
	<select
		id="{id}-align"
		class="ceSelect"
		value={mode}
		onchange={(e) => setMode(e.currentTarget.value)}
	>
		{#if inheritable}<option value="default">Use the default</option>{/if}
		<option value="none">None, as measured</option>
		<option value="mid">Midrange average (300 Hz to 3 kHz)</option>
		<option value="hz">At one frequency</option>
	</select>
</div>

{#if typeof value === 'number'}
	<div class="ceFieldGroup">
		<label class="ceLabel" for="{id}-align-hz">
			Alignment Frequency
			<span class="ceLabelHint">Hz, 20 - 20000</span>
		</label>
		<input
			id="{id}-align-hz"
			type="number"
			class="ceNumberInline"
			{value}
			onchange={(e) => setFrequency(e.currentTarget)}
			min="20"
			max="20000"
		/>
	</div>
{/if}
