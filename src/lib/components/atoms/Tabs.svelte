<script lang="ts" generics="T extends string">
	import { Tabs } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { twMerge } from 'tailwind-merge';

	/**
	 * A tab strip that switches the panel below it — the History / Bookmarks
	 * lists, say. For picking a value that leaves the content alone, use
	 * `SegmentedControl` instead: tabs announce "tab 1 of 2" and own a panel.
	 *
	 * Each item's panel comes from the one `panel` snippet, called with the
	 * item's value. Only the selected panel is rendered.
	 *
	 * `framed` draws one rounded border around the strip and the panel, so the
	 * tabs read as the header of the content they switch. Panel content should
	 * then drop its own outer border.
	 *
	 * `actions` sits at the end of the strip, outside the tab list: a tab list
	 * may hold only tabs.
	 */
	let {
		value = $bindable(),
		items,
		label,
		panel,
		actions,
		framed = false,
		expandTrigger = false,
		class: className = '',
		contentClass = ''
	}: {
		value: T;
		items: readonly { value: T; label: string }[];
		/** Accessible name for the tab list. */
		label: string;
		panel: Snippet<[T]>;
		actions?: Snippet;
		framed?: boolean;
		expandTrigger?: boolean;
		class?: string;
		/**
		 * Merged over each panel's defaults with `tailwind-merge`. With `min-h-0 flex-1
		 * overflow-y-auto`, and the root given a height, the panel scrolls under a fixed strip.
		 */
		contentClass?: string;
	} = $props();
</script>

<Tabs.Root
	bind:value={() => value, (next) => (value = next as T)}
	class="flex flex-col {framed
		? 'overflow-hidden rounded-md border border-line-strong'
		: ''} {className}"
>
	<div class="flex border-b border-line-strong">
		<Tabs.List aria-label={label} class="flex min-w-0 flex-1">
			{#each items as item (item.value)}
				<!--
					`px-2`: four tabs and an action fit a 320 px phone in Russian. Labels longer
					still truncate instead of running under the action.
				-->
				<Tabs.Trigger
					value={item.value}
					class="-mb-px min-h-9 min-w-0 cursor-pointer truncate border-b-2 border-transparent px-2 py-1.5 text-xs font-medium text-muted transition-colors hover:text-base-content focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden focus-visible:ring-inset data-[state=active]:border-accent data-[state=active]:text-base-content {expandTrigger
						? 'flex-1'
						: ''}"
				>
					{item.label}
				</Tabs.Trigger>
			{/each}
		</Tabs.List>
		{#if actions}
			<div class="flex shrink-0 items-center px-1">{@render actions()}</div>
		{/if}
	</div>
	{#each items as item (item.value)}
		<Tabs.Content
			value={item.value}
			class={twMerge(
				framed ? '' : 'mt-2 rounded-md',
				'focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden focus-visible:ring-inset',
				contentClass
			)}
		>
			<!-- bits-ui only hides an inactive panel; skip rendering it outright. -->
			{#if value === item.value}
				{@render panel(item.value)}
			{/if}
		</Tabs.Content>
	{/each}
</Tabs.Root>
