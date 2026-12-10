/**
 * The More button of a device row in `PhoneSelector`. The other spec renders without the app's
 * stylesheet; this one loads it, since the button is there only when the clamp cuts the
 * description, which is a matter of measured room.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import '../../../routes/layout.css';
import PhoneSelector from './PhoneSelector.svelte';
import MetadataParser from '#lib/utils/metadata-parser.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { dataProvider } from '#lib/services/data-provider.svelte.js';
import type { BrandMetadata, FRDataObject, PhoneMetadata } from '#lib/types/data-types.js';

const NAME = 'Sennheiser HD 600';
const LONG = 'Measured with the stock pads on a retail unit, reseated between runs. '.repeat(12);

function stubBook(overrides: Partial<PhoneMetadata>): void {
	MetadataParser.phoneMetadata = [
		{
			brand: 'Sennheiser',
			phones: [{ brand: 'Sennheiser', name: 'HD 600', identifier: NAME, files: [], ...overrides }]
		}
	];
}

function markLoaded(): void {
	frStore.set('uuid-1', {
		uuid: 'uuid-1',
		type: 'phone',
		identifier: NAME,
		channels: {},
		dispChannel: ['AVG'],
		dispSuffix: '',
		colors: { L: '#f00', R: '#00f', AVG: '#0f0' },
		dash: '1 0'
	} as unknown as FRDataObject);
}

const more = () => page.getByRole('button', { name: `Show more of the description of ${NAME}` });
const less = () => page.getByRole('button', { name: `Show less of the description of ${NAME}` });
const description = () => document.querySelector('.ps-description') as HTMLElement;
const isCut = () => {
	const el = description();
	return el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1;
};

describe('PhoneSelector More button', () => {
	let realBook: BrandMetadata[] | null;

	beforeEach(() => {
		realBook = MetadataParser.phoneMetadata;
	});

	afterEach(() => {
		MetadataParser.phoneMetadata = realBook;
		frStore.clear();
		vi.restoreAllMocks();
	});

	it('opens a cut description in place, and closes it again', async () => {
		const toggle = vi.spyOn(dataProvider, 'toggleFRData').mockResolvedValue(undefined);
		stubBook({ description: LONG });
		await render(PhoneSelector);

		await expect.element(more()).toHaveTextContent('More');
		await expect.element(more()).toHaveAttribute('aria-expanded', 'false');
		expect(isCut()).toBe(true);

		await more().click();
		await expect.element(less()).toHaveTextContent('Less');
		await expect.element(less()).toHaveAttribute('aria-expanded', 'true');
		expect(isCut()).toBe(false);
		// Open, the text has the whole width and the button a line of its own under it.
		const text = description().getBoundingClientRect();
		const button = less().element().getBoundingClientRect();
		expect(button.top).toBeGreaterThanOrEqual(text.bottom - 4);
		expect(text.right).toBeGreaterThanOrEqual(button.right - 8);

		await less().click();
		await expect.element(more()).toBeVisible();
		expect(isCut()).toBe(true);
		// The button sits beside the row button, so the device was never toggled.
		expect(toggle).not.toHaveBeenCalled();
	});

	it('sits at the end of the meta line of a loaded device', async () => {
		stubBook({ description: LONG, price: '$399' });
		markLoaded();
		await render(PhoneSelector);

		await expect.element(more()).toBeVisible();
		const button = more().element();
		const price = page.getByText('$399').element();
		expect(button.parentElement).toBe(price.parentElement);
		expect(button.getBoundingClientRect().left).toBeGreaterThan(
			price.getBoundingClientRect().right
		);
	});

	it('is left out when the description fits', async () => {
		stubBook({ description: 'Retail unit.' });
		await render(PhoneSelector);

		await expect.element(page.getByText('Retail unit.')).toBeVisible();
		// Two frames: the observer reports after the first layout.
		for (let i = 0; i < 2; i++) await new Promise((done) => requestAnimationFrame(done));
		await expect.element(more()).not.toBeInTheDocument();
	});
});
