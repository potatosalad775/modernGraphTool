/**
 * Runs in the `client` project: it needs real layout, scrolling and
 * ResizeObserver. Styles are inline because specs load no Tailwind.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { followReveal, revealBox, revealInScrollParent } from './scroll-anchor.js';

const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

let cleanup: (() => void) | undefined;
afterEach(() => {
	cleanup?.();
	cleanup = undefined;
	document.body.replaceChildren();
});

describe('revealInScrollParent', () => {
	function scroller(sectionHeight: number, offset: number) {
		const container = document.createElement('div');
		container.style.cssText = 'height:300px;overflow-y:auto';
		const spacer = document.createElement('div');
		spacer.style.height = `${offset}px`;
		const section = document.createElement('div');
		section.style.height = `${sectionHeight}px`;
		const filler = document.createElement('div');
		filler.style.height = '1000px';
		container.append(spacer, section, filler);
		document.body.append(container);
		return { container, section };
	}

	it('scrolls a section that runs off the bottom until it fits', () => {
		const { container, section } = scroller(100, 250);
		revealInScrollParent(section);
		// Smooth scrolling may still be in flight; the target is what matters.
		return expect.poll(() => container.scrollTop).toBe(50);
	});

	it('stops with the header at the top when the section is taller than the view', () => {
		const { container, section } = scroller(500, 250);
		revealInScrollParent(section);
		return expect.poll(() => container.scrollTop).toBe(250);
	});

	it('follows a section that grows after opening, until the user touches the page', async () => {
		const { container, section } = scroller(100, 200);
		cleanup = followReveal(section, section);
		await frame();
		expect(container.scrollTop).toBe(0);

		// Late content: the section now runs 50px past the bottom.
		section.style.height = '150px';
		await expect.poll(() => container.scrollTop).toBe(50);

		window.dispatchEvent(new Event('wheel'));
		section.style.height = '200px';
		await frame();
		await frame();
		expect(container.scrollTop).toBe(50);
	});

	it('does nothing when the section is already visible', async () => {
		const { container, section } = scroller(100, 150);
		container.scrollTop = 40;
		revealInScrollParent(section);
		await frame();
		await frame();
		expect(container.scrollTop).toBe(40);
	});
});

describe('revealBox', () => {
	function scroller() {
		const container = document.createElement('div');
		container.style.cssText = 'height:300px;overflow-y:auto';
		const filler = document.createElement('div');
		filler.style.height = '2000px';
		container.append(filler);
		document.body.append(container);
		/** A box `top` px down the content, in viewport coordinates. */
		const box = (top: number, height: number) =>
			new DOMRect(0, container.getBoundingClientRect().top + top - container.scrollTop, 10, height);
		return { container, box };
	}

	it('scrolls down until the box and its margin fit', () => {
		const { container, box } = scroller();
		revealBox(container, box(250, 60), 6);
		return expect.poll(() => container.scrollTop).toBe(16);
	});

	it('scrolls up to a box above the view', () => {
		const { container, box } = scroller();
		container.scrollTop = 500;
		revealBox(container, box(200, 40), 6);
		return expect.poll(() => container.scrollTop).toBe(194);
	});

	it('brings the top into view when the box is taller than the view', () => {
		const { container, box } = scroller();
		revealBox(container, box(400, 600));
		return expect.poll(() => container.scrollTop).toBe(400);
	});

	it('does nothing when the box is already visible', async () => {
		const { container, box } = scroller();
		container.scrollTop = 40;
		revealBox(container, box(150, 100), 6);
		await frame();
		await frame();
		expect(container.scrollTop).toBe(40);
	});
});
