<script lang="ts">
	import NumberField from '#lib/components/atoms/NumberField.svelte';
	import Slider from '#lib/components/atoms/Slider.svelte';
	import { Info, X } from '@lucide/svelte';
	import * as m from '#lib/paraglide/messages.js';
	import Switch from '../atoms/Switch.svelte';
	import Button from '../atoms/Button.svelte';
	import InfoPopover from '../atoms/InfoPopover.svelte';
	import { eqConstraintsStore } from '#lib/stores/eq-constraints-store.svelte.js';
	import { eqStore } from '#lib/stores/eq-store.svelte.js';
	import { linkStore } from '#lib/stores/link-store.svelte.js';
	import type { EQFilter } from '#lib/utils/equalizer.js';
	import { isPastMaxBands, slotOf, type FilterViolation } from '#lib/utils/eq-constraint.js';
	import { domainHint } from '#lib/utils/eq-domain-hint.js';
	import { filterGainRange, formatFilterGain } from '#lib/utils/filter-range.js';
	import type { EqSiteFilterDef } from '#lib/services/eq-site-filter.js';
	import { isImeComposing } from '#lib/utils/ime.js';

	/**
	 * One site filter in the band list: the admin's filter by name, with its description behind
	 * the info button. Only its switch and gain change; its type, frequency and Q are the admin's.
	 *
	 * The gain has a slider in the row, as a graphic EQ's band has, and the box beside it for an
	 * exact value. The row's cells sit on its list's columns (`siteColumns` in `EqFilterList`)
	 * through `grid-cols-subgrid`, so the sliders line up from row to row.
	 */
	let {
		filter,
		index,
		def,
		onUpdate,
		onRestoreGain,
		onCommitGain,
		onRemove
	}: {
		filter: EQFilter;
		/** The band's index in the flat `eqStore.filters`, which the constraint analysis is keyed by. */
		index: number;
		def: EqSiteFilterDef;
		onUpdate: (partial: Partial<EQFilter>) => void;
		/** Puts back a gain the band held, as it was: `onUpdate` would move one off the site's grid onto it. */
		onRestoreGain: (gain: number) => void;
		/** The slider was let go: its drag becomes one undo entry now, not when the next edit ends. */
		onCommitGain: () => void;
		onRemove: () => void;
	} = $props();

	const uid = $props.id();
	const gainNoteId = `${uid}-gain-note`;

	const typeLabels: Record<EqSiteFilterDef['type'], () => string> = {
		PK: m.equalizer_filter_list_peak,
		LSQ: m.equalizer_filter_list_lowshelf,
		HSQ: m.equalizer_filter_list_highshelf
	};
	const summary = $derived(
		m.equalizer_site_filter_summary({ type: typeLabels[def.type](), freq: def.freq })
	);

	const constraintLabel = $derived(eqConstraintsStore.active.label);
	const PASS: FilterViolation = { type: false, freq: false, q: false, gain: false };
	const violation: FilterViolation = $derived(eqConstraintsStore.violations[index] ?? PASS);
	/** Its type, frequency or Q is outside the constraint: only Fit can move them. */
	const fixedViolation = $derived(violation.type || violation.freq || violation.q);
	const gainViolation = $derived(violation.gain);
	const inactive = $derived(isPastMaxBands(index, eqConstraintsStore.profile, eqStore.filters));
	const slot = $derived(
		slotOf(eqConstraintsStore.profile, eqConstraintsStore.slots[index] ?? index, filter)
	);

	const range = $derived(filterGainRange(def));
	const gain = $derived(filter.gain ?? 0);

	/**
	 * The gain the box shows for `value`, as the target customizer prints it. The stored gain as it
	 * is: a share link or uniPEQ can leave one off the admin's grid, and it is what plays.
	 */
	function shown(value: number): string {
		return formatFilterGain(def, value);
	}

	/** What the field held on focus, so Escape can undo arrow-key steps that already landed. */
	let focusGain: number | null = null;

	function commit(input: HTMLInputElement, value: number) {
		onUpdate({ gain: value });
		// The gain that landed, from the store: the admin's grid and the constraint both move what
		// was asked, and a refused edit changes nothing for the `value` prop to re-render.
		input.value = shown(eqStore.filters[index]?.gain ?? gain);
	}

	function handleSlide(e: Event & { currentTarget: HTMLInputElement }) {
		const input = e.currentTarget;
		onUpdate({ gain: parseFloat(input.value) });
		// As in `commit`: the store already holds what landed, while `gain` is still the old prop. A
		// refused or clamped edit changes nothing for `value` to re-render, so the thumb is put back.
		input.value = String(eqStore.filters[index]?.gain ?? gain);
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
			if (focusGain !== null && focusGain !== gain) onRestoreGain(focusGain);
			input.value = shown(focusGain ?? gain);
			input.blur();
		} else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
			e.preventDefault();
			const steps = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1);
			commit(input, gain + steps * range.step);
		}
	}
</script>

<div
	class="col-span-full grid grid-cols-subgrid items-center py-0.5 {inactive ? 'opacity-70' : ''}"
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
				checked={filter.enabled}
				aria-label={m.equalizer_site_filter_enable({ name: def.name })}
				onCheckedChange={(checked) => onUpdate({ enabled: checked })}
			/>
		{/if}
	</span>

	<!-- The name over what the filter is, so the slider keeps the row's width. -->
	<span class="flex min-w-0 flex-col items-start">
		<span class="flex max-w-full min-w-0 items-center gap-0.5">
			<!-- A long name truncates on a narrow panel; the tooltip reads it whole. -->
			<span class="truncate text-sm font-medium text-base-content" title={def.name}>
				{def.name}
			</span>
			{#if def.description}
				<InfoPopover label={m.info_popover_about({ topic: def.name })}>
					{#snippet icon()}<Info class="size-3" />{/snippet}
					<p>{def.description}</p>
				</InfoPopover>
			{/if}
		</span>
		<span
			class="max-w-full truncate rounded-sm text-2xs text-muted {fixedViolation
				? 'px-1 ring-1 ring-error'
				: ''}"
			title={fixedViolation
				? m.eq_constraint_site_filter_violation({ label: constraintLabel })
				: undefined}
		>
			{summary}
			{#if fixedViolation}
				<span class="sr-only">
					{m.eq_constraint_site_filter_violation({ label: constraintLabel })}
				</span>
			{/if}
		</span>
	</span>

	<!-- The admin's range and step, as the target customizer's slider has them. -->
	<Slider
		roomy
		min={range.min}
		max={range.max}
		step={range.step}
		value={gain}
		oninput={handleSlide}
		onchange={onCommitGain}
		aria-label={m.equalizer_site_filter_gain({ name: def.name })}
		aria-valuetext="{shown(gain)} dB"
		class="w-full {filter.enabled ? '' : 'opacity-70'}"
	/>

	<label class="inline-flex items-baseline gap-1">
		<NumberField
			size="xs"
			spinner={false}
			value={shown(gain)}
			min={range.min}
			max={range.max}
			step={range.step}
			onfocus={() => (focusGain = gain)}
			onblur={() => (focusGain = null)}
			onchange={handleChange}
			onkeydown={handleKeydown}
			class="w-14 text-right"
			aria-label={m.equalizer_site_filter_gain({ name: def.name })}
			aria-invalid={gainViolation ? 'true' : undefined}
			aria-describedby={gainViolation ? gainNoteId : undefined}
		/>
		<span class="text-2xs text-muted select-none" aria-hidden="true">dB</span>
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
</div>
