<script lang="ts">
	import type { Snippet } from 'svelte';
	import { twMerge } from 'tailwind-merge';

	/**
	 * One settings row: the label on the left, its control on the right.
	 *
	 * The control is the child. It gets the label's id to name itself with
	 * (`aria-labelledby={labelId}`), because a `<label for>` does not reach a bits-ui switch.
	 * A control that should share the row evenly with the label takes `class="flex-1"`.
	 */
	let {
		label,
		info,
		class: className,
		children
	}: {
		label: string;
		/** An `InfoPopover` shown right after the label. */
		info?: Snippet;
		class?: string;
		children: Snippet<[{ labelId: string }]>;
	} = $props();

	const labelId = $props.id();
</script>

<div class={twMerge('flex items-center gap-2', className)}>
	<div class="flex min-w-0 flex-1 items-center gap-0.5">
		<span id={labelId} class="text-xs font-medium text-muted">{label}</span>
		{@render info?.()}
	</div>
	{@render children({ labelId })}
</div>
