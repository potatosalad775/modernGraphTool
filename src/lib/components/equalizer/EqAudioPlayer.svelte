<script lang="ts">
	import NativeSelect from '#lib/components/atoms/NativeSelect.svelte';
	import NumberField from '#lib/components/atoms/NumberField.svelte';
	import Slider from '#lib/components/atoms/Slider.svelte';
	import Menu, { type MenuItem } from '#lib/components/atoms/Menu.svelte';
	import PopoverPanel from '#lib/components/atoms/PopoverPanel.svelte';
	import { audioSpectrumStore } from '#lib/stores/audio-spectrum-store.svelte.js';
	import { audioRangeStore } from '#lib/stores/audio-range-store.svelte.js';
	import { devicePeqStore } from '#lib/stores/device-peq-store.svelte.js';
	import { eqStore } from '#lib/stores/eq-store.svelte.js';
	import { settingsStore } from '#lib/stores/settings-store.svelte.js';
	import { LISTENING_HEADROOM_DB } from '#lib/utils/eq-preamp.js';
	import {
		audioPlayerService,
		SEEK_STEP_SEC,
		type AudioSource
	} from '#lib/services/audio-player-service.svelte.js';
	import { toast } from '#lib/services/toast.js';
	import * as m from '#lib/paraglide/messages.js';
	import { AUDIO_FILE_ACCEPT, isAudioFile } from '#lib/utils/audio-file.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import {
		FilePlus,
		FolderPlus,
		Plus,
		SlidersHorizontal,
		VolumeX,
		Volume2,
		Trash
	} from '@lucide/svelte';
	import Switch from '../atoms/Switch.svelte';
	import InfoPopover from '../atoms/InfoPopover.svelte';
	import EqTrackList from './EqTrackList.svelte';

	let fileInputEl = $state<HTMLInputElement | undefined>(undefined);
	let folderInputEl = $state<HTMLInputElement | undefined>(undefined);
	let addEl = $state<HTMLElement | undefined>(undefined);
	const canPickFolder = 'webkitdirectory' in HTMLInputElement.prototype;
	const addItems: MenuItem[] = [
		{
			label: m.equalizer_player_add_files(),
			icon: FilePlus,
			onSelect: () => fileInputEl?.click()
		},
		{
			label: m.equalizer_player_add_folder(),
			icon: FolderPlus,
			onSelect: () => folderInputEl?.click()
		}
	];

	// A device this sound plays through applies the EQ itself, so the player doesn't.
	const onDevice = $derived(devicePeqStore.playsEq);
	const deviceName = $derived(devicePeqStore.deviceName ?? '');

	// In frequency-selection mode the single-frequency sources are constrained to the
	// selected band — the range gates them by moving them, not by filtering them. The
	// tone slider maps across the band, otherwise most of its travel would clamp to the
	// endpoints. The sweep spans the band outright, so it hides its own From/To inputs
	// rather than showing a second, identically labelled pair of the same numbers that
	// the next graph drag would overwrite.
	const bandMinHz = $derived(
		audioRangeStore.isFrequencySelectionMode ? audioRangeStore.fromHz : 20
	);
	const bandMaxHz = $derived(
		audioRangeStore.isFrequencySelectionMode ? audioRangeStore.toHz : 20000
	);

	function toneSliderPos(hz: number, min: number, max: number): number {
		const lo = Math.log10(min);
		const span = Math.log10(max) - lo;
		if (span <= 0) return 0;
		return Math.min(1000, Math.max(0, Math.round(((Math.log10(hz) - lo) / span) * 1000)));
	}

	// A whole Hz is wider than one slider step (0.69%) below about 145 Hz, so the low end keeps
	// one decimal, shown even when it is .0 so the readout doesn't change width mid-drag.
	const DECIMAL_BELOW_HZ = 150;

	function toneSliderHz(pos: number, min: number, max: number): number {
		const lo = Math.log10(min);
		const hz = Math.pow(10, lo + (pos / 1000) * (Math.log10(max) - lo));
		return hz < DECIMAL_BELOW_HZ ? Math.round(hz * 10) / 10 : Math.round(hz);
	}

	const toneHzText = $derived.by(() => {
		const hz = audioPlayerService.toneFreq;
		return `${hz < DECIMAL_BELOW_HZ ? hz.toFixed(1) : hz} Hz`;
	});

	function formatTime(seconds: number): string {
		const min = Math.floor(seconds / 60);
		const s = Math.floor(seconds % 60);
		return `${min}:${String(s).padStart(2, '0')}`;
	}

	function onFilesPicked(e: Event, fromFolder: boolean) {
		const input = e.currentTarget as HTMLInputElement;
		const files = [...(input.files ?? [])];
		// Cleared so picking the same files again still fires change.
		input.value = '';
		if (!fromFolder) {
			audioPlayerService.addFiles(files);
			return;
		}
		const tracks = files.filter(isAudioFile);
		if (tracks.length === 0) toast.warning(m.equalizer_player_folder_no_tracks());
		else audioPlayerService.addFiles(tracks);
	}
</script>

<!--
	Two blocks, stacked: the track list, then every control, down to the source select. The select
	is last so it stays put just above the dock's bar while the sheet grows and shrinks over it.
	In a sheet wide enough they sit side by side, as the panel's own columns do: the list is the
	one part that is tall, and beside it the controls have the width a slider wants.
	Every level can shrink, so in a sheet held to a height the track list is what scrolls.
-->
<div class="@container flex min-h-0 flex-col">
	<div class="flex min-h-0 flex-col gap-3 @2xl:flex-row @2xl:gap-6">
		<!-- Hidden, not unmounted, while empty: the track list hands focus on after its last track goes. -->
		<div
			class={audioPlayerService.tracks.length > 0 ? 'flex min-h-0 flex-col @2xl:flex-1' : 'hidden'}
		>
			{#if audioPlayerService.audioSource === 'file'}
				<EqTrackList onemptied={() => addEl?.querySelector('button')?.focus()} />
			{/if}
		</div>

		<div class="flex shrink-0 flex-col gap-3 @2xl:flex-1 @2xl:self-end">
			<!-- Tone controls (only when tone selected) -->
			{#if audioPlayerService.audioSource === 'tone'}
				<div class="flex flex-col gap-1">
					<span class="text-xs text-muted">
						{m.equalizer_player_tone_freq_label()}<span class="font-medium">
							{toneHzText}
						</span>
					</span>
					<Slider
						min="0"
						max="1000"
						step="1"
						aria-label={m.equalizer_player_tone_slider_label()}
						aria-valuetext={toneHzText}
						value={toneSliderPos(audioPlayerService.toneFreq, bandMinHz, bandMaxHz)}
						oninput={(e) =>
							audioPlayerService.setToneFreq(
								toneSliderHz(parseFloat((e.target as HTMLInputElement).value), bandMinHz, bandMaxHz)
							)}
						roomy
						class="w-full"
					/>
				</div>
			{/if}

			<!-- Sweep controls (only when sweep selected) -->
			{#if audioPlayerService.audioSource === 'sweep'}
				<div class="flex flex-col gap-2">
					<div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
						<!-- In range mode the band *is* the sweep span, and the Range From/To pair
				     above the volume already edits it — a second pair here would
				     carry the same labels and the same numbers. -->
						{#if !audioRangeStore.isFrequencySelectionMode}
							<label class="flex items-baseline gap-1">
								{m.equalizer_player_sweep_from_label()}
								<NumberField
									size="xs"
									min="20"
									max="20000"
									step="1"
									value={audioPlayerService.sweepFromHz}
									onchange={(e) => {
										const v = parseInt((e.target as HTMLInputElement).value);
										if (!isNaN(v)) audioPlayerService.setSweepFromHz(v);
									}}
									class="w-16 text-right"
								/>
								<span class="text-2xs">Hz</span>
							</label>
							<label class="flex items-baseline gap-1">
								{m.equalizer_player_sweep_to_label()}
								<NumberField
									size="xs"
									min="20"
									max="20000"
									step="1"
									value={audioPlayerService.sweepToHz}
									onchange={(e) => {
										const v = parseInt((e.target as HTMLInputElement).value);
										if (!isNaN(v)) audioPlayerService.setSweepToHz(v);
									}}
									class="w-16 text-right"
								/>
								<span class="text-2xs">Hz</span>
							</label>
						{/if}
						<label class="flex items-baseline gap-1">
							{m.equalizer_player_sweep_duration_label()}
							<NumberField
								size="xs"
								min="0.5"
								max="60"
								step="0.5"
								value={audioPlayerService.sweepDurationSec}
								onchange={(e) => {
									const v = parseFloat((e.target as HTMLInputElement).value);
									if (!isNaN(v)) audioPlayerService.setSweepDurationSec(v);
								}}
								class="w-12 text-right"
							/>
							<span class="text-2xs">s</span>
						</label>
						<Switch
							labelText={m.equalizer_player_sweep_loop_label()}
							labelClass="text-xs"
							size="sm"
							checked={audioPlayerService.sweepLoop}
							onCheckedChange={(checked) => audioPlayerService.setSweepLoop(checked)}
						/>
					</div>
					{#if audioPlayerService.isPlaying}
						<span class="text-xs text-muted tabular-nums">
							{audioPlayerService.sweepCurrentHz} Hz
						</span>
					{/if}
				</div>
			{/if}

			<!-- Seek, held in place while the next track decodes so the rows below don't jump -->
			{#if audioPlayerService.currentTrack}
				<div class="flex items-center gap-2 text-xs text-muted">
					<span class="tabular-nums">{formatTime(audioPlayerService.currentTime)}</span>
					<Slider
						min="0"
						max={audioPlayerService.duration}
						step={SEEK_STEP_SEC}
						disabled={!audioPlayerService.fileLoaded}
						aria-label={m.equalizer_player_seek_label()}
						aria-valuetext={m.equalizer_player_seek_valuetext({
							current: formatTime(audioPlayerService.currentTime),
							total: formatTime(audioPlayerService.duration)
						})}
						value={audioPlayerService.currentTime}
						oninput={(e) =>
							audioPlayerService.seekTo(parseFloat((e.target as HTMLInputElement).value))}
						roomy
						class="flex-1"
					/>
					<span class="tabular-nums">{formatTime(audioPlayerService.duration)}</span>
				</div>
			{/if}

			<!--
		The band's bounds stay in the sheet while the mode is on: they are what the tone and the
		sweep are held to, and the sweep has no endpoint inputs of its own meanwhile.
	-->
			{#if audioRangeStore.isFrequencySelectionMode}
				<div class="flex items-center gap-2 text-xs text-muted">
					<label class="flex items-baseline gap-1">
						{m.equalizer_player_sweep_from_label()}
						<NumberField
							size="xs"
							min="20"
							max="20000"
							step="1"
							value={audioRangeStore.fromHz}
							onchange={(e) => {
								const v = parseInt((e.target as HTMLInputElement).value);
								if (!isNaN(v)) audioRangeStore.setRange(v, audioRangeStore.toHz);
							}}
							class="w-16 text-right"
						/>
						<span class="text-2xs">Hz</span>
					</label>
					<label class="flex items-baseline gap-1">
						{m.equalizer_player_sweep_to_label()}
						<NumberField
							size="xs"
							min="20"
							max="20000"
							step="1"
							value={audioRangeStore.toHz}
							onchange={(e) => {
								const v = parseInt((e.target as HTMLInputElement).value);
								if (!isNaN(v)) audioRangeStore.setRange(audioRangeStore.fromHz, v);
							}}
							class="w-16 text-right"
						/>
						<span class="text-2xs">Hz</span>
					</label>
					<div class="h-px flex-1 bg-line-strong"></div>
					<Button
						title={m.equalizer_player_freq_select_reset()}
						onclick={() => audioRangeStore.reset()}
						variant="destructive"
						size="icon-xs"
						class="ml-0.5"
					>
						<Trash class="size-3.5" />
					</Button>
				</div>
			{/if}

			<!-- Who applies the EQ while a hardware device is connected: it, or this player. Never both. -->
			{#if devicePeqStore.isConnected}
				{#if onDevice}
					<p class="text-xs text-muted">
						{m.equalizer_player_device_eq({ device: deviceName })}
						{#if devicePeqStore.inSync === false}
							{m.equalizer_player_device_eq_unwritten()}
						{/if}
						<Button
							variant="link"
							size="xs"
							class="h-auto"
							label={m.equalizer_player_device_eq_here()}
							onclick={() => devicePeqStore.setAudioThroughDevice(false)}
						/>
					</p>
				{:else if !devicePeqStore.audioThroughDevice}
					<p class="text-xs text-muted">
						{m.equalizer_player_device_ask({ device: deviceName })}
						<Button
							variant="link"
							size="xs"
							class="h-auto"
							label={m.equalizer_player_device_eq_there()}
							onclick={() => devicePeqStore.setAudioThroughDevice(true)}
						/>
					</p>
				{/if}
			{/if}

			<!-- The transport lives on the dock's bar, which stays in view below this sheet. -->
			<div class="flex items-center gap-1">
				{#if audioPlayerService.volume === 0}
					<VolumeX class="size-3.5 text-subtle" />
				{:else}
					<Volume2 class="size-3.5" />
				{/if}
				<Slider
					min="0"
					max="1"
					step="0.01"
					aria-label={m.equalizer_player_volume_label()}
					aria-valuetext="{Math.round(audioPlayerService.volume * 100)}%"
					value={audioPlayerService.volume}
					oninput={(e) =>
						audioPlayerService.setVolume(parseFloat((e.target as HTMLInputElement).value))}
					roomy
					class="w-full"
				/>
				<!-- Behind a button: as rows of the sheet the four switches cost a phone most of its track list. -->
				<PopoverPanel
					side="top"
					align="end"
					label={m.equalizer_player_options_label()}
					contentClass="flex w-max max-w-[calc(100vw-1rem)] flex-col gap-2 p-3"
				>
					{#snippet trigger({ props })}
						<Button
							{...props}
							title={m.equalizer_player_options_label()}
							variant="ghost"
							size="icon-sm"
							class="ml-1 shrink-0 text-muted"
							activeOnOpen
						>
							<SlidersHorizontal class="size-4" aria-hidden="true" />
						</Button>
					{/snippet}
					<Switch
						title={onDevice
							? m.equalizer_player_filter_toggle_on_device({ device: deviceName })
							: eqStore.isEnabled
								? undefined
								: m.equalizer_player_filter_toggle_needs_eq()}
						labelText={m.equalizer_player_filter_toggle()}
						labelClass="text-xs"
						size="sm"
						disabled={onDevice || !eqStore.isEnabled}
						checked={audioPlayerService.filtersEnabled && !onDevice}
						onCheckedChange={(checked) => audioPlayerService.setFiltersEnabled(checked)}
					/>
					<!-- A device applying the EQ applies its own preamp too, so there is none here to fix. -->
					<Switch
						title={onDevice
							? m.equalizer_player_filter_toggle_on_device({ device: deviceName })
							: m.equalizer_player_headroom_title()}
						labelText={m.equalizer_player_headroom_toggle()}
						labelClass="text-xs"
						size="sm"
						disabled={onDevice}
						checked={settingsStore.listeningHeadroom && !onDevice}
						onCheckedChange={(checked) => settingsStore.setListeningHeadroom(checked)}
					>
						<InfoPopover
							label={m.info_popover_about({ topic: m.equalizer_player_headroom_toggle() })}
							class="-mr-1 ml-0.5"
						>
							<p>{m.equalizer_player_headroom_hint({ db: LISTENING_HEADROOM_DB })}</p>
							<p>{m.equalizer_player_headroom_hint_limit({ db: LISTENING_HEADROOM_DB })}</p>
							<p>{m.equalizer_player_headroom_hint_scope()}</p>
						</InfoPopover>
					</Switch>
					<Switch
						title={m.equalizer_player_spectrum_toggle_title()}
						labelText={m.equalizer_player_spectrum_toggle()}
						labelClass="text-xs"
						size="sm"
						bind:checked={audioSpectrumStore.isEnabled}
					/>
					<Switch
						title={m.equalizer_player_freq_select_title()}
						labelText={m.equalizer_player_freq_select_toggle()}
						labelClass="text-xs"
						size="sm"
						bind:checked={audioRangeStore.isFrequencySelectionMode}
					>
						<InfoPopover
							label={m.info_popover_about({ topic: m.equalizer_player_freq_select_toggle() })}
							class="-mr-1 ml-0.5"
						>
							<p>{m.equalizer_player_freq_select_hint()}</p>
						</InfoPopover>
					</Switch>
				</PopoverPanel>
			</div>

			<!-- Source select, and beside it the picker for the file source -->
			<div class="flex flex-wrap items-center gap-2">
				<NativeSelect
					size="md"
					aria-label={m.equalizer_player_source_label()}
					value={audioPlayerService.audioSource}
					onchange={(e) =>
						audioPlayerService.setAudioSource((e.target as HTMLSelectElement).value as AudioSource)}
					class="min-w-40 flex-1"
				>
					<option value="">{m.equalizer_player_option_init()}</option>
					<option value="white">{m.equalizer_player_option_white()}</option>
					<option value="pink">{m.equalizer_player_option_pink()}</option>
					<option value="tone">{m.equalizer_player_option_tone()}</option>
					<option value="sweep">{m.equalizer_player_option_sweep()}</option>
					<option value="file">{m.equalizer_player_option_file()}</option>
				</NativeSelect>
				{#if audioPlayerService.audioSource === 'file'}
					<!-- One button for both pickers, so the row stays one line on a phone. -->
					<div bind:this={addEl} class="shrink-0">
						{#if canPickFolder}
							<Menu items={addItems}>
								{#snippet trigger({ props })}
									<Button
										{...props}
										label={m.equalizer_filter_list_add()}
										variant="outline"
										size="md"
										class="px-3"
										activeOnOpen
									>
										{#snippet icon()}<Plus class="mr-1.5 size-3.5" aria-hidden="true" />{/snippet}
									</Button>
								{/snippet}
							</Menu>
						{:else}
							<Button
								label={m.equalizer_player_add_files()}
								onclick={() => fileInputEl?.click()}
								variant="outline"
								size="md"
								class="px-3"
							>
								{#snippet icon()}<FilePlus class="mr-1.5 size-3.5" aria-hidden="true" />{/snippet}
							</Button>
						{/if}
					</div>
					<input
						bind:this={fileInputEl}
						type="file"
						multiple
						accept={AUDIO_FILE_ACCEPT}
						class="hidden"
						onchange={(e) => onFilesPicked(e, false)}
					/>
					{#if canPickFolder}
						<input
							bind:this={folderInputEl}
							type="file"
							webkitdirectory
							class="hidden"
							onchange={(e) => onFilesPicked(e, true)}
						/>
					{/if}
				{/if}
			</div>
		</div>
	</div>
</div>
