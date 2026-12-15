import { describe, it, expect, afterEach } from 'vitest';
import { fitText, SUFFIX_GAP } from './svg-text-fit.js';

/** In the client project: a prefix is measured from character positions, which need real layout. */

let host: SVGSVGElement | null = null;

function textNode(content: string): SVGTextElement {
	host = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	const node = document.createElementNS('http://www.w3.org/2000/svg', 'text');
	node.setAttribute('font-size', '12');
	node.textContent = content;
	host.appendChild(node);
	document.body.appendChild(host);
	return node;
}

describe('fitText', () => {
	afterEach(() => host?.remove());

	it('keeps a text that fits whole', () => {
		const node = textNode('Sennheiser HD 600');
		const full = node.getComputedTextLength();
		expect(fitText(node, full + 1, 8)).toEqual({ kept: null, width: full });
	});

	it.each([
		['left-to-right', 'Sennheiser HD 600 Open Back'],
		['right-to-left', 'אוזניות פתוחות עם שם ארוך מאוד'],
		['mixed', 'HD 600 אוזניות פתוחות Open Back']
	])('cuts a %s text to its cap', (_, content) => {
		const node = textNode(content);
		const cap = node.getComputedTextLength() / 2;
		const fit = fitText(node, cap, 8);
		expect(fit.kept).toBeGreaterThan(0);
		expect(fit.kept).toBeLessThan(content.length);
		expect(fit.width).toBeGreaterThan(8);
		expect(fit.width).toBeLessThanOrEqual(cap);
	});

	describe('with a tail to keep', () => {
		const NAME = 'Set average';
		const content = NAME + SUFFIX_GAP + 'Right';

		it('cuts before the tail, which stays whole', () => {
			const node = textNode(content);
			const cap = node.getComputedTextLength() - 10;
			const fit = fitText(node, cap, 8, NAME.length);
			expect(fit.keepSuffix).toBe(true);
			expect(fit.kept).toBeGreaterThan(0);
			expect(fit.kept).toBeLessThan(NAME.length);
			expect(fit.width).toBeLessThanOrEqual(cap);
		});

		it('cuts from the end where the tail leaves no room for the name', () => {
			const node = textNode(content);
			const fit = fitText(node, 30, 8, NAME.length);
			expect(fit.keepSuffix).toBeUndefined();
			expect(fit.width).toBeLessThanOrEqual(30);
		});
	});
});
