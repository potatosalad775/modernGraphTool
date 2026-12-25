<script lang="ts">
	import { Checkbox } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	interface Props {
		checked: boolean;
		/** Rendered as the clickable label beside the box. */
		label?: string;
		/** Muted parenthetical after the label. */
		hint?: string;
		/**
		 * Richer label content than `label` + `hint` can express — a few of these
		 * carry `<code>` in the hint. Replaces both when given.
		 */
		children?: Snippet;
		/** For a box whose `checked` is computed by the caller. Everything else uses `bind:checked`. */
		onCheckedChange?: (checked: boolean) => void;
	}

	let { checked = $bindable(), label, hint, children, onCheckedChange }: Props = $props();

	const id = $props.id();
</script>

<!-- bits-ui renders a <button role="checkbox">, so the checked state reaches CSS as `data-state`. -->
<div class="ceToggleRow">
	<Checkbox.Root {id} class="ceCheckbox" bind:checked {onCheckedChange}>
		{#snippet children({ checked: isChecked })}
			{#if isChecked}
				<Icon name="check" class="ceCheckboxIcon" />
			{/if}
		{/snippet}
	</Checkbox.Root>
	<label for={id} class="ceToggleLabel">
		{#if children}
			{@render children()}
		{:else}
			{label}{#if hint}<span class="ceToggleHint">({hint})</span>{/if}
		{/if}
	</label>
</div>
