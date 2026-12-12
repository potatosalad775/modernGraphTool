import { describe, it, expect, afterEach } from 'vitest';
import { fitText } from './svg-text-fit.js';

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
});
