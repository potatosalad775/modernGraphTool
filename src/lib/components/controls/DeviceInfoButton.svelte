<script lang="ts">
	import { Info } from '@lucide/svelte';
	import * as m from '#lib/paraglide/messages.js';
	import type { PhoneMetadata } from '#lib/types/data-types.js';
	import { deviceName } from '#lib/utils/curve-name.js';
	import { sanitizeHtml } from '#lib/utils/html-sanitizer.js';
	import { trustedHtml } from '#lib/utils/trusted-types.js';
	import InfoPopover from '../atoms/InfoPopover.svelte';

	// What the Devices tab shows about a device, on request from its row in the Graphs panel: a
	// visitor who lands on a shared graph may never open that tab. The caller renders this only
	// for a device that has a description.
	// `name` is the curve's, variant included: what every other button of the row is named with.
	let { phone, name }: { phone: PhoneMetadata; name: string } = $props();

	// Operator-authored, so the same small inline HTML subset as in the Devices tab.
	const descHtml = $derived(sanitizeHtml(phone.description));
	const hasMeta = $derived(
		Boolean(phone.price || phone.reviewLink || phone.shopLink || phone.links?.length)
	);
</script>

{#snippet link(href: string, text: string)}
	<a {href} target="_blank" rel="external noopener noreferrer" class="text-info hover:underline">
		{text}
	</a>
{/snippet}

<InfoPopover label={m.info_popover_about({ topic: name })} size="sm" class="text-muted">
	{#snippet icon()}
		<Info class="size-4" aria-hidden="true" />
	{/snippet}
	<span class="text-sm font-semibold wrap-break-word">{deviceName(phone)}</span>
	<!-- The links come out of `{@html}`, so they carry no classes of their own. -->
	<div class="leading-snug wrap-break-word [&_a]:text-info [&_a:hover]:underline">
		{@html trustedHtml(descHtml)}
	</div>
	{#if hasMeta}
		<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
			{#if phone.price}
				<span class="text-muted">{phone.price}</span>
			{/if}
			{#if phone.reviewLink}
				{@render link(phone.reviewLink, m.phone_selector_item_review())}
			{/if}
			{#if phone.shopLink}
				{@render link(phone.shopLink, m.phone_selector_item_shop())}
			{/if}
			{#each phone.links ?? [] as extra, i (`${extra.url}\0${extra.label}${i}`)}
				{@render link(extra.url, extra.label)}
			{/each}
		</div>
	{/if}
</InfoPopover>
