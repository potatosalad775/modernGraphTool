<script lang="ts">
	import { Tabs } from 'bits-ui';
	import Icon from '../shared/Icon.svelte';
	import { configEditor } from './config-store.svelte';
	import {
		parseV2Config,
		parseV1Extensions,
		parseCrinGraphConfig,
		convertV1ToV2,
		convertCrinGraphToV2,
		configToFormState
	} from '../../../utils/configConverter';

	type ImportTab = 'v2' | 'v1' | 'crin';

	const TABS: Array<{ id: ImportTab; label: string; placeholder: string }> = [
		{ id: 'v2', label: 'Import v2', placeholder: 'Paste your v2 config.js content here...' },
		{ id: 'v1', label: 'Convert v1', placeholder: 'Paste your v1 config.js content here...' },
		{
			id: 'crin',
			label: 'Convert CrinGraph',
			placeholder: 'Paste your CrinGraph config.js content here...'
		}
	];

	let activeTab = $state<ImportTab>('v2');
	let input = $state('');
	let v1Extensions = $state('');
	let error = $state<string | null>(null);
	let warnings = $state<string[]>([]);
	let success = $state<string | null>(null);

	function clearMessages() {
		error = null;
		warnings = [];
		success = null;
	}

	/** bits-ui passes a plain `string`; it is always one of the trigger values. */
	function selectTab(tab: string) {
		activeTab = tab as ImportTab;
		clearMessages();
	}

	function loadDefaults() {
		clearMessages();
		configEditor.reset();
		input = '';
		v1Extensions = '';
		success = 'Loaded default configuration.';
	}

	function handleImport() {
		clearMessages();
		if (!input.trim()) {
			const kind = activeTab === 'v2' ? 'v2' : activeTab === 'v1' ? 'v1' : 'CrinGraph';
			error = `Please paste your ${kind} config.js content.`;
			return;
		}
		try {
			if (activeTab === 'v2') {
				configEditor.load(configToFormState(parseV2Config(input)));
				success = 'Config imported successfully. Edit the fields below and export when ready.';
				return;
			}

			// Both conversions round-trip through the emitted v2 string rather than
			// building form state directly, so the import path exercises the same
			// parser an operator's own file would.
			const result =
				activeTab === 'v1'
					? convertV1ToV2(
							parseV2Config(input),
							v1Extensions.trim() ? parseV1Extensions(v1Extensions) : null
						)
					: convertCrinGraphToV2(parseCrinGraphConfig(input));

			warnings = result.warnings;
			configEditor.load(configToFormState(parseV2Config(result.output)));
			success =
				activeTab === 'v1'
					? 'v1 config converted and imported. Review the settings below.'
					: 'CrinGraph config converted and imported. Review the settings below.';
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
	}

	function handleFileUpload(e: Event & { currentTarget: HTMLInputElement }) {
		const file = e.currentTarget.files?.[0];
		if (!file) return;
		const reader = new FileReader();
		reader.onload = () => {
			input = reader.result as string;
		};
		reader.readAsText(file);
		// Reset file input so re-uploading the same file triggers change
		e.currentTarget.value = '';
	}
</script>

<!-- Each panel holds only its textareas: the action row and messages serve all three tabs. -->
<Tabs.Root class="ceImportPanel" value={activeTab} onValueChange={selectTab}>
	<Tabs.List class="ceTabs">
		{#each TABS as tab (tab.id)}
			<Tabs.Trigger class="ceTab" value={tab.id}>{tab.label}</Tabs.Trigger>
		{/each}
	</Tabs.List>

	{#each TABS as tab (tab.id)}
		<Tabs.Content class="ceTabContent" value={tab.id}>
			<textarea
				class="ceImportTextarea"
				placeholder={tab.placeholder}
				aria-label={tab.placeholder}
				bind:value={input}
				spellcheck="false"></textarea>

			{#if tab.id === 'v1'}
				<textarea
					class="ceImportTextarea ceImportTextareaShort"
					placeholder="Paste your v1 extensions.config.js content here (optional)..."
					aria-label="v1 extensions.config.js content"
					bind:value={v1Extensions}
					spellcheck="false"></textarea>
			{/if}
		</Tabs.Content>
	{/each}

	<div class="ceImportActions">
		<button type="button" class="ceBtn ceBtnPrimary" onclick={handleImport}>
			<Icon name="download" />
			{activeTab === 'v2' ? 'Import' : 'Convert & Import'}
		</button>
		<label class="ceImportFileLabel">
			<Icon name="upload" />
			Upload file
			<input type="file" accept=".js,.txt" class="ceImportFileInput" onchange={handleFileUpload} />
		</label>
		<button type="button" class="ceBtn" onclick={loadDefaults}>Start Fresh</button>
	</div>

	{#if error}
		<p class="ceError">{error}</p>
	{/if}
	{#if warnings.length > 0}
		<div class="ceWarnings">
			<strong>Warnings:</strong>
			<ul>
				{#each warnings as w, i (i)}
					<li>{w}</li>
				{/each}
			</ul>
		</div>
	{/if}
	{#if success}
		<p class="ceSuccess">{success}</p>
	{/if}
</Tabs.Root>
