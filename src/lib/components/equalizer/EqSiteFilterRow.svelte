<script lang="ts">
	import NumberField from '#lib/components/atoms/NumberField.svelte';
	import Slider from '#lib/components/atoms/Slider.svelte';
	import { Info, X } from '@lucide/svelte';
	import * as m from '#lib/paraglide/messages.js';
	import Switch from '../atoms/Switch.svelte';
	import Button from '../atoms/Button.svelte';
	import InfoPopover from '../atoms/InfoPopover.svelte';
	import FilterDescription from '../controls/FilterDescription.svelte';
	import Tooltip from '../atoms/Tooltip.svelte';
	import { mergeTooltipProps } from '../atoms/tooltip-tether.js';
	import { eqConstraintsStore } from '#lib/stores/eq-constraints-store.svelte.js';
	import { eqStore } from '#lib/stores/eq-store.svelte.js';
	import { linkStore } from '#lib/stores/link-store.svelte.js';
	import { isPastMaxBands, slotOf } from '#lib/utils/eq-constraint.js';
	import { domainHint } from '#lib/utils/eq-domain-hint.js';
	import { filterGainRange, formatFilterGain } from '#lib/utils/filter-range.js';
	import { filterSummary } from '#lib/utils/filter-summary.js';
	import {
		siteFilterGainIn,
		siteFilterParts,
		type EqSiteFilterDef
	} from '#lib/services/eq-site-filter.js';
	import { isImeComposing } from '#lib/utils/ime.js';

	/**
	 * One site filter in the band list: the admin's filter by name, with what it is (type and
	 * frequency) and the admin's description behind the info button. Only its switch and gain
	 * change; its type, frequency and Q are the admin's. A tilt is one row too, in dB/oct, though it
	 * is two shelves in the list.
	 *
	 * Two lines at every width, so the name has the first to itself beside the fixed controls: on
	 * one line with the slider it was always cut. The second line, from under the name to the row's
	 * end, is the gain slider, as a graphic EQ's band has one. The box on the first line takes an
	 * exact value.
	 */
	let {
		def,
		indices,
		onGain,
		onEnabled,
		onRestoreGains,
		onCommitGain,
		onRemove
	}: {
		def: EqSiteFilterDef;
		/**
		 * Its bands' indices in the flat `eqStore.filters`, which the constraint analysis is keyed by:
		 * one, or a tilt's two shelves.
		 */
		indices: number[];
		/** Asks for a gain, in the filter's own unit. What lands is read back from the store. */
		onGain: (gain: number) => void;
		onEnabled: (enabled: boolean) => void;
		/** Puts back the gains its bands held, as they were: `onGain` would move one off the site's grid onto it. */
		onRestoreGains: (gains: (number | null)[]) => void;
		/** The slider was let go: its drag becomes one undo entry now, not when the next edit ends. */
		onCommitGain: () => void;
		onRemove: () => void;
	} = $props();

	const uid = $props.id();
	const gainNoteId = `${uid}-gain-note`;

	/** What it is: a line for each of its bands. */
	const summaries = $derived(siteFilterParts(def).flatMap((part) => filterSummary(part) ?? []));

	const tilt = $derived(def.type === 'TILT');
	const unit = $derived(tilt ? 'dB/oct' : 'dB');
	const gainLabel = $derived(
		tilt
			? m.equalizer_site_filter_slope({ name: def.name })
			: m.equalizer_site_filter_gain({ name: def.name })
	);

	const constraintLabel = $derived(eqConstraintsStore.active.label);
	const violations = $derived(
		indices.flatMap((index) => eqConstraintsStore.violations[index] ?? [])
	);
	/** A type, frequency or Q of its is outside the constraint: only Fit can move them. */
	const fixedViolation = $derived(violations.some((v) => v.type || v.freq || v.q));
	/** The band whose gain is outside the constraint, if one is. */
	const gainViolationIndex = $derived(
		indices.find((index) => eqConstraintsStore.violations[index]?.gain)
	);
	const gainViolation = $derived(gainViolationIndex !== undefined);
	const inactive = $derived(
		indices.some((index) => isPastMaxBands(index, eqConstraintsStore.profile, eqStore.filters))
	);
	const slot = $derived.by(() => {
		const index = gainViolationIndex ?? indices[0];
		return slotOf(
			eqConstraintsStore.profile,
			eqConstraintsStore.slots[index] ?? index,
			eqStore.filters[index]
		);
	});

	const range = $derived(filterGainRange(def));
	const enabled = $derived(eqStore.filters[indices[0]]?.enabled ?? false);

	/** The filter's gain as the store holds it now, which an edit a moment ago may have changed. */
	function storedGain(): number {
		return siteFilterGainIn(eqStore.filters, { def, indices });
	}
	const gain = $derived(storedGain());

	/**
	 * The gain the box shows for `value`, as the target customizer prints it. The stored gain as it
	 * is: a share link or uniPEQ can leave one off the admin's grid, and it is what plays.
	 */
	function shown(value: number): string {
		return formatFilterGain(def, value);
	}

	/**
	 * What the field held on focus, and each band with it, so Escape can undo arrow-key steps that
	 * already landed.
	 */
	let focus: { gain: number; bands: (number | null)[] } | null = null;

	function commit(input: HTMLInputElement, value: number) {
		onGain(value);
		// The gain that landed, from the store: the admin's grid and the constraint both move what
		// was asked, and a refused edit changes nothing for the `value` prop to re-render.
		input.value = shown(storedGain());
	}

	function handleSlide(e: Event & { currentTarget: HTMLInputElement }) {
		const input = e.currentTarget;
		onGain(parseFloat(input.value));
		// As in `commit`: the store already holds what landed. A refused or clamped edit changes
		// nothing for `value` to re-render, so the thumb is put back.
		input.value = String(storedGain());
	}

	function handleChange(e: Event) {
		const input = e.currentTarget as HTMLInputElement;
		const value = parseFloat(input.value);
		if (Number.isNaN(value)) input.value = shown(gain);
		else commit(input, value);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (isImeComposing(e)) return;
		const input = e.currentTarget as HTMLInputElement;
		if (e.key === 'Enter') {
			input.blur();
		} else if (e.key === 'Escape') {
			if (focus && focus.gain !== gain) onRestoreGains(focus.bands);
			input.value = shown(focus?.gain ?? gain);
			input.blur();
		} else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
			e.preventDefault();
			const steps = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1);
			commit(input, gain + steps * range.step);
		}
	}
</script>

<div
	class="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-2 py-0.5 {inactive
		? 'opacity-70'
		: ''}"
	title={inactive
		? m.eq_constraint_past_max_bands({ label: constraintLabel, max: eqConstraintsStore.maxBands })
		: undefined}
>
	<!-- Hidden while linked, as on a band: uniPEQ's bands have no on/off. -->
	<span class="flex min-h-8 items-center pl-2">
		{#if !linkStore.linked}
			<Switch
				size="sm"
				variant="muted"
				checked={enabled}
				aria-label={m.equalizer_site_filter_enable({ name: def.name })}
				onCheckedChange={onEnabled}
			/>
		{/if}
	</span>

	<span class="flex min-w-0 items-center gap-0.5">
		<!--
			Only a name longer than the line truncates; the tooltip reads it whole, over what it is.
			The empty `title` keeps the row's native one from showing over the tooltip.
		-->
		<Tooltip text={def.name} hint={summaries.join(' + ') || undefined}>
			{#snippet trigger({ props })}
				<span
					{...mergeTooltipProps(
						{ class: 'truncate text-sm font-medium text-base-content', title: '' },
						props
					)}
				>
					{def.name}
				</span>
			{/snippet}
		</Tooltip>
		<!--
			Every filter has one: what the filter is sits here, with or without a description. The
			hint says the ring: the popover is closed until asked for.
		-->
		<InfoPopover
			label={m.info_popover_about({ topic: def.name })}
			hint={fixedViolation
				? m.eq_constraint_site_filter_violation({ label: constraintLabel })
				: undefined}
			class={fixedViolation ? 'text-error opacity-100 ring-1 ring-error' : ''}
		>
			{#snippet icon()}<Info class="size-3" />{/snippet}
			{#each summaries as summary (summary)}
				<p class="font-medium">{summary}</p>
			{/each}
			{#if def.description}
				<FilterDescription text={def.description} />
			{/if}
			{#if fixedViolation}
				<p class="text-error">
					{m.eq_constraint_site_filter_violation({ label: constraintLabel })}
				</p>
			{/if}
		</InfoPopover>
	</span>

	<label class="inline-flex items-baseline gap-1">
		<NumberField
			size="xs"
			spinner={false}
			value={shown(gain)}
			min={range.min}
			max={range.max}
			step={range.step}
			onfocus={() =>
				(focus = { gain, bands: indices.map((index) => eqStore.filters[index]?.gain ?? null) })}
			onblur={() => (focus = null)}
			onchange={handleChange}
			onkeydown={handleKeydown}
			class="w-14 text-right"
			aria-label={gainLabel}
			aria-invalid={gainViolation ? 'true' : undefined}
			aria-describedby={gainViolation ? gainNoteId : undefined}
		/>
		<span class="text-2xs text-muted select-none" aria-hidden="true">{unit}</span>
	</label>
	{#if gainViolation}
		<span id={gainNoteId} class="sr-only">
			{m.eq_constraint_field_violation({
				label: constraintLabel,
				allowed: domainHint(slot.gain, 'dB')
			})}
		</span>
	{/if}

	<span class="-ml-0.75 flex items-center pr-1">
		<Button
			title={m.equalizer_site_filter_remove({ name: def.name })}
			onclick={onRemove}
			variant="ghost"
			size="icon"
			class="text-subtle hover:text-error"
		>
			<X class="h-3.5 w-3.5" />
		</Button>
	</span>

	<!-- The second line, from the name's column to the row's end. -->
	<span class="col-[2/-1] -mt-0.5 flex min-w-0 items-center pr-2.5">
		<!-- The admin's range and step, as the target customizer's slider has them. -->
		<Slider
			roomy
			min={range.min}
			max={range.max}
			step={range.step}
			value={gain}
			oninput={handleSlide}
			onchange={onCommitGain}
			aria-label={gainLabel}
			aria-valuetext="{shown(gain)} {unit}"
			class="flex-1 {enabled ? '' : 'opacity-70'}"
		/>
	</span>
</div>
