import { describe, it, expect } from 'vitest';
import { curveAddress, curveName } from './curve-name.js';
import type { FRDataObject, PhoneFileVariant, PhoneMetadata } from '#lib/types/data-types.js';

function obj(extra: Partial<FRDataObject> = {}): FRDataObject {
	return {
		uuid: 'a',
		type: 'phone',
		identifier: 'Phone A',
		channels: {},
		dispChannel: ['AVG'],
		colors: {},
		dash: '',
		...extra
	} as FRDataObject;
}

function variant(suffix: string, extra: Partial<PhoneFileVariant> = {}): PhoneFileVariant {
	return { suffix, fullName: `Brand Phone A ${suffix}`.trim(), fileName: suffix, ...extra };
}

function phone(...files: PhoneFileVariant[]): PhoneMetadata {
	return { brand: 'Brand', name: 'Phone A', identifier: 'Phone A', files };
}

/** As `_uniqueSuffixes` leaves a second "Foam" told apart by its description. */
const foamTwice = phone(
	variant('Foam'),
	variant('Foam 2', { label: 'Foam', description: 'insertion depth variance' })
);

describe.each([
	['curveAddress', curveAddress],
	['curveName', curveName]
])('%s on a curve without a repeated suffix', (_name, compose) => {
	it('appends the variant suffix', () => {
		expect(compose(obj({ dispSuffix: 'Stock' }))).toBe('Phone A Stock');
	});

	it.each([
		['empty', ''],
		['null', null],
		['absent', undefined]
	])('returns the bare identifier when the suffix is %s', (_label, dispSuffix) => {
		expect(compose(obj({ dispSuffix }))).toBe('Phone A');
	});

	it("leaves a variant's description out of the name", () => {
		const meta = phone(variant('Stock', { description: 'Factory pads' }), variant('Modded'));
		expect(compose(obj({ dispSuffix: 'Stock', meta }))).toBe('Phone A Stock');
	});
});

describe('a device shown without its brand suffix', () => {
	const item = obj({ identifier: 'Sivga Audio Luan', dispName: 'Sivga Luan', dispSuffix: 'Foam' });

	it('keeps the brand suffix in its address, not in its name', () => {
		expect(curveAddress(item)).toBe('Sivga Audio Luan Foam');
		expect(curveName(item)).toBe('Sivga Luan Foam');
	});
});

describe('a variant whose suffix repeats another', () => {
	it('is addressed by its counter', () => {
		expect(curveAddress(obj({ dispSuffix: 'Foam 2', meta: foamTwice }))).toBe('Phone A Foam 2');
	});

	it('is named by the suffix as authored, with its description', () => {
		expect(curveName(obj({ dispSuffix: 'Foam 2', meta: foamTwice }))).toBe(
			'Phone A Foam (insertion depth variance)'
		);
		expect(curveName(obj({ dispSuffix: 'Foam', meta: foamTwice }))).toBe('Phone A Foam');
	});

	it('keeps a set caption that already wears parentheses as it is', () => {
		const meta = phone(
			variant('Foam'),
			variant('Foam 2', { label: 'Foam', sampleDescription: '(Positional Variance)' })
		);
		expect(curveName(obj({ dispSuffix: 'Foam 2', meta }))).toBe(
			'Phone A Foam (Positional Variance)'
		);
	});

	it('wraps a note whose first parenthesis closes before its end', () => {
		const meta = phone(
			variant('Foam'),
			variant('Foam 2', { label: 'Foam', description: '(L) deep vs (R) shallow' })
		);
		expect(curveName(obj({ dispSuffix: 'Foam 2', meta }))).toBe(
			'Phone A Foam ((L) deep vs (R) shallow)'
		);
	});

	it('prefers the description to the set caption', () => {
		const meta = phone(
			variant('Foam'),
			variant('Foam 2', { label: 'Foam', description: 'Deep', sampleDescription: '(Fit)' })
		);
		expect(curveName(obj({ dispSuffix: 'Foam 2', meta }))).toBe('Phone A Foam (Deep)');
	});

	it('shows only the note when the authored suffix is empty', () => {
		const meta = phone(variant(''), variant('2', { label: '', description: 'Second unit' }));
		expect(curveName(obj({ dispSuffix: '2', meta }))).toBe('Phone A (Second unit)');
	});

	it('names a target by its suffix: target files carry no variant', () => {
		const meta = { identifier: 'Harman Target', files: [{ files: 'Harman Target.txt' }] };
		expect(curveName(obj({ type: 'target', dispSuffix: 'Foam 2', meta }))).toBe('Phone A Foam 2');
	});
});
