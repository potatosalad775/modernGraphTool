<script lang="ts">
	/**
	 * A number whose digits roll to a new value, so a readout that changes on its own is
	 * noticed without a colour the theme would have to supply.
	 *
	 * The roll is a CSS transition: it retargets when the value changes mid-roll (a slider
	 * drag), does not run on mount, and is instant under reduced motion (`routes/layout.css`).
	 *
	 * Each column moves straight to its digit, so a carry (`-9.9` to `-10.0`) rolls back
	 * through the whole strip where an odometer would step forward by one.
	 */
	let {
		value,
		class: className = ''
	}: {
		/** The number as shown, already formatted: `-6.0`. */
		value: string;
		class?: string;
	} = $props();

	const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

	/** Keyed by place, counted from the right, so a digit keeps its column when the number grows. */
	const chars = $derived(value.split('').map((char, i, all) => ({ char, place: all.length - i })));
</script>

<!--
	No wrapping: each inline-block column would otherwise let the line break beside it. And no
	whitespace between the two spans: the first is out of flow, so it would show as a leading gap.
-->
<span class="whitespace-nowrap tabular-nums {className}">
	<span class="sr-only">{value}</span><span aria-hidden="true" class="select-none">
		{#each chars as { char, place } (place)}
			{#if DIGITS.includes(char)}
				<!-- One line tall, and on the line's own box: a clipped inline-block has no text baseline. -->
				<span class="inline-block h-lh overflow-hidden align-bottom">
					<span
						class="flex flex-col transition-[translate] duration-(--motion-slow) ease-out"
						style:translate="0 {-10 * Number(char)}%"
						data-rolling-digit={char}
					>
						{#each DIGITS as digit (digit)}
							<span>{digit}</span>
						{/each}
					</span>
				</span>
			{:else}
				{char}
			{/if}
		{/each}
	</span>
</span>
