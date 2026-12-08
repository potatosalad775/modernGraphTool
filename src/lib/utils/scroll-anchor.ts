/**
 * Scroll helpers that bring an element into its scroll container's view: a
 * section an accordion has just opened, or the target of a tutorial step.
 */

export function scrollParent(el: Element): HTMLElement | null {
	for (let node = el.parentElement; node; node = node.parentElement) {
		const { overflowY } = getComputedStyle(node);
		if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight)
			return node;
	}
	return null;
}

/**
 * Scroll `el` into its scroll container's view: as much of it as fits, but
 * never so far that its top (the accordion header) leaves the view.
 * Does nothing when `el` is already fully visible.
 */
export function revealInScrollParent(el: Element): void {
	const container = scrollParent(el);
	if (!container) return;
	const view = container.getBoundingClientRect();
	const box = el.getBoundingClientRect();
	const distance = Math.min(box.bottom - view.bottom, box.top - view.top);
	if (distance <= 0) return;
	const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
	container.scrollBy({ top: distance, behavior: reduce ? 'auto' : 'smooth' });
}

/**
 * Scroll `container` so `box` is in its view, or its top is when it can't all fit.
 * Scrolls either way, unlike `revealInScrollParent`; a no-op when `box` is in view.
 * `margin` keeps that much room around the box.
 */
export function revealBox(container: HTMLElement, box: DOMRect, margin = 0): void {
	const view = container.getBoundingClientRect();
	const above = box.top - margin - view.top;
	const below = box.bottom + margin - view.bottom;
	const distance = above < 0 ? above : Math.max(0, Math.min(below, above));
	if (distance === 0) return;
	const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
	container.scrollBy({ top: distance, behavior: reduce ? 'auto' : 'smooth' });
}

/** How long a just-opened section is followed as it grows. */
const FOLLOW_MS = 1500;

/**
 * Reveal `target` once `content` has laid out, then again each time `content`
 * grows shortly after. Following stops after `FOLLOW_MS`, or as soon as the user
 * scrolls or touches anything, so it never fights them. Returns the cleanup.
 */
export function followReveal(content: Element, target: Element): () => void {
	let frame = 0;
	// Also fires once on observe(), which schedules the first reveal.
	const observer = new ResizeObserver(() => {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(() => revealInScrollParent(target));
	});
	observer.observe(content);

	const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
	const stop = () => {
		observer.disconnect();
		clearTimeout(timer);
		for (const type of events) window.removeEventListener(type, stop, true);
	};
	const timer = setTimeout(stop, FOLLOW_MS);
	for (const type of events) window.addEventListener(type, stop, { capture: true, passive: true });

	return () => {
		stop();
		cancelAnimationFrame(frame);
	};
}
