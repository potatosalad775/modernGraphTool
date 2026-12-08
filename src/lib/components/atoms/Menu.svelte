<script lang="ts" module>
	import type { Component } from 'svelte';

	export interface MenuItem {
		label: string;
		/** A second line under the label, read as the item's description. */
		hint?: string;
		icon?: Component<{ class?: string }>;
		onSelect: () => void;
		disabled?: boolean;
		/** A delete: drawn in the error colour. */
		destructive?: boolean;
	}

	/** Items under a heading, set off from the rest by a rule. */
	export interface MenuGroup {
		heading: string;
		items: readonly MenuItem[];
	}
</script>

<script lang="ts">
	import { DropdownMenu } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { twMerge } from 'tailwind-merge';
	import { floatingSurfaceClass } from './surface.js';

	/**
	 * A list of actions behind a button: `role="menu"`, arrow keys, typeahead, and it closes on a
	 * pick. For a panel that holds controls (a search box, sliders, links) use `PopoverPanel`; for
	 * picking a value, `NativeSelect` or `SelectMenu`.
	 */
	let {
		trigger,
		items,
		align = 'end',
		onCloseAutoFocus,
		contentClass = ''
	}: {
		/** The button that opens the menu. Spread `props` onto it. */
		trigger: Snippet<[{ props: Record<string, unknown> }]>;
		/** Items, or groups of them under a heading. */
		items: readonly (MenuItem | MenuGroup)[];
		align?: 'start' | 'center' | 'end';
		/** Call `preventDefault()` to keep focus from going back to the trigger. */
		onCloseAutoFocus?: (event: Event) => void;
		contentClass?: string;
	} = $props();

	const uid = $props.id();

	const contentClasses = $derived(
		twMerge(
			floatingSurfaceClass,
			'max-h-(--bits-dropdown-menu-content-available-height) min-w-36 overflow-y-auto p-1 text-xs',
			contentClass
		)
	);
</script>

{#snippet menuItem(item: MenuItem, hintId: string)}
	<DropdownMenu.Item
		onSelect={item.onSelect}
		disabled={item.disabled}
		aria-label={item.hint ? item.label : undefined}
		aria-describedby={item.hint ? hintId : undefined}
		class="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 outline-hidden transition-colors data-disabled:cursor-not-allowed data-disabled:opacity-50 data-highlighted:bg-fill {item.destructive
			? 'text-error'
			: 'text-base-content'}"
	>
		{#if item.icon}
			<item.icon class="size-3.5 shrink-0" />
		{/if}
		{#if item.hint}
			<span class="flex min-w-0 flex-col">
				<span>{item.label}</span>
				<span id={hintId} class="text-xs text-muted">{item.hint}</span>
			</span>
		{:else}
			{item.label}
		{/if}
	</DropdownMenu.Item>
{/snippet}

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			{@render trigger({ props })}
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Portal>
		<DropdownMenu.Content {align} sideOffset={4} class={contentClasses} {onCloseAutoFocus}>
			{#each items as entry, i (i)}
				{#if 'heading' in entry}
					{#if i > 0}
						<DropdownMenu.Separator class="-mx-1 my-1 h-px bg-line-subtle" />
					{/if}
					<DropdownMenu.Group>
						<DropdownMenu.GroupHeading class="px-2 pt-1 pb-0.5 text-2xs font-medium text-muted">
							{entry.heading}
						</DropdownMenu.GroupHeading>
						{#each entry.items as item, j (j)}
							{@render menuItem(item, `${uid}-${i}-${j}`)}
						{/each}
					</DropdownMenu.Group>
				{:else}
					{@render menuItem(entry, `${uid}-${i}`)}
				{/if}
			{/each}
		</DropdownMenu.Content>
	</DropdownMenu.Portal>
</DropdownMenu.Root>
