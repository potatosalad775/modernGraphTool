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
		legendPills,
		morePill,
		type LegendInput,
		type LegendPill
	} from '#lib/graph/curve-label-rows.js';
	import { liveEq } from '#lib/graph/eq-source-context.js';
	import { readLegendConfig } from '#lib/graph/legend-config.js';
	import {
		dashScale,
		estimatedLines,
		foldPills,
		headWeight,
		layoutPill,
		legendCorner,
		legendRoom,
		legendScale,
		REGULAR_WEIGHT,
		pillColors,
		pillMaxWidth,
		pillMetrics,
		pillProbes,
		probeKey,
		probeList,
		stackPills,
		SUBTEXT_SCALE,
		type PillLayout,
		type PillOptions,
		type TextProbe
	} from '#lib/graph/legend-layout.js';
	import { ELLIPSIS, fitText, type TextFit } from '#lib/graph/svg-text-fit.js';
	import { getConfigValue } from '#lib/utils/config.js';
	import GraphWatermark from './GraphWatermark.svelte';
	import GraphXAxis from './GraphXAxis.svelte';
	import * as m from '#lib/paraglide/messages.js';

	let svgEl = $state<SVGSVGElement | undefined>(undefined);

	// ── Legend (Svelte-managed) ─────────────────────────────────────────────
	// One pill per item, in plain SVG so the export keeps it. What a pill says is
	// `legendPills`, where everything goes is `layoutPill` and `stackPills`; only
	// the text widths are measured here, on hidden probes.
	const legendConfig = readLegendConfig();
	const plotWidth = graphEngine.graphGeometry.xEnd - graphEngine.graphGeometry.xStart;
	/** Where the legend hangs from. `LOCATION` is operator config and may name no corner. */
	const legendAt = legendCorner(
		(graphEngine.labelPosition as Partial<typeof graphEngine.labelPosition>)[
			legendConfig.location
		] ?? graphEngine.labelPosition.BOTTOM_LEFT,
		legendConfig.offsets
	);
	/** The legend stays inside the plot, wherever `LOCATION` and `POSITION` start it. */
	const roomForLegend = legendRoom(legendAt, graphEngine.graphGeometry);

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

	const legendOptions = $derived.by((): PillOptions => {
		const { textSize, weight } = legendConfig;
		// One size at every width unless the operator asks otherwise: a screenshot from a
		// phone then has the legend a desktop's has, as other graph tools' do.
		const size = legendConfig.enlargeOnPhone
			? legendScale(textSize, graphEngine.renderedWidth, graphEngine.viewBoxWidth).size
			: textSize;
		const dashes = dashScale(size, textSize);
		return {
			size,
			weight,
			maxWidth: pillMaxWidth(plotWidth),
			dashScale: dashes
		};
	});

	/** Every text's measurement, by `probeKey`. A text without one sits in the probe group until measured. */
	const fits = new SvelteMap<string, TextFit>();
	/**
	 * The measurements from before a web font loaded. The pills keep their size
	 * from these for the frame the texts are measured again in, rather than vanish
	 * for it. It only changes in the turns `fits` does, so it need not be reactive.
	 */
	// eslint-disable-next-line svelte/prefer-svelte-reactivity
	const staleFits = new Map<string, TextFit>();
	let fontEpoch = $state(0);
	/**
	 * The last legend whose every pill was measured. It stays up for the frame a
	 * new text size is measured in: under 600px the size follows the graph's
	 * width, so every probe key changes on each step of a resize, and the legend
	 * blinked out for a frame each time. Written where `legend` is derived, so
	 * it need not be reactive.
	 */
	let measuredLegend: { size: number; layouts: PillLayout[] } | null = null;
	let legendEl = $state<SVGGElement | undefined>(undefined);

	const fitOf = (probe: TextProbe) => {
		const key = probeKey(probe);
		return fits.get(key) ?? staleFits.get(key);
	};

	/** An ellipsis in each font a text can be cut in: what the cut adds to its width. */
	const ellipsisProbes = $derived.by((): TextProbe[] => {
		const { size, weight } = legendOptions;
		const sub = size * SUBTEXT_SCALE;
		return [
			{ text: ELLIPSIS, size, weight, cap: null },
			{ text: ELLIPSIS, size, weight: REGULAR_WEIGHT, cap: null },
			{ text: ELLIPSIS, size: sub, weight: REGULAR_WEIGHT, cap: null },
			{ text: ELLIPSIS, size: sub, weight: headWeight(weight), cap: null }
		];
	});
	const ellipsisKey = (size: number, weight: string) =>
		probeKey({ text: ELLIPSIS, size, weight, cap: null });

	/**
	 * The pills to draw, laid out and cut to `MAX_ROWS` lines, and every text they
	 * are made of. A line count needs the widths (a caption or a key wraps), so
	 * every item's texts are measured, the ones left out included.
	 */
	const legend = $derived.by(() => {
		if (!legendInput) return null;
		const options = legendOptions;
		const pills = legendPills(legendInput);
		const layouts = pills.map((pill) => layoutPill(pill, options, fitOf));
		const lines = pills.map((pill, i) => layouts[i]?.lines ?? estimatedLines(pill));
		const { kept, more } = foldPills(lines, legendConfig.maxRows, {
			height: roomForLegend,
			size: options.size
		});
		const shown: LegendPill[] = pills.slice(0, kept);
		const drawn: (PillLayout | null)[] = layouts.slice(0, kept);
		if (more > 0) {
			const last = morePill(more);
			shown.push(last);
			drawn.push(layoutPill(last, options, fitOf));
		}
		const probes = [
			...ellipsisProbes,
			...[...pills, ...shown.slice(kept)].flatMap((pill) => probeList(pillProbes(pill, options)))
		];
		const current = { size: options.size, layouts: drawn.filter((pill) => pill !== null) };
		if (current.layouts.length === drawn.length) measuredLegend = current;
		return { ...(measuredLegend ?? current), probes };
	});

	/** The texts still to measure, once each. */
	const pendingProbes = $derived.by(() => {
		const all = (legend?.probes ?? []).map((probe) => ({ key: probeKey(probe), probe }));
		return all.filter(
			({ key }, i) => !fits.has(key) && all.findIndex((other) => other.key === key) === i
		);
	});

	/**
	 * Measure every pending probe, all reads before any write, in an animation
	 * frame: out of the microtask Svelte renders in, where some browsers return
	 * stale lengths. A text too wide for its cap is cut, and drawn cut once `fits`
	 * has it.
	 */
	function measureLegend(group: SVGGElement, keep: Set<string>) {
		const nodes = Array.from(group.querySelectorAll<SVGTextElement>('text[data-fit]'));
		const measured: Partial<Record<string, TextFit>> = {};
		// The ellipses first: a cut is sized with the one in its own font.
		for (const node of nodes) {
			if (node.dataset.cap) continue;
			measured[node.dataset.fit ?? ''] = { kept: null, width: node.getComputedTextLength() };
		}
		for (const node of nodes) {
			if (!node.dataset.cap) continue;
			const key = ellipsisKey(Number(node.dataset.size), node.dataset.weight ?? '');
			const ellipsis = (measured[key] ?? fits.get(key))?.width ?? 0;
			measured[node.dataset.fit ?? ''] = fitText(node, Number(node.dataset.cap), ellipsis);
		}
		staleFits.clear();
		for (const [key, fit] of Object.entries(measured)) if (fit) fits.set(key, fit);
		for (const key of Array.from(fits.keys())) if (!keep.has(key)) fits.delete(key);
	}

	$effect(() => {
		const group = legendEl;
		track(fontEpoch, pendingProbes);
		if (!legend || !group) return;
		const keep = new Set(legend.probes.map(probeKey));
		const frame = requestAnimationFrame(() => measureLegend(group, keep));
		return () => cancelAnimationFrame(frame);
	});

	// A web font that finishes loading after the first measurement (its faces use
	// `font-display: swap`) changes every width, leaving the pills sized for the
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

	/** The pills stacked from the corner, each with its fill and border. */
	const legendPillsPlaced = $derived.by(() => {
		if (!legend) return [];
		return stackPills(legend.layouts, legendAt, legend.size).map((pill) => ({
			...pill,
			colors: pillColors(pill.tint)
		}));
	});

	// The graph's rendered width, for the readout's phone sizes and, with
	// `ENLARGE_ON_PHONE`, the legend's (`legendScale`). The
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
		(getConfigValue('VISUALIZATION.BASELINE_LABEL.POSITION.DOWN') as string) || '24'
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
		track(legendPillsPlaced);
		if (graphEngine.isInitialized) {
			graphEngine.graphInspection.onLabelsUpdated();
		}
	});

	$effect(() => {
		const yScale = graphStore.yScale;
		// Untracked: the redraw reads the curves and the EQ, and running again resets a panned graph.
		untrack(() => {
			if (!graphEngine.isInitialized) return;
			graphEngine.updateYScale(String(yScale));
			spectrumOverlay?.updateScales();
		});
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
			// The tilt's grips keep clear of the handle, whose size just changed.
			// Untracked: what it draws from has its own effect below.
			untrack(() => overlay?.render());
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

<!-- A legend text and the tail it ends on, with nothing between them: the tail brings its gap. -->
{#snippet line({ text, tail }: Pick<TextProbe, 'text' | 'tail'>)}{text}{#if tail}<tspan
			class="fr-graph-label-variant"
			font-weight={tail.weight}
		>
			{tail.text}
		</tspan>{/if}{/snippet}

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
	{#if legend}
		<g class="fr-graph-label" bind:this={legendEl}>
			<!-- Texts not measured yet, as they will be drawn. -->
			<g visibility="hidden" aria-hidden="true">
				{#each pendingProbes as { key, probe } (key)}
					<text
						class="fr-graph-label-probe"
						font-size={probe.size}
						font-weight={probe.weight}
						data-fit={key}
						data-cap={probe.cap}
						data-size={probe.size}
						data-weight={probe.weight}
					>
						{@render line(probe)}
					</text>
				{/each}
			</g>
			{#each legendPillsPlaced as pill (pill.key)}
				<g class="fr-graph-label-pill" transform="translate({pill.x}, {pill.y})">
					<rect
						class="fr-graph-label-chip"
						width={pill.width}
						height={pill.height}
						rx={pillMetrics(legend.size).radius}
						fill={pill.colors.fill}
						fill-opacity={legendConfig.backgroundOpacity}
						stroke={pill.colors.stroke}
						stroke-width="1"
						vector-effect="non-scaling-stroke"
					/>
					{#each pill.samples as shape, i (i)}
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
					{#each pill.texts as text, i (i)}
						<text
							class="fr-graph-label-{text.role}"
							x={text.x}
							y={text.y}
							font-size={text.size}
							font-weight={text.weight}
							fill={text.muted ? 'var(--color-graph-label-muted)' : 'var(--color-graph-label)'}
						>
							{@render line(text)}
						</text>
					{/each}
				</g>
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
