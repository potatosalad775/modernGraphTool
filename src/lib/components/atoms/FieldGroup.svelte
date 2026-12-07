<script lang="ts">
	import type { Snippet } from 'svelte';
	import { twMerge } from 'tailwind-merge';

	/**
	 * A bordered box with its name on the top edge, for controls that answer one question
	 * together: a Min and a Max, a device's settings. A real `<fieldset>` and `<legend>`, so the
	 * name is announced with each control inside.
	 */
	let {
		legend,
		legendId,
		class: className,
		children
	}: {
		legend: string;
		/** Set it when a control inside is named by the legend plus its own label. */
		legendId?: string;
		/** Merged over the defaults: `flex flex-col gap-1.5` to stack the content. */
		class?: string;
		children: Snippet;
	} = $props();
</script>

<fieldset class={twMerge('rounded-md border border-line px-3 py-2', className)}>
	<legend id={legendId} class="px-1 text-xs text-muted">{legend}</legend>
	{@render children()}
</fieldset>
