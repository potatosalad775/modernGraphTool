import { describe, it, expect, beforeEach } from 'vitest';
import { configEditor } from './config-store.svelte';
import { createDefaultConfig } from '../../../utils/configDefaults';
import {
	formStateToConfigString,
	parseV2Config,
	configToFormState
} from '../../../utils/configConverter';

describe('the config editor store', () => {
	beforeEach(() => configEditor.reset());

	it('round-trips deep in-place mutations of every shape a section performs', () => {
		const c = configEditor.config;

		c.NORMALIZATION.HZ_VALUE = 1000; // nested scalar
		c.INITIAL_PHONES.push('Moondrop Aria 2'); // array push
		c.LANGUAGE.LANGUAGE_LIST.push(['ja', '日本語']); // nested tuple array
		c.TARGET_CUSTOMIZER_ENABLED = true; // optional-section toggle
		c.TARGET_CUSTOMIZER.FILTERS[0].description = 'added'; // optional key added
		c.TARGET_CUSTOMIZER.FILTERS[1].min = -3; // optional number, kept when 0 or negative
		c.TARGET_CUSTOMIZER.FILTERS[1].max = 0;
		c.TARGET_CUSTOMIZER.FILTER_PRESET[0].filter.bass = 9.5; // Record<string, number>
		c.WATERMARK.splice(0, 1); // array removal

		const back = configToFormState(parseV2Config(formStateToConfigString(c)));

		expect(back.NORMALIZATION.HZ_VALUE).toBe(1000);
		expect(back.INITIAL_PHONES).toEqual(['Moondrop Aria 2']);
		expect(back.LANGUAGE.LANGUAGE_LIST).toContainEqual(['ja', '日本語']);
		expect(back.TARGET_CUSTOMIZER.FILTERS[0].description).toBe('added');
		expect(back.TARGET_CUSTOMIZER.FILTERS[1]).toMatchObject({ min: -3, max: 0 });
		expect(back.TARGET_CUSTOMIZER.FILTER_PRESET[0].filter.bass).toBe(9.5);
		expect(back.WATERMARK).toEqual([]);
	});

	it('load() and reset() swap the whole tree without stale reads', () => {
		const imported = createDefaultConfig();
		imported.VISUALIZATION.RIG_DESCRIPTION = 'Measured with 5128';
		configEditor.load(imported);
		expect(configEditor.config.VISUALIZATION.RIG_DESCRIPTION).toBe('Measured with 5128');

		configEditor.reset();
		expect(configEditor.config.VISUALIZATION.RIG_DESCRIPTION).toBe(
			'Measured with IEC 60318-4 (711)'
		);
	});
});
