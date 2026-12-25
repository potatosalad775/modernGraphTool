<script lang="ts">
	import Icon from '../../shared/Icon.svelte';

	interface Props {
		/** Bound and mutated in place. */
		items: string[];
		placeholder: string;
		addLabel: string;
	}

	let { items = $bindable(), placeholder, addLabel }: Props = $props();
</script>

<div class="ceArrayEditor">
	<div class="ceArrayList">
		<!-- Keyed by index: the values are free text, and duplicates are legal. -->
		{#each items as _, i (i)}
			<div class="ceArrayItem">
				<input
					type="text"
					class="ceInput ceArrayInput"
					bind:value={items[i]}
					{placeholder}
					aria-label="{placeholder} {i + 1}"
				/>
				<button
					type="button"
					class="ceArrayRemoveBtn"
					onclick={() => items.splice(i, 1)}
					aria-label="Remove item {i + 1}"
				>
					<Icon name="close" />
				</button>
			</div>
		{/each}
	</div>
	<button type="button" class="ceArrayAddBtn" onclick={() => items.push('')}>
		<Icon name="plus" />
		{addLabel}
	</button>
</div>
