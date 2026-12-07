<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';
	import { twMerge } from 'tailwind-merge';
	import { fieldClass, fieldSizeClass } from './field.js';

	let {
		icon,
		label,
		placeholder = '',
		value = $bindable(),
		class: className = '',
		type = 'text',
		size = 'md',
		...restProps
	}: {
		icon?: Snippet;
		label?: string;
		placeholder?: string;
		value: string;
		type?: string;
		/** Height on the control scale in layout.css, the same steps as a Button's. */
		size?: 'sm' | 'md' | 'lg';
		class?: string;
		// Everything else lands on the <input>: aria-label, handlers, attachments.
	} & Omit<HTMLInputAttributes, 'value' | 'type' | 'class' | 'placeholder' | 'size'> = $props();
</script>

<label class="flex w-full gap-1 text-sm font-medium text-base-content {className}">
	{#if label}
		<span>{label}</span>
	{/if}
	<div class="relative flex-1 gap-1">
		{#if icon}
			<div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
				{@render icon()}
			</div>
		{/if}
		<input
			{type}
			bind:value
			{placeholder}
			class={twMerge('block w-full', fieldClass, fieldSizeClass[size], icon && 'pl-9')}
			{...restProps}
		/>
	</div>
</label>
