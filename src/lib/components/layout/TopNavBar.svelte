<script lang="ts">
	import { layerClass } from '#lib/components/atoms/surface.js';
	import { trustedHtml } from '#lib/utils/trusted-types.js';
	import * as m from '#lib/paraglide/messages.js';
	import { getConfigValue } from '#lib/utils/config.js';
	import { appStore } from '#lib/stores/app-store.svelte.js';
	import SiteSelector from '#lib/components/controls/SiteSelector.svelte';
	import Button from '../atoms/Button.svelte';
	import PopoverPanel from '../atoms/PopoverPanel.svelte';
	import { dialogOverlayClass } from '../atoms/dialog-shell.js';
	import { Dialog } from 'bits-ui';
	import { ChevronDown, Menu, X } from '@lucide/svelte';
	import { fade } from 'svelte/transition';
	import { flyOrFade, MOTION_FAST, MOTION_SLOW } from '#lib/utils/motion.svelte.js';
	import { cubicOut } from 'svelte/easing';

	const titleType = $derived((getConfigValue('TOPBAR.TITLE.TYPE') as string | undefined) ?? 'TEXT');
	const titleContent = $derived(
		(getConfigValue('TOPBAR.TITLE.CONTENT') as string | undefined) ?? 'modernGraphTool'
	);
	// The site's name as text, for a title that has none of its own (an image). Optional.
	const titleAlt = $derived.by(() => {
		const alt = getConfigValue('TOPBAR.TITLE.ALT');
		return typeof alt === 'string' ? alt.trim() : '';
	});
	// Rows are keyed by position, not URL: two buttons to one URL is a legitimate config,
	// and the list never reorders.
	const linkList = $derived(
		(getConfigValue('TOPBAR.LINK_LIST') as { URL: string; TITLE: string }[] | undefined) ?? []
	);

	let sidebarOpen = $state(false);
	let drawerEl = $state<HTMLElement>();
	let moreOpen = $state(false);

	// Desktop links show as many as fit and hand the rest, from the end of the list, to a
	// "More" popover. Widths come from an invisible copy of the full row, so the visible
	// row is never re-measured while it changes; `bind:offsetWidth` is a ResizeObserver,
	// which also catches the Pretendard swap that resizes every label after boot.
	const LINK_GAP = 4; // gap-1
	const linkClass = 'shrink-0 rounded-md px-2 py-1.5 text-sm whitespace-nowrap';
	const moreClass = 'shrink-0 gap-1 px-2 text-sm font-normal';
	let linkWidths = $state<number[]>([]);
	let moreWidth = $state(0);
	let available = $state(0);

	const visibleCount = $derived.by(() => {
		const widths = linkList.map((_, i) => linkWidths[i] ?? 0);
		const all = widths.reduce((sum, w) => sum + w, 0) + LINK_GAP * (widths.length - 1);
		if (all <= available) return widths.length;
		// Something overflows: keep the longest prefix that still leaves room for "More".
		let count = 0;
		let used = moreWidth;
		while (count < widths.length && used + LINK_GAP + widths[count] <= available) {
			used += LINK_GAP + widths[count];
			count++;
		}
		return count;
	});
	const visibleLinks = $derived(linkList.slice(0, visibleCount));
	const overflowLinks = $derived(linkList.slice(visibleCount));

	// The drawer only exists on mobile: widening the viewport must not leave it open.
	$effect(() => {
		if (!appStore.isMobile) sidebarOpen = false;
	});
	function closeSidebar() {
		sidebarOpen = false;
	}
</script>

<header class="flex h-12 items-center border-b border-line bg-base-300 px-4 select-none">
	<nav aria-label={m.top_nav_bar_nav_label()} class="flex w-full items-center justify-between">
		<!-- Leading: title -->
		<div class="flex shrink-0 items-center gap-4">
			<!--
				Deliberately relative: operators drop dist/ into an arbitrary subdirectory,
				which SvelteKit's `base` doesn't know about at build time. resolve('/') would
				link to the server root and break those deployments.
			-->
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a
				href="."
				class="-ml-2 flex items-center rounded-md px-2 py-1.5 text-base-content no-underline hover:bg-fill"
			>
				{#if titleType === 'HTML'}
					{@html trustedHtml(titleContent)}
				{:else if titleType === 'IMAGE'}
					{#if titleAlt}
						<!-- The link is named by its content: the site name, then where it goes. -->
						<img src={titleContent} alt={titleAlt} class="h-8" />
						<span class="sr-only">{` ${m.top_nav_bar_home()}`}</span>
					{:else}
						<img src={titleContent} alt={m.top_nav_bar_home()} class="h-8" />
					{/if}
				{:else}
					<span class="text-base font-semibold text-base-content">{titleContent}</span>
				{/if}
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{#if !appStore.isMobile}
				<SiteSelector />
			{/if}
		</div>

		<!-- Desktop: as many links as fit, the rest behind "More" -->
		{#if !appStore.isMobile && linkList.length > 0}
			<div
				class="ml-4 flex min-w-0 flex-1 items-center justify-end gap-1"
				bind:clientWidth={available}
			>
				{#each visibleLinks as link, i (i)}
					<a
						href={link.URL}
						target="_blank"
						rel="external noopener noreferrer"
						class="{linkClass} hover:bg-fill"
					>
						{link.TITLE}
					</a>
				{/each}
				{#if overflowLinks.length > 0}
					<PopoverPanel
						bind:open={moreOpen}
						align="end"
						label={m.top_nav_bar_more_links()}
						contentClass="flex flex-col gap-0.5"
					>
						{#snippet trigger({ props })}
							<Button
								{...props}
								label={m.top_nav_bar_more()}
								aria-label={m.top_nav_bar_more_links()}
								variant="ghost"
								size="sm"
								class={moreClass}
								activeOnOpen
							>
								{@render moreChevron()}
							</Button>
						{/snippet}
						{#each overflowLinks as link, i (i)}
							<a
								href={link.URL}
								target="_blank"
								rel="external noopener noreferrer"
								onclick={() => (moreOpen = false)}
								class="{linkClass} hover:bg-fill"
							>
								{link.TITLE}
							</a>
						{/each}
					</PopoverPanel>
				{/if}
			</div>

			<!-- Measuring copy of the full row: invisible, so neither focusable nor announced -->
			<div class="invisible absolute h-0 w-0 overflow-hidden" aria-hidden="true">
				<div class="flex w-max gap-1">
					{#each linkList as link, i (i)}
						<span class={linkClass} bind:offsetWidth={linkWidths[i]}>{link.TITLE}</span>
					{/each}
					<span class="inline-flex" bind:offsetWidth={moreWidth}>
						<Button label={m.top_nav_bar_more()} variant="ghost" size="sm" class={moreClass}>
							{@render moreChevron()}
						</Button>
					</span>
				</div>
			</div>
		{/if}

		<!-- Mobile: hamburger button and the link drawer it opens (a modal dialog) -->
		{#if appStore.isMobile && linkList.length > 0}
			<Dialog.Root bind:open={sidebarOpen}>
				<Dialog.Trigger>
					{#snippet child({ props })}
						<Button {...props} title={m.top_nav_bar_open_menu()} variant="ghost" size="icon">
							<Menu class="h-5 w-5" aria-hidden="true" />
						</Button>
					{/snippet}
				</Dialog.Trigger>
				<Dialog.Portal>
					<Dialog.Overlay forceMount>
						{#snippet child({ props, open })}
							{#if open}
								<div
									{...props}
									class={dialogOverlayClass}
									transition:fade={{ duration: MOTION_FAST }}
								></div>
							{/if}
						{/snippet}
					</Dialog.Overlay>
					<!--
						Initial focus goes to the drawer itself, not its close button. Focusing the
						button opens its tooltip while the drawer is still flying in from past the
						right edge, and a tooltip out there widens a phone's layout viewport, which
						then stays zoomed out.
					-->
					<Dialog.Content
						forceMount
						onOpenAutoFocus={(e: Event) => {
							e.preventDefault();
							drawerEl?.focus();
						}}
					>
						{#snippet child({ props, open })}
							{#if open}
								<div
									{...props}
									bind:this={drawerEl}
									class="fixed top-0 right-0 {layerClass.floating} flex h-full w-64 flex-col bg-base-200 shadow-xl outline-hidden"
									transition:flyOrFade={{ x: 256, duration: MOTION_SLOW, easing: cubicOut }}
								>
									<div
										class="flex h-12 items-center justify-between border-b border-line bg-base-300 px-4 py-3"
									>
										<Dialog.Title class="text-sm font-semibold">
											{m.top_nav_bar_sidebar_link_title()}
										</Dialog.Title>
										<Button
											title={m.top_nav_bar_close_menu()}
											onclick={closeSidebar}
											variant="ghost"
											size="icon"
										>
											<X class="h-5 w-5" aria-hidden="true" />
										</Button>
									</div>
									<nav
										aria-label={m.top_nav_bar_links_nav_label()}
										class="flex flex-col gap-0.5 p-2"
									>
										{#each linkList as link, i (i)}
											<a
												href={link.URL}
												target="_blank"
												rel="external noopener noreferrer"
												onclick={closeSidebar}
												class="rounded-md p-2 text-sm hover:bg-base-300"
											>
												{link.TITLE}
											</a>
										{/each}
									</nav>
									<div class="mt-auto border-t border-line p-4">
										<SiteSelector />
									</div>
								</div>
							{/if}
						{/snippet}
					</Dialog.Content>
				</Dialog.Portal>
			</Dialog.Root>
		{/if}
	</nav>
</header>

{#snippet moreChevron()}
	<ChevronDown class="h-4 w-4" aria-hidden="true" />
{/snippet}
