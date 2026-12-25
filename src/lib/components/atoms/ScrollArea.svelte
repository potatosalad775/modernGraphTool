<script lang="ts">
	import { ScrollArea, type WithoutChild } from 'bits-ui';

	type Props = WithoutChild<ScrollArea.RootProps> & {
		viewportClasses?: string;
	};

	let { ref = $bindable(null), viewportClasses, children, ...restProps }: Props = $props();
</script>

<ScrollArea.Root bind:ref {...restProps}>
	<ScrollArea.Viewport class={viewportClasses}>
		{@render children?.()}
	</ScrollArea.Viewport>
	<ScrollArea.Scrollbar
		orientation="horizontal"
		class="group data-[state=visible]:animate-in data-[state=hidden]:animate-out data-[state=hidden]:fade-out-0 data-[state=visible]:fade-in-0 flex h-2 touch-none p-0.5 transition-all duration-(--motion-slow) ease-out select-none hover:h-2.5"
	>
		<ScrollArea.Thumb
			class="relative flex-1 rounded-full bg-line-strong transition-colors duration-(--motion-fast) group-hover:bg-line-control"
		/>
	</ScrollArea.Scrollbar>
	<ScrollArea.Corner />
</ScrollArea.Root>
