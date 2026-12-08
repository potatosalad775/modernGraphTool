<script lang="ts">
	import { EighthNotes, X } from '@lucide/svelte';
	import * as m from '#lib/paraglide/messages.js';
	import { audioPlayerService } from '#lib/services/audio-player-service.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import { tick } from 'svelte';

	/** Called once the last track is removed and the list is leaving, so focus has somewhere to go. */
	let { onemptied }: { onemptied?: () => void } = $props();

	let listEl = $state<HTMLOListElement>();

	// The pressed button goes with its row, and focus would fall to <body>: it moves to the row
	// that takes the place, or the one before.
	async function remove(index: number, id: number) {
		audioPlayerService.removeTrack(id);
		await tick();
		const buttons = listEl?.querySelectorAll<HTMLElement>('[data-track-remove]') ?? [];
		if (buttons.length === 0) onemptied?.();
		else buttons[Math.min(index, buttons.length - 1)].focus();
	}
</script>

<!-- Tailwind's reset takes the list style off, and Safari takes the list semantics with it. -->
<ol
	bind:this={listEl}
	role="list"
	aria-label={m.equalizer_player_tracks_label()}
	class="max-h-60 divide-y divide-line-subtle overflow-y-auto rounded-lg border border-line"
>
	{#each audioPlayerService.tracks as track, index (track.id)}
		{@const current = track.id === audioPlayerService.trackId}
		<li class="flex items-center gap-1 pr-1 {current ? 'bg-accent/10' : 'hover:bg-fill-subtle'}">
			<button
				type="button"
				aria-current={current ? 'true' : undefined}
				onclick={() => audioPlayerService.selectTrack(track.id)}
				class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left
					focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden focus-visible:ring-inset"
			>
				<span
					class="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-base-300 text-muted"
				>
					{#if track.coverUrl}
						<img src={track.coverUrl} alt="" class="size-full object-cover" />
					{:else}
						<EighthNotes class="size-4" aria-hidden="true" />
					{/if}
				</span>
				<span class="flex min-w-0 flex-col">
					<span class="truncate text-sm {current ? 'font-semibold' : 'font-medium'}">
						{track.title}
					</span>
					{#if track.artist}
						<span class="truncate text-xs text-muted">{track.artist}</span>
					{/if}
				</span>
			</button>
			<Button
				title={m.equalizer_player_track_remove({ title: track.title })}
				data-track-remove
				onclick={() => remove(index, track.id)}
				variant="ghost"
				size="icon-sm"
				class="shrink-0 bg-transparent text-subtle"
			>
				<X class="size-4" aria-hidden="true" />
			</Button>
		</li>
	{/each}
</ol>
