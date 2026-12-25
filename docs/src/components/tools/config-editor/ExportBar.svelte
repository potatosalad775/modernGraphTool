<script lang="ts">
	import { configEditor } from './config-store.svelte';
	import { formStateToConfigString } from '../../../utils/configConverter';
	import Icon from '../shared/Icon.svelte';
	import { copyText, downloadText } from '../shared/export';

	let showPreview = $state(false);
	let copied = $state(false);

	/*
	 * `$derived` replaces the React `useMemo`. Because `$state` is deeply
	 * reactive, this re-runs on any field edit anywhere in the form without the
	 * dependency array the memo needed — which had to be the whole state object,
	 * and so recomputed on every keystroke anyway.
	 */
	let output = $derived(formStateToConfigString(configEditor.config));

	const handleDownload = () => downloadText(output, 'application/javascript', 'config.js');

	async function handleCopy() {
		await copyText(output);
		copied = true;
		setTimeout(() => (copied = false), 2000);
	}
</script>

<div>
	<div class="ceExportBar">
		<button type="button" class="ceBtn ceBtnPrimary" onclick={handleDownload}>
			<Icon name="download" />
			Download config.js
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
				aria-label="Generated config.js"
				value={output}
				readonly
				spellcheck="false"></textarea>
		</div>
	{/if}
</div>
