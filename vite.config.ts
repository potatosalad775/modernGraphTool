import { paraglideVitePlugin } from '@inlang/paraglide-js';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';
import type { Plugin } from 'vite';
import { playwright } from '@vitest/browser-playwright';
import { sveltekit } from '@sveltejs/kit/vite';
import adapter from '@sveltejs/adapter-static';
import defaultsPlugin from './vite-plugin-defaults.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pkg = JSON.parse(
	readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf-8')
);

/**
 * turboEQ's wasm is ported from AutoEq (MIT) and SciPy (BSD-3-Clause), whose
 * licences require their notices to accompany every copy of the binary. The
 * file goes beside the wasm, so it travels wherever `_app/` is hosted — the
 * CDN build included.
 */
function turboEqNotice(): Plugin {
	return {
		name: 'turboeq-notice',
		apply: 'build',
		generateBundle() {
			if (this.environment.name !== 'client') return;
			this.emitFile({
				type: 'asset',
				fileName: '_app/immutable/workers/assets/NOTICE-turboeq.txt',
				source: readFileSync(
					fileURLToPath(new URL('./node_modules/@potatosalad775/turboeq/NOTICE', import.meta.url)),
					'utf-8'
				)
			});
		}
	};
}

// CDN deployment: set MGT_CDN_BASE to rewrite _app/ URLs to a CDN origin.
// Example: MGT_CDN_BASE=https://cdn.jsdelivr.net/gh/potatosalad775/modernGraphTool@cdn/v2.0.0
// When unset, all assets are served locally (standard dist/ deployment).
const CDN_BASE = (process.env.MGT_CDN_BASE || '') as '' | `https://${string}`;

// Base path: set BASE_PATH for deployments under a subpath (e.g. GitHub Pages).
// Example: BASE_PATH=/modernGraphTool
const BASE_PATH = (process.env.BASE_PATH || '') as '' | `/${string}`;

// One version name per build. SvelteKit defaults it to `Date.now()` at each config load,
// and a build loads this file more than once — again in the worker that writes the
// fallback index.html. When two loads straddle a millisecond, index.html and the client
// chunks disagree on the `__sveltekit_*` global and the page boots blank. Workers inherit
// process.env, so the first load's value wins everywhere.
process.env.MGT_BUILD_VERSION ??= Date.now().toString();

export default defineConfig({
	define: {
		__APP_VERSION__: JSON.stringify(pkg.version)
	},
	plugins: [
		tailwindcss(),
		sveltekit({
			adapter: adapter({
				pages: 'dist',
				assets: 'dist',
				fallback: 'index.html', // Apache serves index.html by default; also handles share-link URLs
				precompress: false
			}),
			paths: { base: BASE_PATH, assets: CDN_BASE },
			// SvelteKit 3 polls `_app/version.json` hourly by default; nothing reads `updated`.
			version: { name: process.env.MGT_BUILD_VERSION, pollInterval: 0 },
			// Not a SvelteKit option: passed through to vite-plugin-svelte.
			dynamicCompileOptions: ({ filename }) =>
				filename.includes('node_modules') ? undefined : { runes: true }
		}),
		// Keep these options in sync with the `i18n:compile` script in package.json, which
		// compiles the same output for `npm run check` — svelte-check does not run Vite, so
		// without it #lib/paraglide/* has no type declarations on a fresh clone.
		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			strategy: ['localStorage', 'preferredLanguage', 'baseLocale']
		}),
		defaultsPlugin(),
		turboEqNotice()
	],
	worker: {
		format: 'es'
	},
	// turboEQ is only reached through a dynamic import inside the AutoEQ worker,
	// which the optimizer's startup scan never crawls. Discovered later, it forces
	// a re-optimize and a full reload: in dev that reloads the page the first time
	// the Equalizer tab opens, and in browser tests it breaks whichever spec file
	// is importing at that moment ("Cannot read properties of undefined (reading
	// 'config')"). It is plain ESM with no dependencies, so there is nothing to gain
	// from pre-bundling it anyway.
	optimizeDeps: {
		exclude: ['@potatosalad775/turboeq'],
		// Reached only through `import()` (the uniPEQ link's QR and client, the player's tag reader in
		// utils/audio-file.ts), so the startup scan misses them: found late, each forced a re-optimize
		// and a dev page reload the first time it loaded.
		include: ['uqr', 'peq-link/client', 'music-metadata']
	},
	test: {
		expect: { requireAssertions: true },
		coverage: {
			provider: 'v8',
			// Counts every matching file, not only the ones a test imports; an untested module shows
			// as 0%.
			include: ['src/**/*.{ts,svelte}'],
			exclude: [
				// generated, gitignored
				'src/lib/paraglide/**',
				'src/**/*.{spec,test}.ts',
				'src/**/*.d.ts',
				'src/routes/**', // +layout/+page shells; exercised by the AppShell boot tests
				'src/hooks*.ts',
				'src/lib/components/layout/app-boot-harness.ts' // test infrastructure
			],
			reporter: ['text', 'text-summary', 'html', 'json-summary'],
			// A ratchet: raise when coverage improves, never lower. Each sits about 1 point under the
			// measured figure (93.55 / 86.69 / 94.26 / 95.56), because browser specs race a little over
			// which branches they reach.
			thresholds: {
				statements: 92,
				branches: 85,
				functions: 93,
				lines: 94
			}
		},
		projects: [
			{
				extends: './vite.config.ts',
				// Component tests mount real UI, which pulls in bits-ui. Pre-bundling it
				// gives it its own copy of the Svelte client runtime, and a component
				// rendered by one instance can't read the other's context — Accordion
				// dies with "Cannot read properties of null". Serving it unbundled lets
				// its bare `svelte` imports resolve through the same deduped copy the app
				// uses. Only needed for tests; dev and build pre-bundle it normally.
				optimizeDeps: { exclude: ['bits-ui'] },
				test: {
					name: 'client',
					// Vitest finds a spec file's iframe by name and can get the previous file's, so a
					// first click or key press fails (vitest-dev/vitest#11876). Drop this once fixed.
					retry: { count: 1, condition: /Frame was detached|Cannot find "vitest-iframe"/ },
					browser: {
						enabled: true,
						provider: playwright(),
						// Browser mode defaults to a 414x896 iframe, which is below the
						// `appStore.isMobile` threshold (innerWidth < 1000) — so without this
						// every component test silently runs the mobile layout. Default to
						// desktop and let mobile tests opt in via `page.viewport()`.
						viewport: { width: 1280, height: 800 },
						// Vitest 5 made text locators exact by default. The specs were written
						// against substring matching (a hint inside "Label — hint", a label
						// inside a longer curve name), so keep it.
						locators: { exact: false },
						instances: [{ browser: 'chromium', headless: true }]
					},
					// Pins the UI language; the file says why.
					setupFiles: ['./src/test-setup.client.ts'],
					include: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			},

			{
				extends: './vite.config.ts',
				test: {
					name: 'server',
					environment: 'node',
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
				}
			}
		]
	}
});
