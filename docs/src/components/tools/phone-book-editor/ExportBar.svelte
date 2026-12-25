<script lang="ts">
	import { serializePhoneBook } from '../../../utils/phoneBookConverter';
	import { phoneBook } from './phone-book-store.svelte';
	import Icon from '../shared/Icon.svelte';
	import { copyText, downloadText } from '../shared/export';

	let showPreview = $state(false);
	let copied = $state(false);

	let output = $derived(serializePhoneBook(phoneBook.book));

	const handleDownload = () => downloadText(output, 'application/json', 'phone_book.json');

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
			Download phone_book.json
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
				aria-label="Generated phone_book.json"
				value={output}
				readonly
				spellcheck="false"></textarea>
		</div>
	{/if}
</div>
