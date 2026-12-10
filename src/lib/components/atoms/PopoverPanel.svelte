<script lang="ts">
	import { floatingSurfaceClass, layerClass } from './surface.js';
	import Button from './Button.svelte';
	import { Popover } from 'bits-ui';
	import type { Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { twMerge } from 'tailwind-merge';
	import { X } from '@lucide/svelte';
	import * as m from '#lib/paraglide/messages.js';
	import { narrowScreen } from '#lib/utils/media.svelte.js';
	import { flyOrFade, MOTION_FAST, MOTION_SLOW } from '#lib/utils/motion.svelte.js';

	let {
		open = $bindable(false),
		onOpenChange,
		trigger,
		children,
		contentClass = '',
		label,
		sideOffset = 6,
		side = 'bottom',
		align = 'start',
		collisionPadding = 8,
		trapFocus = true,
		sheet
	}: {
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
		trigger: Snippet<[{ props: Record<string, unknown> }]>;
		/** `sheet` is true while the panel is the bottom sheet, which has its own close button. */
		children: Snippet<[{ sheet: boolean }]>;
		/**
		 * Merged over the defaults with `tailwind-merge`, so a plain `max-h-*` or `p-*` wins. The
		 * default caps the panel to the room left in the viewport and scrolls inside it (`html`
		 * is `overflow: hidden`, so anything taller would otherwise be clipped). The popover's
		 * only: the sheet is as wide as the screen and pads its own body.
		 */
		contentClass?: string;
		/**
		 * Accessible name of the panel, translated. bits-ui gives the content no role (only the
		 * trigger says `aria-haspopup="dialog"`), and a name on a bare `div` is ignored, so a label
		 * also makes the panel a `role="dialog"`.
		 */
		label?: string;
		sideOffset?: number;
		side?: 'top' | 'bottom' | 'left' | 'right';
		align?: 'start' | 'center' | 'end';
		/** Distance kept between the panel and the viewport edge, in px. */
		collisionPadding?: number;
		trapFocus?: boolean;
		/**
		 * For a panel you adjust things in (sliders, number fields, several checkboxes): on a
		 * phone it opens from the bottom edge instead of beside its trigger, so the graph above
		 * stays in view. The sheet no longer points at its row, so its header says whose it is:
		 * `title` is the trace's name, `color` its swatch, `subtitle` what the sheet edits.
		 * A panel you only read, or pick one item from, stays a popover: leave this out.
		 */
		sheet?: { title: string; subtitle?: string; color?: string };
	} = $props();

	const asSheet = $derived(sheet !== undefined && narrowScreen.current);

	const contentClasses = $derived(
		twMerge(
			floatingSurfaceClass,
			'max-h-(--bits-popover-content-available-height) overflow-y-auto p-1.5',
			contentClass
		)
	);

	function handleOpenChange(value: boolean) {
		open = value;
		onOpenChange?.(value);
	}

	/**
	 * How much of the layout viewport's foot the on-screen keyboard covers, in px. The sheet is
	 * fixed to the layout viewport, which a keyboard does not shrink, so it stands on this to
	 * keep a focused number field in view.
	 */
	let keyboardInset = $state(0);

	$effect(() => {
		const viewport = window.visualViewport;
		if (!asSheet || !open || !viewport) return;
		// A pinch-zoom shrinks the visual viewport as a keyboard does, with nothing to stand on.
		const measure = () => {
			keyboardInset =
				viewport.scale > 1.01
					? 0
					: Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
		};
		measure();
		viewport.addEventListener('resize', measure);
		viewport.addEventListener('scroll', measure);
		// The inset is kept: the sheet slides out from where it stood, and the next open measures.
		return () => {
			viewport.removeEventListener('resize', measure);
			viewport.removeEventListener('scroll', measure);
		};
	});
</script>

<Popover.Root {open} onOpenChange={handleOpenChange}>
	<Popover.Trigger>
		{#snippet child({ props })}
			{@render trigger({ props })}
		{/snippet}
	</Popover.Trigger>
	<Popover.Portal>
		{#if asSheet && sheet}
			<!--
				No scrim: the graph is the reason for the sheet. Like the popover, a press outside or
				Escape closes it. Focus is not trapped, since the page behind stays in use.

				Only as tall as what it holds, and no taller than the room under the graph
				(`--sheet-top` is the graph's foot, set by AppShell), so the curve stays in view
				while a slider moves. Past that the body scrolls. 12rem is the floor for a short
				screen with the keyboard up.
			-->
			<Popover.ContentStatic forceMount trapFocus={false} aria-label={label ?? sheet.title}>
				{#snippet child({ props, open: shown })}
					{#if shown}
						<div
							{...props}
							data-sheet
							class="fixed inset-x-0 {layerClass.floating} flex flex-col rounded-t-xl border-t border-line-strong bg-base-200 shadow-[0_-8px_20px_-8px_rgb(0_0_0/0.28)] outline-hidden"
							style:bottom="{keyboardInset}px"
							style:max-height="max(12rem, 100dvh - {keyboardInset}px - var(--sheet-top, 35dvh))"
							in:flyOrFade={{ y: 240, duration: MOTION_SLOW, easing: cubicOut }}
							out:flyOrFade={{ y: 240, duration: MOTION_FAST }}
						>
							<div
								class="flex shrink-0 items-center gap-2 border-b border-line-subtle py-1.5 pr-1.5 pl-3"
							>
								{#if sheet.color}
									<span
										class="size-5 shrink-0 rounded-sm"
										style:background-color={sheet.color}
										aria-hidden="true"
									></span>
								{/if}
								<div class="flex min-w-0 flex-1 flex-col">
									<span class="truncate text-sm font-semibold">{sheet.title}</span>
									{#if sheet.subtitle}
										<span class="truncate text-xs text-muted">{sheet.subtitle}</span>
									{/if}
								</div>
								<Button
									title={m.popover_panel_close()}
									onclick={() => handleOpenChange(false)}
									variant="ghost"
									size="icon"
								>
									<X class="size-4" aria-hidden="true" />
								</Button>
							</div>
							<div
								class="min-h-0 overflow-y-auto overscroll-contain p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
							>
								{@render children({ sheet: true })}
							</div>
						</div>
					{/if}
				{/snippet}
			</Popover.ContentStatic>
		{:else}
			<Popover.Content
				{sideOffset}
				{side}
				{align}
				{trapFocus}
				{collisionPadding}
				role={label ? 'dialog' : undefined}
				aria-label={label}
				class={contentClasses}
			>
				{@render children({ sheet: false })}
			</Popover.Content>
		{/if}
	</Popover.Portal>
</Popover.Root>
