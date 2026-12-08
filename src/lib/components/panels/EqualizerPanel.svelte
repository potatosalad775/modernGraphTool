<script lang="ts">
	import { onMount } from 'svelte';
	import * as m from '#lib/paraglide/messages.js';
	import { eqStore } from '#lib/stores/eq-store.svelte.js';
	import { eqPanelStore, type EqTab } from '#lib/stores/eq-panel-store.svelte.js';
	import { prewarmAutoEQ } from '#lib/workers/autoeq-client.js';
	import { tutorialStore } from '#lib/stores/tutorial-store.svelte.js';
	import { CircleQuestionMark, Settings } from '@lucide/svelte';

	import EqPhoneSelect from '#lib/components/equalizer/EqPhoneSelect.svelte';
	import EqFilterList from '#lib/components/equalizer/EqFilterList.svelte';
	import EqAutoEqSelect from '#lib/components/equalizer/EqAutoEqSelect.svelte';
	import EqAutoEq from '#lib/components/equalizer/EqAutoEq.svelte';
	import EqPlayerDock from '#lib/components/equalizer/EqPlayerDock.svelte';
	import EqSettings from '#lib/components/equalizer/EqSettings.svelte';
	import EqHistoryAndCompare from '#lib/components/equalizer/EqHistoryAndCompare.svelte';
	import Button from '../atoms/Button.svelte';
	import Switch from '../atoms/Switch.svelte';
	import Tabs from '../atoms/Tabs.svelte';
	import PopoverPanel from '../atoms/PopoverPanel.svelte';

	// Load turboEQ while the user is still picking a source and target, so the
	// first Run doesn't pay for the worker boot and wasm compile. Idempotent, so
	// remounting on every panel switch costs a message and nothing more.
	onMount(prewarmAutoEQ);

	// Nothing here reacts to the EQ state: this panel unmounts on every panel
	// switch, so a panel-scoped effect misses whatever happens while another
	// panel is open. The on-graph EQ curve (`eqCurve.installSync()`)
	// and the History log (`eqHistoryStore.install()`) are installed once from
	// AppShell, as is the preamp toast (`eqPreampToast.install()`), and the
	// `sourcePhoneUUID` setter resets `channelScope`.

	let width = $state(0);
	// Measured rather than a container query, so the tab list and its ARIA state follow the layout.
	const wide = $derived(width >= 720);

	/** The tabs and, wide, the filter list: what the sheet lies over first, from the bottom up. */
	let bodyHeight = $state(0);
	/** As the dock last measured it: it is not reset when the sheet closes. */
	let sheetMeasured = $state(0);
	const sheetHeight = $derived(eqPanelStore.playerOpen ? sheetMeasured : 0);
	/** The tab strip and most of a row: with less in view there is nothing to work on. */
	const BODY_USABLE_PX = 60;
	/** Under the sheet, so out of reach of the keyboard and of assistive technology too. */
	const bodyCovered = $derived(sheetHeight > 0 && bodyHeight - sheetHeight < BODY_USABLE_PX);
	const headerCovered = $derived(sheetHeight > 0 && sheetHeight > bodyHeight);

	/** Kept between a revealed control and the sheet's edge, for its focus ring. */
	const REVEAL_MARGIN_PX = 8;

	/**
	 * Scrolls a control that takes keyboard focus under the sheet out from under it. The scrollers'
	 * scroll padding asks the browser for the same, and not every browser heeds it for a focus.
	 * A click is left alone: scrolling a half-covered button mid-press would move it off the pointer.
	 */
	function revealFocused(e: FocusEvent & { currentTarget: HTMLElement }) {
		const target = e.target;
		if (sheetHeight === 0 || !(target instanceof HTMLElement)) return;
		if (!target.matches(':focus-visible')) return;
		const body = e.currentTarget;
		const sheetTop = body.getBoundingClientRect().bottom - sheetHeight;
		const covered = target.getBoundingClientRect().bottom + REVEAL_MARGIN_PX - sheetTop;
		if (covered <= 0) return;
		// The column's own scroller is the outermost one: a list that scrolls inside it has no
		// room at its foot to clear the sheet with.
		let scroller: HTMLElement | null = null;
		for (let el = target.parentElement; el && el !== body; el = el.parentElement) {
			if (/auto|scroll/.test(getComputedStyle(el).overflowY)) scroller = el;
		}
		if (scroller) scroller.scrollTop += covered;
	}

	/** Held here so it outlives the filter list, which remounts when `wide` flips. */
	let expandedBand = $state<number | null>(null);

	const tabs = $derived.by(() => {
		const all: { value: EqTab; label: string }[] = [
			{ value: 'filters', label: m.equalizer_filters_title() },
			{ value: 'autoeq', label: m.equalizer_auto_eq_label() },
			{ value: 'history', label: m.eq_history_tab_history() },
			{ value: 'device', label: m.equalizer_tab_device() }
		];
		// Wide, the filter list has a column of its own.
		return wide ? all.filter((tab) => tab.value !== 'filters') : all;
	});
	// The stored tab is left alone, so narrowing the panel again goes back to Filters.
	const shownTab = $derived(wide && eqPanelStore.tab === 'filters' ? 'autoeq' : eqPanelStore.tab);
</script>

<!--
	Positioned: the dock's sheet is placed against it. `--player-sheet` is the room the scrollers
	leave at their foot, so their last rows can be scrolled out from under the sheet.
-->
<div
	class="relative flex h-full flex-col"
	style:--player-sheet="{sheetHeight}px"
	bind:clientWidth={width}
>
	<div
		class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line-strong bg-base-200 px-3 py-1"
		data-tutorial-target="eq_source"
		inert={headerCovered}
	>
		<!-- EQ Enable toggle -->
		<Switch
			aria-label={m.menu_item_equalizer_label()}
			title={m.equalizer_toggle_title()}
			size="md"
			bind:checked={() => eqStore.isEnabled, (on) => eqStore.setEnabled(on)}
		/>
		{#if eqStore.momentaryOverride}
			<span class="rounded-md bg-warning px-1.5 py-0.5 text-xs font-medium text-warning-content">
				{eqStore.momentaryOverride === 'bypass' ? m.eq_bypassed_label() : m.eq_auditioned_label()}
			</span>
		{/if}
		<div class="h-6 w-px bg-line-strong"></div>
		<!-- Phone / Target select -->
		<EqPhoneSelect />
		<Button
			title={m.tutorial_eq_replay_btn()}
			variant="ghost"
			size="icon-sm"
			class="-mx-2 text-subtle"
			onclick={() => tutorialStore.open('equalizer')}
		>
			<CircleQuestionMark class="h-4 w-4" aria-hidden="true" />
		</Button>
	</div>

	<div
		class="flex min-h-0 flex-1"
		inert={bodyCovered}
		bind:clientHeight={bodyHeight}
		onfocusin={revealFocused}
	>
		{#if wide}
			<div
				class="min-w-0 flex-1 scroll-pb-(--player-sheet) overflow-y-auto border-r border-line-strong pb-(--player-sheet)"
			>
				{@render filterList()}
			</div>
		{/if}
		<Tabs
			bind:value={() => shownTab, (tab) => (eqPanelStore.tab = tab)}
			items={tabs}
			label={m.equalizer_tabs_label()}
			class="min-w-0 flex-1"
			contentClass="mt-0 min-h-0 flex-1 scroll-pb-(--player-sheet) overflow-y-auto pb-(--player-sheet)"
		>
			{#snippet panel(tab)}
				{#if tab === 'filters'}
					{@render filterList()}
				{:else if tab === 'autoeq'}
					<div class="flex flex-col gap-2 p-3" data-tutorial-target="eq_autoeq">
						<EqAutoEqSelect />
						<EqAutoEq />
					</div>
				{:else if tab === 'history'}
					<div class="p-3" data-tutorial-target="eq_listen">
						<EqHistoryAndCompare />
					</div>
				{:else}
					<!--
						Hardware EQ: a device connected here, or the uniPEQ link. Loaded when the tab
						is first opened, since its UI and strings are ~10 KB gzip most visitors never
						use. Not the initial-panel case measured and rejected in
						scripts/bench-startup/AGENTS.md.
					-->
					<div class="p-3" data-tutorial-target="eq_hardware">
						{#await import('#lib/components/features/DevicePeq.svelte') then { default: DevicePeq }}
							<DevicePeq />
						{/await}
					</div>
				{/if}
			{/snippet}
			{#snippet actions()}
				<PopoverPanel
					align="end"
					label={m.eq_settings_accordion_title()}
					contentClass="w-96 max-w-[calc(100vw-1rem)] p-3"
				>
					{#snippet trigger({ props })}
						<Button
							{...props}
							title={m.eq_settings_accordion_title()}
							variant="ghost"
							size="icon-sm"
							class="text-muted"
							activeOnOpen
						>
							<Settings class="h-4 w-4" aria-hidden="true" />
						</Button>
					{/snippet}
					<EqSettings />
				</PopoverPanel>
			{/snippet}
		</Tabs>
	</div>

	<!--
		Docked under both columns, so it stays in reach from every tab. The tour frames it with
		the History tab only where it sits right under that tab: wide, the box around both would
		take in the filter list's column too.
	-->
	<EqPlayerDock tutorialTarget={wide ? undefined : 'eq_listen'} bind:sheetHeight={sheetMeasured} />
</div>

{#snippet filterList()}
	<div class="p-3 pb-4" data-tutorial-target="eq_filters">
		<!-- Not before the width is measured: a wide panel would mount the list as a tab first. -->
		{#if width > 0}
			<EqFilterList titled={wide} bind:expandedIndex={expandedBand} />
		{/if}
	</div>
{/snippet}
