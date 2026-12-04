/**
 * `scripts/bench-autoeq/run.mjs` measures the shipped AutoEQ modules, not copies: plain Node
 * strips the types and `ts-hooks.mjs` resolves `#lib/`. That holds only while these modules and
 * everything they import stay free of `$app/` and Svelte runes. `utils/config.ts` is the import
 * that would break it, which is why the harness averages channels itself instead of going
 * through `fr-parser`.
 */
import { execFileSync } from 'node:child_process';
import { describe, it, expect } from 'vitest';

const HOOKS = new URL('../../../scripts/bench-autoeq/ts-hooks.mjs', import.meta.url).href;

describe('the AutoEQ benchmark harness', () => {
	it('imports the shipped engine under plain Node', () => {
		const script = `
			import { register } from 'node:module';
			register(${JSON.stringify(HOOKS)});
			const { runAutoEq } = await import('#lib/workers/autoeq-engine.js');
			const { planBands } = await import('#lib/workers/autoeq-request.js');
			const { DataProcessor } = await import('#lib/utils/data-processor.js');
			console.log(typeof runAutoEq, typeof planBands, typeof DataProcessor.processChannels);
		`;
		const out = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'pipe']
		});

		expect(out.trim()).toBe('function function function');
	}, 30_000);
});
