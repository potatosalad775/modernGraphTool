<script lang="ts">
	import Input from '#lib/components/atoms/Input.svelte';
	import { eqConstraintsStore } from '#lib/stores/eq-constraints-store.svelte.js';
	import { eqChannelConflict } from '#lib/services/eq-channel-conflict.svelte.js';
	import * as m from '#lib/paraglide/messages.js';
	import type { IndexEntry } from '@potatosalad775/eqcaps-core';
	import type { EqConstraintPreset } from '#lib/types/eq-constraint.js';
	import { Check } from '@lucide/svelte';
	import { toast } from '#lib/services/toast.js';
	import Button from '../atoms/Button.svelte';
	import Dialog from '../atoms/Dialog.svelte';

	// Unique per component instance so the group headings can label their groups.
	const uid = $props.id();

	/**
	 * The constraint picker: a search box over the built-ins, the connected device's profile,
	 * recent picks, and the eqcaps database. Opened from the band list's More menu.
	 */
	let { open = $bindable(false) }: { open?: boolean } = $props();

	let query = $state('');
	/** The eqcaps index, once loaded; null until then or when it can't be reached. */
	let catalog = $state.raw<IndexEntry[] | null>(null);
	let catalogState = $state<'idle' | 'loading' | 'ready' | 'failed'>('idle');
	/** Catalog entry being fetched — its row shows a spinner-free "Loading…" label. */
	let pendingId = $state<string | null>(null);
	/** Counts the dialog's closings, so a pick can tell it was made in an earlier opening. */
	let session = 0;

	// The search box only makes sense while the panel is open; reset it on close
	// so the next open starts from the full list.
	$effect(() => {
		if (!open) {
			query = '';
			session++;
		}
	});

	// The database is only fetched once someone opens the picker. The client
	// caches the index for a day, so reopening is free.
	$effect(() => {
		if (open && catalogState === 'idle') void loadCatalog();
	});

	async function loadCatalog() {
		catalogState = 'loading';
		const { eqcapsClient } = await import('#lib/services/eqcaps-client.js');
		const index = await eqcapsClient().loadIndex();
		catalog = index
			? index.profiles
					.filter((e) => e.status !== 'deprecated')
					.sort((a, b) => `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`))
			: null;
		catalogState = index ? 'ready' : 'failed';
	}

	type Row =
		{ kind: 'preset'; preset: EqConstraintPreset } | { kind: 'catalog'; entry: IndexEntry };

	function entryLabel(e: IndexEntry): string {
		const name = `${e.brand} ${e.model}`;
		return e.engine ? `${name} · ${e.engine}` : name;
	}

	function matchesQuery(text: string[], q: string): boolean {
		return !q || text.some((t) => t.toLowerCase().includes(q));
	}

	const groups = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const presets = eqConstraintsStore.presets.filter((p) => matchesQuery([p.label, p.id], q));
		const presetIds = new Set(eqConstraintsStore.presets.map((p) => p.id));
		const fromCatalog = (catalog ?? []).filter(
			(e) =>
				!presetIds.has(`eqcaps:${e.id}`) &&
				matchesQuery([entryLabel(e), e.id, ...(e.aliases ?? [])], q)
		);
		const rows = (items: EqConstraintPreset[]): Row[] =>
			items.map((preset) => ({ kind: 'preset', preset }));
		const entries = (items: IndexEntry[]): Row[] =>
			items.map((entry) => ({ kind: 'catalog', entry }));
		return [
			{
				id: `${uid}-builtin`,
				heading: m.eq_constraint_group_builtin(),
				rows: rows(presets.filter((p) => p.source === 'builtin'))
			},
			{
				id: `${uid}-device`,
				heading: m.eq_constraint_group_device(),
				rows: rows(presets.filter((p) => p.source === 'device'))
			},
			{
				id: `${uid}-recent`,
				heading: m.eq_constraint_group_recent(),
				rows: rows(presets.filter((p) => p.source === 'catalog'))
			},
			{
				id: `${uid}-software`,
				heading: m.eq_constraint_group_software(),
				rows: entries(fromCatalog.filter((e) => e.kind === 'software'))
			},
			{
				id: `${uid}-hardware`,
				heading: m.eq_constraint_group_hardware(),
				rows: entries(fromCatalog.filter((e) => e.kind === 'hardware'))
			}
		];
	});

	const isEmpty = $derived(groups.every((g) => g.rows.length === 0));

	function selectPreset(id: string) {
		open = false;
		if (!id || id === eqConstraintsStore.activeId) return;
		eqChannelConflict.applyPreset(id);
	}

	async function selectEntry(entry: IndexEntry) {
		if (pendingId) return;
		pendingId = entry.id;
		const picked = session;
		const { eqcapsClient } = await import('#lib/services/eqcaps-client.js');
		const profile = await eqcapsClient().loadProfile(entry.id);
		pendingId = null;
		// Dismissed while it loaded: the pick was withdrawn, and reopening does not bring it back.
		if (picked !== session) return;
		if (!profile) {
			toast.error(m.eq_constraint_load_failed({ label: entryLabel(entry) }));
			return;
		}
		open = false;
		eqChannelConflict.applyPreset(eqConstraintsStore.addCatalogProfile(profile, { select: false }));
	}

	const rowClass =
		'flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-xs text-base-content hover:bg-base-300 focus-visible:ring-1 focus-visible:ring-accent focus-visible:outline-hidden';
</script>

<Dialog
	bind:open
	title={m.eq_constraint_button()}
	description={m.eq_constraint_button_hint()}
	class="max-w-sm"
>
	<div class="flex min-h-0 flex-col">
		<div class="flex shrink-0 flex-col gap-2 pb-2">
			<p class="truncate text-xs text-muted">
				{m.eq_constraint_select_label()}:
				<span class="font-medium text-base-content">{eqConstraintsStore.active.label}</span>
			</p>

			<Input
				type="search"
				size="sm"
				bind:value={query}
				placeholder={m.eq_constraint_search_placeholder()}
				aria-label={m.eq_constraint_search_placeholder()}
				autocomplete="off"
				autocorrect="off"
				autocapitalize="none"
				spellcheck={false}
				enterkeyhint="search"
			/>
		</div>

		<!-- Clipped from outside: Chrome draws a scroller's scrollbar over its own corners. -->
		<div class="flex max-h-72 min-h-0 flex-col overflow-hidden rounded-md border border-line">
			<div class="overflow-y-auto p-1">
				{#each groups as group (group.id)}
					{#if group.rows.length > 0}
						<div role="group" aria-labelledby="{group.id}-heading">
							<div
								id="{group.id}-heading"
								class="px-2 py-1 text-2xs font-semibold tracking-wider text-muted uppercase"
							>
								{group.heading}
							</div>
							{#each group.rows as row (row.kind === 'preset' ? row.preset.id : row.entry.id)}
								{#if row.kind === 'preset'}
									{const selected = $derived(row.preset.id === eqConstraintsStore.activeId)}
									<button
										type="button"
										aria-pressed={selected}
										onclick={() => selectPreset(row.preset.id)}
										class="{rowClass} {selected ? 'font-medium text-accent' : ''}"
									>
										<span class="truncate">{row.preset.label}</span>
										{#if selected}
											<Check class="size-3 shrink-0" />
										{/if}
									</button>
								{:else}
									<button
										type="button"
										aria-pressed={false}
										aria-busy={pendingId === row.entry.id}
										disabled={pendingId !== null}
										onclick={() => selectEntry(row.entry)}
										class={rowClass}
									>
										<span class="truncate">{entryLabel(row.entry)}</span>
										{#if pendingId === row.entry.id}
											<span class="shrink-0 text-2xs text-muted">
												{m.eq_constraint_loading()}
											</span>
										{:else if row.entry.status === 'draft'}
											<span
												class="shrink-0 rounded-md border border-line-strong px-1 text-2xs text-muted"
												title={m.eq_constraint_draft_title()}
											>
												{m.eq_constraint_draft()}
											</span>
										{/if}
									</button>
								{/if}
							{/each}
						</div>
					{/if}
				{/each}
				{#if catalogState === 'loading'}
					<div class="px-2 py-2 text-center text-xs text-muted">
						{m.eq_constraint_catalog_loading()}
					</div>
				{:else if catalogState === 'failed'}
					<div class="px-2 py-2 text-center text-xs text-muted">
						{m.eq_constraint_catalog_failed()}
					</div>
				{:else if isEmpty}
					<div class="px-2 py-2 text-center text-xs text-muted">
						{m.eq_constraint_no_results()}
					</div>
				{/if}
			</div>
		</div>
	</div>
	{#snippet actions()}
		<Button
			label={m.eq_constraint_close()}
			variant="ghost"
			size="sm"
			onclick={() => (open = false)}
		/>
	{/snippet}
</Dialog>
