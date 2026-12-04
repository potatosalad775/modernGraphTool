import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// Rules about the repository itself, which no lint rule can see because they are about files
// that are not source code. Each one used to be a sentence in AGENTS.md.

const root = process.cwd();
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const files = execSync('git ls-files --cached --others --exclude-standard', {
	cwd: root,
	encoding: 'utf8',
	maxBuffer: 64 * 1024 * 1024
})
	.split('\n')
	.filter((file) => file !== '' && existsSync(path.join(root, file)));

const guides = files.filter((file) => path.basename(file) === 'AGENTS.md');
const agentText = files.filter(
	(file) =>
		guides.includes(file) ||
		/^(\.claude\/skills\/.*\.md|docs\/agents\/.*\.md|GLOSSARY\.md|CONTRIBUTING\.md)$/.test(file)
);

describe('agent guides', () => {
	it('each AGENTS.md has the CLAUDE.md shim that makes Claude Code load it', () => {
		const missing = guides.filter((guide) => {
			const shim = path.join(path.dirname(guide), 'CLAUDE.md');
			return !files.includes(shim.replaceAll('\\', '/')) || read(shim).trim() !== '@AGENTS.md';
		});
		expect(missing).toEqual([]);
	});

	it('every relative link in agent-facing text points at a file that exists', () => {
		const dead: string[] = [];
		for (const file of agentText) {
			const text = read(file).replace(/```[\s\S]*?```|`[^`\n]*`/g, '');
			// `(path)`, `(<path>)`, and either with a title after it.
			const link = /\]\(\s*(?:<([^>\n]*)>|([^)\s]+))(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g;
			for (const [, angled = '', plain = ''] of text.matchAll(link)) {
				const target = angled || plain;
				if (/^([a-z]+:|#)/i.test(target)) continue;
				const resolved = path.join(root, path.dirname(file), target.replace(/#.*$/, ''));
				if (!existsSync(resolved)) dead.push(`${file} -> ${target}`);
			}
		}
		expect(dead).toEqual([]);
	});
});

describe('messages/en.json', () => {
	it('names every key in lower_snake_case', () => {
		const keys = Object.keys(JSON.parse(read('messages/en.json')) as Record<string, unknown>);
		expect(
			keys.filter((key) => key !== '$schema' && !/^[a-z0-9]+(_[a-z0-9]+)*$/.test(key))
		).toEqual([]);
	});
});

describe('defaults/config.js', () => {
	// Prettier strips the trailing comma from the last property, so a commented stub below it
	// becomes a syntax error the moment an operator uncomments it.
	it('ends its object on a live key, with every commented stub above it', () => {
		const lines = read('defaults/config.js').split('\n');
		const close = lines.findIndex((line) => line.startsWith('};'));
		const last = lines
			.slice(0, close)
			.findLast((line) => line.trim() !== '')
			?.trim();
		expect(close).toBeGreaterThan(0);
		expect(last?.startsWith('//')).toBe(false);
	});
});

describe('HTML shells', () => {
	const inlineScripts = (file: string) =>
		[...read(file).matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, body = '']) => body);

	// The CSP lists one hash per inline script, and the three shells share one policy. A hash
	// covers the exact bytes, indentation included.
	it.each(['cdn/cdn-index.html', 'site-template/index.html'])(
		'%s carries every inline script of src/app.html unchanged',
		(shell) => {
			const theirs = inlineScripts(shell);
			const ours = inlineScripts('src/app.html');
			expect(ours.length).toBeGreaterThan(0);
			expect(ours.filter((script) => !theirs.includes(script))).toEqual([]);
		}
	);

	it.each(['src/app.html', 'cdn/cdn-index.html', 'site-template/index.html'])(
		'%s has no inline event handler and no javascript: URL',
		(shell) => {
			const markup = read(shell).replace(/<script>[\s\S]*?<\/script>/g, '');
			expect(markup).not.toMatch(/\son[a-z]+\s*=/i);
			expect(markup).not.toMatch(/javascript:/i);
		}
	);
});

describe('import graph', () => {
	// Value imports only: `import type` is erased, and `import()` is how lazy code is reached.
	const staticImport =
		/(?:^|\n)\s*(?:import|export)\s+(?!type\s)(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/g;
	const sources = files.filter(
		(file) =>
			/^src\/.*\.(ts|svelte)$/.test(file) &&
			!/\.spec\.ts$|\.fixtures\.ts$|__fixtures__|-harness\.ts$|^src\/lib\/paraglide\//.test(file)
	);
	const resolveImport = (from: string, specifier: string) => {
		const base = specifier.startsWith('#lib/')
			? path.posix.join('src/lib', specifier.slice(5))
			: specifier.startsWith('.')
				? path.posix.join(path.posix.dirname(from), specifier)
				: undefined;
		return [base, base?.replace(/\.js$/, '.ts')].find(
			(candidate) => candidate !== undefined && sources.includes(candidate)
		);
	};
	const graph = new Map(
		sources.map((file) => {
			const code = read(file)
				.replace(/\/\*[\s\S]*?\*\//g, '')
				.replace(/import\(\s*['"][^'"]+['"]\s*\)/g, '');
			const targets = [...code.matchAll(staticImport)].flatMap(([, specifier = '']) => {
				const target = resolveImport(file, specifier);
				return target === undefined ? [] : [target];
			});
			return [file, targets] as const;
		})
	);

	/** The import chain from `start` to the first module `hit` accepts, or undefined. */
	const chainTo = (start: string, hit: (file: string) => boolean) => {
		const parent = new Map<string, string | undefined>([[start, undefined]]);
		const queue = [start];
		for (let file = queue.shift(); file !== undefined; file = queue.shift()) {
			for (const next of graph.get(file) ?? []) {
				if (hit(next)) {
					const chain = [next];
					for (let at: string | undefined = file; at !== undefined; at = parent.get(at))
						chain.unshift(at);
					return chain.join(' -> ');
				}
				if (parent.has(next)) continue;
				parent.set(next, file);
				queue.push(next);
			}
		}
		return undefined;
	};

	it('reads the source tree', () => {
		expect(graph.get('src/routes/+layout.svelte')).toContain(
			'src/lib/components/layout/AppShell.svelte'
		);
	});

	// A cycle between two modules leaves one of them reading the other half-initialised. A
	// helper both need moves to a third module (`utils/eq-snapshot.ts`, `curve-insert.ts`).
	it('has no cycle of value imports', () => {
		const cycles = sources.flatMap((file) => chainTo(file, (next) => next === file) ?? []);
		expect(cycles).toEqual([]);
	});

	// The Equalizer panel loads on demand. A static import of its code from anything the page
	// boots with moves it back into the boot chunk, and nothing else reports that.
	it('keeps Equalizer-only code out of what the page boots with', () => {
		// A device can connect with the Equalizer closed. It imports only atoms and a service.
		const allowed = ['src/lib/components/equalizer/EqChannelConflictDialog.svelte'];
		const equalizerOnly =
			/^src\/lib\/(components\/equalizer\/|components\/panels\/EqualizerPanel\.svelte$|services\/(audio-player|autoeq)-service)/;
		const entries = ['src/hooks.client.ts', 'src/routes/+layout.svelte', 'src/routes/+page.svelte'];
		const reached = entries.flatMap(
			(entry) => chainTo(entry, (file) => equalizerOnly.test(file) && !allowed.includes(file)) ?? []
		);
		expect(reached).toEqual([]);
	});
});
