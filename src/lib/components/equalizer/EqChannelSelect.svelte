<script lang="ts">
	import * as m from '#lib/paraglide/messages.js';
	import { eqStore } from '#lib/stores/eq-store.svelte.js';
	import { frStore } from '#lib/stores/fr-store.svelte.js';
	import { dataProvider } from '#lib/services/data-provider.svelte.js';
	import { filtersInScope, type EqChannelScope } from '#lib/utils/eq-channel.js';
	import { eqSourceChannels } from '#lib/utils/eq-source.js';
	import SegmentedControl from '../atoms/SegmentedControl.svelte';

	/**
	 * Channel scope for the band list: shared bands, left ear, or right ear.
	 *
	 * The visible "Channel" label stays. A bare `L+R | L | R` collides with the Graph panel's
	 * channel *display* selector, which offers the same three words for an unrelated job.
	 */

	const labels: [EqChannelScope, () => string][] = [
		['BOTH', m.eq_channel_both],
		['L', m.eq_channel_left],
		['R', m.eq_channel_right]
	];

	const options = $derived(
		labels.map(([value, label]) => {
			const count = filtersInScope(eqStore.filters, value).length;
			return { value, label: `${label()}${count > 0 ? ` (${count})` : ''}` };
		})
	);

	function select(scope: EqChannelScope) {
		eqStore.channelScope = scope;
		if (scope === 'BOTH') return;
		// Editing one ear is pointless if the graph is drawing the average. Only
		// expand from AVG — a user who deliberately picked a single channel keeps it.
		// The EQ curve keeps its own channel choice but follows a source whose choice
		// changes, so widening the source carries it along; it is widened directly
		// only when the source needs nothing — one undo entry either way.
		for (const uuid of [eqStore.sourcePhoneUUID, eqStore.eqCurveUUID]) {
			const item = uuid ? frStore.get(uuid) : null;
			if (!uuid || !item) continue;
			// The source is judged by the curves the EQ applies to — an EQ'd run may lack an ear.
			const channels =
				uuid === eqStore.sourcePhoneUUID
					? eqSourceChannels(item, eqStore.sourceSample)
					: item.channels;
			if (item.dispChannel.length === 1 && item.dispChannel[0] === 'AVG' && channels.L) {
				dataProvider.updateDisplayChannel(uuid, ['L', 'R']);
				return;
			}
		}
	}
</script>

<!--
	Full width: beside the preamp readout and the list buttons the three segments would get
	about 150px on a phone.
-->
<div class="flex items-center gap-2">
	<span class="shrink-0 text-xs text-muted">{m.eq_channel_scope_label()}</span>
	<SegmentedControl
		class="flex-1"
		label={m.eq_channel_scope_label()}
		{options}
		value={eqStore.channelScope}
		onValueChange={select}
		disabled={eqStore.channelScopeLocked}
	/>
</div>
