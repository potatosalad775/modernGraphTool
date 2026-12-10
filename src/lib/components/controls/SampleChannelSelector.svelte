<script lang="ts">
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Radio from '#lib/components/atoms/Radio.svelte';
	import { untrack } from 'svelte';
	import * as m from '#lib/paraglide/messages.js';
	import { dataProvider } from '#lib/services/data-provider.svelte.js';
	import {
		CHANNELS,
		type Channel,
		type FRDataObject,
		type SampleDisplayKey
	} from '#lib/types/data-types.js';
	import { sampleRunLabel } from '#lib/utils/eq-source.js';
	import { sampleKey } from '#lib/utils/sample-key.js';
	import {
		channelOptions,
		dispChannelToSelectValue,
		selectValueToDispChannel
	} from '#lib/utils/channel-choice.js';
	import Button from '../atoms/Button.svelte';
	import PopoverPanel from '../atoms/PopoverPanel.svelte';
	import { ChevronDown, Ellipsis } from '@lucide/svelte';

	// `name` is what a screen reader calls the curve; set inside a list of rows, it keeps every
	// trigger from announcing the bare channel ("L + R") with nothing to say whose it is.
	let { uuid, item, name }: { uuid: string; item: FRDataObject; name?: string } = $props();

	// ── Channel options derived from item data ──────────────────────────────────

	let options = $derived(channelOptions(item));

	let currentChannelValue = $derived(dispChannelToSelectValue(item.dispChannel));

	// ── Trigger label ───────────────────────────────────────────────────────────

	let triggerLabel = $derived.by((): string => {
		const val = currentChannelValue;
		const opt = options.find((o) => o.value === val);
		return opt ? opt.label : val;
	});

	// Starts with the visible label, so voice control can still say what the button reads (WCAG 2.5.3).
	let triggerName = $derived(
		name ? m.selection_list_channel_samples_named({ channel: triggerLabel, name }) : undefined
	);

	// ── Sample-set state ────────────────────────────────────────────────────────

	// Event handlers read straight off `item` rather than through `$derived`
	// aliases: a handler can fire after the effect a derived belongs to is torn
	// down, which Svelte warns about (`derived_inert`) and answers with a
	// possibly stale value.
	const runsOf = () => item.samples ?? [];
	const dispSamplesOf = () => item.dispSamples ?? [];
	const showFillOf = () => item.showFill ?? false;
	const showAvgOf = () => item.showAvg ?? true;

	/**
	 * One row per run that loaded something, with a checkbox per channel it has.
	 * Rows carry their own checked state so the template needs no `{@const}` or
	 * per-checkbox lookup inside the loop.
	 */
	let sampleRows = $derived.by(() => {
		const disp = item.dispSamples ?? [];
		return (item.samples ?? [])
			.map((run, index) => ({
				index,
				label: sampleRunLabel(run, index),
				boxes: CHANNELS.filter((channel) => run[channel]).map((channel) => {
					const key = sampleKey(index, channel);
					return { channel, key, checked: disp.includes(key) };
				})
			}))
			.filter((row) => row.boxes.length > 0);
	});

	let showAvg = $derived(item.showAvg ?? true);
	let showFill = $derived(item.showFill ?? false);

	let selectedRunCount = $derived(
		sampleRows.reduce((total, row) => total + row.boxes.filter((box) => box.checked).length, 0)
	);

	/**
	 * Per-run curves are collapsed by default. Most visitors only ever want the
	 * averaged curve, and an unbounded run list made the popover taller than the
	 * viewport on sets with many runs.
	 *
	 * Opened up front when the item already displays runs — a `?share=` link or a
	 * variant configured `display: ['curves']` would otherwise hide the very
	 * checkboxes that explain what is on the graph.
	 */
	let runsOpen = $state(untrack(() => (item.dispSamples ?? []).length > 0));

	// A 14px box is hard to hit with a finger: on a touch screen it is 20px, and its label is the
	// 40px target.
	const boxClass = 'size-3.5 pointer-coarse:size-5';

	// ── Handlers ────────────────────────────────────────────────────────────────

	function handleChannelChange(value: string): void {
		dataProvider.updateDisplayChannel(uuid, selectValueToDispChannel(value));
	}

	/**
	 * Toggle one channel of one run.
	 *
	 * The old HpTF control emitted `sample{n}_AVG` unconditionally, so an
	 * individual sample curve was always the L/R mean no matter which channel the
	 * user wanted. The renderer has always understood all three suffixes — the
	 * UI just never produced them.
	 */
	function handleSampleToggle(key: SampleDisplayKey): void {
		const current = [...dispSamplesOf()];
		const idx = current.indexOf(key);
		if (idx >= 0) current.splice(idx, 1);
		else current.push(key);
		dataProvider.updateSampleDisplay(uuid, current);
	}

	function keysFor(channels: readonly Channel[]): SampleDisplayKey[] {
		const keys: SampleDisplayKey[] = [];
		runsOf().forEach((run, i) => {
			for (const ch of channels) {
				if (run[ch]) keys.push(sampleKey(i, ch));
			}
		});
		return keys;
	}

	function handlePreset(preset: 'allL' | 'allR' | 'all' | 'none'): void {
		const next: SampleDisplayKey[] =
			preset === 'allL'
				? keysFor(['L'])
				: preset === 'allR'
					? keysFor(['R'])
					: preset === 'all'
						? keysFor(CHANNELS)
						: [];
		dataProvider.updateSampleDisplay(uuid, next);
	}

	function handleFillToggle(): void {
		dataProvider.updateSampleDisplay(uuid, [...dispSamplesOf()], !showFillOf(), showAvgOf());
	}

	function handleAvgToggle(): void {
		dataProvider.updateSampleDisplay(uuid, [...dispSamplesOf()], showFillOf(), !showAvgOf());
	}
</script>

<!--
	On a phone it is a sheet under the graph: as a popover it opened upward, over the curves it
	switches on and off.
-->
<PopoverPanel
	align="end"
	contentClass="max-w-72 min-w-60 p-2"
	sheet={{
		title: name ?? item.identifier,
		subtitle: m.selection_list_channel_samples_sheet_label(),
		color: item.colors.AVG
	}}
>
	{#snippet trigger({ props })}
		<Button
			{...props}
			label={triggerLabel}
			aria-label={triggerName}
			variant="outline"
			size="sm"
			class="min-w-14 justify-between gap-1 rounded-sm bg-base-200 px-2 hover:bg-fill"
		>
			<Ellipsis class="h-3 w-3 shrink-0 text-muted" />
		</Button>
	{/snippet}

	{#snippet children({ sheet })}
		<!--
				Section 1: Channel display.

				Governs more than the averaged curve, so it stays visible whatever the
				sample toggles below are set to: `_buildEnvelopePath` picks which side
				of the deviation fill to draw off `dispChannel`, and so do the baseline,
				the hover readout and the EQ overlay.
			-->
		<fieldset class="mb-0">
			<legend class="mb-1 px-1.5 text-xs font-medium text-muted">
				{m.selection_list_channel_header()}
			</legend>
			<div class="flex flex-wrap gap-x-1">
				{#each options as opt (opt.value)}
					<label
						class="flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-xs hover:bg-base-300 pointer-coarse:min-h-10 pointer-coarse:gap-2"
					>
						<Radio
							name="{uuid}-channel"
							value={opt.value}
							checked={currentChannelValue === opt.value}
							onchange={() => handleChannelChange(opt.value)}
							class={boxClass}
						/>
						{opt.label}
					</label>
				{/each}
			</div>
		</fieldset>

		<!-- Section 2: Sample set — one section for every kind of set -->
		{#if sampleRows.length > 0}
			<div class="mt-2 border-t border-line-subtle pt-2">
				<p class="mb-1.5 px-1.5 text-xs font-medium text-muted">
					{m.selection_list_samples_header()} ({sampleRows.length})
				</p>

				<!-- Averaged curve -->
				<label
					class="flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs hover:bg-base-300 pointer-coarse:min-h-10 pointer-coarse:gap-2"
				>
					<Checkbox checked={showAvg} onchange={handleAvgToggle} class={boxClass} />
					{m.selection_list_samples_avg_toggle()}
				</label>

				<!-- Deviation fill. A single run has no spread, so the toggle is hidden. -->
				{#if sampleRows.length > 1}
					<label
						class="flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-xs hover:bg-base-300 pointer-coarse:min-h-10 pointer-coarse:gap-2"
					>
						<Checkbox checked={showFill} onchange={handleFillToggle} class={boxClass} />
						{m.selection_list_samples_fill_toggle()}
					</label>
				{/if}

				<!--
						Per-run curves, behind a disclosure. The list is capped and scrolls:
						a set with a dozen runs used to push the popover past the viewport.
					-->
				<Button
					label={m.selection_list_samples_runs_toggle()}
					onclick={() => (runsOpen = !runsOpen)}
					aria-expanded={runsOpen}
					aria-controls="{uuid}-sample-runs"
					variant="muted"
					size="sm"
					class="mt-1 w-full justify-start gap-1 rounded-md px-1.5 py-1 font-normal
							 hover:bg-base-300"
				>
					{#snippet icon()}
						<ChevronDown
							class="h-3 w-3 shrink-0 transition-transform {runsOpen ? '' : '-rotate-90'}"
						/>
					{/snippet}
					{#if selectedRunCount > 0}
						<span class="ml-auto shrink-0 text-muted">{selectedRunCount}</span>
					{/if}
				</Button>

				<!--
						The panel stays mounted so the trigger's `aria-controls` always
						resolves; only its contents come and go with `runsOpen`.
					-->
				<div id="{uuid}-sample-runs">
					{#if runsOpen}
						<!--
						One row per run, with a checkbox per channel that run loaded. The sheet's body
						already scrolls, so there the list has no cap of its own.
					-->
						<div
							class="mt-1 flex flex-col gap-0.5 {sheet
								? ''
								: 'max-h-40 overflow-y-auto pointer-coarse:max-h-64'}"
						>
							{#each sampleRows as row (row.index)}
								<div class="flex items-center justify-between gap-2 px-1.5">
									<span class="truncate text-xs text-muted">{row.label}</span>
									<div class="flex shrink-0 gap-1.5">
										{#each row.boxes as box (box.key)}
											<label
												class="flex cursor-pointer items-center gap-0.5 rounded-md px-1 text-xs hover:bg-base-300 pointer-coarse:min-h-10 pointer-coarse:min-w-11 pointer-coarse:gap-1.5"
											>
												<Checkbox
													aria-label="{row.label} {box.channel}"
													checked={box.checked}
													onchange={() => handleSampleToggle(box.key)}
													class={boxClass}
												/>
												{box.channel}
											</label>
										{/each}
									</div>
								</div>
							{/each}
						</div>

						<!-- Preset buttons -->
						<div class="mt-1.5 flex gap-1 px-1">
							<Button
								label={m.selection_list_samples_all_l()}
								onclick={() => handlePreset('allL')}
								variant="muted"
								size="sm"
								class="flex-1"
							/>
							<Button
								label={m.selection_list_samples_all_r()}
								onclick={() => handlePreset('allR')}
								variant="muted"
								size="sm"
								class="flex-1"
							/>
						</div>
						<div class="mt-1.5 flex gap-1 px-1">
							<Button
								label={m.selection_list_samples_all()}
								onclick={() => handlePreset('all')}
								variant="muted"
								size="sm"
								class="flex-1"
							/>
							<Button
								label={m.selection_list_samples_none()}
								onclick={() => handlePreset('none')}
								variant="muted"
								size="sm"
								class="flex-1"
							/>
						</div>
					{/if}
				</div>
			</div>
		{/if}
	{/snippet}
</PopoverPanel>
