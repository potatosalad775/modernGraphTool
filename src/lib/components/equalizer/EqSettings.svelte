<script lang="ts">
	import Field from '#lib/components/atoms/Field.svelte';
	import NativeSelect from '#lib/components/atoms/NativeSelect.svelte';
	import * as m from '#lib/paraglide/messages.js';
	import { settingsStore } from '#lib/stores/settings-store.svelte.js';
	import { dataProvider } from '#lib/services/data-provider.svelte.js';
	import Switch from '../atoms/Switch.svelte';
	import InfoPopover from '../atoms/InfoPopover.svelte';

	function handlePersistModeChange(e: Event) {
		const select = e.currentTarget as HTMLSelectElement;
		settingsStore.setAutoEqPersistMode(select.value as 'session' | 'local');
	}

	function handleLinkToggle(checked: boolean) {
		settingsStore.setLinkEqNormalization(checked);
		dataProvider.renormalizeAll();
	}
</script>

<div class="flex flex-col gap-3">
	<!-- AutoEQ input persistence mode -->
	<Field label={m.eq_settings_autoeq_persist_label()}>
		{#snippet children({ labelId })}
			<NativeSelect
				aria-labelledby={labelId}
				value={settingsStore.autoEqPersistMode}
				onchange={handlePersistModeChange}
				class="flex-1"
			>
				<option value="session">{m.eq_settings_autoeq_persist_session()}</option>
				<option value="local">{m.eq_settings_autoeq_persist_local()}</option>
			</NativeSelect>
		{/snippet}
	</Field>

	<!-- Link EQ curve to original -->
	<Field label={m.eq_settings_link_eq_normalization_label()}>
		{#snippet info()}
			<InfoPopover
				label={m.info_popover_about({ topic: m.eq_settings_link_eq_normalization_label() })}
			>
				<p>{m.eq_settings_link_eq_normalization_description()}</p>
			</InfoPopover>
		{/snippet}
		{#snippet children({ labelId })}
			<Switch
				aria-labelledby={labelId}
				labelClass="text-xs font-normal"
				checked={settingsStore.linkEqNormalization}
				onCheckedChange={handleLinkToggle}
			/>
		{/snippet}
	</Field>
</div>
