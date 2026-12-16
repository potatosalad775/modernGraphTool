import { describe, it, expect } from 'vitest';
import { LINE_STYLES, lineStyleOf, nextTargetDash } from './line-styles.js';

describe('lineStyleOf', () => {
	it.each([
		['1 0', 'solid'],
		['', 'solid'],
		['5 0', 'solid'],
		['8 6', 'dashed'],
		['8,6', 'dashed'],
		['8px 6px', 'dashed'],
		['8 6 2 6', 'dash_dot'],
		['8 6 8 6', 'dashed'],
		['2 4 2 4 2 4', 'dotted'],
		['none', 'solid'],
		['2% 1%', undefined],
		['1em', undefined],
		['10 10', undefined],
		['6 8', undefined]
	])('reads %j as %s', (dash, id) => {
		expect(lineStyleOf(dash)).toBe(id);
	});
});

describe('nextTargetDash', () => {
	it('gives the first five targets a broken line each, all different, then starts over', () => {
		const used: string[] = [];
		for (let i = 0; i < 5; i++) used.push(nextTargetDash(used));

		expect(used).toEqual(LINE_STYLES.slice(1).map((style) => style.dash));
		expect(nextTargetDash(used)).toBe(used[0]);
	});

	it('takes the style that came free', () => {
		expect(nextTargetDash(['8 6', '2 4', '8 6 2 6', '16 6 6 6'])).toBe('16 6');
	});

	it('counts a style written as a repeat of itself', () => {
		expect(nextTargetDash(['8 6 8 6'])).toBe('16 6');
	});

	it('is not thrown off by a pattern outside the styles', () => {
		expect(nextTargetDash(['10 10', '1 0'])).toBe('8 6');
	});
});
