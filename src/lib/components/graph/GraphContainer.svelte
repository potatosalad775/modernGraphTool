<script lang="ts">
	import { track } from '#lib/utils/track.js';
	import { onMount, onDestroy, untrack } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { graphEngine } from '#lib/graph/GraphEngine.svelte.js';
	import { GraphEqOverlay } from '#lib/graph/GraphEqOverlay.js';
	import { GraphSpectrumOverlay } from '#lib/graph/GraphSpectrumOverlay.js';
	import { GraphPreferenceBoundOverlay } from '#lib/graph/GraphPreferenceBoundOverlay.js';
	import { GraphSoundRangeOverlay } from '#lib/graph/GraphSoundRangeOverlay.js';
	import { GraphCompareOverlay } from '#lib/graph/GraphCompareOverlay.js';
	import { eqHistoryStore } from '#lib/stores/eq-history-store.svelte.js';
	import { eqCurve } from '#lib/services/eq-curve.svelte.js';
	import { compareGhostSide } from '#lib/utils/eq-snapshot.js';
	import { frStore } from '#lib/stores/fr-store.svelte.js';
	import { appStore } from '#lib/stores/app-store.svelte.js';
	import { graphStore } from '#lib/stores/graph-store.svelte.js';
	import { eqStore } from '#lib/stores/eq-store.svelte.js';
	import { menuStore } from '#lib/stores/menu-store.svelte.js';
	import { audioSpectrumStore } from '#lib/stores/audio-spectrum-store.svelte.js';
	import { audioRangeStore } from '#lib/stores/audio-range-store.svelte.js';
	import { preferenceBoundStore } from '#lib/stores/preference-bound-store.svelte.js';
	import { baseline } from '#lib/graph/baseline.js';
	import {
		drawnDashes,
		foldLegend,
		isMutedRow,
		legendItems,
		moreRow,
		sampleWidthEm,
		MORE_KEY,
		type LegendInput,
		type LegendRow
	} from '#lib/graph/curve-label-rows.js';
	import { liveEq } from '#lib/graph/eq-source-context.js';
	import { readLegendConfig } from '#lib/graph/legend-config.js';
	import {
		layoutLegend,
		legendCorner,
		legendMaxRows,
		legendScale,
		legendTextCap,
		SUBTEXT_SCALE,
		type ChipInput
	} from '#lib/graph/legend-layout.js';
	import { cutLine, fitText, SUFFIX_GAP, type TextFit } from '#lib/graph/svg-text-fit.js';
	import { getConfigValue } from '#lib/utils/config.js';
	import GraphWatermark from './GraphWatermark.svelte';
	import GraphXAxis from './GraphXAxis.svelte';
	import * as m from '#lib/paraglide/messages.js';

	let svgEl = $state<SVGSVGElement | undefined>(undefined);

	// ── Legend (Svelte-managed) ─────────────────────────────────────────────
	// One chip per item, in plain SVG so the export keeps it. The rows are
	// `legendItems` (the readout in `GraphInspection` renders the same model), the
	// geometry is `layoutLegend`; only the text widths are measured here.
	const legendConfig = readLegendConfig();
	const plotWidth = graphEngine.graphGeometry.xEnd - graphEngine.graphGeometry.xStart;
	/** `--color-line`, which Tailwind keeps out of the runtime variables. */
	const LINE_COLOR = 'color-mix(in oklab, var(--color-base-content) 15%, transparent)';

	const legendInput = $derived.by((): LegendInput | null => {
		if (!graphEngine.isInitialized) return null;
		return {
			// `values()` reads every entry, so a same-key update (visibility, channels,
			// an adjustment) re-runs this too.
			items: Array.from(frStore.entries.values()),
			eq: liveEq(),
			style: graphEngine.traceStyle()
		};
	});

	const legendSize = $derived(
		legendScale(legendConfig.textSize, graphEngine.renderedWidth, graphEngine.viewBoxWidth)
	);

	/** The chips to draw, folded to `MAX_ROWS` and ending on `+N more`; not yet measured. */
	const legend = $derived.by(() => {
		if (!legendInput) return null;
		const { size, narrow } = legendSize;
		const maxRows = legendMaxRows(legendConfig.maxRows, narrow);
		const { items, more } = foldLegend(legendItems(legendInput), maxRows);
		const chips: ChipInput[] = items.map((item) => ({ key: item.uuid, rows: item.rows }));
		if (more > 0) chips.push({ key: MORE_KEY, rows: [moreRow(more)] });
		const sampleWidth = sampleWidthEm(drawnDashes(legendInput), size) * size;
		return { chips, size, narrow, sampleWidth };
	});

	/** Where a row's text is cut, and the key its measurement is kept under: all its width depends on. */
	function rowFit(row: LegendRow, size: number, sampleWidth: number, narrow: boolean) {
		const cap = legendTextCap(plotWidth, size, sampleWidth, row.child);
		const parts = [size, cap, narrow, isMutedRow(row), row.name, row.suffix, row.subtext];
		return { cap, key: parts.join('␟') };
	}

	interface RowMeasure {
		line: TextFit;
		sub: TextFit | null;
	}
	/** Every drawn row's measurement, by `rowFit` key. A row without one is drawn uncut and measured. */
	const fits = new SvelteMap<string, RowMeasure>();
	/**
	 * The measurements from before a web font loaded. The chips keep their size
	 * from these for the frame the rows are measured again in, rather than vanish
	 * for it. It only changes in the turns `fits` does, so it need not be reactive.
	 */
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const staleFits = new Map<string, RowMeasure>();
	let fontEpoch = $state(0);
	let legendEl = $state<SVGGElement | undefined>(undefined);

	/**
	 * Measure every row not measured yet, all reads before any write, in an
	 * animation frame: out of the microtask Svelte renders in, where some browsers
	 * return stale lengths. A row too wide for its cap is cut, and drawn cut once
	 * `fits` has it.
	 */
	function measureLegend(group: SVGGElement, keep: Set<string>, narrow: boolean) {
		const probe = group.querySelector<SVGTextElement>('.fr-graph-label-probe');
		const ellipsis = probe ? probe.getComputedTextLength() : 0;
		const subtexts = Array.from(group.querySelectorAll<SVGTextElement>('text[data-fit-sub]'));
		const measured: [string, RowMeasure][] = [];
		for (const node of group.querySelectorAll<SVGTextElement>('text[data-fit]')) {
			const key = node.dataset.fit ?? '';
			if (fits.has(key) || measured.some(([k]) => k === key)) continue;
			const cap = Number(node.dataset.cap);
			const line = fitText(node, cap, ellipsis);
			const subNode = subtexts.find((sub) => sub.dataset.fitSub === key);
			// On a phone the subtext is cut first: it does not widen the chip past its name.
			const subCap = narrow ? Math.min(cap, Math.max(line.width, cap / 2)) : cap;
			const sub = subNode ? fitText(subNode, subCap, ellipsis * SUBTEXT_SCALE) : null;
			measured.push([key, { line, sub }]);
		}
		staleFits.clear();
		for (const [key, fit] of measured) fits.set(key, fit);
		for (const key of Array.from(fits.keys())) if (!keep.has(key)) fits.delete(key);
	}

	$effect(() => {
		const current = legend;
		const group = legendEl;
		track(fontEpoch);
		if (!current || !group) return;
		const { size, sampleWidth, narrow } = current;
		const keep = new Set(
			current.chips.flatMap((chip) =>
				chip.rows.map((row) => rowFit(row, size, sampleWidth, narrow).key)
			)
		);
		const frame = requestAnimationFrame(() => measureLegend(group, keep, narrow));
		return () => cancelAnimationFrame(frame);
	});

	// A web font that finishes loading after the first measurement (its faces use
	// `font-display: swap`) changes every width, leaving the chips sized for the
	// fallback font. `loadingdone` rather than `fonts.ready`: ready has often
	// already resolved by mount, before the swapped-in face is requested.
	$effect(() => {
		const fonts = document.fonts;
		const remeasure = () => {
			for (const [key, fit] of fits) staleFits.set(key, fit);
			fits.clear();
			fontEpoch++;
		};
		fonts.addEventListener('loadingdone', remeasure);
		return () => fonts.removeEventListener('loadingdone', remeasure);
	});

	/** The chips laid out from the corner, with each row's text cut where it was measured too wide. */
	const legendChips = $derived.by(() => {
		if (!legend) return [];
		const { size, sampleWidth, narrow } = legend;
		// `LOCATION` is operator config and may name no corner.
		const positions: Partial<typeof graphEngine.labelPosition> = graphEngine.labelPosition;
		const anchor = positions[legendConfig.location] ?? graphEngine.labelPosition.BOTTOM_LEFT;
		const fitOf = (row: LegendRow) => rowFit(row, size, sampleWidth, narrow);
		const sized = (row: LegendRow) => {
			const { key } = fitOf(row);
			return fits.get(key) ?? staleFits.get(key);
		};
		const chips = layoutLegend(legend.chips, {
			corner: legendCorner(anchor, legendConfig.offsets),
			size,
			sampleWidth,
			widths: (_, row) => {
				const fit = sized(row);
				return { line: fit?.line.width ?? 0, subtext: fit?.sub?.width ?? 0 };
			}
		});
		return chips.map((chip) => ({
			...chip,
			measured: chip.rows.every(({ row }) => sized(row) !== undefined),
			rows: chip.rows.map((placed) => {
				const { key, cap } = fitOf(placed.row);
				const fit = fits.get(key);
				const { subtext } = placed.row;
				return {
					...placed,
					fitKey: key,
					cap,
					muted: isMutedRow(placed.row),
					line: cutLine(placed.row.name, placed.row.suffix, fit?.line.kept ?? null),
					subtext: subtext === null ? null : cutLine(subtext, null, fit?.sub?.kept ?? null).name
				};
			})
		}));
	});

	// The graph's rendered width, for the legend's phone sizes (`legendScale`). The
	// viewBox is fitted inside the element (`meet`), so the narrower side decides.
	$effect(() => {
		const el = svgEl;
		if (!el) return;
		const observer = new ResizeObserver(([entry]) => {
			const { width, height } = entry.contentRect;
			const aspect = graphEngine.viewBoxWidth / graphEngine.viewBoxHeight;
			graphEngine.renderedWidth = Math.min(width, height * aspect);
		});
		observer.observe(el);
		return () => observer.disconnect();
	});

	// ── Baseline label (Svelte-managed) ─────────────────────────────────────
	// As above, defaults match the shipped layout so the config block is optional.
	const blLabelLoc =
		(getConfigValue('VISUALIZATION.BASELINE_LABEL.LOCATION') as string) || 'TOP_LEFT';
	const blFontSize = (getConfigValue('VISUALIZATION.BASELINE_LABEL.TEXT_SIZE') as string) || '14px';
	const blFontPx = parseInt(blFontSize) || 14;
	const blFontWeight =
		(getConfigValue('VISUALIZATION.BASELINE_LABEL.TEXT_WEIGHT') as string) || '500';
	const blOffsetRight = parseInt(
		(getConfigValue('VISUALIZATION.BASELINE_LABEL.POSITION.RIGHT') as string) || '44'
	);
	const blOffsetLeft = parseInt(
		(getConfigValue('VISUALIZATION.BASELINE_LABEL.POSITION.LEFT') as string) || '0'
	);
	const blOffsetDown = parseInt(
		(getConfigValue('VISUALIZATION.BASELINE_LABEL.POSITION.DOWN') as string) || '39'
	);
	const blOffsetUp = parseInt(
		(getConfigValue('VISUALIZATION.BASELINE_LABEL.POSITION.UP') as string) || '0'
	);

	/** Where the first line of the baseline-label stack sits, and which way it grows. */
	const blAnchor = $derived.by(() => {
		if (!graphEngine.isInitialized) return null;
		// `LOCATION` is operator config and may name no anchor.
		const positions: Partial<typeof graphEngine.labelPosition> = graphEngine.labelPosition;
		const pos = positions[blLabelLoc];
		if (!pos) return null;
		const baseY = pos.y + blOffsetDown - blOffsetUp;
		return {
			x: pos.x + blOffsetRight - blOffsetLeft,
			y: pos.growUp ? baseY : baseY + blFontPx,
			step: Math.round(blFontPx * 1.3) * (pos.growUp ? -1 : 1),
			anchor: pos.anchor
		};
	});

	const baselineLabel = $derived.by(() => {
		// The effective baseline: a dormant one (its item removed) shows no label.
		const uuid = baseline.uuid;
		if (!blAnchor || !uuid) return null;
		const data = frStore.get(uuid);
		if (!data) return null;
		const identifier = data.identifier;
		const text =
			baseline.mode === 'withAdjustment'
				? `${identifier} (with Adjustment) Compensated`
				: `${identifier} Compensated`;
		return { x: blAnchor.x, y: blAnchor.y, anchor: blAnchor.anchor, text };
	});

	// Names the active preference bound, one line past the baseline label so the two never
	// collide. English on purpose, like the baseline label: screenshots get shared beyond the
	// site's own locale. Only with 2+ configured bounds: a single one leaves nothing to tell apart, and
	// skipping it keeps the graph of a single-bound deployment as it was.
	const boundLabel = $derived.by(() => {
		const name = preferenceBoundStore.selectedName;
		if (!blAnchor || !name || preferenceBoundStore.entries.length < 2) return null;
		if (!preferenceBoundStore.isLoaded) return null;
		return {
			x: blAnchor.x,
			y: baselineLabel ? blAnchor.y + blAnchor.step : blAnchor.y,
			anchor: blAnchor.anchor,
			text: `Preference Bound: ${name}`
		};
	});
	let overlay = $state<GraphEqOverlay | null>(null);
	let spectrumOverlay = $state<GraphSpectrumOverlay | null>(null);
	let prefBoundOverlay = $state<GraphPreferenceBoundOverlay | null>(null);
	let soundRangeOverlay = $state<GraphSoundRangeOverlay | null>(null);
	let compareOverlay = $state<GraphCompareOverlay | null>(null);

	onMount(() => {
		if (svgEl) {
			graphEngine.init(svgEl, appStore.isMobile);
			overlay = new GraphEqOverlay(graphEngine);
			graphEngine.eqOverlay = overlay;
			spectrumOverlay = new GraphSpectrumOverlay(graphEngine);
			prefBoundOverlay = new GraphPreferenceBoundOverlay(graphEngine);
			graphEngine.preferenceBoundOverlay = prefBoundOverlay;
			soundRangeOverlay = new GraphSoundRangeOverlay(graphEngine);
			compareOverlay = new GraphCompareOverlay(graphEngine);
			graphEngine.compareOverlay = compareOverlay;
		}
	});

	onDestroy(() => {
		overlay?.destroy();
		overlay = null;
		spectrumOverlay?.destroy();
		spectrumOverlay = null;
		prefBoundOverlay?.destroy();
		prefBoundOverlay = null;
		graphEngine.preferenceBoundOverlay = null;
		soundRangeOverlay?.destroy();
		soundRangeOverlay = null;
		compareOverlay?.destroy();
		compareOverlay = null;
		graphEngine.compareOverlay = null;
	});

	$effect(() => {
		// Iterate entries to subscribe to all SvelteMap mutations,
		// including same-key value updates (visibility, channel, normalize, smooth, y-offset).
		// A bare reference `frStore.entries` only tracks size changes, not value mutations.
		for (const _ of frStore.entries) {
			/* reactive subscription */
		}
		// Track EQ state so curves re-render with ghost opacity when EQ is toggled
		const _eqEnabled = eqStore.isEnabled;
		const _eqSource = eqStore.sourcePhoneUUID;
		const _eqSourceSample = eqStore.sourceSample;
		if (graphEngine.isInitialized) {
			graphEngine.refreshEveryFRCurves();
		}
	});

	// The baseline in effect. A different selection (a click, a URL restore, the item going
	// dormant or coming back) animates the drawn paths to the new reference; the same
	// baseline with different data (re-smooth, re-normalize, a target adjustment, a
	// `unadjustedChannels` edit) redraws the curves instead, which the rAF coalesces with
	// the redraw the `frStore` effect above already asked for. The EQ, compare and
	// preference-bound overlays track `baseline.channelData` in their own effects.
	let drawnBaseline: { uuid: string | null; mode: string } | null = null;
	$effect(() => {
		const uuid = baseline.uuid;
		const mode = baseline.mode;
		track(baseline.channelData);
		if (!graphEngine.isInitialized) return;
		untrack(() => {
			const previous = drawnBaseline;
			drawnBaseline = { uuid, mode };
			// First run: the full redraw above is already drawing against it.
			if (!previous) return;
			if (previous.uuid !== uuid || previous.mode !== mode) graphEngine.updateBaseline(true);
			else graphEngine.refreshEveryFRCurves();
		});
	});

	// Notify GraphInspection when the legend changes (hides it while inspection is active)
	$effect(() => {
		track(legendChips);
		if (graphEngine.isInitialized) {
			graphEngine.graphInspection.onLabelsUpdated();
		}
	});

	$effect(() => {
		const _yScale = graphStore.yScale;
		if (graphEngine.isInitialized) {
			graphEngine.updateYScale(String(graphStore.yScale));
			spectrumOverlay?.updateScales();
		}
	});

	$effect(() => {
		const enabled = audioSpectrumStore.isEnabled;
		const analyser = audioSpectrumStore.analyserNode;
		if (graphEngine.isInitialized && spectrumOverlay) {
			if (enabled && analyser) {
				spectrumOverlay.start(analyser);
			} else {
				spectrumOverlay.stop();
			}
		}
	});

	$effect(() => {
		const _isMobile = appStore.isMobile;
		if (graphEngine.isInitialized) {
			graphEngine.graphHandle.setMobile(appStore.isMobile);
		}
	});

	$effect(() => {
		const _filters = eqStore.filters;
		const _isEnabled = eqStore.isEnabled;
		const _yScale = graphStore.yScale;
		const sourceUUID = eqStore.sourcePhoneUUID;
		const eqCurveUUID = eqStore.eqCurveUUID;
		// Track EQ curve data (post-normalization) for node positioning
		const _eqCurveData = eqCurveUUID ? frStore.get(eqCurveUUID) : null;
		// Track source phone data for ghost opacity changes
		const _sourceData = sourceUUID ? frStore.get(sourceUUID) : null;
		// The nodes sit on the baseline-compensated curve, so a baseline change moves them.
		const _baselineData = baseline.channelData;
		if (graphEngine.isInitialized && overlay) {
			overlay.render();
		}
	});

	$effect(() => {
		const _currentPanel = menuStore.currentPanel;
		const _sourceUUID = eqStore.sourcePhoneUUID;
		const inRangeMode = audioRangeStore.isFrequencySelectionMode;
		// While the frequency-selection mode is active, EQ-node interaction
		// is suppressed even though the EQ panel may still be open.
		overlay?.setEqPanelActive(
			menuStore.currentPanel === 'equalizer' && eqStore.sourcePhoneUUID !== null && !inRangeMode
		);
	});

	// Preference-bound overlay: driven from the store rather than from the selector row in
	// TargetSelector, which unmounts with the target list.
	// Loading waits until the overlay is first shown: the shipped config enables the
	// feature but hides it on load, and fetching and smoothing three curves nobody
	// sees used to land right before the first graph was drawn.
	$effect(() => {
		if (!preferenceBoundStore.isVisible || !graphEngine.isInitialized) return;
		preferenceBoundStore.load();
	});

	$effect(() => {
		if (!graphEngine.isInitialized || !prefBoundOverlay) return;
		prefBoundOverlay.update({
			visible: preferenceBoundStore.isVisible,
			rawBoundU: preferenceBoundStore.boundU,
			rawBoundD: preferenceBoundStore.boundD,
			dfNormalized: preferenceBoundStore.dfNormalized,
			baselineChannelData: baseline.channelData
		});
	});

	/** The A/B side to draw as a ghost, its curves, and the offset of the curve it sits beside. */
	function compareGhost() {
		const a = eqHistoryStore.aEntry;
		const b = eqHistoryStore.bEntry;
		const side =
			eqStore.isEnabled && eqHistoryStore.showOnGraph
				? compareGhostSide(a, b, eqStore.filters)
				: null;
		const entry = side === 'A' ? a : side === 'B' ? b : null;
		const built = entry ? eqCurve.channelsFor(entry.filters) : null;
		const liveCurve = eqStore.eqCurveUUID ? frStore.get(eqStore.eqCurveUUID) : null;
		const source = eqStore.sourcePhoneUUID ? frStore.get(eqStore.sourcePhoneUUID) : null;
		// With nothing to apply there is no EQ curve; the source stands in for it.
		const shownBy = liveCurve ?? source;
		const curves =
			built && shownBy && !shownBy.hidden
				? shownBy.dispChannel.flatMap((ch) =>
						built.processed[ch] ? [built.processed[ch].data] : []
					)
				: [];
		return { side, curves, yOffset: liveCurve?.yOffset ?? 0 };
	}

	// History & Compare ghost: while A and B are both picked and the live EQ is one
	// of them, the other is drawn faintly — built by the same math as the live EQ
	// curve, in the channels that curve shows, offset and baseline-compensated
	// like it. Driven from here, not from the History panel, which unmounts.
	$effect(() => {
		if (!graphEngine.isInitialized || !compareOverlay) return;
		track(graphStore.yScale);
		const { side, curves, yOffset } = compareGhost();
		compareOverlay.update({
			visible: curves.length > 0,
			// English on purpose, like the other graph labels.
			label: side ? `${side} (compare)` : null,
			curves,
			yOffset,
			baselineChannelData: baseline.channelData
		});
	});

	// Sound-range overlay: active only when the user has toggled
	// "Frequency selection mode" in EqAudioPlayer. Tracks range bounds so
	// the band rect repositions when From/To change from elsewhere.
	$effect(() => {
		const active = audioRangeStore.isFrequencySelectionMode;
		track(audioRangeStore.fromHz, audioRangeStore.toHz);
		soundRangeOverlay?.setActive(active);
		if (active) soundRangeOverlay?.render();
	});
</script>

<svg bind:this={svgEl} class="h-full w-full" role="img" aria-label={m.app_shell_graph_label()}>
	<!-- Static elements (Svelte-managed, rendered before D3 content) -->
	{#if graphEngine.isInitialized}
		<GraphWatermark />
		<GraphXAxis
			xScale={(freq) => graphEngine.xScale(freq)}
			yTop={graphEngine.graphGeometry.yTop}
			yBottom={graphEngine.graphGeometry.yBottom}
		/>
	{/if}
	<!-- Legend (Svelte-managed) -->
	{#if legend && legendChips.length > 0}
		{@const size = legend.size}
		<g class="fr-graph-label" bind:this={legendEl}>
			<!-- What an ellipsis adds to a cut row, measured in the legend's own font. -->
			<text
				class="fr-graph-label-probe"
				visibility="hidden"
				font-size={size}
				font-weight={legendConfig.weight}
			>
				…
			</text>
			{#each legendChips as chip (chip.key)}
				{#if chip.measured}
					<rect
						class="fr-graph-label-chip"
						x={chip.x}
						y={chip.y}
						width={chip.width}
						height={chip.height}
						rx={size / 3}
						fill="var(--color-base-100)"
						fill-opacity="0.9"
						stroke={LINE_COLOR}
						stroke-width="1"
						vector-effect="non-scaling-stroke"
					/>
				{/if}
				{#each chip.rows as row (row.row.key)}
					{#each row.shapes as shape, i (i)}
						{#if shape.kind === 'line'}
							<line
								class="fr-graph-label-sample"
								x1={shape.x1}
								x2={shape.x2}
								y1={shape.y}
								y2={shape.y}
								stroke={shape.color}
								stroke-width={shape.width}
								stroke-dasharray={shape.dash}
								opacity={shape.opacity === 1 ? null : shape.opacity}
							/>
						{:else}
							<rect
								class="fr-graph-label-sample"
								x={shape.x}
								y={shape.y}
								width={shape.width}
								height={shape.height}
								fill={shape.color}
								opacity={shape.opacity}
							/>
						{/if}
					{/each}
					<text
						class="fr-graph-label-text"
						x={row.textX}
						y={row.baseline}
						text-anchor={row.anchor}
						font-size={size}
						font-weight={row.muted ? 500 : legendConfig.weight}
						fill={row.muted ? 'var(--color-graph-label-muted)' : 'var(--color-graph-label)'}
						data-fit={row.fitKey}
						data-cap={row.cap}
					>
						{row.line.name}{#if row.line.suffix}<tspan
								class="fr-graph-label-suffix"
								fill="var(--color-graph-label-muted)"
								font-weight="500"
							>
								{SUFFIX_GAP}{row.line.suffix}
							</tspan>{/if}
					</text>
					{#if row.subtext !== null}
						<text
							class="fr-graph-label-subtext"
							x={row.textX}
							y={row.subBaseline}
							text-anchor={row.anchor}
							font-size={size * SUBTEXT_SCALE}
							font-weight="500"
							fill="var(--color-graph-label-muted)"
							data-fit-sub={row.fitKey}
						>
							{row.subtext}
						</text>
					{/if}
				{/each}
			{/each}
		</g>
	{/if}
	<!-- Baseline label (Svelte-managed) -->
	{#if baselineLabel}
		<text
			class="fr-graph-baseline-text"
			x={baselineLabel.x}
			y={baselineLabel.y}
			text-anchor={baselineLabel.anchor}
			fill="var(--color-graph-axis-label)"
			font-size={blFontSize}
			font-weight={blFontWeight}
			opacity="0.6"
		>
			{baselineLabel.text}
		</text>
	{/if}
	{#if boundLabel}
		<text
			class="fr-graph-baseline-text"
			x={boundLabel.x}
			y={boundLabel.y}
			text-anchor={boundLabel.anchor}
			fill="var(--color-graph-axis-label)"
			font-size={blFontSize}
			font-weight={blFontWeight}
			opacity="0.6"
		>
			{boundLabel.text}
		</text>
	{/if}
</svg>
