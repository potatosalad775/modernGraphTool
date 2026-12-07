<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { HTMLInputAttributes } from 'svelte/elements';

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

	const sizeClasses = {
		sm: 'h-(--control-sm) px-2 text-xs',
		md: 'h-(--control-md) px-2.5 text-sm',
		lg: 'h-(--control-lg) px-3 text-sm'
	} as const;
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
			class="block w-full rounded-md border border-line-strong placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 {sizeClasses[
				size
			]} {icon ? 'pl-9' : ''}"
			{...restProps}
		/>
	</div>
</label>
