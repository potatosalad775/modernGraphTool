<script lang="ts">
	import { fieldClass, fieldSizeClass } from '#lib/components/atoms/field.js';
	import * as m from '#lib/paraglide/messages.js';
	import { dataProvider } from '#lib/services/data-provider.svelte.js';
	import { isTargetType, type FRDataObject, type FRColors } from '#lib/types/data-types.js';
	import {
		parseOklch,
		formatOklch,
		hexToOklch,
		oklchToHex,
		randomCurveColor,
		graphBackgroundLightness
	} from '#lib/utils/curve-palette.js';
	import { getConfigValue } from '#lib/utils/config.js';
	import { parseBounded } from '#lib/utils/number-field.js';
	import { frStore } from '#lib/stores/fr-store.svelte.js';
	import Button from '../atoms/Button.svelte';
	import PopoverPanel from '../atoms/PopoverPanel.svelte';
	import { Shuffle } from '@lucide/svelte';

	// `name` is what a screen reader calls the curve; without it the trigger keeps its generic name.
	let { uuid, item, name }: { uuid: string; item: FRDataObject; name?: string } = $props();

	// Upper bound for a dash tick / space, in px. A longer stroke pattern is not a dash any more.
	const MAX_DASH = 1000;

	function parseDash(dash: string): [number, number] {
		const parts = dash.trim().split(/\s+/);
		return [parseFloat(parts[0]) || 1, parseFloat(parts[1]) || 0];
	}

	let hexColor = $derived(oklchToHex(...parseOklch(item.colors.AVG)));

	let isOpen = $state(false);

	// L: 0–1 (2dp), C: 0–0.4 (2dp), H: 0–360 (integer)
	let localL = $state(0.68);
	let localC = $state(0.16);
	let localH = $state(0);
	let localHex = $state('#000000');
	let localTick = $state(1);
	let localSpace = $state(0);

	function syncFromItem(): void {
		const [L, C, H] = parseOklch(item.colors.AVG);
		localL = round2(L);
		localC = round2(C);
		localH = Math.round(H);
		localHex = oklchToHex(L, C, H);
		const [tick, space] = parseDash(item.dash);
		localTick = tick;
		localSpace = space;
	}

	function round2(n: number): number {
		return Math.round(n * 100) / 100;
	}

	function handleOpenChange(open: boolean): void {
		isOpen = open;
		if (open) syncFromItem();
	}

	let colorTimer: ReturnType<typeof setTimeout> | null = null;
	let dashTimer: ReturnType<typeof setTimeout> | null = null;

	function buildColors(L: number, C: number, H: number): FRColors {
		if (isTargetType(item)) {
			return { AVG: formatOklch(L, C, H) };
		}
		return {
			L: formatOklch(L, C, (H - 10 + 360) % 360),
			R: formatOklch(L, C, (H + 10) % 360),
			AVG: formatOklch(L, C, H)
		};
	}

	function scheduleColorUpdate(L: number, C: number, H: number): void {
		if (colorTimer !== null) clearTimeout(colorTimer);
		colorTimer = setTimeout(() => {
			dataProvider.updateColors(uuid, buildColors(L, C, H));
			colorTimer = null;
		}, 50);
	}

	function scheduleDashUpdate(ntick: number, nspace: number): void {
		if (dashTimer !== null) clearTimeout(dashTimer);
		dashTimer = setTimeout(() => {
			dataProvider.updateDashPattern(uuid, `${ntick} ${nspace}`);
			dashTimer = null;
		}, 50);
	}

	function onHexInput(e: Event): void {
		const value = (e.target as HTMLInputElement).value;
		localHex = value;
		if (/^#[0-9a-fA-F]{6}$/.test(value)) {
			const [L, C, H] = hexToOklch(value);
			localL = round2(L);
			localC = round2(C);
			localH = Math.round(H);
			scheduleColorUpdate(L, C, H);
		}
	}

	// The number fields are raw inputs in the shared field classes, not `NumberField`: they need
	// `bind:value`, which the atom leaves out on purpose.
	// They commit on `input` for a live preview, and `bind:value` hands back `null` for
	// an emptied box (or a lone `-`). Never write that on: clamp to the field's range, and when any
	// field is not a number yet, leave the curve as it was and wait for the next keystroke.
	function bounded(value: unknown, min: number, max: number): number | null {
		return parseBounded(typeof value === 'number' ? String(value) : '', min, max);
	}

	function onLchInput(): void {
		const L = bounded(localL, 0, 1);
		const C = bounded(localC, 0, 0.4);
		const H = bounded(localH, 0, 360);
		if (L === null || C === null || H === null) return;
		localHex = oklchToHex(L, C, H);
		scheduleColorUpdate(L, C, H);
	}

	function onDashInput(): void {
		const tick = bounded(localTick, 0, MAX_DASH);
		const space = bounded(localSpace, 0, MAX_DASH);
		if (tick === null || space === null) return;
		scheduleDashUpdate(tick, space);
	}

	// Leaving a field: put back what the curve actually uses (the last value that was valid) for an
	// emptied box, and show the clamped number for one that was out of range.
	function onLchCommit(): void {
		localL = bounded(localL, 0, 1) ?? round2(parseOklch(item.colors.AVG)[0]);
		localC = bounded(localC, 0, 0.4) ?? round2(parseOklch(item.colors.AVG)[1]);
		localH = bounded(localH, 0, 360) ?? Math.round(parseOklch(item.colors.AVG)[2]);
	}

	function onDashCommit(): void {
		const [tick, space] = parseDash(item.dash);
		localTick = bounded(localTick, 0, MAX_DASH) ?? tick;
		localSpace = bounded(localSpace, 0, MAX_DASH) ?? space;
	}

	// A finger gets a taller box and larger digits, in the popover of a touch tablet too.
	const numberClass = `tabular-nums pointer-coarse:h-(--control-lg) pointer-coarse:text-sm ${fieldClass} ${fieldSizeClass.xs}`;

	function onRandom(): void {
		const palette = getConfigValue('TRACE_STYLING.CURVE_COLOR_PALETTE') as string[] | undefined;
		const used = [...frStore.entries.values()]
			.filter((e) => e.uuid !== uuid && !e.hidden)
			.flatMap((e) => [e.colors.AVG, e.colors.L, e.colors.R].filter((c): c is string => !!c));
		const [L, C, H] = parseOklch(
			randomCurveColor(palette, {
				current: item.colors.AVG,
				used,
				backgroundL: graphBackgroundLightness()
			})
		);
		localL = round2(L);
		localC = round2(C);
		localH = Math.round(H);
		localHex = oklchToHex(L, C, H);
		scheduleColorUpdate(L, C, H);
	}
</script>

<!-- On a phone it is a sheet under the graph, so the curve is in view as its color changes. -->
<PopoverPanel
	open={isOpen}
	onOpenChange={handleOpenChange}
	align="center"
	contentClass="w-56 p-3"
	sheet={{
		title: name ?? item.identifier,
		subtitle: m.graph_color_picker_sheet_label(),
		color: hexColor
	}}
>
	{#snippet trigger({ props })}
		<button
			{...props}
			class="h-5 w-5 shrink-0 cursor-pointer rounded-sm border-0 transition-opacity hover:opacity-80"
			style="background-color: {hexColor};"
			aria-label={name ? m.graph_color_picker_pick_named({ name }) : m.graph_color_picker_pick()}
		></button>
	{/snippet}

	{#snippet children({ sheet })}
		<!-- Hex color input -->
		<div class="mb-3">
			<input
				id="{uuid}-color-hex"
				type="color"
				aria-label={m.graph_color_picker_color_input()}
				value={localHex}
				oninput={onHexInput}
				class="h-8 w-full cursor-pointer rounded-md border border-line-control p-0.5"
			/>
		</div>

		<!-- OKLCH inputs. In the sheet the five number fields share one row. -->
		<div class={sheet ? 'mb-3 grid grid-cols-5 gap-1.5' : 'contents'}>
			<div class={sheet ? 'contents' : 'mb-3 flex items-center gap-2'}>
				<div class="flex flex-col items-center gap-0.5">
					<label for="{uuid}-lch-l" class="text-xs text-muted">
						{m.graph_color_picker_label_lightness()}
					</label>
					<input
						type="number"
						id="{uuid}-lch-l"
						min="0"
						max="1"
						step="0.01"
						bind:value={localL}
						oninput={onLchInput}
						onchange={onLchCommit}
						class="{sheet ? 'w-full text-center' : 'w-14'} {numberClass}"
					/>
				</div>
				<div class="flex flex-col items-center gap-0.5">
					<label for="{uuid}-lch-c" class="text-xs text-muted">
						{m.graph_color_picker_label_chroma()}
					</label>
					<input
						type="number"
						id="{uuid}-lch-c"
						min="0"
						max="0.4"
						step="0.01"
						bind:value={localC}
						oninput={onLchInput}
						onchange={onLchCommit}
						class="{sheet ? 'w-full text-center' : 'w-14'} {numberClass}"
					/>
				</div>
				<div class="flex flex-col items-center gap-0.5">
					<label for="{uuid}-lch-h" class="text-xs text-muted">
						{m.graph_color_picker_label_hue()}
					</label>
					<input
						type="number"
						id="{uuid}-lch-h"
						min="0"
						max="360"
						bind:value={localH}
						oninput={onLchInput}
						onchange={onLchCommit}
						class="{sheet ? 'w-full text-center' : 'w-14'} {numberClass}"
					/>
				</div>
			</div>

			<!-- Dash inputs -->
			<div class={sheet ? 'contents' : 'mb-3 flex items-center gap-2'}>
				<div class="flex flex-col items-center gap-0.5">
					<label for="{uuid}-dash-tick" class="text-xs text-muted">
						{m.graph_color_picker_label_tick()}
					</label>
					<input
						type="number"
						id="{uuid}-dash-tick"
						min="0"
						step="0.5"
						bind:value={localTick}
						oninput={onDashInput}
						onchange={onDashCommit}
						class="{sheet ? 'w-full text-center' : 'w-14'} {numberClass}"
					/>
				</div>
				<div class="flex flex-col items-center gap-0.5">
					<label for="{uuid}-dash-space" class="text-xs text-muted">
						{m.graph_color_picker_label_space()}
					</label>
					<input
						type="number"
						id="{uuid}-dash-space"
						min="0"
						step="0.5"
						bind:value={localSpace}
						oninput={onDashInput}
						onchange={onDashCommit}
						class="{sheet ? 'w-full text-center' : 'w-14'} {numberClass}"
					/>
				</div>
			</div>
		</div>

		<!-- Action buttons -->
		<div class="flex items-center justify-between gap-2">
			<Button
				label={m.graph_color_picker_btn_random()}
				onclick={onRandom}
				variant="muted"
				size="sm"
			>
				<Shuffle class="ml-1 h-3 w-3" aria-hidden="true" />
			</Button>

			<!-- The sheet's header has the close button. -->
			{#if !sheet}
				<Button
					label={m.graph_color_picker_btn_close()}
					onclick={() => handleOpenChange(false)}
					variant="muted"
					size="sm"
				/>
			{/if}
		</div>
	{/snippet}
</PopoverPanel>
