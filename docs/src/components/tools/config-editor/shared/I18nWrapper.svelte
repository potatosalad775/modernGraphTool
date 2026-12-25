<script lang="ts" generics="T">
	import { Tabs } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import type { I18nArrayFormState } from '../../../../utils/configDefaults';
	import { configEditor } from '../config-store.svelte';
	import Checkbox from '../../shared/Checkbox.svelte';

	interface Props {
		/**
		 * Named `value` rather than `state`: a local binding called `state` makes
		 * every `$state(...)` in this file ambiguous with a store subscription on
		 * it, which Svelte warns about.
		 */
		value: I18nArrayFormState<T>;
		/** Renders the item editor for one language's items, which it may mutate. */
		renderItems: Snippet<[T[], string]>;
	}

	let { value = $bindable(), renderItems }: Props = $props();

	let currentLang = $state('default');

	let languageList = $derived(configEditor.config.LANGUAGE.LANGUAGE_LIST);
	let langs = $derived(languageList.map(([code]) => code).filter((c) => c !== 'en'));

	/*
	 * The renderer mutates the list it is given. A language without a list gets
	 * this draft, which becomes its list on the first entry: an empty list in the
	 * config is not the same as none, as the app then shows that language nothing.
	 */
	let draft = $state<T[]>([]);
	$effect.pre(() => {
		if (draft.length === 0) return;
		value.i18n[currentLang] = draft;
		draft = [];
	});
</script>

<div class="ceI18nWrapper">
	<Checkbox bind:checked={value.useI18n} label="Enable multilingual support" />

	{#if value.useI18n}
		<Tabs.Root class="ceTabsRoot" bind:value={currentLang}>
			<Tabs.List class="ceTabs">
				<Tabs.Trigger class="ceTab" value="default">Default (EN)</Tabs.Trigger>
				{#each langs as code (code)}
					<Tabs.Trigger class="ceTab" value={code}>
						{languageList.find(([c]) => c === code)?.[1] ?? code}
					</Tabs.Trigger>
				{/each}
			</Tabs.List>

			<Tabs.Content class="ceTabContent" value="default">
				{@render renderItems(value.items, 'default')}
			</Tabs.Content>
			{#each langs as code (code)}
				<Tabs.Content class="ceTabContent" value={code}>
					{@render renderItems(value.i18n[code] ?? draft, code)}
				</Tabs.Content>
			{/each}
		</Tabs.Root>
	{:else}
		{@render renderItems(value.items, 'default')}
	{/if}
</div>
