<script lang="ts">
	import { onMount } from 'svelte';
	import { commandHistory } from '#lib/services/command-history.svelte.js';
	import { menuStore } from '#lib/stores/menu-store.svelte.js';
	import { settingsStore } from '#lib/stores/settings-store.svelte.js';
	import * as m from '#lib/paraglide/messages.js';

	let isMac = $state(false);

	onMount(() => {
		isMac = /Mac|iPhone|iPad|iPod/.test(navigator.platform);
	});

	let modKey = $derived(isMac ? '\u2318' : 'Ctrl');
	let shiftKey = $derived(isMac ? '\u21e7' : 'Shift');
</script>

<div
	data-tutorial-target="keyboard"
	class="mt-auto flex flex-wrap items-center gap-x-4 gap-y-0.5 border-t border-line-strong bg-base-200 px-3 py-2 text-xs text-muted select-none"
>
	<span
		class={[
			'inline-flex items-center gap-1.5 transition-opacity',
			!commandHistory.canUndo && 'opacity-30'
		]}
	>
		<kbd>{modKey}+Z</kbd>
		{m.keyboard_shortcut_undo()}
	</span>
	<span
		class={[
			'inline-flex items-center gap-1.5 transition-opacity',
			!commandHistory.canRedo && 'opacity-30'
		]}
	>
		<kbd>{modKey}+{shiftKey}+Z</kbd>
		{m.keyboard_shortcut_redo()}
	</span>
	{#if settingsStore.singleKeyShortcuts}
		<span class="inline-flex items-center gap-1.5">
			<kbd>1</kbd>–<kbd>4</kbd>
			{m.keyboard_shortcut_panels()}
		</span>
	{/if}
	{#if menuStore.currentPanel === 'equalizer'}
		<span class="inline-flex items-center gap-1.5">
			<kbd>{shiftKey}+Drag</kbd>
			{m.keyboard_shortcut_axis_lock()}
		</span>
		{#if settingsStore.singleKeyShortcuts}
			<span class="inline-flex items-center gap-1.5">
				<kbd>\</kbd>
				{m.keyboard_shortcut_eq_bypass()}
			</span>
		{/if}
		<span class="inline-flex items-center gap-1.5">
			<kbd>Del</kbd>
			{m.keyboard_shortcut_delete_band()}
		</span>
	{/if}
</div>
