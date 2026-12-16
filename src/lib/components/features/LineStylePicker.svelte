<script lang="ts">
	import { ToggleGroup } from 'bits-ui';
	import * as m from '#lib/paraglide/messages.js';
	import { itemDash, sameDash } from '#lib/graph/curve-traces.js';
	import { LINE_STYLES, lineStyleOf, type LineStyleId } from '#lib/graph/line-styles.js';
	import { configuredTargetDash } from '#lib/services/curve-insert.js';
	import { dataProvider } from '#lib/services/data-provider.svelte.js';
	import type { FRDataObject } from '#lib/types/data-types.js';

	/**
	 * A curve's line style, picked from drawn samples. A pattern outside `LINE_STYLES` can only
	 * come from the site's config, and gets a tile of its own so it can be picked again.
	 *
	 * A `ToggleGroup` for the reason `SegmentedControl` is one: arrow keys move the focus without
	 * picking, so passing over a tile leaves no undo step.
	 */
	let { uuid, item }: { uuid: string; item: FRDataObject } = $props();

	const LABELS: Record<LineStyleId | 'site', () => string> = {
		solid: m.graph_line_style_solid,
		dashed: m.graph_line_style_dashed,
		long_dash: m.graph_line_style_long_dash,
		dotted: m.graph_line_style_dotted,
		dash_dot: m.graph_line_style_dash_dot,
		long_short: m.graph_line_style_long_short,
		site: m.graph_line_style_site
	};

	const dash = $derived(itemDash(item));
	const siteDash = $derived(
		[configuredTargetDash(item.identifier), dash].find((d) => d && !lineStyleOf(d))
	);
	const styles = $derived<{ id: LineStyleId | 'site'; dash: string }[]>([
		...LINE_STYLES,
		...(siteDash ? [{ id: 'site' as const, dash: siteDash }] : [])
	]);
	const selected = $derived(styles.find((style) => sameDash(style.dash, dash))?.id ?? '');

	function pick(id: string): void {
		const style = styles.find((s) => s.id === id);
		if (style && id !== selected) dataProvider.updateDashPattern(uuid, style.dash);
	}
</script>

<div class="mb-3">
	<div class="mb-0.5 text-xs text-muted" aria-hidden="true">{m.graph_line_style_label()}</div>
	<ToggleGroup.Root
		type="single"
		bind:value={() => selected, pick}
		aria-label={m.graph_line_style_label()}
		class="grid grid-cols-3 gap-1.5"
	>
		{#each styles as style (style.id)}
			<ToggleGroup.Item
				value={style.id}
				aria-label={LABELS[style.id]()}
				title={LABELS[style.id]()}
				class="flex h-(--control-md) cursor-pointer items-center gap-2 rounded-md border border-line-control bg-base-100 px-1.5 text-xs text-base-content transition-colors hover:bg-fill-subtle focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden data-[state=on]:border-accent data-[state=on]:bg-accent data-[state=on]:text-accent-content pointer-coarse:h-(--control-lg) {style.id ===
				'site'
					? 'col-span-full'
					: ''}"
			>
				<svg class="h-2 min-w-0 flex-1" aria-hidden="true">
					<line
						x1="0"
						x2="100%"
						y1="4"
						y2="4"
						stroke="currentColor"
						stroke-width="2"
						stroke-dasharray={style.dash}
					/>
				</svg>
				{#if style.id === 'site'}
					<span class="shrink-0">{LABELS.site()}</span>
				{/if}
			</ToggleGroup.Item>
		{/each}
	</ToggleGroup.Root>
</div>
