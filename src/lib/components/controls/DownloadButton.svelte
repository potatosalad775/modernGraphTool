<script lang="ts">
	import * as m from '#lib/paraglide/messages.js';
	import { dataProvider } from '#lib/services/data-provider.svelte.js';
	import type { FRDataObject } from '#lib/types/data-types.js';
	import { Download } from '@lucide/svelte';
	import Menu, { type MenuItem } from '#lib/components/atoms/Menu.svelte';
	import Button from '../atoms/Button.svelte';

	// `name` is what a screen reader calls the curve; set inside a list of rows, it keeps the
	// trigger from announcing a bare "Download" on every one of them.
	let { uuid, item, name }: { uuid: string; item: FRDataObject; name?: string } = $props();

	let triggerLabel = $derived(name ? m.selection_list_download_named({ name }) : undefined);

	// A plain curve has nothing to choose, so it stays one click. A sample set
	// asks whether to take the runs too: `channels` holds only their average,
	// and that average was all this button used to export.
	let hasRuns = $derived((item.samples?.length ?? 0) > 0);
	const items: MenuItem[] = [
		{
			label: m.selection_list_download_average(),
			hint: m.selection_list_download_average_hint(),
			onSelect: () => download(false)
		},
		{
			label: m.selection_list_download_all(),
			hint: m.selection_list_download_all_hint(),
			onSelect: () => download(true)
		}
	];

	function download(runs: boolean): void {
		void dataProvider.downloadFRDataWithUUID(uuid, { runs });
	}
</script>

{#if hasRuns}
	<Menu {items} contentClass="w-60 text-sm">
		{#snippet trigger({ props })}
			<Button
				{...props}
				title={m.selection_list_download()}
				aria-label={triggerLabel}
				variant="ghost"
				size="icon"
				activeOnOpen
			>
				<Download class="h-4 w-4" aria-hidden="true" />
			</Button>
		{/snippet}
	</Menu>
{:else}
	<Button
		title={m.selection_list_download()}
		aria-label={triggerLabel}
		onclick={() => download(false)}
		variant="ghost"
		size="icon"
	>
		<Download class="h-4 w-4" aria-hidden="true" />
	</Button>
{/if}
