<script lang="ts">
	import Icon from './Icon.svelte';
	import { copyText, downloadText } from './export';

	let { output, filename, type }: { output: string; filename: string; type: string } = $props();

	let showPreview = $state(false);
	let copied = $state(false);

	const handleDownload = () => downloadText(output, type, filename);

	async function handleCopy() {
		if (!(await copyText(output))) return;
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

<div>
	<div class="ceExportBar">
		<button type="button" class="ceBtn ceBtnPrimary" onclick={handleDownload}>
			<Icon name="download" />
			Download {filename}
		</button>
		<button type="button" class="ceBtn" onclick={handleCopy}>
			<Icon name={copied ? 'check' : 'copy'} />
			{copied ? 'Copied!' : 'Copy to clipboard'}
		</button>
		<button type="button" class="ceBtn" onclick={() => (showPreview = !showPreview)}>
			{showPreview ? 'Hide preview' : 'Preview output'}
		</button>
	</div>

	{#if showPreview}
		<!-- The bar is pinned, so it can be used far above where the preview opens. -->
		<div class="ceExportPreview" {@attach (node) => node.scrollIntoView({ block: 'nearest' })}>
			<textarea
				class="ceExportTextarea"
				aria-label="Generated {filename}"
				value={output}
				readonly
				spellcheck="false"></textarea>
		</div>
	{/if}
</div>
