/**
 * `EqPlayerDock` is the bar at the foot of the Equalizer panel and the sheet it opens upward.
 * The bar names the source, says whether the EQ is heard, and plays; the sheet holds the whole
 * player. Whether the sheet is open outlives the panel, which unmounts on every panel switch.
 *
 * Playback itself is spied on: `togglePlay` would open an `AudioContext` and the volume warning.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import EqPlayerDock from './EqPlayerDock.svelte';
import { audioPlayerService } from '#lib/services/audio-player-service.svelte.js';
import { clearTracks } from '#lib/services/audio-player-service.fixtures.js';
import { eqPanelStore } from '#lib/stores/eq-panel-store.svelte.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { audioRangeStore } from '#lib/stores/audio-range-store.svelte.js';
import { devicePeqStore } from '#lib/stores/device-peq-store.svelte.js';
import type { PeqCapabilities } from '#lib/device-peq/types.js';
import { hardwareProfile } from '#lib/utils/__fixtures__/eq-profiles.js';
import { silentWav, TINY_PNG } from '#lib/utils/__fixtures__/audio-files.js';

const dock = () => page.getByRole('region', { name: 'Audio Player' });
const play = () => dock().getByRole('button', { name: 'Play', exact: true });
const previous = () => dock().getByRole('button', { name: 'Previous track' });
const next = () => dock().getByRole('button', { name: 'Next track' });
const openButton = () => dock().getByRole('button', { name: 'Open the audio player' });
const closeButton = () => dock().getByRole('button', { name: 'Close the audio player' });
const sourceSelect = () => dock().getByRole('combobox', { name: 'Audio source' });

/** A hardware device the audio plays through, with its EQ on: it applies the EQ, not the player. */
function connectDevice() {
	const caps: PeqCapabilities = {
		canRead: true,
		canWrite: true,
		readsPreamp: false,
		readsSlot: false,
		writesPreamp: true,
		writesSlot: false,
		readsCurrentSlot: true,
		readsEnabled: false,
		canEnable: true,
		slots: [{ id: 160, name: 'USER1' }],
		disconnectOnSave: false,
		experimental: false
	};
	devicePeqStore.setConnected(
		{
			device: {
				capabilities: caps,
				pull: vi.fn(),
				push: vi.fn(),
				currentSlot: vi.fn(),
				eqEnabled: vi.fn(),
				setEnabled: vi.fn(),
				close: vi.fn()
			},
			connectionType: 'hid',
			name: 'FiiO KA17',
			profile: hardwareProfile('fiio-ka17', { bandCount: 10 }),
			profileSource: 'device',
			profileId: 'fiio-ka17',
			identity: {}
		},
		160
	);
}

function reset() {
	eqPanelStore.playerOpen = false;
	clearTracks();
	audioPlayerService.setAudioSource('');
	audioPlayerService.setFiltersEnabled(true);
	audioRangeStore.isFrequencySelectionMode = false;
	audioRangeStore.reset();
	audioPlayerService.setSweepFromHz(20);
	audioPlayerService.setSweepToHz(20000);
	eqStore.setEnabled(true);
	devicePeqStore.audioPathChoice = null;
	devicePeqStore.setDisconnected();
}

describe('EqPlayerDock', () => {
	beforeEach(reset);
	afterEach(() => {
		reset();
		vi.restoreAllMocks();
	});

	describe('the bar', () => {
		it('asks for a source and keeps play disabled until there is one', async () => {
			await render(EqPlayerDock);

			await expect.element(dock().getByText('Select Audio Source')).toBeVisible();
			await expect.element(play()).toBeDisabled();
		});

		it('names the source, and plays it through the service', async () => {
			const toggle = vi.spyOn(audioPlayerService, 'togglePlay').mockImplementation(() => {});
			audioPlayerService.setAudioSource('white');
			await render(EqPlayerDock);

			await expect.element(dock().getByText('White Noise')).toBeVisible();
			await play().click();
			expect(toggle).toHaveBeenCalledTimes(1);
		});

		it('names a tone by its frequency, and follows it', async () => {
			audioPlayerService.setAudioSource('tone');
			audioPlayerService.setToneFreq(1000);
			await render(EqPlayerDock);

			await expect.element(dock().getByText('Tone Generator · 1 kHz')).toBeVisible();
			audioPlayerService.setToneFreq(250);
			await expect.element(dock().getByText('Tone Generator · 250 Hz')).toBeVisible();
		});

		it('names a sweep by the listening range once one is drawn, before anything has played', async () => {
			audioPlayerService.setAudioSource('sweep');
			await render(EqPlayerDock);
			await expect.element(dock().getByText('Sine Sweep · 20 Hz–20 kHz')).toBeVisible();

			audioRangeStore.isFrequencySelectionMode = true;
			audioRangeStore.setRange(200, 2000);

			await expect.element(dock().getByText('Sine Sweep · 200 Hz–2 kHz')).toBeVisible();
		});

		it('names a loaded file, and only then lets it play', async () => {
			audioPlayerService.setAudioSource('file');
			await render(EqPlayerDock);

			await expect.element(dock().getByText('Audio File')).toBeVisible();
			await expect.element(play()).toBeDisabled();

			audioPlayerService.addFiles([silentWav('take-five.wav')]);

			await expect.element(dock().getByText('take-five.wav')).toBeVisible();
			await expect.element(play()).toBeEnabled();
		});

		it('names the track and its artist from the tags, and shows its cover', async () => {
			audioPlayerService.setAudioSource('file');
			await render(EqPlayerDock);

			audioPlayerService.addFiles([
				silentWav('take-5.wav', {
					tags: { title: 'Take Five', artist: 'The Dave Brubeck Quartet', cover: TINY_PNG }
				})
			]);

			// The first read fetches the tag reader and its WAV parser.
			await expect.element(dock().getByText('Take Five'), { timeout: 5000 }).toBeVisible();
			await expect.element(dock().getByText('The Dave Brubeck Quartet · EQ on')).toBeVisible();
			await vi.waitFor(() => expect(dock().element().querySelector('img')?.src).toMatch(/^blob:/));
		});

		it('steps through two or more files, and offers no steps for one', async () => {
			audioPlayerService.setAudioSource('file');
			await render(EqPlayerDock);
			audioPlayerService.addFiles([silentWav('a.wav')]);
			await expect.element(play()).toBeEnabled();
			expect(previous().elements()).toHaveLength(0);
			expect(next().elements()).toHaveLength(0);

			audioPlayerService.addFiles([silentWav('b.wav')]);
			await expect.element(previous()).toBeDisabled();
			await expect.element(next()).toBeEnabled();

			await next().click();
			await expect.element(dock().getByText('b.wav')).toBeVisible();
			await expect.element(next()).toBeDisabled();
			await expect.element(previous()).toBeEnabled();

			await previous().click();
			await expect.element(dock().getByText('a.wav')).toBeVisible();
		});

		it('offers no steps for a generated signal', async () => {
			audioPlayerService.setAudioSource('file');
			audioPlayerService.addFiles([silentWav('a.wav'), silentWav('b.wav')]);
			audioPlayerService.setAudioSource('pink');
			await render(EqPlayerDock);

			await expect.element(dock().getByText('Pink Noise')).toBeVisible();
			expect(previous().elements()).toHaveLength(0);
			expect(next().elements()).toHaveLength(0);
		});

		it('says whether the EQ is heard, following the equalizer and the player’s own switch', async () => {
			await render(EqPlayerDock);
			await expect.element(dock().getByText('EQ on')).toBeVisible();

			eqStore.setEnabled(false);
			await expect.element(dock().getByText('EQ off')).toBeVisible();

			eqStore.setEnabled(true);
			await expect.element(dock().getByText('EQ on')).toBeVisible();

			audioPlayerService.setFiltersEnabled(false);
			await expect.element(dock().getByText('EQ off')).toBeVisible();
		});

		it('counts the EQ as heard while a device applies it, though the player leaves it off', async () => {
			audioPlayerService.setFiltersEnabled(false);
			await render(EqPlayerDock);
			await expect.element(dock().getByText('EQ off')).toBeVisible();

			connectDevice();
			await expect.element(dock().getByText('EQ on')).toBeVisible();

			devicePeqStore.setDisconnected();
			await expect.element(dock().getByText('EQ off')).toBeVisible();
		});
	});

	describe('the sheet', () => {
		it('opens from the chevron with the whole player, and closes from it', async () => {
			await render(EqPlayerDock);
			await expect.element(sourceSelect()).not.toBeInTheDocument();
			await expect.element(openButton()).toHaveAttribute('aria-expanded', 'false');

			await openButton().click();

			await expect.element(sourceSelect()).toBeVisible();
			await expect.element(closeButton()).toHaveAttribute('aria-expanded', 'true');

			await closeButton().click();

			await expect.element(sourceSelect()).not.toBeInTheDocument();
			await expect.element(openButton()).toHaveAttribute('aria-expanded', 'false');
		});

		it('has one play button and one volume slider while it is open', async () => {
			await render(EqPlayerDock);
			await expect.element(dock().getByRole('slider', { name: 'Volume' })).not.toBeInTheDocument();

			await openButton().click();

			await expect.element(dock().getByRole('slider', { name: 'Volume' })).toBeVisible();
			expect(dock().getByRole('button', { name: 'Play', exact: true }).elements()).toHaveLength(1);
			expect(dock().getByRole('slider', { name: 'Volume' }).elements()).toHaveLength(1);
		});

		it('closes on Escape and hands focus back to the chevron', async () => {
			await render(EqPlayerDock);
			await openButton().click();
			(dock().getByRole('switch', { name: 'Spectrum' }).element() as HTMLElement).focus();

			await userEvent.keyboard('{Escape}');

			await expect.element(sourceSelect()).not.toBeInTheDocument();
			await expect.element(openButton()).toHaveFocus();
		});

		it('leaves Escape to a number field, which would commit its half-typed value on blur', async () => {
			audioPlayerService.setAudioSource('sweep');
			await render(EqPlayerDock);
			await openButton().click();
			const from = dock().getByRole('spinbutton', { name: 'From' });

			await from.fill('5');
			await userEvent.keyboard('{Escape}');

			await expect.element(from).toHaveFocus();
			expect(eqPanelStore.playerOpen).toBe(true);
			expect(audioPlayerService.sweepFromHz).toBe(20);
		});

		it('stays open on an Escape a layer above it has already taken, as a tooltip does', async () => {
			// bits-ui's Escape layer: a bubble listener on the document that prevents the default.
			const layer = (e: KeyboardEvent) => e.preventDefault();
			document.addEventListener('keydown', layer);
			try {
				await render(EqPlayerDock);
				await openButton().click();
				(dock().getByRole('switch', { name: 'Spectrum' }).element() as HTMLElement).focus();

				await userEvent.keyboard('{Escape}');

				// Not the sheet's visibility: it is still there while it slides out.
				expect(eqPanelStore.playerOpen).toBe(true);
			} finally {
				document.removeEventListener('keydown', layer);
			}
		});

		it('is still open after the panel unmounts and mounts again', async () => {
			const { unmount } = await render(EqPlayerDock);
			await openButton().click();
			await expect.element(sourceSelect()).toBeVisible();

			await unmount();
			await render(EqPlayerDock);

			await expect.element(sourceSelect()).toBeVisible();
			await expect.element(closeButton()).toHaveAttribute('aria-expanded', 'true');
		});
	});
});
