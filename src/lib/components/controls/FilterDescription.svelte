<script lang="ts">
	import { sanitizeParagraphs } from '#lib/utils/html-sanitizer.js';
	import { trustedHtml } from '#lib/utils/trusted-types.js';

	// An admin's description of a filter, inside its InfoPopover: the same inline HTML subset as a
	// device's description, one paragraph per line of the text.
	let { text }: { text: string } = $props();

	const paragraphs = $derived(sanitizeParagraphs(text));
</script>

{#each paragraphs as html, i (i)}
	<!-- The links come out of `{@html}`, so they carry no classes of their own. -->
	<p class="wrap-break-word [&_a]:text-info [&_a:hover]:underline">
		{@html trustedHtml(html)}
	</p>
{/each}
