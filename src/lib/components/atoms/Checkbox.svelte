<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { twMerge } from 'tailwind-merge';

	/**
	 * The system checkbox in the accent colour. The box only: wrap it in a `<label>` with its
	 * text, or give it an `aria-label`. For a setting that takes effect at once, use `Switch`.
	 */
	let {
		checked = $bindable(false),
		class: className,
		...restProps
	}: Omit<HTMLInputAttributes, 'type' | 'checked' | 'class'> & {
		checked?: boolean;
		class?: string;
	} = $props();
</script>

<input
	type="checkbox"
	bind:checked
	{...restProps}
	class={twMerge(
		'size-4 shrink-0 cursor-pointer accent-accent disabled:cursor-not-allowed disabled:opacity-50',
		className
	)}
/>
