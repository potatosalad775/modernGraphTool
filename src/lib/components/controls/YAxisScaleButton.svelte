<script lang="ts">
	import { minIndex } from 'd3';
	import * as m from '#lib/paraglide/messages.js';
	import { graphStore } from '#lib/stores/graph-store.svelte.js';
	import Button from '../atoms/Button.svelte';

	const options = [30, 40, 50, 60, 80] as const;

	const currentIndex = $derived(minIndex(options, (dB) => Math.abs(dB - graphStore.yScale)));

	function handleClick() {
		const nextIndex = (currentIndex + 1) % options.length;
		graphStore.yScale = options[nextIndex];
	}
</script>

<Button
	label={m.y_axis_scale_button_label()}
	onclick={handleClick}
	variant="outline"
	size="toolbar"
>
	<span class="h-5 w-px bg-line-strong"></span>
	<b>{options[currentIndex]}dB</b>
</Button>
