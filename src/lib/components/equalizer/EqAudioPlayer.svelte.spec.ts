/**
 * `EqAudioPlayer` is the view over `audioPlayerService` — every control is a
 * thin call into the singleton, so the spec drives the real service (its setters
 * touch no Web Audio node until `play()`) and spies only on the transport
 * methods that would open an `AudioContext`.
 *
 * The parts worth pinning here are the ones with maths or conditional layout:
 * the log-mapped tone slider, the band that frequency-selection mode imposes on
 * the single-frequency sources, and which controls appear per source.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page, userEvent } from 'vitest/browser';
import { toast } from '#lib/services/toast.js';
import EqAudioPlayer from './EqAudioPlayer.svelte';
import { audioPlayerService } from '#lib/services/audio-player-service.svelte.js';
import { clearTracks } from '#lib/services/audio-player-service.fixtures.js';
import { audioRangeStore } from '#lib/stores/audio-range-store.svelte.js';
import { audioSpectrumStore } from '#lib/stores/audio-spectrum-store.svelte.js';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { settingsStore } from '#lib/stores/settings-store.svelte.js';
import { devicePeqStore } from '#lib/stores/device-peq-store.svelte.js';
import type { DeviceConnection, PeqCapabilities } from '#lib/device-peq/types.js';
import { hardwareProfile } from '#lib/utils/__fixtures__/eq-profiles.js';
import { silentWav } from '#lib/utils/__fixtures__/audio-files.js';

/** A hardware device with a bypass preset, so slot 240 reads as "EQ off". */
const DEVICE_CAPS: PeqCapabilities = {
	canRead: true,
	canWrite: true,
	readsPreamp: false,
	readsSlot: false,
	writesPreamp: true,
	writesSlot: false,
	readsCurrentSlot: true,
	readsEnabled: false,
	canEnable: true,
	slots: [
		{ id: 0, name: 'Jazz' },
		{ id: 160, name: 'USER1' },
		{ id: 240, name: 'BYPASS', bypass: true }
	],
	disconnectOnSave: false,
	experimental: false
};

function sourceSelect() {
	return page.getByRole('combobox');
}

/** The volume slider is always last; a tone slider, when present, comes first. */
function toneSlider() {
	return page.getByRole('slider').first();
}

function volumeSlider() {
	return page.getByRole('slider').last();
}

/**
 * Each numeric field is wrapped in a `<label>` that also holds the unit span,
 * so its accessible name is e.g. "From Hz" — anchor on the leading word rather
 * than matching the label exactly.
 */
function numberBox(label: string) {
	return page.getByLabelText(new RegExp(`^${label}\\b`));
}

/**
 * The numeric fields commit on `change`, not `input` — `fill()` alone only
 * produces the latter, so the value has to be committed with a blur the way a
 * user leaving the field would.
 */
async function commit(locator: ReturnType<typeof numberBox>, value: string) {
	await locator.fill(value);
	(locator.element() as HTMLInputElement).blur();
}

/** The four playback switches sit in a popover. Opens it unless it is open already. */
async function openOptions() {
	const button = page.getByRole('button', { name: 'Playback options' });
	if (button.element().getAttribute('aria-expanded') !== 'true') await button.click();
	await expect.element(page.getByRole('dialog', { name: 'Playback options' })).toBeVisible();
}

async function renderWithOptions() {
	await render(EqAudioPlayer);
	await openOptions();
}

const addButton = () => page.getByRole('button', { name: 'Add', exact: true });

/** Range inputs report `value` as a string; compare against that directly. */
function sliderValue(locator: ReturnType<typeof toneSlider>): number {
	return Number((locator.element() as HTMLInputElement).value);
}

describe('EqAudioPlayer', () => {
	beforeEach(() => {
		// The range store first: `setSweepFromHz`/`setSweepToHz` clamp against the
		// active band, so resetting the service before the band would carry the
		// previous test's range into this one's starting values.
		audioRangeStore.isFrequencySelectionMode = false;
		audioRangeStore.reset();
		clearTracks();
		audioPlayerService.setAudioSource('');
		audioPlayerService.setFiltersEnabled(true);
		audioPlayerService.setVolume(0.5);
		audioPlayerService.setToneFreq(1000);
		audioPlayerService.setSweepFromHz(20);
		audioPlayerService.setSweepToHz(20000);
		audioPlayerService.setSweepDurationSec(5);
		audioPlayerService.setSweepLoop(false);
		audioSpectrumStore.isEnabled = false;
		eqStore.isEnabled = true;
	});

	afterEach(() => {
		vi.restoreAllMocks();
		// Closed, so the next spec's decode errors start a toast of their own. A spec that decodes a
		// bad file waits for that toast: posted after this, it would open in the next spec.
		toast.dismiss();
	});

	// ── Source selection ─────────────────────────────────────────────────────

	describe('source selection', () => {
		it('starts on the placeholder option with no source-specific controls', async () => {
			await render(EqAudioPlayer);

			await expect.element(sourceSelect()).toHaveValue('');
			expect(page.getByText('Frequency', { exact: true }).all()).toHaveLength(0);
			expect(addButton().all()).toHaveLength(0);
		});

		it('offers every generator plus the file option', async () => {
			await render(EqAudioPlayer);
			const values = page
				.getByRole('option')
				.all()
				.map((o) => (o.element() as HTMLOptionElement).value);
			expect(values).toEqual(['', 'white', 'pink', 'tone', 'sweep', 'file']);
		});

		it('pushes the pick into the service', async () => {
			await render(EqAudioPlayer);
			await sourceSelect().selectOptions('pink');
			expect(audioPlayerService.audioSource).toBe('pink');
		});

		it('reveals the tone slider only for the tone source', async () => {
			await render(EqAudioPlayer);
			await sourceSelect().selectOptions('tone');

			await expect.element(page.getByText('Frequency', { exact: true })).toBeInTheDocument();
			await expect.element(page.getByText('1000 Hz')).toBeInTheDocument();
		});

		it('reveals the sweep controls only for the sweep source', async () => {
			await render(EqAudioPlayer);
			await sourceSelect().selectOptions('sweep');

			await expect.element(numberBox('Duration')).toBeInTheDocument();
			await expect.element(page.getByRole('switch', { name: 'Loop' })).toBeInTheDocument();
		});

		it('offers the file and folder pickers from one Add menu, only for the file source', async () => {
			await render(EqAudioPlayer);
			await sourceSelect().selectOptions('file');

			await addButton().click();

			// Chromium supports picking a folder.
			await expect.element(page.getByRole('menuitem', { name: 'Add files' })).toBeVisible();
			await expect.element(page.getByRole('menuitem', { name: 'Add folder' })).toBeVisible();
		});

		it.each([
			['Add files', 'input[type="file"]:not([webkitdirectory])'],
			['Add folder', 'input[webkitdirectory]']
		])('opens the picker of %s from the menu', async (name, selector) => {
			await render(EqAudioPlayer);
			await sourceSelect().selectOptions('file');
			const click = vi
				.spyOn(document.querySelector<HTMLInputElement>(selector)!, 'click')
				.mockImplementation(() => {});

			await addButton().click();
			await page.getByRole('menuitem', { name }).click();

			expect(click).toHaveBeenCalledTimes(1);
		});
	});

	// ── Tone slider ──────────────────────────────────────────────────────────

	describe('tone slider', () => {
		beforeEach(async () => {
			await render(EqAudioPlayer);
			await sourceSelect().selectOptions('tone');
		});

		it('sits at the log-midpoint of 20 Hz–20 kHz for a ~632 Hz tone', async () => {
			audioPlayerService.setToneFreq(632);
			// log10(632) is halfway between log10(20) and log10(20000).
			await vi.waitFor(() => expect(sliderValue(toneSlider())).toBe(500));
		});

		it('pins to the ends of its travel at the band edges', async () => {
			audioPlayerService.setToneFreq(20);
			await vi.waitFor(() => expect(sliderValue(toneSlider())).toBe(0));

			audioPlayerService.setToneFreq(20000);
			await vi.waitFor(() => expect(sliderValue(toneSlider())).toBe(1000));
		});

		it('maps a slider position back to a log-spaced frequency', async () => {
			await toneSlider().fill('750');
			// 750/1000 of three decades above 20 Hz.
			expect(audioPlayerService.toneFreq).toBeCloseTo(
				Math.round(Math.pow(10, Math.log10(20) + 0.75 * 3)),
				-1
			);
		});

		it('keeps one decimal below 150 Hz, where a whole Hz is wider than a slider step', async () => {
			// 291/1000 of three decades above 20 Hz is 149.29 Hz, 292/1000 is 150.32 Hz.
			await toneSlider().fill('291');
			expect(audioPlayerService.toneFreq).toBe(149.3);
			await toneSlider().fill('292');
			expect(audioPlayerService.toneFreq).toBe(150);

			// Rounded, each position still maps back to itself: the thumb stays where it was put.
			for (const pos of [235, 238, 277, 291, 292]) {
				await toneSlider().fill(String(pos));
				await vi.waitFor(() => expect(sliderValue(toneSlider())).toBe(pos));
			}
		});

		it('shows the decimal below 150 Hz even when it is .0', async () => {
			audioPlayerService.setToneFreq(40);
			await expect.element(toneSlider()).toHaveAttribute('aria-valuetext', '40.0 Hz');
			await expect.element(page.getByText('40.0 Hz')).toBeInTheDocument();
		});

		it('names the ends of its travel: the whole range, or the selected band', async () => {
			const row = () => toneSlider().element().parentElement!;
			expect(row().firstElementChild?.textContent.trim()).toBe('20');
			expect(row().lastElementChild?.textContent.trim()).toBe('20k');

			audioRangeStore.isFrequencySelectionMode = true;
			audioRangeStore.setRange(200, 2500);

			await vi.waitFor(() => expect(row().firstElementChild?.textContent.trim()).toBe('200'));
			expect(row().lastElementChild?.textContent.trim()).toBe('2.5k');
		});

		it('remaps its travel across the selected band in frequency-selection mode', async () => {
			audioRangeStore.isFrequencySelectionMode = true;
			audioRangeStore.setRange(1000, 4000);
			// The tone is clamped into the band by the service, then the slider
			// re-scales so the whole travel covers 1k–4k rather than 20–20k.
			await toneSlider().fill('0');
			expect(audioPlayerService.toneFreq).toBe(1000);

			await toneSlider().fill('1000');
			expect(audioPlayerService.toneFreq).toBe(4000);
		});
	});

	// ── Sweep controls ───────────────────────────────────────────────────────

	describe('sweep controls', () => {
		beforeEach(async () => {
			await render(EqAudioPlayer);
			await sourceSelect().selectOptions('sweep');
		});

		it('sends the typed endpoints to the service', async () => {
			await commit(numberBox('From'), '100');
			await commit(numberBox('To'), '8000');

			expect(audioPlayerService.sweepFromHz).toBe(100);
			expect(audioPlayerService.sweepToHz).toBe(8000);
		});

		it('ignores a blank endpoint rather than sending NaN', async () => {
			await commit(numberBox('From'), '100');
			await commit(numberBox('From'), '');

			expect(audioPlayerService.sweepFromHz).toBe(100);
		});

		it('clamps the duration into the accepted window', async () => {
			await commit(numberBox('Duration'), '120');
			expect(audioPlayerService.sweepDurationSec).toBe(60);

			await commit(numberBox('Duration'), '0.1');
			expect(audioPlayerService.sweepDurationSec).toBe(0.5);
		});

		it('toggles looping', async () => {
			await page.getByRole('switch', { name: 'Loop' }).click();
			expect(audioPlayerService.sweepLoop).toBe(true);
		});

		it('drops its own endpoint inputs while range mode is active', async () => {
			// In range mode the band is the sweep span, so the range section's From/To
			// is the only pair — a second one would carry the same labels and the same
			// numbers, and the next graph drag would overwrite whatever was typed in it.
			audioRangeStore.isFrequencySelectionMode = true;
			audioRangeStore.setRange(500, 5000);

			await expect.element(numberBox('From')).toHaveValue(500);
			expect(numberBox('From').all()).toHaveLength(1);
			expect(numberBox('To').all()).toHaveLength(1);
			// The rest of the sweep controls stay.
			expect(numberBox('Duration').all()).toHaveLength(1);
		});
	});

	// ── Fixed headroom ───────────────────────────────────────────────────────

	describe('fixed headroom', () => {
		afterEach(() => {
			settingsStore.setListeningHeadroom(false);
		});

		it('is off until switched on, and keeps the choice', async () => {
			await renderWithOptions();
			const toggle = page.getByRole('switch', { name: 'Fixed Headroom' });
			await expect.element(toggle).not.toBeChecked();

			await toggle.click();
			expect(settingsStore.listeningHeadroom).toBe(true);
			expect(localStorage.getItem('gt-settings-listening-headroom')).toBe('true');
			await expect.element(toggle).toBeChecked();
		});
	});

	// ── Frequency-selection mode ─────────────────────────────────────────────

	describe('frequency-selection mode', () => {
		it('hides the range inputs while the mode is off', async () => {
			await render(EqAudioPlayer);
			expect(numberBox('From').all()).toHaveLength(0);
		});

		it('shows the band bounds once the mode is on', async () => {
			await renderWithOptions();
			await page.getByRole('switch', { name: 'Frequency Range' }).click();

			expect(audioRangeStore.isFrequencySelectionMode).toBe(true);
			await expect.element(numberBox('From')).toHaveValue(20);
			await expect.element(numberBox('To')).toHaveValue(20000);
		});

		it('writes a typed band back into the store', async () => {
			audioRangeStore.isFrequencySelectionMode = true;
			await render(EqAudioPlayer);

			await commit(numberBox('From'), '200');
			await commit(numberBox('To'), '6000');

			expect(audioRangeStore.fromHz).toBe(200);
			expect(audioRangeStore.toHz).toBe(6000);
		});

		it('restores the full band on reset', async () => {
			audioRangeStore.isFrequencySelectionMode = true;
			audioRangeStore.setRange(200, 6000);
			await render(EqAudioPlayer);

			await page.getByRole('button', { name: 'Reset', exact: true }).click();

			expect(audioRangeStore.fromHz).toBe(20);
			expect(audioRangeStore.toHz).toBe(20000);
		});
	});

	// ── Toggles ──────────────────────────────────────────────────────────────

	describe('toggles', () => {
		it('keeps the four playback switches behind the Playback options button', async () => {
			await render(EqAudioPlayer);
			expect(page.getByRole('switch').all()).toHaveLength(0);

			await openOptions();
			const group = page.getByRole('dialog', { name: 'Playback options' });

			for (const name of ['EQ Effect', 'Fixed Headroom', 'Spectrum', 'Frequency Range']) {
				await expect.element(group.getByRole('switch', { name })).toBeInTheDocument();
			}
			expect(group.getByRole('switch').all()).toHaveLength(4);
		});

		it('disables the EQ Effect switch while the equalizer is globally off', async () => {
			eqStore.isEnabled = false;
			await renderWithOptions();

			await expect.element(page.getByRole('switch', { name: 'EQ Effect' })).toBeDisabled();
		});

		it('turns the filter chain off from the EQ Effect switch', async () => {
			await renderWithOptions();
			await page.getByRole('switch', { name: 'EQ Effect' }).click();
			expect(audioPlayerService.filtersEnabled).toBe(false);
		});

		it('drives the spectrum overlay flag straight from the store', async () => {
			await renderWithOptions();
			await page.getByRole('switch', { name: 'Spectrum' }).click();
			expect(audioSpectrumStore.isEnabled).toBe(true);
		});
	});

	// ── A hardware device that applies the EQ ────────────────────────────────

	describe('with a hardware EQ device connected', () => {
		const eqSwitch = () => page.getByRole('switch', { name: 'EQ Effect' });
		const applyHere = () => page.getByRole('button', { name: 'Apply it here instead' });
		const leaveToDevice = () => page.getByRole('button', { name: 'Leave the EQ to the device' });

		function connect(
			opts: { connectionType?: DeviceConnection['connectionType']; slot?: number } = {}
		) {
			devicePeqStore.setConnected(
				{
					device: {
						capabilities: DEVICE_CAPS,
						pull: vi.fn(),
						push: vi.fn(),
						currentSlot: vi.fn(),
						eqEnabled: vi.fn(),
						setEnabled: vi.fn(),
						close: vi.fn()
					},
					connectionType: opts.connectionType ?? 'hid',
					name: 'FiiO KA17',
					profile: hardwareProfile('fiio-ka17', { bandCount: 10 }),
					profileSource: 'device',
					profileId: 'fiio-ka17',
					identity: {}
				},
				opts.slot ?? 160
			);
		}

		beforeEach(() => {
			devicePeqStore.audioPathChoice = null;
			devicePeqStore.setDisconnected();
		});

		afterEach(() => {
			devicePeqStore.audioPathChoice = null;
			devicePeqStore.setDisconnected();
		});

		it('shows neither line with no device connected', async () => {
			await renderWithOptions();

			await expect.element(eqSwitch()).toBeEnabled();
			expect(applyHere().all()).toHaveLength(0);
			expect(leaveToDevice().all()).toHaveLength(0);
			expect(page.getByText(/applies the EQ|applied twice/).all()).toHaveLength(0);
		});

		it('turns the EQ Effect switch off and says who applies the EQ', async () => {
			connect();
			await renderWithOptions();

			await expect.element(eqSwitch()).toBeDisabled();
			await expect.element(eqSwitch()).not.toBeChecked();
			await expect
				.element(page.getByText('FiiO KA17 applies the EQ, so this player leaves it off.'))
				.toBeInTheDocument();
			await expect.element(applyHere()).toBeInTheDocument();
			expect(leaveToDevice().all()).toHaveLength(0);
		});

		it('shows the switch off even though the player’s own flag is on', async () => {
			audioPlayerService.setFiltersEnabled(true);
			connect();
			await renderWithOptions();

			await expect.element(eqSwitch()).not.toBeChecked();
			expect(audioPlayerService.filtersEnabled).toBe(true);
		});

		it('says the device does not hold the latest changes yet when it is out of sync', async () => {
			connect();
			devicePeqStore.reportedInSync = false;
			await renderWithOptions();

			await expect
				.element(page.getByText(/It doesn't hold your latest changes yet\./))
				.toBeInTheDocument();
		});

		it.each([
			['in sync', true],
			['unknown', null]
		] as const)('leaves out the latest-changes note when sync is %s', async (_name, value) => {
			connect();
			devicePeqStore.reportedInSync = value;
			await renderWithOptions();

			await expect.element(applyHere()).toBeInTheDocument();
			expect(page.getByText(/latest changes/).all()).toHaveLength(0);
		});

		it('hands the EQ back to this player from "Apply it here instead"', async () => {
			connect();
			await renderWithOptions();

			await applyHere().click();

			expect(devicePeqStore.audioThroughDevice).toBe(false);
			expect(devicePeqStore.audioPathChoice).toEqual({ device: 'FiiO KA17', through: false });
			await openOptions();
			await expect.element(eqSwitch()).toBeEnabled();
			await expect.element(eqSwitch()).toBeChecked();
			await expect
				.element(page.getByText('Listening through FiiO KA17? Then the EQ is applied twice.'))
				.toBeInTheDocument();
			await expect.element(leaveToDevice()).toBeInTheDocument();
			expect(applyHere().all()).toHaveLength(0);
		});

		it('gives the EQ to the device again from "Leave the EQ to the device"', async () => {
			connect();
			devicePeqStore.setAudioThroughDevice(false);
			await renderWithOptions();

			await leaveToDevice().click();

			expect(devicePeqStore.audioThroughDevice).toBe(true);
			expect(devicePeqStore.audioPathChoice).toEqual({ device: 'FiiO KA17', through: true });
			await openOptions();
			await expect.element(eqSwitch()).toBeDisabled();
			await expect.element(applyHere()).toBeInTheDocument();
			expect(leaveToDevice().all()).toHaveLength(0);
		});

		it('asks about a device held over the link, and leaves the switch alone', async () => {
			connect({ connectionType: 'link' });
			await renderWithOptions();

			await expect.element(eqSwitch()).toBeEnabled();
			await expect
				.element(page.getByText('Listening through FiiO KA17? Then the EQ is applied twice.'))
				.toBeInTheDocument();
			await expect.element(leaveToDevice()).toBeInTheDocument();
			expect(applyHere().all()).toHaveLength(0);

			await leaveToDevice().click();
			expect(devicePeqStore.playsEq).toBe(true);
			await openOptions();
			await expect.element(eqSwitch()).toBeDisabled();
		});

		it('shows neither line, and a usable switch, while the device’s EQ is off', async () => {
			connect({ slot: 240 });
			await renderWithOptions();

			await expect.element(eqSwitch()).toBeEnabled();
			await expect.element(eqSwitch()).toBeChecked();
			expect(applyHere().all()).toHaveLength(0);
			expect(leaveToDevice().all()).toHaveLength(0);
		});

		it('follows the device connecting and disconnecting while mounted', async () => {
			await renderWithOptions();
			await expect.element(eqSwitch()).toBeEnabled();

			connect();
			await expect.element(eqSwitch()).toBeDisabled();
			await expect.element(applyHere()).toBeInTheDocument();

			devicePeqStore.setDisconnected();
			await expect.element(eqSwitch()).toBeEnabled();
			expect(applyHere().all()).toHaveLength(0);
			expect(leaveToDevice().all()).toHaveLength(0);
		});

		it('keeps the switch disabled with the equalizer off, whoever applies the EQ', async () => {
			eqStore.isEnabled = false;
			connect({ connectionType: 'link' });
			await renderWithOptions();

			await expect.element(eqSwitch()).toBeDisabled();
		});
	});

	// ── Transport ────────────────────────────────────────────────────────────

	describe('transport', () => {
		it('leaves play, pause and the track steps to the dock', async () => {
			await render(EqAudioPlayer);
			await sourceSelect().selectOptions('white');

			await expect.element(volumeSlider()).toBeInTheDocument();
			for (const name of ['Play', 'Pause', 'Stop', 'Previous track', 'Next track']) {
				expect(page.getByRole('button', { name, exact: true }).all()).toHaveLength(0);
			}
		});

		it('sends the volume slider position to the service', async () => {
			await render(EqAudioPlayer);
			await volumeSlider().fill('0.25');
			expect(audioPlayerService.volume).toBeCloseTo(0.25, 5);
		});

		it('names the source select and the volume slider, and reads the volume as a percentage', async () => {
			await render(EqAudioPlayer);
			await expect
				.element(page.getByRole('combobox', { name: 'Audio source' }))
				.toBeInTheDocument();

			const volume = page.getByRole('slider', { name: 'Volume' });
			await expect.element(volume).toHaveAttribute('aria-valuetext', '50%');
			await volume.fill('0.25');
			await expect.element(volume).toHaveAttribute('aria-valuetext', '25%');
		});

		it('ends the volume row with the volume in percent', async () => {
			await render(EqAudioPlayer);
			const row = volumeSlider().element().parentElement!;
			expect(row.lastElementChild?.textContent.trim()).toBe('50%');

			await volumeSlider().fill('0.25');

			await vi.waitFor(() => expect(row.lastElementChild?.textContent.trim()).toBe('25%'));
		});

		it('keeps Playback options on the source row, after Add', async () => {
			await render(EqAudioPlayer);
			await sourceSelect().selectOptions('file');

			const options = page.getByRole('button', { name: 'Playback options' }).element();
			const sourceRow = sourceSelect().element().closest('div.flex')!;
			await expect.element(addButton()).toBeInTheDocument();
			const buttons = [...sourceRow.querySelectorAll('button')];
			expect(buttons.at(-1)).toBe(options);
			expect(buttons.indexOf(addButton().element() as HTMLButtonElement)).toBe(buttons.length - 2);
		});

		it('names the tone slider and reads its position as Hz', async () => {
			await render(EqAudioPlayer);
			await sourceSelect().selectOptions('tone');

			const tone = page.getByRole('slider', { name: 'Tone frequency' });
			await expect.element(tone).toHaveAttribute('aria-valuetext', '1000 Hz');
			audioPlayerService.setToneFreq(250);
			await expect.element(tone).toHaveAttribute('aria-valuetext', '250 Hz');
		});

		it('names the seek slider and reads it as elapsed of total time', async () => {
			await render(EqAudioPlayer);
			await sourceSelect().selectOptions('file');
			audioPlayerService.addFiles([silentWav('long.wav', { seconds: 200 })]);
			const seek = page.getByRole('slider', { name: 'Seek' });
			await expect.element(seek).toBeEnabled();

			audioPlayerService.seekTo(65);
			await expect.element(seek).toHaveAttribute('aria-valuetext', '1:05 of 3:20');
		});

		it('swaps in the muted icon at zero volume', async () => {
			await render(EqAudioPlayer);
			await volumeSlider().fill('0');
			expect(audioPlayerService.volume).toBe(0);
			// lucide renders the icon name onto the svg's class list.
			await vi.waitFor(() =>
				expect(document.querySelector('.lucide-volume-x, .lucide-volume-off')).not.toBeNull()
			);
		});
	});

	// ── Files ────────────────────────────────────────────────────────────────

	describe('files', () => {
		const tracks = () => page.getByRole('list', { name: 'Tracks' }).getByRole('listitem');
		const row = (title: string) => page.getByRole('button', { name: title, exact: true });

		/** What the file picker hands over: `folder` picks the folder input. */
		function pick(files: File[], { folder = false } = {}) {
			const input = document.querySelector<HTMLInputElement>(
				folder ? 'input[webkitdirectory]' : 'input[type="file"]:not([webkitdirectory])'
			)!;
			const dt = new DataTransfer();
			for (const file of files) dt.items.add(file);
			input.files = dt.files;
			input.dispatchEvent(new Event('change', { bubbles: true }));
			return input;
		}

		beforeEach(async () => {
			await render(EqAudioPlayer);
			await sourceSelect().selectOptions('file');
		});

		it('lists every picked file in name order, and marks the current one', async () => {
			const input = pick([silentWav('b.wav'), silentWav('a.wav')]);

			await expect.element(tracks().nth(0)).toHaveTextContent('a.wav');
			await expect.element(tracks().nth(1)).toHaveTextContent('b.wav');
			await expect.element(row('a.wav')).toHaveAttribute('aria-current', 'true');
			await expect.element(row('b.wav')).not.toHaveAttribute('aria-current');
			// Cleared so picking the same files again fires change again.
			expect(input.value).toBe('');
		});

		it('keeps only the audio files from a folder', async () => {
			pick(
				[silentWav('01 Intro.wav'), new File(['jpeg'], 'cover.jpg'), new File([''], 'rip.log')],
				{
					folder: true
				}
			);

			await expect.element(row('01 Intro.wav')).toBeInTheDocument();
			expect(tracks().all()).toHaveLength(1);
		});

		it('says so when a folder holds no audio file', async () => {
			const warning = vi.spyOn(toast, 'warning');

			pick([new File(['jpeg'], 'cover.jpg')], { folder: true });

			expect(warning).toHaveBeenCalledWith('No audio files in that folder.');
			await expect.element(page.getByRole('list', { name: 'Tracks' })).not.toBeInTheDocument();
		});

		it('makes a clicked track the current one', async () => {
			pick([silentWav('a.wav'), silentWav('b.wav')]);
			await row('b.wav').click();

			await expect.element(row('b.wav')).toHaveAttribute('aria-current', 'true');
			expect(audioPlayerService.currentTrack?.title).toBe('b.wav');
		});

		it('removes a track from its row', async () => {
			pick([silentWav('a.wav'), silentWav('b.wav')]);
			await page.getByRole('button', { name: 'Remove b.wav' }).click();

			await expect.element(row('b.wav')).not.toBeInTheDocument();
			expect(tracks().all()).toHaveLength(1);
		});

		it('keeps focus in the player as tracks are removed', async () => {
			pick([silentWav('a.wav'), silentWav('b.wav')]);
			await page.getByRole('button', { name: 'Remove b.wav' }).click();
			await expect.element(page.getByRole('button', { name: 'Remove a.wav' })).toHaveFocus();

			await page.getByRole('button', { name: 'Remove a.wav' }).click();
			await expect.element(addButton()).toHaveFocus();
		});

		// The service drops a track that does not decode: no Remove button was pressed.
		it('keeps focus in the player when the focused track drops itself', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			const error = vi.spyOn(toast, 'error');
			const bad = (name: string) => new File(['x'], name, { type: 'audio/ogg' });
			pick([silentWav('a.wav'), bad('b.opus'), bad('c.opus')]);
			await expect.element(row('a.wav')).toHaveAttribute('aria-current', 'true');

			(row('a.wav').element() as HTMLElement).focus();
			audioPlayerService.removeTrack(audioPlayerService.tracks[2].id);
			await expect.element(row('a.wav')).toHaveFocus();

			(row('b.opus').element() as HTMLElement).focus();
			await userEvent.keyboard('{Enter}');
			await expect.element(row('b.opus')).not.toBeInTheDocument();
			await expect.element(row('a.wav')).toHaveFocus();
			await expect.poll(() => error.mock.calls.length).toBe(1);
		});

		it('moves focus to Add when the last track drops itself', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			const error = vi.spyOn(toast, 'error');
			pick([silentWav('a.wav'), new File(['x'], 'b.opus', { type: 'audio/ogg' })]);
			await expect.element(row('a.wav')).toHaveAttribute('aria-current', 'true');
			await page.getByRole('button', { name: 'Remove a.wav' }).click();

			await expect.element(page.getByRole('list', { name: 'Tracks' })).not.toBeInTheDocument();
			await expect.element(addButton()).toHaveFocus();
			await expect.poll(() => error.mock.calls.length).toBe(1);
		});

		it('says so when a file cannot be decoded, and drops it', async () => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			const error = vi.spyOn(toast, 'error');

			pick([new File(['x'], 'song.opus', { type: 'audio/ogg' })]);

			await expect.poll(() => error.mock.calls.length).toBe(1);
			expect(error.mock.calls[0][0]).toContain('song.opus');
			await expect.element(page.getByRole('list', { name: 'Tracks' })).not.toBeInTheDocument();
		});
	});
});
