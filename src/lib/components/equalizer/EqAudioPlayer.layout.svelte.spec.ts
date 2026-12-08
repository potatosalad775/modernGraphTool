/**
 * The parts of `EqAudioPlayer` that depend on its layout. The other component specs render
 * without the app's stylesheet; this one loads it, since what it pins is decided by measured
 * room: the now-playing block of the two-column sheet.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../routes/layout.css';
import EqAudioPlayer from './EqAudioPlayer.svelte';
import { audioPlayerService } from '#lib/services/audio-player-service.svelte.js';
import { clearTracks } from '#lib/services/audio-player-service.fixtures.js';
import { silentWav } from '#lib/utils/__fixtures__/audio-files.js';

const nowPlaying = () => document.querySelector('[data-now-playing]');
const tracks = () => page.getByRole('list', { name: 'Tracks' }).getByRole('listitem');

/** The first file carries the tags, and name order makes it the current track. */
function files(count: number): File[] {
	return Array.from({ length: count }, (_, i) =>
		silentWav(`${String(i + 1).padStart(2, '0')}.wav`, {
			tags:
				i === 0
					? { title: 'Take Five', artist: 'The Dave Brubeck Quartet', album: 'Time Out' }
					: undefined
		})
	);
}

/** Two frames: one for the list to lay out, one for the measurement of the room it leaves. */
async function settle() {
	for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done));
}

describe('EqAudioPlayer now-playing block', () => {
	beforeEach(async () => {
		vi.spyOn(audioPlayerService, 'togglePlay').mockResolvedValue(undefined);
		audioPlayerService.setAudioSource('file');
		await render(EqAudioPlayer);
	});

	afterEach(async () => {
		clearTracks();
		audioPlayerService.setAudioSource('');
		vi.restoreAllMocks();
		await page.viewport(1280, 800);
	});

	it('shows the playing track beside a list tall enough to leave it room', async () => {
		audioPlayerService.addFiles(files(8));

		// The first read fetches the tag reader and its WAV parser.
		await vi.waitFor(() => expect(nowPlaying()?.textContent).toContain('Take Five'), 5000);
		expect(nowPlaying()?.textContent).toContain('The Dave Brubeck Quartet');
		expect(nowPlaying()?.textContent).toContain('Time Out');
	});

	it('stays out beside a short list', async () => {
		audioPlayerService.addFiles(files(2));

		await expect.element(tracks().nth(1)).toBeInTheDocument();
		await settle();
		expect(nowPlaying()).toBeNull();
	});

	it('stays out of a one-column sheet, however long the list', async () => {
		await page.viewport(390, 844);
		audioPlayerService.addFiles(files(8));

		await expect.element(tracks().nth(7)).toBeInTheDocument();
		await settle();
		expect(nowPlaying()).toBeNull();
	});
});

describe('EqAudioPlayer track list', () => {
	const hosts: HTMLElement[] = [];

	beforeEach(() => {
		vi.spyOn(audioPlayerService, 'togglePlay').mockResolvedValue(undefined);
		audioPlayerService.setAudioSource('file');
	});

	afterEach(async () => {
		clearTracks();
		audioPlayerService.setAudioSource('');
		vi.restoreAllMocks();
		for (const el of hosts.splice(0)) el.remove();
		await page.viewport(1280, 800);
	});

	it('gives the controls the whole sheet once another source is picked', async () => {
		await render(EqAudioPlayer);
		audioPlayerService.addFiles(files(2));
		await expect.element(tracks().nth(1)).toBeInTheDocument();

		audioPlayerService.setAudioSource('tone');

		const slider = page.getByRole('slider', { name: 'Tone frequency' });
		await expect.element(slider).toBeVisible();
		// Beside a list, the controls' column is 320 px.
		expect(slider.element().getBoundingClientRect().width).toBeGreaterThan(600);
	});

	it('keeps one row above the controls in a sheet too short for both, which then scrolls', async () => {
		await page.viewport(390, 844);
		// As the dock holds the player: a flex column held to a height.
		const sheet = document.createElement('div');
		sheet.style.cssText = 'display:flex;flex-direction:column;max-height:120px;overflow-y:auto';
		const inner = document.createElement('div');
		inner.className = 'flex min-h-0 flex-col p-3';
		sheet.append(inner);
		document.body.append(sheet);
		hosts.push(sheet);
		await render(EqAudioPlayer, { target: inner });
		audioPlayerService.addFiles(files(8));

		const seek = page.getByRole('slider', { name: 'Seek' });
		await expect.element(seek).toBeInTheDocument();
		await settle();
		const list = page.getByRole('list', { name: 'Tracks' }).element();
		const box = list.parentElement!.getBoundingClientRect();
		expect(box.height).toBeGreaterThanOrEqual(44);
		expect(box.bottom).toBeLessThanOrEqual(seek.element().getBoundingClientRect().top);
		expect(sheet.scrollHeight).toBeGreaterThan(sheet.clientHeight);
	});
});
