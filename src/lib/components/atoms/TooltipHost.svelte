<script lang="ts">
	import { layerClass } from './surface.js';
	import { Tooltip } from 'bits-ui';
	import { tooltipTether, type TooltipPayload } from './tooltip-tether.js';
</script>

<!--
	The one tooltip root; every `Tooltip` trigger reaches it through `tooltipTether`.
	300 ms is short enough to read as immediate without a toolbar row flashing tooltips as
	the pointer crosses it, and the skip window makes the next button open with no delay.
	Touch never opens a tooltip (bits-ui ignores touch pointers), so nothing may live only here.
	Focus opens one only when it is `:focus-visible`: focus a script moves after a tap or a click
	would otherwise open a tooltip nobody asked for, and one placed off-screen (on a drawer still
	flying in) widens a phone's layout viewport.
-->
<Tooltip.Provider delayDuration={300} skipDelayDuration={400} ignoreNonKeyboardFocus>
	<Tooltip.Root tether={tooltipTether}>
		{#snippet children({ payload }: Tooltip.RootSnippetProps<TooltipPayload>)}
			<Tooltip.Portal>
				<Tooltip.Content
					role="tooltip"
					side="bottom"
					align="center"
					sideOffset={6}
					collisionPadding={8}
					class="{layerClass.tooltip} max-w-64 rounded-md bg-neutral px-2 py-1 text-xs text-pretty text-neutral-content shadow-md ring-1 ring-line-subtle transition-opacity duration-(--motion-fast) data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none"
				>
					<p class="font-medium">{payload?.text}</p>
					{#if payload?.hint}
						<p class="mt-0.5 text-neutral-content/80">{payload.hint}</p>
					{/if}
				</Tooltip.Content>
			</Tooltip.Portal>
		{/snippet}
	</Tooltip.Root>
</Tooltip.Provider>
