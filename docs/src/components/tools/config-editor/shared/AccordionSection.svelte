<script lang="ts">
	import { Collapsible } from 'bits-ui';
	import { untrack, type Snippet } from 'svelte';
	import Icon from '../../shared/Icon.svelte';
	import Switch from '../../shared/Switch.svelte';

	interface Props {
		id: string;
		title: string;
		description: string;
		learnMoreHref: string;
		/** Show an enable/disable switch in the header */
		optional?: boolean;
		enabled?: boolean;
		defaultOpen?: boolean;
		children: Snippet;
	}

	let {
		id,
		title,
		description,
		learnMoreHref,
		optional = false,
		enabled = $bindable(true),
		defaultOpen = false,
		children
	}: Props = $props();

	// Seeded once and then owned by this component — a later change to the prop
	// must not slam a section shut while someone is editing it. `untrack` says
	// that deliberately, rather than leaving it as an accidental capture.
	let open = $state(untrack(() => defaultOpen));

	/*
	 * These are plain <a> tags that `remark-docs-links` never sees, and a relative href would
	 * resolve against the trailing-slashed page URL, so the site base goes in here.
	 */
	const base = import.meta.env.BASE_URL.replace(/\/$/, '');
	let resolvedLearnMoreHref = $derived(`${base}/${learnMoreHref.replace(/^\.?\//, '')}`);
</script>

<!-- The switch sits beside the trigger, not in it: a button cannot contain another control. -->
<Collapsible.Root class="ceSection" bind:open {id}>
	<div class="ceSectionHeader">
		<Collapsible.Trigger class="ceSectionTrigger">
			<Icon name="chevron" class="ceSectionChevron" />
			<span class="ceSectionTitle">{title}</span>
		</Collapsible.Trigger>
		{#if optional}
			<Switch bind:checked={enabled} ariaLabel="Enable {title}" />
		{/if}
	</div>

	<Collapsible.Content class="ceSectionBody">
		<p class="ceSectionDescription">
			{description}
			<a
				href={resolvedLearnMoreHref}
				target="_blank"
				rel="noopener noreferrer"
				class="ceSectionLearnMore"
			>
				Learn more
			</a>
		</p>
		{#if optional && !enabled}
			<p class="ceSectionDescription">
				This section is disabled. Enable it to configure these settings.
			</p>
		{:else}
			{@render children()}
		{/if}
	</Collapsible.Content>
</Collapsible.Root>
