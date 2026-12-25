<script lang="ts">
	import { Switch } from 'bits-ui';

	interface Props {
		checked: boolean;
		/** Always required: the switch renders no visible text of its own. */
		ariaLabel: string;
	}

	let { checked = $bindable(), ariaLabel }: Props = $props();
</script>

<!-- A switch takes effect now, such as a whole section on or off; a checkbox includes a value. -->
<Switch.Root class="ceSwitch" bind:checked aria-label={ariaLabel}>
	<Switch.Thumb class="ceSwitchThumb" />
</Switch.Root>
