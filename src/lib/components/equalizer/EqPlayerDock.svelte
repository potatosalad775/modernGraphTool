<script lang="ts">
	import { ChevronUp, EighthNotes, Pause, Play, SkipBack, SkipForward } from '@lucide/svelte';
	import * as m from '#lib/paraglide/messages.js';
	import { audioPlayerService } from '#lib/services/audio-player-service.svelte.js';
	import { eqPanelStore } from '#lib/stores/eq-panel-store.svelte.js';
	import { MOTION_FAST, MOTION_SLOW, slideOrFade } from '#lib/utils/motion.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import EqAudioPlayer from './EqAudioPlayer.svelte';

	/** The tour step that frames the dock, where the panel wants it framed. */
	let {
		tutorialTarget,
		cover = false
	}: {
		tutorialTarget?: string;
		/**
		 * The panel is too short to share: the open sheet lies over everything above the bar
		 * instead of taking a part of it. The panel makes what it covers inert.
		 */
		cover?: boolean;
	} = $props();

	const uid = $props.id();
	const sheetId = `${uid}-sheet`;
	const toggleId = `${uid}-toggle`;

	const track = $derived(audioPlayerService.currentTrack);
	const showTrackButtons = $derived(
		audioPlayerService.audioSource === 'file' && audioPlayerService.tracks.length >= 2
	);

	let sheetEl = $state<HTMLElement>();
	let barHeight = $state(0);

	/**
	 * Escape from inside the sheet closes it. Heard on the window, after bits-ui's Escape layer on
	 * the document: an Escape that closed a tooltip arrives here already default-prevented.
	 */
	function onWindowKeydown(e: KeyboardEvent) {
		if (e.key !== 'Escape' || e.defaultPrevented) return;
		const target = e.target;
		if (!(target instanceof Element) || !sheetEl?.contains(target)) return;
		// A number field would commit its half-typed value on the blur below, and Firefox sends
		// the Escape that dismisses an open select's list.
		if (target.closest('input:not([type="range"]), select')) return;
		e.preventDefault();
		eqPanelStore.playerOpen = false;
		// Focus was in the sheet, which is leaving: hand it to the control that brings it back.
		document.getElementById(toggleId)?.focus();
	}
</script>

<svelte:window onkeydown={onWindowKeydown} />

<!--
	The sheet opens upward in flow rather than over the tabs, so the bands stay editable while
	it is open and nothing focusable hides under it. On a short panel the cap leaves 12rem for
	the header, the tab strip and a couple of rows of tab content. The bar's height is the floor:
	a panel shorter than that cap would otherwise push the bar out of the dock and out of sight.

	With `cover`, that cap would leave the player a sliver, so the sheet lies over the panel
	instead, from its top down to the bar. It is placed against the panel, the nearest positioned
	ancestor, and pinned by its foot with a height of its own, so the slide still grows upward.
-->
<section
	aria-label={m.equalizer_player_label()}
	class="flex shrink-0 flex-col {cover ? '' : 'max-h-[min(70%,calc(100%-12rem))]'}"
	style:min-height="{barHeight}px"
	data-tutorial-target={tutorialTarget}
>
	{#if eqPanelStore.playerOpen}
		<div
			bind:this={sheetEl}
			id={sheetId}
			class="overflow-y-auto {cover
				? 'absolute inset-x-0 z-10 bg-base-100'
				: 'min-h-0 border-t border-line-strong'}"
			style:bottom={cover ? `${barHeight}px` : undefined}
			style:height={cover ? `calc(100% - ${barHeight}px)` : undefined}
			in:slideOrFade={{ duration: MOTION_SLOW }}
			out:slideOrFade={{ duration: MOTION_FAST }}
		>
			<!--
				The padding is inside the scroller, so the sheet can give all its height up to the bar.
				Covering, the player is at least as tall as the sheet, and its track list takes the rest.
			-->
			<div class={cover ? 'flex min-h-full flex-col p-3' : 'p-3'}>
				<EqAudioPlayer fill={cover} />
			</div>
		</div>
	{/if}

	<div
		class="flex shrink-0 items-center gap-2 border-t border-line-strong bg-base-200 px-3 py-2"
		bind:offsetHeight={barHeight}
	>
		<div
			class="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-base-300 text-muted"
		>
			{#if track?.coverUrl}
				<img src={track.coverUrl} alt="" class="size-full object-cover" />
			{:else}
				<EighthNotes class="size-4" aria-hidden="true" />
			{/if}
		</div>
		<div class="flex min-w-0 flex-1 flex-col">
			<span class="truncate text-xs font-medium">
				{audioPlayerService.title || m.equalizer_player_option_init()}
			</span>
			<!-- A long artist name gives way, so the EQ state stays readable on a phone. -->
			<span class="flex min-w-0 gap-1 text-2xs text-muted">
				{#if track?.artist}
					<span class="truncate">{track.artist}</span>
					<span>·</span>
				{/if}
				<span class="shrink-0">
					{audioPlayerService.eqAudible ? m.equalizer_player_eq_on() : m.equalizer_player_eq_off()}
				</span>
			</span>
		</div>
		<div class="flex shrink-0 items-center gap-1">
			{#if showTrackButtons}
				<Button
					title={m.equalizer_player_previous()}
					onclick={() => audioPlayerService.previous()}
					disabled={!audioPlayerService.canGoPrevious}
					variant="muted"
					size="icon"
				>
					<SkipBack class="size-3.5" aria-hidden="true" />
				</Button>
			{/if}
			<!-- Pause stays enabled while the next track decodes: playback goes on once it is decoded. -->
			<Button
				title={audioPlayerService.isPlaying
					? m.equalizer_player_pause()
					: m.equalizer_player_play()}
				onclick={() => audioPlayerService.togglePlay()}
				disabled={!audioPlayerService.isPlaying && !audioPlayerService.canPlay}
				variant="muted"
				size="icon"
			>
				{#if audioPlayerService.isPlaying}
					<Pause class="size-3.5" />
				{:else}
					<Play class="size-3.5" />
				{/if}
			</Button>
			{#if showTrackButtons}
				<Button
					title={m.equalizer_player_next()}
					onclick={() => audioPlayerService.next()}
					disabled={!audioPlayerService.canGoNext}
					variant="muted"
					size="icon"
				>
					<SkipForward class="size-3.5" aria-hidden="true" />
				</Button>
			{/if}
		</div>
		<Button
			id={toggleId}
			title={eqPanelStore.playerOpen ? m.equalizer_player_close() : m.equalizer_player_open()}
			aria-expanded={eqPanelStore.playerOpen}
			aria-controls={eqPanelStore.playerOpen ? sheetId : undefined}
			onclick={() => (eqPanelStore.playerOpen = !eqPanelStore.playerOpen)}
			variant="ghost"
			size="icon-sm"
			class="text-subtle"
		>
			<ChevronUp
				class="size-4 transition-transform duration-(--motion-fast) {eqPanelStore.playerOpen
					? 'rotate-180'
					: ''}"
				aria-hidden="true"
			/>
		</Button>
	</div>
</section>
