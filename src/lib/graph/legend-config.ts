import { getConfigValue } from '#lib/utils/config.js';
import type { LegendOffsets } from './legend-layout.js';

/** `VISUALIZATION.LABEL`, read with its defaults. The whole block is optional in config.js. */
export interface LegendConfig {
	/** The corner, a key of `GraphEngine.labelPosition`. */
	location: string;
	/** Only the keys the operator set; the rest default per corner (`legendCorner`). */
	offsets: LegendOffsets;
	/** In graph units, like the old `'14px'`. */
	textSize: number;
	/** The pointer readout's: `TEXT_SIZE` too, but its card is drawn for 12 where that is unset. */
	readoutTextSize: number;
	weight: string;
	maxRows: number;
}

export const DEFAULT_TEXT_SIZE = 11;
export const DEFAULT_READOUT_TEXT_SIZE = 12;
export const DEFAULT_MAX_ROWS = 8;

const read = (key: string) => getConfigValue(`VISUALIZATION.LABEL.${key}`);

/** A string or number from config, as text; undefined when unset or empty. */
function textAt(key: string): string | undefined {
	const raw = read(key);
	if (typeof raw === 'number') return String(raw);
	return typeof raw === 'string' && raw.trim() !== '' ? raw : undefined;
}

/** A number from config, which writes them as strings (`'44'`, `'12px'`); undefined when unset. */
function numberAt(key: string): number | undefined {
	const value = parseFloat(textAt(key) ?? '');
	return Number.isFinite(value) ? value : undefined;
}

/**
 * A text size in graph units: a bare number or `px`. Another unit (`em`, `%`)
 * has no meaning in graph units, so it reads as unset.
 */
export function pixelSize(text: string | undefined): number | undefined {
	return text !== undefined && /^\s*(\d+\.?\d*|\.\d+)\s*(px)?\s*$/i.test(text)
		? parseFloat(text)
		: undefined;
}

/** A number above 0, else `fallback`. */
const positive = (value: number | undefined, fallback: number) =>
	value !== undefined && value > 0 ? value : fallback;

export function readLegendConfig(): LegendConfig {
	const textSize = pixelSize(textAt('TEXT_SIZE'));
	return {
		location: textAt('LOCATION') ?? 'BOTTOM_LEFT',
		offsets: {
			left: numberAt('POSITION.LEFT'),
			right: numberAt('POSITION.RIGHT'),
			up: numberAt('POSITION.UP'),
			down: numberAt('POSITION.DOWN')
		},
		textSize: positive(textSize, DEFAULT_TEXT_SIZE),
		readoutTextSize: positive(textSize, DEFAULT_READOUT_TEXT_SIZE),
		weight: textAt('TEXT_WEIGHT') ?? '650',
		maxRows: Math.floor(positive(numberAt('MAX_ROWS'), DEFAULT_MAX_ROWS)) || DEFAULT_MAX_ROWS
	};
}
