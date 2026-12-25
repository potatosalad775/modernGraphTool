<script lang="ts">
	import './layout.css';
	// Imported for its side effect on the build, not used here. A static import from the
	// layout makes the app chunk a dependency of a node `index.html` modulepreloads, so it
	// downloads in parallel with the router. Imported only from +page.svelte, it was fetched
	// after the router started — a second round trip on the critical path. Module evaluation
	// still waits for the router, so `hooks.client.ts` starts the initial data load first.
	import '#lib/components/layout/AppShell.svelte';

	let { children } = $props();
</script>

{@render children()}
