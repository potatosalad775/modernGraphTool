/**
 * The site filter rows' layout in `EqFilterList`. The other component specs render without the
 * app's stylesheet; this one loads it, since what it pins is where the row's parts land: the name
 * on a line of its own beside the fixed controls, and the sliders lined up under it.
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../routes/layout.css';
import EqFilterList from './EqFilterList.svelte';
import { eqStore } from '#lib/stores/eq-store.svelte.js';
import { setSiteFilters } from '#lib/services/eq-site-filter.fixtures.js';
import { siteFilterBands, type EqSiteFilterDef } from '#lib/services/eq-site-filter.js';

const LONG: EqSiteFilterDef = {
	id: 'pssr',
	name: 'Harman 2025 PSSR shelf',
	type: 'LSQ',
	freq: 105,
	q: 0.707,
	description: 'A bass shelf.'
};
const AIR: EqSiteFilterDef = { id: 'air', name: 'Air', type: 'HSQ', freq: 12000, q: 0.7 };

const siteGroup = () => page.getByRole('group', { name: 'Site filters' });
const box = (el: Element) => el.getBoundingClientRect();

describe('EqFilterList site filter rows', () => {
	beforeEach(async () => {
		await page.viewport(390, 844);
		setSiteFilters([LONG, AIR]);
		eqStore.filters = [LONG, AIR].flatMap(siteFilterBands);
		await render(EqFilterList);
		await expect.element(siteGroup().getByText(AIR.name, { exact: true })).toBeVisible();
	});

	afterEach(async () => {
		eqStore.filters = [];
		delete window.GRAPHTOOL_CONFIG;
		await page.viewport(1280, 800);
	});

	// On one line with the slider, the name was always cut on a phone.
	it('gives the name the first line, whole on a phone, up to the gain box', () => {
		const name = siteGroup().getByText(LONG.name).element();
		const field = box(siteGroup().getByRole('spinbutton').first().element());

		expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
		expect(field.top).toBeLessThan(box(name).bottom);
		expect(field.left).toBeGreaterThan(box(name).right);
	});

	it('keeps the whole name above the slider when the gain box leaves little room', async () => {
		await page.viewport(320, 640);
		const name = siteGroup().getByText(LONG.name).element();
		const field = box(siteGroup().getByRole('spinbutton').first().element());
		const slider = box(siteGroup().getByRole('slider').first().element());

		expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
		expect(name.scrollHeight).toBeLessThanOrEqual(name.clientHeight);
		expect(box(name).right).toBeLessThan(field.left);
		expect(box(name).bottom).toBeLessThanOrEqual(slider.top);
	});

	it('puts the slider on a second line, from under the name to the end of the row', () => {
		const name = box(siteGroup().getByText(LONG.name).element());
		const slider = box(siteGroup().getByRole('slider').first().element());
		const remove = box(
			siteGroup()
				.getByRole('button', { name: `Remove ${LONG.name}` })
				.element()
		);

		expect(slider.top).toBeGreaterThanOrEqual(name.bottom);
		expect(slider.left).toBe(name.left);
		// Under the gain box and the remove button.
		expect(slider.right).toBeGreaterThan(remove.left);
	});

	it('gives every slider the same width, whatever the name’s length', () => {
		const sliders = siteGroup()
			.getByRole('slider')
			.elements()
			.map((el) => box(el));

		expect(sliders).toHaveLength(2);
		expect(sliders[1].left).toBe(sliders[0].left);
		expect(sliders[1].right).toBe(sliders[0].right);
	});
});
