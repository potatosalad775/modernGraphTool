<script lang="ts">
	import { ChevronDown } from '@lucide/svelte';
	import { Accordion, type WithChildren } from 'bits-ui';
	import { fade } from 'svelte/transition';
	import { MOTION_FAST } from '#lib/utils/motion.svelte.js';
	import { followReveal } from '#lib/utils/scroll-anchor.js';

	let {
		revealOnOpen = false,
		title,
		children,
		...restProps
	}: WithChildren<Accordion.ItemProps> & {
		/** Scroll the opened section into view, header kept on screen. */
		revealOnOpen?: boolean;
		title: string;
	} = $props();

	// Runs when the content mounts, i.e. on open, and follows content that
	// loads in after it.
	function reveal(node: HTMLElement) {
		return followReveal(node, node.closest('[data-accordion-item]') ?? node);
	}
</script>

<Accordion.Item {...restProps}>
	<!-- Outline: h1 site, h2 panel (AppShell), h3 section. -->
	<Accordion.Header level={3}>
		<Accordion.Trigger
			class="flex w-full flex-1 cursor-pointer items-center gap-2 rounded-md p-2 text-sm font-medium text-muted transition-all select-none hover:bg-fill [&[data-state=open]>svg]:rotate-180"
		>
			<ChevronDown class="h-4 w-4 transition-transform" />
			{title}
		</Accordion.Trigger>
	</Accordion.Header>
	<Accordion.Content>
		{#snippet child({ props, open })}
			{#if open}
				<div
					{...props}
					transition:fade={{ duration: MOTION_FAST }}
					{@attach revealOnOpen && reveal}
				>
					{@render children?.()}
				</div>
			{/if}
		{/snippet}
	</Accordion.Content>
</Accordion.Item>
