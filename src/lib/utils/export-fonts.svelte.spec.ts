import { afterEach, describe, expect, it, vi } from 'vitest';
import { coversAny, embeddedFontCss, pickSource } from './export-fonts.js';

const FACES = `
	@font-face { font-family: 'Spec Font'; font-weight: 45 920; unicode-range: U+20-7E;
		src: local('Spec Font'), url(https://fonts.test/latin.woff) format('woff'), url(https://fonts.test/latin.woff2) format('woff2'); }
	@font-face { font-family: 'Spec Font'; unicode-range: U+AC00-D7A3;
		src: url(https://fonts.test/korean.woff2) format('woff2'); }
	@font-face { font-family: 'Other Font'; src: url(https://fonts.test/other.woff2) format('woff2'); }
`;

function svgWith(text: string, family = `'Spec Font', sans-serif`): SVGSVGElement {
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	const node = document.createElementNS('http://www.w3.org/2000/svg', 'text');
	const span = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
	span.textContent = text;
	span.style.fontFamily = family;
	node.append(span);
	svg.append(node);
	return svg;
}

function addFaces(css = FACES) {
	const style = document.createElement('style');
	style.dataset.spec = '';
	style.textContent = css;
	document.head.append(style);
}

function mockFetch(respond: () => Promise<Response>) {
	return vi.spyOn(globalThis, 'fetch').mockImplementation(respond);
}
const fetched = (spy: ReturnType<typeof mockFetch>) => spy.mock.calls.map(([url]) => url);
const font = async () => new Response(new Blob(['font'], { type: 'font/woff2' }));

afterEach(() => {
	vi.restoreAllMocks();
	document.querySelectorAll('style[data-spec]').forEach((el) => el.remove());
});

describe('embeddedFontCss', () => {
	it('embeds only the subsets the text uses, as data URLs', async () => {
		addFaces();
		const spy = mockFetch(font);
		const css = await embeddedFontCss(svgWith('Long name'));
		expect(fetched(spy)).toEqual(['https://fonts.test/latin.woff2']);
		expect(css.match(/@font-face/g)).toHaveLength(1);
		expect(css).toContain(`url("data:font/woff2;base64,${btoa('font')}")`);
		expect(css).toContain('font-weight:45 920');
		expect(css).not.toContain('https://');
	});

	it('adds the Korean subset for a Korean name', async () => {
		addFaces();
		const spy = mockFetch(font);
		await embeddedFontCss(svgWith('Demo 헤드폰'));
		expect(fetched(spy)).toEqual([
			'https://fonts.test/latin.woff2',
			'https://fonts.test/korean.woff2'
		]);
	});

	it('skips faces whose @media or @supports condition does not hold', async () => {
		const face = (file: string) =>
			`@font-face { font-family: 'Spec Font'; src: url(https://fonts.test/${file}.woff2); }`;
		addFaces(`${face('page')}
			@media print { ${face('print')} }
			@supports (display: nonsense) { ${face('unsupported')} }
			@media all { ${face('all')} }`);
		const spy = mockFetch(font);
		await embeddedFontCss(svgWith('Name'));
		expect(fetched(spy)).toEqual(['https://fonts.test/page.woff2', 'https://fonts.test/all.woff2']);
	});

	it('skips a print-only import, also where the imported sheet reports no media', async () => {
		const face = `@font-face { font-family: 'Spec Font'; src: url(https://fonts.test/print.woff2); }`;
		addFaces(`@import url("data:text/css,${encodeURIComponent(face)}") print;`);
		const sheet = document.querySelector<HTMLStyleElement>('style[data-spec]')?.sheet;
		const rule = sheet?.cssRules[0] as CSSImportRule;
		await vi.waitFor(() => expect(rule.styleSheet?.cssRules).toHaveLength(1));
		// What WebKit does; these specs run in Chromium only.
		Object.defineProperty(rule.styleSheet, 'media', { value: { mediaText: '' } });
		const spy = mockFetch(font);
		expect(await embeddedFontCss(svgWith('Name'))).toBe('');
		expect(spy).not.toHaveBeenCalled();
	});

	it('finds a family whose quoted name holds a comma', async () => {
		addFaces(`@font-face { font-family: 'Acme, Inc.'; src: url(https://fonts.test/acme.woff2); }`);
		const spy = mockFetch(font);
		await embeddedFontCss(svgWith('Name', `'Acme, Inc.', sans-serif`));
		expect(fetched(spy)).toEqual(['https://fonts.test/acme.woff2']);
	});

	it('embeds nothing for text in a system font', async () => {
		addFaces();
		const spy = mockFetch(font);
		expect(await embeddedFontCss(svgWith('Name', 'sans-serif'))).toBe('');
		expect(spy).not.toHaveBeenCalled();
	});

	it('leaves out a font that cannot be fetched, so the export still goes ahead', async () => {
		addFaces();
		mockFetch(() => Promise.reject(new TypeError('offline')));
		expect(await embeddedFontCss(svgWith('Name'))).toBe('');
	});
});

describe('embeddedFontCss with a malformed font URL', () => {
	it('leaves the font out instead of failing the export', async () => {
		addFaces(`@font-face { font-family: 'Spec Font'; src: url('https://[bad/a.woff2'); }`);
		expect(await embeddedFontCss(svgWith('Name'))).toBe('');
	});
});

describe('pickSource', () => {
	it('takes the best format an SVG can use, whatever the order', () => {
		const eot = `url("a.eot?#iefix") format("embedded-opentype")`;
		const svg = `url("a.svg#a") format("svg")`;
		const woff = `url("a.woff") format("woff")`;
		const ttf = `url("a.ttf") format("truetype")`;
		expect(pickSource([eot, ttf, woff, svg].join(', '))?.url).toBe('a.woff');
		expect(pickSource([eot, svg, ttf].join(', '))?.url).toBe('a.ttf');
		expect(pickSource('url("a.eot"), url("a.otf")')?.url).toBe('a.otf');
		expect(pickSource([eot, svg].join(', '))).toBeNull();
	});
});

describe('coversAny', () => {
	it('reads single points, ranges and wildcards, and takes an absent range as everything', () => {
		expect(coversAny('U+41', [0x41])).toBe(true);
		expect(coversAny('U+20-2F, U+AC00-D7A3', [0x41, 0xd55c])).toBe(true);
		expect(coversAny('U+4??', [0x4ff])).toBe(true);
		expect(coversAny('U+4??', [0x500])).toBe(false);
		expect(coversAny('', [0x41])).toBe(true);
	});
});
