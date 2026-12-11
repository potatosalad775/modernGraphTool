import prettier from 'eslint-config-prettier';
import path from 'node:path';
import { includeIgnoreFile } from '@eslint/compat';
import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import ts from 'typescript-eslint';
import { loadConfig } from '@sveltejs/load-config';

const svelteConfig = (await loadConfig('./', { traverse: false }))?.config;

const gitignorePath = path.resolve(import.meta.dirname, '.gitignore');

const testFiles = [
	'src/**/*.spec.ts',
	'src/**/*.fixtures.ts',
	'src/**/__fixtures__/**',
	'src/**/*-harness.ts',
	'src/test-setup.*.ts'
];

// Project rules, as lint. Each message names the fix, because the message is what the next
// contributor reads. A later block replaces a rule's options outright, so the blocks that add a
// restriction for one directory spread these lists rather than restate them.
const restrictedImports = {
	paths: [
		{
			name: 'svelte/store',
			message: 'Use runes: $state in a .svelte.ts module replaces a writable store.'
		},
		{
			name: 'svelte/transition',
			importNames: ['fly', 'slide'],
			message:
				'Use flyOrFade / slideOrFade from #lib/utils/motion.svelte.js: the reduced-motion CSS rule cannot reach a Svelte transition.'
		},
		{
			name: 'svelte/transition',
			importNames: ['scale', 'draw', 'crossfade'],
			message:
				'The reduced-motion CSS rule cannot reach a Svelte transition. Use fade, or add a wrapper beside flyOrFade in #lib/utils/motion.svelte.js.'
		},
		{
			name: 'svelte/animate',
			importNames: ['flip'],
			message:
				'The reduced-motion CSS rule cannot reach a Svelte animation. Add a wrapper beside flyOrFade in #lib/utils/motion.svelte.js that gives it no duration under reducedMotion().'
		},
		{
			name: 'svelte-sonner',
			importNames: ['toast'],
			message:
				'Import toast from #lib/services/toast.js: it keeps errors and warnings until dismissed and folds repeats.'
		}
	],
	patterns: [
		{
			regex: String.raw`^\.{1,2}/(.*/)?(static|defaults)/`,
			message:
				'static/ and defaults/ are operator-editable. fetch() the file at runtime: an import bakes a copy into the bundle and the edit an operator makes stops taking effect.'
		}
	]
};

// An effect that only copies one value into another: `$effect(() => { a = b; })`. Only a
// write to a variable counts: `document.title = x` or `el.scrollTop = y` reaches something
// outside the reactive graph, which is what an effect is for.
const mirrorWrite = "AssignmentExpression[left.type='Identifier']";
const effectCall =
	":matches(CallExpression[callee.name='$effect'], CallExpression[callee.object.name='$effect'])";
const mirrorMessage =
	'This effect only mirrors a value. Use $derived, or own the value where it is computed and pass it down as a prop.';

// A Tailwind palette class: a colour that does not follow the operator's theme.
const paletteClass = String.raw`\b(bg|text|border|ring|fill|stroke|from|to|via|outline|divide)-((zinc|gray|slate|stone|neutral|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}|white|black)\b`;
const paletteMessage =
	'Use a semantic token (bg-base-200, text-muted, border-line, border-accent, …) so an operator theme still applies. Tokens are in defaults/theme.css.';

// Every step of base-content the UI is drawn with has a name, so a class never spells one out.
const namedStep = String.raw`\b[a-z]+-base-content\/\d`;
const namedStepMessage =
	'Use the role token for this step of base-content: text-muted (/80), text-subtle (/60), line-subtle (/8), line (/15), line-strong (/20, a separator or a handle at rest), line-control (/50, the outline of a control, a slider track, a handle under the pointer), bg-fill (/10), bg-fill-subtle (/5). A new step gets a name in src/routes/layout.css first.';
// `duration-(--motion-fast)` is not matched: that class has no digit after the dash.
const rawDuration = String.raw`(^|\s)([a-z-]+:)*duration-\d`;
const rawDurationMessage =
	'Two durations: duration-(--motion-fast) for a change of state in place, duration-(--motion-slow) for something that travels or arrives. They are defined in src/routes/layout.css; a Svelte transition takes MOTION_FAST or MOTION_SLOW from #lib/utils/motion.svelte.js.';
const bareRounded = String.raw`(^|\s)([a-z-]+:)*rounded(\s|$)`;
const bareRoundedMessage =
	'Pick the radius by what the element is: rounded-md for a control, rounded-lg for a floating surface or a card, rounded-xl for a dialog, rounded-full for a pill.';
const focusRing = String.raw`(^|\s)focus:(ring|outline)`;
const focusRingMessage =
	'One focus ring: focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden. A focus: ring also shows on a mouse click.';
const pageLayer = String.raw`(^|\s)([a-z-]+:)*z-(40|50|60)(\s|$)`;
const pageLayerMessage =
	'A layer that covers the page comes from layerClass or floatingSurfaceClass in #lib/components/atoms/surface.js, so the order of scrim, popover and tooltip is decided in one place.';
const atoms = 'src/lib/components/atoms/**';
// A class in a string or in a template string: the two places a class list is written.
const classRule = (pattern, message, scope = {}) => [
	{ selector: `:matches(Literal, SvelteLiteral)[value=/${pattern}/]`, message, ...scope },
	{ selector: `TemplateElement[value.cooked=/${pattern}/]`, message, ...scope }
];
const rawInput = (types) =>
	`SvelteElement[name.name='input']:has(SvelteAttribute[key.name='type'] > SvelteLiteral[value=/^(${types})$/])`;

const shareParam = String.raw`[?&]share=`;
const scrimAlpha = String.raw`\b(bg|text|border|from|to|via)-scrim\/`;
const scriptUrl = String.raw`^\s*javascript:`;

// A store field with one writer. A write from anywhere else, a `bind:` included, is the bug.
const soleWriter = (store, field, writer, message) => ({
	selector:
		`:matches(AssignmentExpression > MemberExpression.left, UpdateExpression > MemberExpression.argument, SvelteDirective[kind='Binding'] > MemberExpression.expression)[object.name='${store}']` +
		(field ? `[property.name='${field}']` : ''),
	message,
	except: [writer]
});

// `except` names the files a rule skips, which is where the thing it bans is defined, and
// `only` the files it is limited to. ESLint's schema takes neither key: see `syntaxFor`.
const scopedSyntax = [
	{
		selector: `${effectCall} > ArrowFunctionExpression > ${mirrorWrite}`,
		message: mirrorMessage
	},
	{
		selector: `${effectCall} > ArrowFunctionExpression > BlockStatement[body.length=1] > ExpressionStatement > ${mirrorWrite}`,
		message: mirrorMessage
	},
	{
		selector:
			"NewExpression[callee.name='Worker']:not(:has(> CallExpression[callee.name='trustedScriptUrl']))",
		message:
			'Pass trustedScriptUrl(...) from #lib/utils/trusted-types.js: a plain string throws under the Trusted Types policy.'
	},
	{
		selector: "SvelteMustacheTag[kind='raw'] > :not(CallExpression[callee.name='trustedHtml'])",
		message:
			'{@html} takes trustedHtml(...) from #lib/utils/trusted-types.js, around operator config or the output of sanitizeHtml.'
	},
	{
		selector:
			"AssignmentExpression[left.property.name='src'][left.object.name=/script/i]:not([right.callee.name='trustedScriptUrl'])",
		message:
			"A script's src takes trustedScriptUrl(...) from #lib/utils/trusted-types.js: a plain string throws under the Trusted Types policy."
	},
	{
		selector: "CallExpression[callee.property.name='html'][arguments.length>0]",
		message:
			"d3's .html() is an HTML sink, which throws under the Trusted Types policy. Append nodes, or use .text()."
	},
	{
		selector: `:matches(Literal[value=/${shareParam}/], TemplateElement[value.cooked=/${shareParam}/])`,
		message:
			'Build a share link with buildShareUrl (another site) or buildQueryString (this one): over a thousand device names contain +, & or non-ASCII characters, and a raw slug breaks on them.',
		except: ['src/lib/services/aggregate-index-core.ts']
	},
	{
		selector:
			"CallExpression[callee.object.name='d3'][callee.property.name=/^select(All)?$/][arguments.0.value=/^#/]",
		message:
			'Pass the SVG element GraphContainer binds (bind:this) to graphEngine.init, never a d3 selector string for it.'
	},
	{
		selector:
			":matches(TemplateLiteral, BinaryExpression[operator='+']) > MemberExpression[property.name='dispSuffix']",
		message:
			'Use curveAddress (identity) or curveName (display) from #lib/utils/curve-name.js: they are the only composers of identifier + suffix.',
		except: ['src/lib/utils/curve-name.ts']
	},
	{
		selector:
			"LogicalExpression[operator='||'][left.operator='=='][left.left.property.name='channel'][left.right.raw='null'][right.left.property.name='channel']",
		message:
			'This union is effectiveFilters(filters, ch), or indexedEffectiveFilters, from #lib/utils/eq-channel.js.',
		except: ['src/lib/utils/eq-channel.ts']
	},
	{
		selector: String.raw`:matches(TemplateLiteral[quasis.0.value.raw='sample'], Literal[regex.pattern=/sample\(\\d/])`,
		message:
			'Build and parse a run key with sampleKey / parseSampleKey from #lib/utils/sample-key.js.',
		except: ['src/lib/utils/sample-key.ts']
	},
	{
		selector: 'MemberExpression[property.name=/^baseline(UUID|Mode)$/]',
		message:
			'Read the effective baseline (baseline.uuid / mode / channelData / modeFor) and change it with baseline.cycle / restoreFromURL. The raw fields stay set while the item is removed, so that undoing the removal brings the baseline back.',
		except: ['src/lib/graph/baseline.ts', 'src/lib/stores/graph-store.svelte.ts']
	},
	{
		selector: String.raw`ExportNamedDeclaration > VariableDeclaration > VariableDeclarator > CallExpression.init:matches([callee.name=/^\$(state|derived)$/], [callee.object.name=/^\$(state|derived)$/])`,
		message: 'Export a class instance (export const x = new XStore()) with $state fields.'
	},
	soleWriter(
		'eqStore',
		'isEnabled',
		'src/lib/stores/eq-store.svelte.ts',
		'Call eqStore.setEnabled: a direct write made during a momentary hold is reverted on release.'
	),
	soleWriter(
		'linkStore',
		null,
		'src/lib/services/link-service.svelte.ts',
		'link-service is the only writer of linkStore. Add a method there.'
	),
	soleWriter(
		'audioPlaybackStore',
		'isPlaying',
		'src/lib/services/audio-player-service.svelte.ts',
		'audio-player-service is the only writer of the playing flag. Call audioPlayerService.play() / pause() / stop(), or add a method there.'
	),
	{
		selector:
			'CallExpression[arguments.length=0][callee.property.name=/^(text|json|arrayBuffer|blob|formData)$/]',
		message:
			"A device's answer is read through readBoundedText, which caps it at 1 MB. Never response.text().",
		only: ['src/lib/device-peq/**/*.ts']
	},
	{
		selector: ':matches(ImportDeclaration, ImportExpression)',
		message:
			'Boot-bundle code reads this store. Keep it free of imports, or the audio engine follows it into the boot chunk.',
		only: ['src/lib/stores/audio-playback-store.svelte.ts']
	},
	{
		selector: effectCall,
		message:
			'A panel unmounts on every panel switch, and its effects stop with it. Put the reaction in a store, or in a service installed from AppShell.onMount.',
		only: ['src/lib/components/panels/**/*.svelte']
	},
	{
		selector: `:matches(Literal[value=/${scriptUrl}/i], SvelteLiteral[value=/${scriptUrl}/i], TemplateElement[value.cooked=/${scriptUrl}/i])`,
		message:
			'The CSP blocks a javascript: URL. Use a button with an onclick handler, or a real href.'
	},
	{
		selector: `:matches(Literal[value=/${scrimAlpha}/], SvelteLiteral[value=/${scrimAlpha}/], TemplateElement[value.cooked=/${scrimAlpha}/])`,
		message: '--color-scrim carries its own alpha, which an operator sets. Use bg-scrim as is.'
	},
	// The class can sit in a string, in a template string, or in a `class:name` directive, and
	// each keeps its text in a different place.
	{
		selector: `:matches(Literal, SvelteLiteral)[value=/${paletteClass}/]`,
		message: paletteMessage
	},
	{
		selector: `TemplateElement[value.cooked=/${paletteClass}/]`,
		message: paletteMessage
	},
	{
		selector: `SvelteDirective[kind='Class'][key.name.name=/${paletteClass}/]`,
		message: paletteMessage
	},
	...classRule(namedStep, namedStepMessage),
	...classRule(rawDuration, rawDurationMessage),
	...classRule(bareRounded, bareRoundedMessage),
	...classRule(focusRing, focusRingMessage),
	...classRule(pageLayer, pageLayerMessage, { except: [atoms] }),
	// The form atoms: one box, one height scale, one accent colour. A raw element opts out.
	{
		selector: "SvelteElement[name.name='select']",
		message:
			'Use NativeSelect from #lib/components/atoms (the system picker in the shared field box), or SelectMenu when the options need groups or a detail line.',
		except: [atoms]
	},
	{
		selector: rawInput('number'),
		message:
			'Use NumberField from #lib/components/atoms: it carries the field box, the height scale and the invalid state.',
		// Its fields need `bind:value`, which NumberField leaves out on purpose.
		except: [atoms, 'src/lib/components/features/GraphColorPicker.svelte']
	},
	{
		selector: rawInput('range|checkbox|radio'),
		message:
			'Use Slider, Checkbox or Radio from #lib/components/atoms, so the track, the thumb and the accent colour are the same everywhere.',
		except: [atoms]
	}
];

const bare = ({ selector, message }) => ({ selector, message });
const restrictedSyntax = scopedSyntax.filter((rule) => !rule.only).map(bare);
// A file under two scopes takes the later block's list whole. So the globs come first, and the
// list for a single file counts the `only` globs that cover it.
const syntaxScopes = [
	...new Set(scopedSyntax.flatMap((rule) => [...(rule.except ?? []), ...(rule.only ?? [])]))
].sort((a, b) => Number(b.includes('*')) - Number(a.includes('*')));
const covers = (glob, scope) => glob === scope || path.matchesGlob(scope, glob);
/** The syntax rules for one `except` or `only` scope. */
const syntaxFor = (scope) =>
	scopedSyntax
		.filter((rule) =>
			rule.only ? rule.only.some((glob) => covers(glob, scope)) : !rule.except?.includes(scope)
		)
		.map(bare);

/**
 * Bans imports from the named `src/lib` directories, by the `#lib/` alias or by a relative path.
 * @param {string[]} banned
 * @param {string} message
 * @param {string} [allowed] The one module under them that stays importable, as a regex.
 */
const withoutLayers = (banned, message, allowed) => ({
	...restrictedImports,
	patterns: [
		...restrictedImports.patterns,
		{
			regex:
				String.raw`^(#lib/|(\.\./)+)` +
				(allowed ? `(?!${allowed}$)` : '') +
				`(${banned.join('|')})/`,
			message
		}
	]
});

const utilsImports = withoutLayers(
	['stores', 'services', 'graph', 'components'],
	'utils/ is the bottom layer: pure helpers that take their input as arguments. Code that reads a store is a service. A type both layers need lives in types/.'
);
const servicesImports = withoutLayers(
	['components'],
	'Services sit below components. A component calls the service, or the service writes a store the component reads.',
	String.raw`components/panels/lazy-panels\.js`
);

// Value imports that would pull a lazy package into the boot bundle. A type import is erased,
// and import() is the way in.
const bridgeMessage =
	'Keeps the device bridge and the eqcaps client out of the boot bundle. Reach them through import().';
const lazyImports = {
	paths: [
		{
			name: '@potatosalad775/turboeq',
			allowTypeImports: true,
			message:
				'Import only types from turboEQ outside the worker: a value import pulls TurboEQ.load() into the main build, and Vite emits both wasm files as orphans.'
		},
		{
			name: 'music-metadata',
			allowTypeImports: true,
			message:
				'Call readAudioTags from #lib/utils/audio-file.js: it loads the tag reader with import(), and a value import puts the reader in the chunk that imports it.'
		}
	],
	patterns: [
		{
			regex: String.raw`workers/autoeq(-engine|\.worker)`,
			message: 'Call runAutoEQInWorker from autoeq-client.js: the engine runs only in the worker.'
		},
		{
			regex: String.raw`^(@potatosalad775/eqcaps-(device-bridge|client)(/.*)?|(#lib/|(\.\.?/)+)(.*/)?(device-peq/(connect|network)|services/eqcaps-client|eqcaps-client)\.js)$`,
			allowTypeImports: true,
			message: bridgeMessage
		}
	]
};
const lazyFiles = [
	'src/lib/device-peq/connect.ts',
	'src/lib/device-peq/network.ts',
	'src/lib/services/eqcaps-client.ts'
];

/** A restricted-imports option without the named path: for the module that wraps it. */
const exceptPath = (options, name) => ({
	...options,
	paths: options.paths.filter((entry) => entry.name !== name)
});

export default defineConfig(
	includeIgnoreFile(gitignorePath),
	{
		// The root .gitignore anchors its output patterns (`/build`, `/dist`), so it does not
		// cover the docs site's generated output, and includeIgnoreFile only reads the root
		// file. Without this, linting after a docs build walks into minified bundles.
		ignores: ['docs/dist/**', 'docs/.astro/**', 'site-template/config-cdn-mode.js']
	},
	js.configs.recommended,
	ts.configs.recommended,
	{
		// The strict presets for production code. They sit before the Svelte
		// configs, which have to win for .svelte files: the presets set typescript-eslint's
		// parser, and placed after them it replaces Svelte's and every .svelte file fails to parse.
		files: ['src/**/*.ts', 'src/**/*.svelte'],
		ignores: testFiles,
		extends: [ts.configs.strictTypeChecked, ts.configs.stylisticTypeChecked],
		rules: {
			eqeqeq: ['error', 'always', { null: 'ignore' }],
			complexity: ['error', 15],
			// A number in a template string prints as written; the preset's ban is aimed at
			// objects and nullish values, which stay banned.
			'@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
			// `onclick={() => store.close()}` is the idiom for a handler whose result nobody reads.
			'@typescript-eslint/no-confusing-void-expression': ['error', { ignoreArrowShorthand: true }],
			// An `async` method that awaits nothing is how an implementation of a Promise-returning
			// interface turns a synchronous throw into a rejection its caller's `.catch` sees.
			'@typescript-eslint/require-await': 'off',
			// Its fix is to write `!`, which `no-non-null-assertion` bans below.
			'@typescript-eslint/non-nullable-type-assertion-style': 'off',
			// `name.trim() || fallback` means an empty string falls back too, which `??` would not do.
			'@typescript-eslint/prefer-nullish-coalescing': [
				'error',
				{ ignorePrimitives: { string: true } }
			]
		}
	},
	{
		// typescript-eslint's program cannot read `.svelte` modules, so a component's props and
		// the types its module script exports reach these rules as `any`: every callback passed
		// to a child component would be flagged with nothing unsafe in it.
		files: ['src/**/*.svelte'],
		rules: {
			'@typescript-eslint/no-unsafe-argument': 'off',
			'@typescript-eslint/no-unsafe-assignment': 'off',
			'@typescript-eslint/no-unsafe-call': 'off',
			'@typescript-eslint/no-unsafe-member-access': 'off',
			'@typescript-eslint/no-unsafe-return': 'off'
		}
	},
	svelte.configs.recommended,
	prettier,
	svelte.configs.prettier,
	{
		languageOptions: {
			globals: { ...globals.browser, ...globals.node },
			parserOptions: {
				// Anchored explicitly, not left to inference: ESLint 10 resolves the config
				// from each linted file, so a root run also loads docs/eslint.config.js, and
				// each config registers a candidate `tsconfigRootDir`. Two candidates on one
				// typescript-eslint instance turn every unanchored parse into a 0:0 error.
				tsconfigRootDir: import.meta.dirname
			}
		},
		rules: {
			// typescript-eslint strongly recommend that you do not use the no-undef lint rule on TypeScript projects.
			// see: https://typescript-eslint.io/troubleshooting/faqs/eslint/#i-get-errors-from-the-no-undef-rule-about-global-variables-not-being-defined-even-though-there-are-no-typescript-errors
			'no-undef': 'off',
			// Allow _-prefixed vars used solely for Svelte reactive subscriptions
			'@typescript-eslint/no-unused-vars': [
				'warn',
				{ argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
			]
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				projectService: true,
				// Anchors `projectService` at the repo root. It belongs under
				// `parserOptions` — ESLint 10 rejects an unknown key directly on
				// `languageOptions` and refuses to run at all.
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.svelte'],
				parser: ts.parser,
				svelteConfig
			}
		},
		rules: {
			// `let { open = $bindable(false) } = $props()` reads as a dead initializer to this
			// rule, but the default is what Svelte hands the component when the prop is omitted.
			'no-useless-assignment': 'off'
		}
	},
	{
		// Type-aware rules for the app. The block above gives only Svelte files type information;
		// this extends it to every .ts file under src/. A promise nobody awaits or catches turns a
		// rejection into an unhandled one, and a promise-returning callback in a void slot (an
		// event handler, a timer) drops its rejection the same way.
		// `no-unnecessary-condition` trusts the types, so data from outside them (operator config,
		// fetched JSON, storage, DOM reads, an index that can miss) is typed `| undefined` where it
		// enters, and the guard on it stays.
		files: ['src/**/*.ts', 'src/**/*.svelte'],
		languageOptions: {
			parserOptions: { projectService: true }
		},
		rules: {
			'@typescript-eslint/no-floating-promises': 'error',
			'@typescript-eslint/no-misused-promises': 'error',
			'@typescript-eslint/await-thenable': 'error',
			'@typescript-eslint/no-unnecessary-condition': 'error',
			'@typescript-eslint/no-non-null-assertion': 'error'
		}
	},
	{
		files: ['src/**/*.ts', 'src/**/*.svelte'],
		ignores: testFiles,
		rules: {
			'no-restricted-imports': ['error', restrictedImports],
			'no-restricted-syntax': ['error', ...restrictedSyntax],
			// The shipped CSP has no 'unsafe-eval'.
			'no-eval': 'error',
			'no-restricted-properties': [
				'error',
				...['innerHTML', 'outerHTML', 'insertAdjacentHTML'].map((property) => ({
					property,
					message:
						'Build nodes or set textContent: a string at an HTML sink throws under the Trusted Types policy.'
				})),
				{
					property: 'getSubStringLength',
					message:
						'Measure between getStartPositionOfChar and getEndPositionOfChar, as fitText does: WebKit stops getSubStringLength at the first <tspan>.'
				},
				{
					// No `object`: window.crypto, globalThis.crypto and a worker's self.crypto are the same call.
					property: 'randomUUID',
					message:
						'Use randomUuid() from #lib/utils/uuid.js: crypto.randomUUID is missing on a page served over plain HTTP.'
				}
			],
			'max-lines': ['error', { max: 1000, skipBlankLines: true, skipComments: true }]
		}
	},
	{
		// The restricted-syntax rule above is the precise one: it allows `{@html trustedHtml(...)}`
		// and nothing else, where this rule would need a disable comment at every site.
		files: ['src/**/*.svelte'],
		rules: {
			'svelte/no-at-html-tags': 'off',
			// A button without a type submits the form around it. The atoms set one.
			'svelte/button-has-type': 'error'
		}
	},
	{
		files: ['src/lib/workers/**/*.ts'],
		ignores: testFiles,
		rules: {
			'no-restricted-imports': [
				'error',
				withoutLayers(
					['stores', 'services', 'graph', 'components'],
					'Worker code runs without the app: take the data as a message, since importing app state pulls the Svelte runtime into the worker chunk.'
				)
			]
		}
	},
	{
		files: ['src/lib/stores/**/*.ts'],
		ignores: testFiles,
		rules: {
			'no-restricted-imports': [
				'error',
				withoutLayers(
					['services', 'components'],
					'Stores sit below services and components. Move the logic into a service that writes the store.'
				)
			]
		}
	},
	{
		files: ['src/lib/device-peq/**/*.ts'],
		ignores: testFiles,
		rules: {
			'no-restricted-imports': [
				'error',
				withoutLayers(['components'], 'device-peq is UI-free. Pass what it needs as an argument.')
			]
		}
	},
	{
		files: ['src/lib/utils/**/*.ts'],
		ignores: testFiles,
		rules: {
			'no-restricted-imports': ['error', utilsImports]
		}
	},
	{
		// The EQ overlay edits bands, and every band edit goes through eqCommands so that it
		// lands in the undo history.
		files: ['src/lib/graph/**/*.ts'],
		ignores: testFiles,
		rules: {
			'no-restricted-imports': [
				'error',
				withoutLayers(
					['services', 'components'],
					'The graph engine draws from stores. Only eq-commands.js may be imported from services, and nothing from components.',
					String.raw`services/eq-commands\.js`
				)
			]
		}
	},
	{
		// initial-load starts the Equalizer panel's download when a deployment opens on it.
		files: ['src/lib/services/**/*.ts'],
		ignores: testFiles,
		rules: {
			'no-restricted-imports': ['error', servicesImports]
		}
	},
	...syntaxScopes.map((scope) => ({
		files: [scope],
		ignores: testFiles,
		rules: { 'no-restricted-syntax': ['error', ...syntaxFor(scope)] }
	})),
	{
		files: ['src/lib/utils/motion.svelte.ts'],
		rules: { 'no-restricted-imports': ['error', exceptPath(utilsImports, 'svelte/transition')] }
	},
	{
		files: ['src/lib/services/toast.ts'],
		rules: { 'no-restricted-imports': ['error', exceptPath(servicesImports, 'svelte-sonner')] }
	},
	{
		files: ['src/**/*.ts', 'src/**/*.svelte'],
		ignores: [...testFiles, 'src/lib/workers/**', ...lazyFiles],
		rules: { '@typescript-eslint/no-restricted-imports': ['error', lazyImports] }
	},
	{
		// Inside the directory the two modules are a sibling path away.
		files: ['src/lib/device-peq/**/*.ts'],
		ignores: [...testFiles, ...lazyFiles],
		rules: {
			'@typescript-eslint/no-restricted-imports': [
				'error',
				{
					...lazyImports,
					patterns: [
						...lazyImports.patterns,
						{
							regex: String.raw`^\./(connect|network)\.js$`,
							allowTypeImports: true,
							message: bridgeMessage
						}
					]
				}
			]
		}
	},
	{
		// Tests read back what they just set up, and a wrong `!` there fails the test rather
		// than a user's page.
		files: testFiles,
		rules: {
			'@typescript-eslint/no-non-null-assertion': 'off'
		}
	},
	{
		// The docs site's Svelte components are Astro islands, not SvelteKit routes.
		// `resolve()` is a SvelteKit import that does not exist there, and these links
		// are built from `import.meta.env.BASE_URL` instead.
		files: ['docs/src/**/*.svelte'],
		rules: {
			'svelte/no-navigation-without-resolve': 'off'
		}
	},
	{
		// The docs site's config migration tool parses arbitrary operator-authored
		// config.js / phone_book.json. Their shape is unknown until it has been
		// validated, so `any` is the honest annotation there.
		files: ['docs/src/utils/**'],
		rules: {
			'@typescript-eslint/no-explicit-any': 'off'
		}
	}
);
