<script lang="ts">
	import { configEditor } from '../config-store.svelte';
	import AccordionSection from '../shared/AccordionSection.svelte';
	import FilterListEditor from '../shared/FilterListEditor.svelte';

	/** A site filter is a band: `TILT` is a slope across the whole curve, so the app skips it. */
	const SITE_FILTER_TYPES = ['LSQ', 'HSQ', 'PK'];

	/**
	 * `min` only constrains the spinner arrows — a cleared or pasted field still
	 * reaches the handler, and whatever lands in state is what gets written to
	 * `config.js`. Clamp here so the generated file can't carry a zero.
	 */
	const clampBandCount = (raw: number) => (Number.isFinite(raw) ? Math.max(1, Math.floor(raw)) : 8);

	let config = $derived(configEditor.config);
	const id = $props.id();
</script>

<AccordionSection
	id="section-equalizer"
	title="Equalizer"
	description="Defaults and site filters for the Equalizer panel."
	learnMoreHref="./guide-for-admins/customize-page#equalizer"
	optional
	bind:enabled={config.EQUALIZER_ENABLED}
>
	<div class="ceFieldGroup">
		<label class="ceLabel" for="{id}-band-count">
			AutoEQ Default Band Count
			<span class="ceLabelHint">when the filter list is empty</span>
		</label>
		<input
			id="{id}-band-count"
			type="number"
			class="ceNumberInline"
			value={config.EQUALIZER?.AUTOEQ_DEFAULT_BAND_COUNT ?? 8}
			oninput={(e) =>
				(config.EQUALIZER.AUTOEQ_DEFAULT_BAND_COUNT = clampBandCount(
					e.currentTarget.valueAsNumber
				))}
			min="1"
			step="1"
		/>
	</div>
	<div class="ceSectionDescription">
		How many filter bands <strong>Run AutoEQ</strong> generates when the user has not added any. A non-empty
		filter list always wins, so users can still pick a count by adding or removing bands before running.
		The active constraint's band cap still applies.
	</div>
	<div class="ceFieldGroup">
		<label class="ceLabel" for="{id}-eqcaps-url">
			EQ Database URL
			<span class="ceLabelHint">optional — leave empty for the official one</span>
		</label>
		<input
			id="{id}-eqcaps-url"
			type="url"
			class="ceInput"
			placeholder="https://potatosalad775.github.io/eqcaps/v1/"
			value={config.EQUALIZER?.EQCAPS_URL ?? ''}
			oninput={(e) => (config.EQUALIZER.EQCAPS_URL = e.currentTarget.value)}
		/>
	</div>
	<div class="ceSectionDescription">
		Where Hardware EQ and the constraint picker read device and app EQ limits from: a copy of the
		<a href="https://github.com/potatosalad775/eqcaps" target="_blank" rel="noopener">eqcaps</a>
		<code>/v1/</code> channel, for a mirror or a self-hosted copy.
	</div>

	<div class="ceSubSection">
		<div class="ceSubSectionTitle">Site Filters</div>
		<div class="ceSectionDescription">
			Named filters visitors add to their EQ from the <strong>Add</strong> menu. Only the gain
			moves, within <em>Min gain</em> and <em>Max gain</em>. Leave the list empty for none.
		</div>
		<FilterListEditor bind:filters={config.EQUALIZER.FILTERS} types={SITE_FILTER_TYPES} />
	</div>
</AccordionSection>
