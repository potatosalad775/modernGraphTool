<script lang="ts">
	import Icon from './Icon.svelte';

	let { label, onclick }: { label: string; onclick: () => void } = $props();
</script>

<button type="button" class="ceArrayAddBtn" {onclick}>
	<Icon name="plus" />
	{label}
</button>
