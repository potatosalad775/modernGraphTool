<script lang="ts">
	import { layerClass } from '#lib/components/atoms/surface.js';
	import { onMount, tick, untrack } from 'svelte';
	import { Dialog } from 'bits-ui';
	import { fade } from 'svelte/transition';
	import { MOTION_FAST } from '#lib/utils/motion.svelte.js';
	import * as m from '#lib/paraglide/messages.js';
	import { appStore } from '#lib/stores/app-store.svelte.js';
	import { menuStore } from '#lib/stores/menu-store.svelte.js';
	import { tutorialStore } from '#lib/stores/tutorial-store.svelte.js';
	import { eqPanelStore } from '#lib/stores/eq-panel-store.svelte.js';
	import Button from '../atoms/Button.svelte';
	import { ExternalLink } from '@lucide/svelte';
	import { tourSteps, type TutorialTarget } from './tutorial-steps.js';
	import TutorialText from './TutorialText.svelte';
	import { revealBox, scrollParent } from '#lib/utils/scroll-anchor.js';
	import { placeBeside } from './tutorial-placement.js';

	const steps = $derived(tourSteps(tutorialStore.tour, appStore.isMobile));

	let targetRect = $state<DOMRect | null>(null);
	let innerHeight = $state(0);
	let innerWidth = $state(0);
	let dialogHeight = $state(0);
	let dialogWidth = $state(0);

	const currentStep = $derived(Math.min(tutorialStore.step, steps.length - 1));
	const step = $derived(steps[currentStep]);
	const isFirst = $derived(currentStep === 0);
	const isLast = $derived(currentStep === steps.length - 1);
	const currentTarget = $derived<TutorialTarget | null>(step.target ?? null);
	const hasSpotlight = $derived(currentTarget !== null && targetRect !== null);

	const spotlightStyle = $derived.by(() => {
		if (!targetRect) return '';
		const pad = 6;
		const top = targetRect.top - pad;
		const left = targetRect.left - pad;
		const width = targetRect.width + pad * 2;
		const height = targetRect.height + pad * 2;
		return `top:${top}px;left:${left}px;width:${width}px;height:${height}px;box-shadow:0 0 0 9999px var(--color-scrim);`;
	});

	const dialogStyle = $derived.by(() => {
		if (!hasSpotlight || !targetRect || innerHeight === 0) {
			return 'top:50%;left:50%;transform:translate(-50%,-50%);';
		}
		// On desktop, right beside the target: pinned to a far edge, a dialog for a target
		// just below the middle of a tall screen landed nowhere near it.
		if (!appStore.isMobile) {
			const at = placeBeside(
				targetRect,
				{ width: dialogWidth, height: dialogHeight },
				{ width: innerWidth, height: innerHeight }
			);
			if (at) return `top:${at.top}px;left:${at.left}px;`;
		}
		// Pinned 1rem from an edge, clear of the spotlight's 6 px padding.
		const needed = dialogHeight + 16 + 12;
		const spaceAbove = targetRect.top;
		const spaceBelow = innerHeight - targetRect.bottom;
		const fitsAbove = spaceAbove >= needed;
		const fitsBelow = spaceBelow >= needed;
		// The side the dialog fits on, the roomier one if both. If neither — a tall target,
		// the band list on a phone — the bottom: the target was scrolled to its top, so the
		// dialog covers its end and leaves the heading and first controls in view.
		const placeBottom = fitsBelow && fitsAbove ? spaceBelow >= spaceAbove : !fitsAbove;
		return placeBottom
			? 'bottom:1rem;left:50%;transform:translateX(-50%);'
			: 'top:1rem;left:50%;transform:translateX(-50%);';
	});

	/**
	 * A short screen — a DAP's, a phone in landscape. The dialog tightens up, and on a
	 * spotlight step drops its tip lines so it covers less of the target. A step without
	 * a target keeps them: on the PWA step they are the install instructions.
	 */
	const compact = $derived(innerHeight > 0 && innerHeight < 600);
	const showTips = $derived(!(compact && hasSpotlight));

	/** The part of `el` its scroller shows, or null when it is scrolled out of it altogether. */
	function visibleRect(el: Element): DOMRect | null {
		const rect = el.getBoundingClientRect();
		const view = scrollParent(el)?.getBoundingClientRect();
		if (!view) return rect;
		const top = Math.max(rect.top, view.top);
		const bottom = Math.min(rect.bottom, view.bottom);
		return bottom > top ? new DOMRect(rect.left, top, rect.width, bottom - top) : null;
	}

	/**
	 * The bounding box of every element carrying the target, or null if none is laid out.
	 * `clip` keeps to what each element's scroller shows: a whole Equalizer tab can be taller
	 * than the panel, and its full box would run on over the menu bar.
	 */
	function measure(elements: Element[], clip = false): DOMRect | null {
		const rects = elements
			.map((el) => (clip ? visibleRect(el) : el.getBoundingClientRect()))
			.filter((r) => r !== null && r.width > 0) as DOMRect[];
		if (rects.length === 0) return null;
		const top = Math.min(...rects.map((r) => r.top));
		const left = Math.min(...rects.map((r) => r.left));
		const bottom = Math.max(...rects.map((r) => r.bottom));
		const right = Math.max(...rects.map((r) => r.right));
		return new DOMRect(left, top, right - left, bottom - top);
	}

	$effect(() => {
		// Closing: keep the last rect. Clearing it re-centres the dialog and darkens the
		// overlay, and bits-ui keeps the content mounted until those transitions finish.
		if (!tutorialStore.isOpen) return;
		// A target `prepare` mounts (an Equalizer tab's content) lands on the next flush,
		// where the frame loop below finds it.
		step.prepare?.();
		if (!currentTarget) {
			targetRect = null;
			return;
		}

		const target = currentTarget;
		const query = () => Array.from(document.querySelectorAll(`[data-tutorial-target="${target}"]`));
		// The targets themselves are observed, each as it turns up: one can mount after this
		// runs and grow after the frame loop has stopped (Hardware EQ's lazy import), and
		// `document.body` doesn't resize when it does.
		const ro = new ResizeObserver(() => update());
		const observed = new WeakSet<Element>();
		const update = () => {
			const elements = query();
			for (const el of elements) {
				if (observed.has(el)) continue;
				observed.add(el);
				ro.observe(el);
			}
			const rect = measure(elements, true);
			targetRect = rect;
			return rect;
		};

		// A target already on screen can sit scrolled out of its scroller's view: an
		// Equalizer tab the user had scrolled down. Scroll once per step; the scroll
		// listener below then follows it there. Every element the step frames, and against
		// the scroller's own view: on a phone the menu bar sits below it, inside the window.
		// After a tick, so a tab `prepare` has just opened is mounted to be measured.
		let live = true;
		void tick().then(() => {
			if (!live) return;
			const elements = query();
			const box = measure(elements);
			const container = elements[0] && scrollParent(elements[0]);
			// 6 px: the spotlight's padding, so its ring isn't clipped either.
			if (box && container) revealBox(container, box, 6);
		});

		// Follow the target frame by frame until it has held still for a while: the
		// graph handle is created after the SVG mounts, and the Equalizer tour opens
		// before that panel's slide-in has started. Svelte's Web Animations
		// transitions fire no `animationend`, and a fixed delay misses a late landing.
		let frame = 0;
		let still = 0;
		let last = '';
		const follow = () => {
			// The returned rect, not `targetRect`: reading that state here would make
			// this effect depend on what it writes.
			const r = update();
			const key = r ? `${r.x},${r.y},${r.width},${r.height}` : '';
			still = key === last ? still + 1 : 0;
			last = key;
			if (still < 20) frame = requestAnimationFrame(follow);
		};
		follow();

		ro.observe(document.body);
		window.addEventListener('resize', update);
		window.addEventListener('scroll', update, true);

		return () => {
			live = false;
			cancelAnimationFrame(frame);
			ro.disconnect();
			window.removeEventListener('resize', update);
			window.removeEventListener('scroll', update, true);
		};
	});

	// Open straight away: on a first visit this text block is the LCP element, so a
	// settle-in delay counts against LCP in full. Spotlight steps track their own
	// late-mounting targets (the effect above).
	onMount(() => {
		if (!tutorialStore.isDismissed('welcome')) tutorialStore.open('welcome');
	});

	// The Equalizer tour, the first time that panel is opened. Waits out any tour
	// already showing — and so follows straight on from the welcome tour when a
	// visit starts on the Equalizer.
	$effect(() => {
		if (menuStore.currentPanel !== 'equalizer' || tutorialStore.isOpen) return;
		if (!tutorialStore.isDismissed('equalizer')) tutorialStore.open('equalizer');
	});

	// The Equalizer tour's steps switch that panel's tab. Closing puts back the one it
	// opened on, so a first visit ends on Filters, not on the last step's Hardware EQ.
	$effect(() => {
		if (!tutorialStore.isOpen || tutorialStore.tour !== 'equalizer') return;
		const tab = untrack(() => eqPanelStore.tab);
		return () => {
			eqPanelStore.tab = tab;
		};
	});

	function next() {
		if (isLast) tutorialStore.dismiss();
		else tutorialStore.step = currentStep + 1;
	}

	function prev() {
		if (!isFirst) tutorialStore.step = currentStep - 1;
	}
</script>

<svelte:window bind:innerHeight bind:innerWidth />

<Dialog.Root
	bind:open={
		() => tutorialStore.isOpen,
		(v) => {
			if (!v) tutorialStore.dismiss();
		}
	}
>
	<Dialog.Portal>
		<Dialog.Overlay
			class="fixed inset-0 {layerClass.overlay} transition-colors duration-(--motion-slow) {hasSpotlight
				? ''
				: 'bg-scrim backdrop-blur-sm'}"
		/>
		<!--
			Gated on `isOpen` too: the Portal renders its children whether or not the dialog
			is open, and closing keeps the last rect, so `hasSpotlight` alone outlives it.
		-->
		{#if tutorialStore.isOpen && hasSpotlight}
			<div
				aria-hidden="true"
				out:fade={{ duration: MOTION_FAST }}
				class="pointer-events-none fixed {layerClass.overlay} rounded-lg border-2 border-accent transition-all duration-(--motion-slow) ease-out"
				style={spotlightStyle}
			></div>
		{/if}
		<!--
			A tap outside is a mis-tap or a reach for the spotlit control, not a request
			to end the tour — which would also mark it seen. Skip, Done and Escape close it.
		-->
		<Dialog.Content
			interactOutsideBehavior="ignore"
			class="fixed {layerClass.floating} w-[calc(100%-2rem)] max-w-sm rounded-xl bg-base-200 shadow-2xl transition-[top,bottom,left,transform] duration-(--motion-slow) ease-out"
			style={dialogStyle}
		>
			<!-- Measured for placement: whether the dialog fits beside its target. -->
			<div bind:clientHeight={dialogHeight} bind:clientWidth={dialogWidth}>
				<div class={compact ? 'px-4 py-3' : 'px-6 py-4'}>
					{#if step.icon}
						{const icon = $derived(step.icon)}
						<div
							class="flex h-10 w-10 items-center justify-center rounded-lg bg-accent/10 text-lg {compact
								? 'mb-2'
								: 'mb-3'}"
						>
							{#if typeof icon === 'string'}
								{icon}
							{:else}
								{const IconComponent = $derived(icon)}
								<IconComponent size={20} />
							{/if}
						</div>
					{/if}

					{#if step.title}
						<Dialog.Title class="text-base font-semibold text-balance text-base-content">
							<TutorialText text={step.title()} />
						</Dialog.Title>
					{:else}
						<Dialog.Title class="sr-only">
							{m.tutorial_modal_step_title({ step: currentStep + 1 })}
						</Dialog.Title>
					{/if}

					<Dialog.Description class="mt-1 text-sm leading-relaxed text-pretty text-muted">
						<TutorialText text={step.content()} />
					</Dialog.Description>

					{#if step.tips && showTips}
						<div class="mt-3 space-y-1.5 text-xs leading-5 text-pretty text-muted">
							{#each step.tips as tip, i (i)}
								<p><TutorialText text={tip()} /></p>
							{/each}
						</div>
					{/if}

					{#if step.guideLinkLabel}
						<a
							href="https://potatosalad775.github.io/modernGraphTool/docs/category/guide-for-users"
							target="_blank"
							rel="noopener noreferrer"
							class="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-accent transition-colors hover:underline"
						>
							{step.guideLinkLabel()}
							<ExternalLink size={14} aria-hidden="true" />
						</a>
					{/if}
				</div>

				<div
					class="flex items-center justify-between border-t border-line-subtle {compact
						? 'px-4 py-2'
						: 'px-6 py-3'}"
				>
					<div class="flex gap-1.5">
						{#each steps as _, i (i)}
							<!--
								The button is the dot, so layout and spacing are unchanged; the 24x24 hit
								area is an `::after` centred on it. Neighbouring areas overlap in the gaps
								but never reach each other's centre.
							-->
							<button
								type="button"
								class="relative h-1.5 rounded-full transition-all after:absolute after:top-1/2 after:left-1/2 after:size-6 after:-translate-x-1/2 after:-translate-y-1/2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-base-200 focus-visible:outline-hidden {i ===
								currentStep
									? 'w-4 bg-accent'
									: 'w-1.5 bg-line-strong hover:bg-line-control'}"
								onclick={() => (tutorialStore.step = i)}
								aria-label={m.tutorial_modal_go_to_step({ step: i + 1 })}
								aria-current={i === currentStep ? 'step' : undefined}
							></button>
						{/each}
					</div>

					<div class="flex items-center gap-2">
						{#if !isLast}
							<Button
								label={m.tutorial_modal_btn_skip()}
								variant="ghost"
								size="sm"
								class="text-muted hover:text-base-content"
								onclick={() => tutorialStore.dismiss()}
							/>
						{/if}

						{#if !isFirst}
							<Button
								label={m.tutorial_modal_btn_prev()}
								onclick={prev}
								variant="ghost"
								size="sm"
							/>
						{/if}

						<Button
							label={isLast ? m.tutorial_modal_btn_done() : m.tutorial_modal_btn_next()}
							onclick={next}
							variant="primary"
							size="sm"
						/>
					</div>
				</div>
			</div>
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>
