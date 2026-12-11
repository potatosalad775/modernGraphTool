import { afterEach, describe, it, expect } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { cdp } from 'vitest/browser';
import '../../../routes/layout.css';
import RollingNumber from './RollingNumber.svelte';

const columns = (root: Element) => [...root.querySelectorAll<HTMLElement>('[data-rolling-digit]')];

/** How far the strip's `digit` sits from its window's top, px: 0 once the roll has landed on it. */
const offsetOf = (column: HTMLElement, digit: number) =>
	column.children[digit].getBoundingClientRect().top -
	column.parentElement!.getBoundingClientRect().top;

/** The roll under way on a column, if any. */
const rollOf = (column: HTMLElement) =>
	column.getAnimations().find((a) => a instanceof CSSTransition);

const emulateReducedMotion = (value: 'reduce' | '') =>
	cdp().send('Emulation.setEmulatedMedia', {
		features: [{ name: 'prefers-reduced-motion', value }]
	});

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

	it('starts a roll on the digit that changed, and none on mount or on the others', async () => {
		const { container, rerender } = await render(RollingNumber, { value: '-6.0' });
		const [units, tenths] = columns(container);
		expect(rollOf(units)).toBeUndefined();
		expect(rollOf(tenths)).toBeUndefined();

		await rerender({ value: '-6.3' });

		const roll = rollOf(tenths)!;
		expect(roll.playState).toBe('running');
		expect(roll.effect!.getComputedTiming().duration).toBe(250);
		expect(rollOf(units)).toBeUndefined();
		// Under way: the strip has left 0 and not yet reached 3.
		roll.pause();
		roll.currentTime = 125;
		expect(offsetOf(tenths, 0)).toBeLessThan(-1);
		expect(offsetOf(tenths, 3)).toBeGreaterThan(1);
		roll.play();
		await roll.finished;
		expect(offsetOf(tenths, 3)).toBeCloseTo(0, 0);
	});

	it('lands on the last value when it changes again mid-roll', async () => {
		const { container, rerender } = await render(RollingNumber, { value: '-6.0' });
		const [, tenths] = columns(container);
		// Reading the layout also settles the mounted style, which a roll has to start from.
		expect(offsetOf(tenths, 0)).toBeCloseTo(0, 0);

		await rerender({ value: '-6.9' });
		const first = rollOf(tenths)!;
		first.pause();
		first.currentTime = 125;
		const midway = offsetOf(tenths, 0);
		await rerender({ value: '-6.2' });

		// A new roll, from where the first had got to and not from either end.
		const second = rollOf(tenths)!;
		expect(second).not.toBe(first);
		expect(second.playState).toBe('running');
		second.pause();
		second.currentTime = 0;
		expect(offsetOf(tenths, 0)).toBeCloseTo(midway, 0);
		second.play();
		await second.finished;
		expect(rollOf(tenths)).toBeUndefined();
		expect(offsetOf(tenths, 2)).toBeCloseTo(0, 0);
	});

	describe('under reduced motion', () => {
		afterEach(() => emulateReducedMotion(''));

		it('shows the new digit at once, with no roll', async () => {
			await emulateReducedMotion('reduce');
			expect(matchMedia('(prefers-reduced-motion: reduce)').matches).toBe(true);
			const { container, rerender } = await render(RollingNumber, { value: '-6.0' });
			const [, tenths] = columns(container);
			expect(offsetOf(tenths, 0)).toBeCloseTo(0, 0);

			await rerender({ value: '-6.3' });

			expect(tenths.getAnimations()).toHaveLength(0);
			expect(offsetOf(tenths, 3)).toBeCloseTo(0, 0);
		});
	});

	it('stays on one line where the row is too narrow for it', async () => {
		const { container } = await render(RollingNumber, { value: '-10.0' });
		container.style.width = '1px';

		const tops = columns(container).map((c) => c.parentElement!.getBoundingClientRect().top);
		expect(new Set(tops.map(Math.round)).size).toBe(1);
		const root = container.querySelector('.sr-only')!.parentElement!;
		expect(root.getClientRects()).toHaveLength(1);
	});

	it('adds no space of its own around the number', async () => {
		const { container } = await render(RollingNumber, { value: '-6.0' });

		const root = container.querySelector('.sr-only')!.parentElement!;
		const texts = [...root.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE);
		expect(texts.map((node) => node.textContent)).toEqual([]);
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
