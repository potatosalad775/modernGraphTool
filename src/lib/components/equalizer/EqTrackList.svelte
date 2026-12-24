<script lang="ts">
	import { EighthNotes, X } from '@lucide/svelte';
	import * as m from '#lib/paraglide/messages.js';
	import { audioPlayerService } from '#lib/services/audio-player-service.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import { track } from '#lib/utils/track.js';

	/** Called once the last track is removed and the list is gone, so focus has somewhere to go. */
	let { onemptied }: { onemptied?: () => void } = $props();

	let listEl = $state<HTMLOListElement>();

	/** The button that had focus before the tracks changed, its row, and which of the row's two it is. */
	let held: { button: HTMLElement; row: number; selector: string } | null = null;

	$effect.pre(() => {
		track(audioPlayerService.tracks);
		const button = document.activeElement;
		const row = button?.closest('li');
		held =
			button instanceof HTMLElement && row && listEl?.contains(row)
				? {
						button,
						row: Array.prototype.indexOf.call(listEl.children, row),
						selector: button.hasAttribute('data-track-remove')
							? '[data-track-remove]'
							: '[data-track-select]'
					}
				: null;
	});

	// A track goes on its Remove button, or by itself when its file does not decode. The focused
	// button goes with its row, and focus would fall to <body>: it moves to the same button of the
	// row that takes the place, or the one before.
	$effect(() => {
		const count = audioPlayerService.tracks.length;
		if (!held || held.button.isConnected) return;
		if (count === 0) onemptied?.();
		else {
			const buttons = listEl?.querySelectorAll<HTMLElement>(held.selector) ?? [];
			buttons[Math.min(held.row, buttons.length - 1)]?.focus();
		}
		held = null;
	});
</script>

{#if audioPlayerService.tracks.length > 0}
	<!--
		Tailwind's reset takes the list style off, and Safari takes the list semantics with it.
		No height of its own: in the player's column it shrinks to what the sheet has left, down to
		one row, and scrolls.
		The border and the rounding are on a clipping wrapper: Chrome does not clip a scroller's own
		scrollbar to its own corners.
	-->
	<div class="flex min-h-11 flex-col overflow-hidden rounded-md border border-line bg-base-100">
		<ol
			bind:this={listEl}
			role="list"
			aria-label={m.equalizer_player_tracks_label()}
			class="divide-y divide-line-subtle overflow-y-auto"
		>
			{#each audioPlayerService.tracks as item (item.id)}
				{const current = $derived(item.id === audioPlayerService.trackId)}
				<li
					class="flex items-center gap-1 pr-1 {current ? 'bg-accent/10' : 'hover:bg-fill-subtle'}"
				>
					<button
						type="button"
						data-track-select
						aria-current={current ? 'true' : undefined}
						onclick={() => audioPlayerService.selectTrack(item.id)}
						class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left
					focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden focus-visible:ring-inset"
					>
						<span
							class="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-base-300 text-muted"
						>
							{#if item.coverUrl}
								<img src={item.coverUrl} alt="" class="size-full object-cover" />
							{:else}
								<EighthNotes class="size-4" aria-hidden="true" />
							{/if}
						</span>
						<span class="flex min-w-0 flex-col">
							<span class="truncate text-sm {current ? 'font-semibold' : 'font-medium'}">
								{item.title}
							</span>
							{#if item.artist}
								<span class="truncate text-xs text-muted">{item.artist}</span>
							{/if}
						</span>
					</button>
					<Button
						title={m.equalizer_player_track_remove({ title: item.title })}
						data-track-remove
						onclick={(e: MouseEvent) => {
							// Safari and Firefox on macOS do not focus a button on a click.
							(e.currentTarget as HTMLElement).focus();
							audioPlayerService.removeTrack(item.id);
						}}
						variant="ghost"
						size="icon-sm"
						class="shrink-0 bg-transparent text-subtle"
					>
						<X class="size-4" aria-hidden="true" />
					</Button>
				</li>
			{/each}
		</ol>
	</div>
{/if}
