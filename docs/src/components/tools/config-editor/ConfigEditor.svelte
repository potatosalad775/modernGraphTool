<script lang="ts">
	// Styles come from `src/styles/tools.css`, imported by the .astro page rather
	// than here: all three tools share one sheet, and the page also needs it for
	// the `.tool-root` wrapper that sits outside this island.
	import ImportPanel from './ImportPanel.svelte';
	import ExportBar from '../shared/ExportBar.svelte';
	import { configEditor } from './config-store.svelte';
	import { formStateToConfigString } from '../../../utils/configConverter';

	import InitialSection from './sections/InitialSection.svelte';
	import NormalizationSection from './sections/NormalizationSection.svelte';
	import VisualizationSection from './sections/VisualizationSection.svelte';
	import InterfaceSection from './sections/InterfaceSection.svelte';
	import UrlSection from './sections/UrlSection.svelte';
	import CdnModeSection from './sections/CdnModeSection.svelte';
	import LanguageSection from './sections/LanguageSection.svelte';
	import PathSection from './sections/PathSection.svelte';
	import WatermarkSection from './sections/WatermarkSection.svelte';
	import TargetManifestSection from './sections/TargetManifestSection.svelte';
	import SamplesSection from './sections/SamplesSection.svelte';
	import TraceStylingSection from './sections/TraceStylingSection.svelte';
	import TopbarSection from './sections/TopbarSection.svelte';
	import PreferenceBoundSection from './sections/PreferenceBoundSection.svelte';
	import TargetCustomizerSection from './sections/TargetCustomizerSection.svelte';
	import CrossSiteSearchSection from './sections/CrossSiteSearchSection.svelte';
	import SiteSelectorSection from './sections/SiteSelectorSection.svelte';
	import RankingSection from './sections/RankingSection.svelte';
	import DownloadSection from './sections/DownloadSection.svelte';
	import EqualizerSection from './sections/EqualizerSection.svelte';
	import UnipeqLinkSection from './sections/UnipeqLinkSection.svelte';
	import SquiglinkSection from './sections/SquiglinkSection.svelte';
	import DescriptionSection from './sections/DescriptionSection.svelte';

	const SECTIONS = [
		{ id: 'section-initial', label: 'Initial Settings', Section: InitialSection },
		{ id: 'section-normalization', label: 'Normalization', Section: NormalizationSection },
		{ id: 'section-visualization', label: 'Visualization', Section: VisualizationSection },
		{ id: 'section-interface', label: 'Interface', Section: InterfaceSection },
		{ id: 'section-url', label: 'URL', Section: UrlSection },
		{ id: 'section-cdn-mode', label: 'CDN Mode', Section: CdnModeSection },
		{ id: 'section-language', label: 'Language', Section: LanguageSection },
		{ id: 'section-path', label: 'Path', Section: PathSection },
		{ id: 'section-watermark', label: 'Watermark', Section: WatermarkSection },
		{ id: 'section-target-manifest', label: 'Target Manifest', Section: TargetManifestSection },
		{ id: 'section-samples', label: 'Samples', Section: SamplesSection },
		{ id: 'section-trace-styling', label: 'Trace Styling', Section: TraceStylingSection },
		{ id: 'section-topbar', label: 'Topbar', Section: TopbarSection },
		{ id: 'section-preference-bound', label: 'Preference Bound', Section: PreferenceBoundSection },
		{
			id: 'section-target-customizer',
			label: 'Target Customizer',
			Section: TargetCustomizerSection
		},
		{
			id: 'section-cross-site-search',
			label: 'Cross-Site Search',
			Section: CrossSiteSearchSection
		},
		{ id: 'section-site-selector', label: 'Site Selector', Section: SiteSelectorSection },
		{ id: 'section-ranking', label: 'Ranking', Section: RankingSection },
		{ id: 'section-download', label: 'Download', Section: DownloadSection },
		{ id: 'section-equalizer', label: 'Equalizer', Section: EqualizerSection },
		{ id: 'section-unipeq-link', label: 'uniPEQ Link', Section: UnipeqLinkSection },
		{ id: 'section-squiglink', label: 'squig.link', Section: SquiglinkSection },
		{ id: 'section-description', label: 'Description', Section: DescriptionSection }
	];

	function scrollTo(id: string) {
		document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
</script>

<div class="toolContainer">
	<ImportPanel />

	<div class="ceLayout">
		<nav class="ceNav">
			<ul class="ceNavList">
				{#each SECTIONS as { id, label } (id)}
					<li class="ceNavItem">
						<button type="button" onclick={() => scrollTo(id)}>{label}</button>
					</li>
				{/each}
			</ul>
		</nav>

		<div class="ceMain">
			{#each SECTIONS as { id, Section } (id)}
				<Section />
			{/each}
		</div>
	</div>

	<ExportBar
		output={formStateToConfigString(configEditor.config)}
		filename="config.js"
		type="application/javascript"
	/>
</div>
