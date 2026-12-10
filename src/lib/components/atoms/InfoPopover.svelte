<script lang="ts">
	import type { Snippet } from 'svelte';
	import { CircleQuestionMark } from '@lucide/svelte';
	import Button from './Button.svelte';
	import PopoverPanel from './PopoverPanel.svelte';

	let {
		label,
		hint,
		size = 'xs',
		side = 'bottom',
		align = 'start',
		icon,
		class: className = '',
		children
	}: {
		/** Accessible name of the trigger. Translated — build it with `m.info_popover_about()`. */
		label: string;
		/** What the trigger's look marks (an error ring, say): its tooltip's second line and its description. */
		hint?: string;
		/** `sm` matches a row of `icon-sm` buttons; `xs` sits beside a text label. */
		size?: 'xs' | 'sm';
		side?: 'top' | 'bottom' | 'left' | 'right';
		align?: 'start' | 'center' | 'end';
		/** Optional icon to use instead of the default question mark. */
		icon?: Snippet;
		/** Trigger classes, for spacing against the surrounding layout. */
		class?: string;
		children: Snippet;
	} = $props();
</script>

<PopoverPanel {side} {align} {label} contentClass="w-5/6 max-w-xs">
	{#snippet trigger({ props })}
		<Button
			{...props}
			title={label}
			{hint}
			variant="ghost"
			size={size === 'sm' ? 'icon-sm' : 'icon-xs'}
			activeOnOpen
			class="opacity-80 hover:opacity-100 {className}"
		>
			{#if icon}
				{@render icon()}
			{:else}
				<CircleQuestionMark class={size === 'sm' ? 'size-4' : 'size-3'} />
			{/if}
		</Button>
	{/snippet}
	<div class="flex flex-col gap-2 text-xs text-pretty text-base-content">
		{@render children()}
	</div>
</PopoverPanel>
