<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { twMerge } from 'tailwind-merge';
	import { fieldClass, fieldSizeClass } from './field.js';

	/**
	 * A number input. Everything but `size`, `spinner` and `class` lands on the `<input>`:
	 * `min`, `max`, `step`, handlers, ARIA. `aria-invalid` turns the border to the error colour.
	 *
	 * `value` goes one way, like on the element itself: pass it, and commit an edit in
	 * `onchange` (or `oninput`). The atom keeps no copy, so a box the caller resets by hand
	 * (`input.value = ...` after a refused edit) stays reset.
	 */
	let {
		size = 'sm',
		spinner = true,
		class: className,
		...restProps
	}: Omit<HTMLInputAttributes, 'type' | 'size' | 'class'> & {
		size?: 'xs' | 'sm' | 'md';
		/** False hides the browser's up / down arrows, for a box too narrow to hold them. */
		spinner?: boolean;
		/** Merged over the defaults with tailwind-merge: a plain `w-16` or `text-right` wins. */
		class?: string;
	} = $props();

	const noSpinner =
		'[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none';
</script>

<input
	type="number"
	{...restProps}
	class={twMerge(
		fieldClass,
		fieldSizeClass[size],
		'tabular-nums',
		!spinner && noSpinner,
		className
	)}
/>
