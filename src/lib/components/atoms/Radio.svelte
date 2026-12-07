<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { twMerge } from 'tailwind-merge';

	/**
	 * The system radio button in the accent colour. The dot only: wrap it in a `<label>` with
	 * its text. Radios of one question share a `name`; the caller says which is `checked`.
	 * For two to four short choices in a row, `SegmentedControl` reads better.
	 */
	let {
		class: className,
		...restProps
	}: Omit<HTMLInputAttributes, 'type' | 'class'> & { class?: string } = $props();
</script>

<input
	type="radio"
	{...restProps}
	class={twMerge(
		'size-4 shrink-0 cursor-pointer accent-accent disabled:cursor-not-allowed disabled:opacity-50',
		className
	)}
/>
