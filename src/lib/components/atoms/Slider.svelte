<script lang="ts">
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { twMerge } from 'tailwind-merge';

	/**
	 * A range input with the thin track. The thumb and its focus ring are drawn in layout.css:
	 * they are pseudo-elements, one rule per browser engine.
	 *
	 * Everything but `class` lands on the `<input>`; `value` goes one way, with `oninput`. Give it a name (`aria-label` or a
	 * `<label for>`) and, where the number alone says little, an `aria-valuetext`.
	 */
	let {
		class: className,
		roomy = false,
		...restProps
	}: Omit<HTMLInputAttributes, 'type' | 'class'> & {
		/**
		 * A taller box around the same thin track, for a slider worked by a finger: the track
		 * alone is 4 px to aim at. The padding takes the press, and the track is still all that
		 * is painted.
		 */
		roomy?: boolean;
		/** Merged over the defaults with tailwind-merge. Width is the caller's: `w-full`, `flex-1`. */
		class?: string;
	} = $props();
</script>

<!-- The track is line-control: 3:1 against every surface (WCAG 1.4.11). -->
<input
	type="range"
	{...restProps}
	data-roomy={roomy || undefined}
	class={twMerge(
		roomy && 'box-content bg-clip-content py-3',
		'h-1 min-w-0 cursor-pointer appearance-none rounded-full bg-line-control accent-accent disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50',
		className
	)}
/>
