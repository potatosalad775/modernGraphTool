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
		sheetHeight = $bindable(0)
	}: {
		tutorialTarget?: string;
		/**
		 * The sheet's height as last measured: how much of the panel it lies over, up from the
		 * bar, while it is open. It keeps its last value once the sheet is gone.
		 */
		sheetHeight?: number;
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
	The sheet lies over the panel instead of taking a part of it, and is only as tall as what it
	holds: a tone's slider leaves most of the tabs in view, a long track list covers them. It is
	placed against the panel, the nearest positioned ancestor, and pinned by its foot, so it grows
	and slides upward. The panel pads its scrollers by its height, so what the sheet hides can
	be scrolled out from under it, and makes inert what cannot.

	The cap shares the panel's height out in turn: the sheet takes up to 26rem first, room for its
	controls and a track list; the panel keeps up to 24rem above it, for the header, the tab strip
	and a few rows of tab content; the sheet takes the rest. A phone's panel, which shares the
	screen with the graph, is used up by the first share, so the sheet may cover all of it; a
	desktop's full-height panel keeps its 24rem. Neither share shrinks as the panel grows.
-->
<section
	aria-label={m.equalizer_player_label()}
	class="shrink-0"
	data-tutorial-target={tutorialTarget}
>
	{#if eqPanelStore.playerOpen}
		<!-- A flex column held to a height, so the player's track list shrinks and scrolls inside it. -->
		<div
			bind:this={sheetEl}
			bind:offsetHeight={sheetHeight}
			id={sheetId}
			class="absolute inset-x-0 z-10 flex flex-col overflow-y-auto border-t border-line-strong bg-base-200 shadow-[0_-6px_16px_-8px_rgb(0_0_0/0.25)]"
			style:bottom="{barHeight}px"
			style:max-height="max(min(100% - {barHeight}px, 26rem), 100% - {barHeight}px - 24rem)"
			data-tutorial-target={tutorialTarget}
			in:slideOrFade={{ duration: MOTION_SLOW }}
			out:slideOrFade={{ duration: MOTION_FAST }}
		>
			<div class="flex min-h-0 flex-col p-3"><EqAudioPlayer /></div>
		</div>
	{/if}

	<!-- Under an open sheet the bar's edge is a hairline: the two are one surface. -->
	<div
		class="flex items-center gap-2 border-t bg-base-200 px-3 py-2 {eqPanelStore.playerOpen
			? 'border-line-subtle'
			: 'border-line-strong'}"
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
