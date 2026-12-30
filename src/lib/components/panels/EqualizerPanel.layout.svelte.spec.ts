/**
 * The part of `EqualizerPanel` that depends on its layout, so this spec loads the app's stylesheet:
 * nothing of the tabs may show over the player's bar when the open sheet covers them (issue #209).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../routes/layout.css';
import EqualizerPanel from './EqualizerPanel.svelte';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { eqPanelStore, type EqTab } from '#lib/stores/eq-panel-store.svelte.js';
import { audioPlayerService } from '#lib/services/audio-player-service.svelte.js';
import { clearTracks } from '#lib/services/audio-player-service.fixtures.js';
import { silentWav } from '#lib/utils/__fixtures__/audio-files.js';
import * as m from '#lib/paraglide/messages.js';

vi.mock('#lib/workers/autoeq-client.js', () => ({
	prewarmAutoEQ: vi.fn(),
	runAutoEQInWorker: vi.fn()
}));

const SWITCH_THUMB = '[data-switch-thumb]';
const GROUP_ITEM = '[data-toggle-group-item]';

const hosts: HTMLElement[] = [];

function reset() {
	eqStore.filters = [];
	eqPanelStore.tab = 'filters';
	eqPanelStore.playerOpen = false;
	clearTracks();
	audioPlayerService.setAudioSource('');
}

/** A short panel, as on a phone, with the player open on enough tracks to cover its tabs. */
async function renderCovered(width: number, height: number, tab: EqTab) {
	// The covered body is inert and a thumb takes no pointer: both would hide from a hit test.
	const style = document.createElement('style');
	style.textContent = '* { pointer-events: auto !important; }';
	const host = document.createElement('div');
	host.style.cssText = `position: fixed; top: 0; left: 0; width: ${width}px; height: ${height}px;`;
	document.body.append(style, host);
	hosts.push(style, host);

	eqStore.filters = Array.from({ length: 12 }, (_, i) => ({
		type: 'PK' as const,
		freq: 100 * (i + 1),
		q: 1,
		gain: 1,
		enabled: true
	}));
	eqPanelStore.tab = tab;
	eqPanelStore.playerOpen = true;
	audioPlayerService.setAudioSource('file');
	audioPlayerService.addFiles(Array.from({ length: 12 }, (_, i) => silentWav(`${i}.wav`)));
	await render(EqualizerPanel, { target: host });

	const body = page
		.getByRole('tablist', { name: m.equalizer_tabs_label(), includeHidden: true })
		.element()
		.closest<HTMLElement>('.min-h-0.flex-1')!;
	await expect.poll(() => body.inert).toBe(true);
	body.inert = false;
	return { host, body };
}

/** How many of `selector` can be seen over the bar, at any scroll position of their column. */
function seenOverBar({ host, body }: { host: HTMLElement; body: HTMLElement }, selector: string) {
	const bar = host.querySelector('section')!.lastElementChild!.getBoundingClientRect();
	const controls = [...body.querySelectorAll<HTMLElement>(selector)];
	expect(controls.length).toBeGreaterThan(0);
	const seen = new Set<HTMLElement>();
	for (const control of controls) {
		const scroller = control.closest<HTMLElement>('.overflow-y-auto')!;
		for (let top = 0; top <= scroller.scrollHeight; top += 10) {
			scroller.scrollTop = top;
			const box = control.getBoundingClientRect();
			const y = box.top + box.height / 2;
			if (y <= bar.top || y >= bar.bottom) continue;
			if (control.contains(document.elementFromPoint(box.left + box.width / 2, y))) {
				seen.add(control);
			}
		}
	}
	return seen.size;
}

describe('EqualizerPanel under a sheet that covers its tabs', () => {
	beforeEach(reset);
	afterEach(() => {
		reset();
		for (const el of hosts.splice(0)) el.remove();
	});

	// A button group is near the top of its tab, so only a very short panel has it reach the bar.
	it.each([
		{ what: 'band switches', size: [412, 370], tab: 'filters', selector: SWITCH_THUMB },
		{ what: 'button groups', size: [412, 180], tab: 'filters', selector: GROUP_ITEM },
		{ what: 'band switches, wide,', size: [1000, 370], tab: 'autoeq', selector: SWITCH_THUMB },
		{ what: 'button groups, wide,', size: [1000, 180], tab: 'autoeq', selector: GROUP_ITEM }
	] as const)('keeps $what off the bar', async ({ size: [width, height], tab, selector }) => {
		const panel = await renderCovered(width, height, tab);

		expect(seenOverBar(panel, selector)).toBe(0);
	});
});
