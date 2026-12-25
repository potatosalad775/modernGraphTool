<script lang="ts">
	// Styles come from `src/styles/tools.css`, imported by the .astro page.
	import { phoneBook } from './phone-book-store.svelte';
	import { serializePhoneBook } from '../../../utils/phoneBookConverter';
	import ImportPanel from './ImportPanel.svelte';
	import ExportBar from '../shared/ExportBar.svelte';
	import BrandList from './BrandList.svelte';
	import BrandEditor from './BrandEditor.svelte';

	let selectedBrandId = $state<string | null>(null);

	// The first brand when none is picked, or the picked one was deleted or replaced by an import.
	let selectedBrand = $derived(
		phoneBook.book.find((b) => b.id === selectedBrandId) ?? phoneBook.book[0] ?? null
	);
</script>

<div class="toolContainer">
	<ImportPanel />
	<div class="pbLayout">
		<BrandList
			selectedBrandId={selectedBrand?.id ?? null}
			onSelect={(id) => (selectedBrandId = id)}
		/>
		<!-- Keyed so each brand gets its own expand/collapse state. -->
		{#key selectedBrand?.id}
			<BrandEditor brand={selectedBrand} />
		{/key}
	</div>
	<ExportBar
		output={serializePhoneBook(phoneBook.book)}
		filename="phone_book.json"
		type="application/json"
	/>
</div>
