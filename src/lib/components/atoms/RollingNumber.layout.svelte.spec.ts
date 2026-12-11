import { describe, it, expect } from 'vitest';
import { render } from 'vitest-browser-svelte';
import '../../../routes/layout.css';
import RollingNumber from './RollingNumber.svelte';

const columns = (root: Element) => [...root.querySelectorAll<HTMLElement>('[data-rolling-digit]')];

describe('RollingNumber', () => {
	it('reads as the plain number, with the rolling digits hidden from assistive technology', async () => {
		const { container } = await render(RollingNumber, { value: '-6.0' });

		expect(container.querySelector('.sr-only')?.textContent).toBe('-6.0');
		expect(container.querySelector('[aria-hidden="true"]')?.contains(columns(container)[0])).toBe(
			true
		);
	});

	it('shows one digit a column, each a line tall, with the sign and point between them', async () => {
		const { container } = await render(RollingNumber, { value: '-6.0' });

		const [units, tenths] = columns(container);
		expect(columns(container)).toHaveLength(2);
		const line = units.parentElement!.getBoundingClientRect();
		// The strip holds ten digits and its window shows the one the value names.
		expect(units.getBoundingClientRect().height).toBeCloseTo(line.height * 10, 0);
		expect(units.children[6].getBoundingClientRect().top).toBeCloseTo(line.top, 0);
		expect(tenths.children[0].getBoundingClientRect().top).toBeCloseTo(line.top, 0);
	});

	it('rolls only the digit that changed, in the column it already had', async () => {
		const { container, rerender } = await render(RollingNumber, { value: '-6.0' });
		const [units, tenths] = columns(container);

		await rerender({ value: '-6.3' });

		expect(columns(container)).toEqual([units, tenths]);
		expect(units.style.translate).toBe('0px -60%');
		expect(tenths.style.translate).toBe('0px -30%');
		expect(getComputedStyle(tenths).transitionProperty).toBe('translate');
	});

	it('keeps each place in its column when the number gains a digit', async () => {
		const { container, rerender } = await render(RollingNumber, { value: '-9.9' });
		const [units, tenths] = columns(container);

		await rerender({ value: '-10.0' });

		const after = columns(container);
		expect(after).toHaveLength(3);
		expect(after.slice(1)).toEqual([units, tenths]);
		expect(after.map((c) => c.dataset.rollingDigit)).toEqual(['1', '0', '0']);
	});
});
