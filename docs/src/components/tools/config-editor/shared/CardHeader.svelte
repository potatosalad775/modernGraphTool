<script lang="ts">
	let { title, onRemove }: { title: string; onRemove: () => void } = $props();
</script>

<div class="ceCardHeader">
	<span class="ceCardTitle">{title}</span>
	<button type="button" class="ceBtn ceBtnSmall ceBtnDanger" onclick={onRemove}>Remove</button>
</div>
