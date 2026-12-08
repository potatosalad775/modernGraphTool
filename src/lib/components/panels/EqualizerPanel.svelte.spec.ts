/**
 * `EqualizerPanel` holds the master Equalizer switch and the tabs. The switch's rule: a click made
 * while the `\` key is held is the user's decision about the EQ afterwards, so it has to survive
 * the release instead of being reverted by it. The tabs' rules: a panel 720 px wide or more keeps
 * the filter list in a column of its own instead of a tab, and the picked tab outlives the panel,
 * which unmounts on every panel switch. The player's rule: in a panel under 640 px tall its open
 * sheet covers the switch and the tabs, which are inert for as long.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import EqualizerPanel from './EqualizerPanel.svelte';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { eqPanelStore } from '#lib/stores/eq-panel-store.svelte.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import type { FRDataObject } from '#lib/types/data-types.js';
import * as m from '#lib/paraglide/messages.js';

vi.mock('#lib/workers/autoeq-client.js', () => ({
	prewarmAutoEQ: vi.fn(),
	runAutoEQInWorker: vi.fn()
}));

function masterSwitch() {
	return page.getByRole('switch', { name: 'EQUALIZER', exact: true });
}

/** A loaded phone to be the EQ source: `EqPhoneSelect` drops a source that isn't in `frStore`. */
function loadSource(): void {
	frStore.set('source', {
		uuid: 'source',
		type: 'phone',
		identifier: 'Source Phone',
		channels: { AVG: { data: [[1000, 80]], metadata: { minFreq: 20, maxFreq: 20000 } } }
	} as unknown as FRDataObject);
	eqStore.sourcePhoneUUID = 'source';
}

function reset() {
	eqStore.releaseMomentary();
	frStore.entries.clear();
	eqStore.filters = [];
	eqStore.isEnabled = false;
	eqStore.momentaryOverride = null;
	eqStore.momentaryRestore = null;
	eqStore.sourcePhoneUUID = null;
	eqPanelStore.tab = 'filters';
	eqPanelStore.playerOpen = false;
}

/** The panel's own tabs: the History tab holds a History / Bookmarks strip of its own. */
function tabs() {
	return page.getByRole('tablist', { name: m.equalizer_tabs_label() }).getByRole('tab');
}

function tab(name: string) {
	return page
		.getByRole('tablist', { name: m.equalizer_tabs_label() })
		.getByRole('tab', { name, exact: true });
}

const tabNames = () =>
	tabs()
		.elements()
		.map((el) => el.textContent.trim());

function filterList() {
	return page.getByRole('button', { name: m.equalizer_filter_list_add_band() });
}

function autoEq() {
	return page.getByRole('button', { name: m.equalizer_autoeq_run_button() });
}

describe('EqualizerPanel master switch', () => {
	beforeEach(reset);
	afterEach(reset);

	it('switches the equalizer on and off with no hold', async () => {
		await render(EqualizerPanel);

		await masterSwitch().click();
		expect(eqStore.isEnabled).toBe(true);

		await masterSwitch().click();
		expect(eqStore.isEnabled).toBe(false);
	});

	it('keeps showing the live state during a hold', async () => {
		loadSource();
		eqStore.isEnabled = true;
		await render(EqualizerPanel);

		eqStore.holdMomentary();

		// Bypassed: the switch follows what is heard, not what release will restore.
		await expect.element(masterSwitch()).not.toBeChecked();
	});

	// The switch shows the live state, so a click always asks for the opposite of what is heard:
	// the click is a decision about the state after the key comes up, not about the hold itself.
	it('leaves an audition hold running when the switch is clicked, and lands off on release', async () => {
		loadSource();
		eqStore.isEnabled = false;
		await render(EqualizerPanel);

		eqStore.holdMomentary();
		await expect.element(masterSwitch()).toBeChecked();

		await masterSwitch().click();

		// Still auditioning until the key comes up.
		expect(eqStore.isEnabled).toBe(true);
		expect(eqStore.momentaryOverride).toBe('audition');
		eqStore.releaseMomentary();
		expect(eqStore.isEnabled).toBe(false);
	});

	it('leaves a bypass hold running when the switch is clicked, and lands on on release', async () => {
		loadSource();
		eqStore.isEnabled = true;
		await render(EqualizerPanel);

		eqStore.holdMomentary();
		await expect.element(masterSwitch()).not.toBeChecked();

		await masterSwitch().click();

		// Still bypassed until the key comes up.
		expect(eqStore.isEnabled).toBe(false);
		expect(eqStore.momentaryOverride).toBe('bypass');
		eqStore.releaseMomentary();
		expect(eqStore.isEnabled).toBe(true);
	});
});

describe('EqualizerPanel under the open player', () => {
	const hosts: HTMLElement[] = [];

	/**
	 * Specs load no Tailwind, so the panel's `h-full` is spelled out here: it fills a host of the
	 * given height, as it fills the controls region in the app.
	 */
	async function renderIn(heightPx: number) {
		const style = document.createElement('style');
		style.textContent = '.h-full { height: 100%; }';
		const host = document.createElement('div');
		host.style.height = `${heightPx}px`;
		document.body.append(style, host);
		hosts.push(style, host);
		await render(EqualizerPanel, { target: host });
		await expect.element(masterSwitch()).toBeVisible();
	}

	const isInert = (el: Element) => el.closest('[inert]') !== null;
	const tablist = () => page.getByRole('tablist', { name: m.equalizer_tabs_label() }).element();

	beforeEach(reset);
	afterEach(() => {
		reset();
		for (const el of hosts.splice(0)) el.remove();
	});

	it('gives a short panel over to the player: the switch and the tabs it covers are inert', async () => {
		await renderIn(400);
		expect(isInert(masterSwitch().element())).toBe(false);

		eqPanelStore.playerOpen = true;

		await expect.poll(() => isInert(masterSwitch().element())).toBe(true);
		expect(isInert(tablist())).toBe(true);
		await expect.element(page.getByRole('combobox', { name: 'Audio source' })).toBeVisible();

		eqPanelStore.playerOpen = false;

		await expect.poll(() => isInert(tablist())).toBe(false);
		expect(isInert(masterSwitch().element())).toBe(false);
	});

	it('leaves a tall panel usable above the player', async () => {
		await renderIn(900);

		eqPanelStore.playerOpen = true;

		await expect.element(page.getByRole('combobox', { name: 'Audio source' })).toBeVisible();
		expect(isInert(masterSwitch().element())).toBe(false);
		expect(isInert(tablist())).toBe(false);
	});
});

describe('EqualizerPanel tabs', () => {
	beforeEach(reset);
	afterEach(async () => {
		reset();
		// The default from vite.config.ts: 1280 px, a wide panel.
		await page.viewport(1280, 800);
	});

	describe('in a narrow panel', () => {
		beforeEach(() => page.viewport(480, 800));

		it('opens on Filters, with a tab for each section', async () => {
			await render(EqualizerPanel);

			await expect
				.element(tab(m.equalizer_filters_title()))
				.toHaveAttribute('aria-selected', 'true');
			expect(tabNames()).toEqual([
				m.equalizer_filters_title(),
				m.equalizer_auto_eq_label(),
				m.eq_history_tab_history(),
				m.equalizer_tab_device()
			]);
			await expect.element(filterList()).toBeVisible();
		});

		it('swaps the filter list for AutoEQ when its tab is picked', async () => {
			await render(EqualizerPanel);

			await tab(m.equalizer_auto_eq_label()).click();

			await expect.element(autoEq()).toBeVisible();
			await expect.element(filterList()).not.toBeInTheDocument();
		});

		it('is still on the picked tab after the panel unmounts', async () => {
			const { unmount } = await render(EqualizerPanel);
			await tab(m.eq_history_tab_history()).click();
			await expect
				.element(tab(m.eq_history_tab_history()))
				.toHaveAttribute('aria-selected', 'true');

			await unmount();
			await render(EqualizerPanel);

			await expect
				.element(tab(m.eq_history_tab_history()))
				.toHaveAttribute('aria-selected', 'true');
			await expect.element(filterList()).not.toBeInTheDocument();
		});
	});

	describe('in a wide panel', () => {
		it('keeps the filter list beside the other three tabs, AutoEQ shown first', async () => {
			await render(EqualizerPanel);

			await expect
				.element(tab(m.equalizer_auto_eq_label()))
				.toHaveAttribute('aria-selected', 'true');
			expect(tabNames()).toEqual([
				m.equalizer_auto_eq_label(),
				m.eq_history_tab_history(),
				m.equalizer_tab_device()
			]);
			await expect.element(filterList()).toBeVisible();
			await expect.element(autoEq()).toBeVisible();
		});

		it('goes back to Filters when the panel narrows again', async () => {
			await render(EqualizerPanel);
			await expect.poll(() => tabs().elements().length).toBe(3);

			await page.viewport(480, 800);

			await expect
				.element(tab(m.equalizer_filters_title()))
				.toHaveAttribute('aria-selected', 'true');
			await expect.element(filterList()).toBeVisible();
		});
	});

	it('opens the settings from the gear at the end of the tabs', async () => {
		await render(EqualizerPanel);

		await page.getByRole('button', { name: m.eq_settings_accordion_title(), exact: true }).click();

		const settings = page.getByRole('dialog', { name: m.eq_settings_accordion_title() });
		await expect.element(settings).toBeVisible();
		await expect.element(settings.getByText(m.eq_settings_autoeq_persist_label())).toBeVisible();
	});
});
