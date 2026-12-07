<script lang="ts">
	import { floatingSurfaceClass } from './surface.js';
	import { Select } from 'bits-ui';
	import type { SelectMenuGroup } from './select-menu.js';
	import { Check, ChevronDown } from '@lucide/svelte';

	/**
	 * Single-choice picker with grouped options — the styled stand-in for `<select>`.
	 *
	 * bits-ui `Select` keeps what the native element gave for free: listbox
	 * semantics, arrow keys, typeahead and "n of m, selected". A `PopoverPanel`
	 * of buttons (`EqOptionButton`'s shape) has none of that, which is fine for a
	 * searchable catalog but not for a control that replaces a select.
	 *
	 * The trigger is named by `label` *and* the current choice, through
	 * `aria-labelledby` — an `aria-label` alone would replace the shown value as
	 * the accessible name, so a screen reader would never hear what is selected.
	 *
	 * Empty groups are skipped, so callers can pass every group unconditionally.
	 *
	 * In the trigger the label truncates and the detail doesn't, so on a narrow
	 * header the part that tells two choices apart — "Front" vs "Back" under one
	 * device — stays visible.
	 */
	let {
		value,
		groups,
		onValueChange,
		label,
		placeholder,
		disabled = false,
		class: className = ''
	}: {
		/** `''` shows the placeholder. */
		value: string;
		groups: readonly SelectMenuGroup[];
		onValueChange: (value: string) => void;
		/** Accessible name; not drawn. */
		label: string;
		placeholder: string;
		disabled?: boolean;
		class?: string;
	} = $props();

	const uid = $props.id();

	const visibleGroups = $derived(groups.filter((g) => g.items.length > 0));
	const items = $derived(visibleGroups.flatMap((g) => g.items));
	const current = $derived(items.find((i) => i.value === value));
	const selectedLabel = $derived(current?.trigger?.label ?? current?.label ?? '');
	const selectedDetail = $derived(current?.trigger?.detail ?? current?.detail);
</script>

<Select.Root type="single" {value} {onValueChange} {items} {disabled}>
	<span id="{uid}-label" class="sr-only">{label}</span>
	<Select.Trigger
		aria-labelledby="{uid}-label {uid}-value"
		title={selectedLabel
			? [selectedLabel, selectedDetail].filter(Boolean).join(' · ')
			: placeholder}
		class="flex h-(--control-md) min-w-16 cursor-pointer items-center justify-between gap-1 rounded-md border border-line-control bg-base-100 px-2 text-left text-sm transition-colors hover:bg-fill-subtle focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 {className}"
	>
		<span id="{uid}-value" class="flex min-w-0 gap-1 {selectedLabel ? '' : 'text-subtle'}">
			<span class="truncate">{selectedLabel || placeholder}</span>
			{#if selectedLabel && selectedDetail}
				<span class="shrink-0 text-muted">· {selectedDetail}</span>
			{/if}
		</span>
		<ChevronDown class="size-3.5 shrink-0 text-subtle" aria-hidden="true" />
	</Select.Trigger>
	<Select.Portal>
		<Select.Content
			sideOffset={4}
			class="{floatingSurfaceClass} max-h-[min(20rem,var(--bits-select-content-available-height))] max-w-[min(24rem,var(--bits-select-content-available-width))] min-w-(--bits-select-anchor-width) overflow-y-auto p-1"
		>
			<Select.Viewport>
				{#each visibleGroups as group (group.id)}
					<Select.Group>
						<Select.GroupHeading
							class="px-2 py-1 text-2xs font-semibold tracking-wider text-muted uppercase"
						>
							{group.heading}
						</Select.GroupHeading>
						{#each group.items as item (item.value)}
							<Select.Item
								value={item.value}
								label={item.label}
								aria-label={item.ariaLabel}
								class="flex cursor-pointer items-center gap-2 rounded-md py-1 pr-2 text-sm text-base-content outline-hidden data-highlighted:bg-base-300 data-selected:font-medium data-selected:text-accent {item.indent
									? 'pl-5'
									: 'pl-2'}"
							>
								{#snippet children({ selected })}
									<span class="min-w-0 flex-1 truncate">{item.label}</span>
									{#if item.detail}
										<span class="shrink-0 text-xs font-normal text-muted">
											{item.detail}
										</span>
									{/if}
									{#if selected}
										<Check class="size-3.5 shrink-0" aria-hidden="true" />
									{/if}
								{/snippet}
							</Select.Item>
						{/each}
					</Select.Group>
				{/each}
			</Select.Viewport>
		</Select.Content>
	</Select.Portal>
</Select.Root>
