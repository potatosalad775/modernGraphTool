/**
 * The site filter rows' layout in `EqFilterList`. The other component specs render without the
 * app's stylesheet; this one loads it, since what it pins is where the row's parts land: the name
 * beside the switch and remove button, with the slider and gain field below it.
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

const EXTRA_LONG: EqSiteFilterDef = {
	...AIR,
	id: 'extended',
	name: 'A very long name for a custom filter with extra details that would fill several lines on a phone'
};
const filters = [LONG, AIR, EXTRA_LONG];

const siteGroup = () => page.getByRole('group', { name: 'Site filters' });
const box = (el: Element) => el.getBoundingClientRect();

describe('EqFilterList site filter rows', () => {
	beforeEach(async () => {
		await page.viewport(390, 844);
		setSiteFilters(filters);
		eqStore.filters = filters.flatMap(siteFilterBands);
		await render(EqFilterList);
		await expect.element(siteGroup().getByText(AIR.name, { exact: true })).toBeVisible();
	});

	afterEach(async () => {
		eqStore.filters = [];
		delete window.GRAPHTOOL_CONFIG;
		await page.viewport(1280, 800);
	});

	it('fits the shelf name on one line at 320 px, beside the remove button', async () => {
		await page.viewport(320, 640);
		const name = siteGroup().getByText(LONG.name).element();
		const remove = box(
			siteGroup()
				.getByRole('button', { name: `Remove ${LONG.name}` })
				.element()
		);

		expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
		expect(name.scrollHeight).toBeLessThanOrEqual(name.clientHeight);
		expect(box(name).height).toBeCloseTo(parseFloat(getComputedStyle(name).lineHeight));
		expect(box(name).right).toBeLessThan(remove.left);
		expect(box(name).bottom).toBeGreaterThan(remove.top);
	});

	it('limits a longer name to two lines above the controls', async () => {
		await page.viewport(320, 640);
		const name = siteGroup().getByText(EXTRA_LONG.name).element();
		const slider = box(siteGroup().getByRole('slider').last().element());

		expect(box(name).height).toBeCloseTo(2 * parseFloat(getComputedStyle(name).lineHeight));
		expect(name.scrollHeight).toBeGreaterThan(name.clientHeight);
		expect(box(name).bottom).toBeLessThanOrEqual(slider.top);
	});

	it('places the gain box to the right of the slider below the name', async () => {
		await page.viewport(320, 640);
		const name = box(siteGroup().getByText(LONG.name).element());
		const slider = box(siteGroup().getByRole('slider').first().element());
		const field = box(siteGroup().getByRole('spinbutton').first().element());

		expect(slider.top).toBeGreaterThanOrEqual(name.bottom);
		expect(slider.left).toBe(name.left);
		expect(slider.width).toBeGreaterThan(0);
		expect(slider.right).toBeLessThan(field.left);
		expect(field.top).toBeLessThan(slider.bottom);
		expect(field.bottom).toBeGreaterThan(slider.top);
	});

	it('gives every slider the same width, whatever the name’s length', () => {
		const sliders = siteGroup()
			.getByRole('slider')
			.elements()
			.map((el) => box(el));

		expect(sliders).toHaveLength(filters.length);
		expect(sliders[1].left).toBe(sliders[0].left);
		expect(sliders[1].right).toBe(sliders[0].right);
	});
});
