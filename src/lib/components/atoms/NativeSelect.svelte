<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLSelectAttributes } from 'svelte/elements';
	import { ChevronDown } from '@lucide/svelte';
	import { twMerge } from 'tailwind-merge';
	import { fieldClass, fieldSizeClass } from './field.js';

	/**
	 * The system `<select>`, drawn as the same box as `SelectMenu`'s trigger. The default choice
	 * for a plain list: a phone opens its own picker for it. Reach for `SelectMenu` only when
	 * the options need groups or a second line of detail.
	 *
	 * `value` goes one way, like on the element itself: pass it and commit the pick in
	 * `onchange`. The atom keeps no copy, so a caller can still put the old choice back by hand
	 * after a refused change.
	 *
	 * The `<option>` elements are the children. Everything but `size` and `class` lands on the
	 * `<select>`. `class` goes on the wrapper, which is what sits in the caller's layout
	 * (`w-full`, `flex-1`); the select fills it.
	 */
	let {
		size = 'sm',
		class: className,
		children,
		...restProps
	}: Omit<HTMLSelectAttributes, 'size' | 'class'> & {
		size?: 'sm' | 'md';
		class?: string;
		children: Snippet;
	} = $props();
</script>

<span class={twMerge('relative inline-flex min-w-0', className)}>
	<select
		{...restProps}
		class={twMerge(
			fieldClass,
			fieldSizeClass[size],
			'w-full min-w-0 cursor-pointer appearance-none truncate pr-6 hover:bg-fill-subtle'
		)}
	>
		{@render children()}
	</select>
	<ChevronDown
		class="pointer-events-none absolute top-1/2 right-1.5 size-3.5 -translate-y-1/2 text-subtle"
		aria-hidden="true"
	/>
</span>
