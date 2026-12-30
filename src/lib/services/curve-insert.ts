import {
	isTargetType,
	type Channel,
	type FRDataType,
	type FRDataObject,
	type FRColors,
	type ParsedFRData,
	type FRInputMetadata
} from '#lib/types/data-types.js';
import { frStore } from '#lib/stores/fr-store.svelte.js';
import { commandHistory } from './command-history.svelte.js';
import { AddFRDataCommand } from './commands.js';
import { curveDataFromRaw } from './curve-data.js';
import { nextTargetDash } from '#lib/graph/line-styles.js';
import { getConfigValue } from '#lib/utils/config.js';
import { randomUuid } from '#lib/utils/uuid.js';
import {
	nextCurveColor,
	parseOklch,
	tryParseOklch,
	isMutedTargetShade,
	formatOklch,
	resolveCurvePalette
} from '#lib/utils/curve-palette.js';

/**
 * Defaults a new curve gets when it lands in `frStore`, and the raw-insert path built on them.
 * Shared by `DataProvider` (add / insert) and `eqCurve` (a frozen EQ curve), which cannot import
 * each other: `DataProvider` calls `eqCurve.rebuild()`.
 */

export function getChannelValue(sourceType: FRDataType, available: Channel[]): Channel[] {
	const phoneCount = [...frStore.entries.values()].filter((e) => e.type === 'phone').length;
	if (sourceType !== 'phone') return ['AVG'];
	if (phoneCount < 1) return available.filter((ch) => ch !== 'AVG');
	return available.includes('AVG') ? ['AVG'] : [available[0]];
}

/**
 * `field`, as `read` understands it, of the first entry written for `identifier` in a per-target
 * `TRACE_STYLING` list that has a usable one. An operator may write the name with or without the
 * ` Target` suffix the identifier carries.
 */
function targetStyleValue<T>(
	key: string,
	field: string,
	identifier: string,
	read: (value: unknown) => T | undefined
): T | undefined {
	const list = getConfigValue(key);
	if (!Array.isArray(list)) return undefined;
	for (const entry of list as unknown[]) {
		if (typeof entry !== 'object' || entry === null) continue;
		const { name, [field]: value } = entry as Record<string, unknown>;
		if (typeof name !== 'string') continue;
		if ((name.endsWith(' Target') ? name : name + ' Target') !== identifier) continue;
		const usable = read(value);
		if (usable !== undefined) return usable;
	}
	return undefined;
}

/**
 * `identifier` picks a target's `TRACE_STYLING.TARGET_TRACE_COLOR` entry. Without one a target
 * takes the next muted shade that no curve on the graph is using.
 */
export function getColorForType(sourceType: FRDataType, identifier?: string): FRColors {
	if (sourceType === 'target' && identifier) {
		const color = targetStyleValue(
			'TRACE_STYLING.TARGET_TRACE_COLOR',
			'color',
			identifier,
			(value) =>
				typeof value === 'string' ? (tryParseOklch(value.trim()) ?? undefined) : undefined
		);
		if (color) return { AVG: formatOklch(...color) };
	}

	const used = [...frStore.entries.values()].flatMap((e) =>
		[e.colors.AVG, e.colors.L, e.colors.R].filter(
			(c): c is string =>
				c !== undefined &&
				c !== '' &&
				(sourceType === 'target' || !isTargetType(e) || !isMutedTargetShade(c))
		)
	);
	const palette = getConfigValue('TRACE_STYLING.CURVE_COLOR_PALETTE') as string[] | undefined;
	const randomize = Boolean(getConfigValue('TRACE_STYLING.CURVE_COLOR_PALETTE_RANDOMIZE'));
	const base = nextCurveColor(used, resolveCurvePalette(palette, randomize), {
		isTarget: sourceType === 'target'
	});

	if (sourceType === 'target') return { AVG: base };

	const [L, C, H] = parseOklch(base);
	return {
		L: formatOklch(L, C, (H - 10 + 360) % 360),
		R: formatOklch(L, C, (H + 10) % 360),
		AVG: base
	};
}

export function getDashForType(sourceType: FRDataType, identifier: string): string {
	if (sourceType !== 'target') return '1 0';
	const used = [...frStore.entries.values()].filter(isTargetType).map((e) => e.dash);
	return configuredTargetDash(identifier) ?? nextTargetDash(used);
}

/**
 * The dash the site sets for a target in `TRACE_STYLING.TARGET_TRACE_DASH`, if it sets one. A
 * blank `dash`, as the config editor's new row has, sets none.
 */
export function configuredTargetDash(identifier: string): string | undefined {
	return targetStyleValue('TRACE_STYLING.TARGET_TRACE_DASH', 'dash', identifier, (value) =>
		typeof value === 'string' || Number.isFinite(value)
			? String(value).trim() || undefined
			: undefined
	);
}

/**
 * Process `rawData` with the graph's current params and add it to `frStore` as an undoable
 * `inserted-*` curve. It has no runs, so its raw cache is the channels alone.
 */
export function insertRawCurve(
	sourceType: FRDataType,
	identifier: string,
	rawData: ParsedFRData,
	inputMetadata: FRInputMetadata
): void {
	const type = `inserted-${sourceType}` as FRDataType;
	const { channels: processed, unadjustedChannels } = curveDataFromRaw({ channels: rawData }, type);
	const channels = Object.keys(processed) as Channel[];

	const frObject: FRDataObject = {
		uuid: randomUuid(),
		type,
		identifier,
		...(inputMetadata.dispName && { dispName: inputMetadata.dispName }),
		channels: processed,
		...(unadjustedChannels && { unadjustedChannels }),
		dispChannel: inputMetadata.dispChannel ?? getChannelValue(sourceType, channels),
		dispSuffix: inputMetadata.dispSuffix ?? '(Inserted)',
		colors: getColorForType(sourceType, identifier),
		dash: getDashForType(sourceType, identifier),
		_rawData: { channels: rawData }
	};

	commandHistory.execute(new AddFRDataCommand(frObject), frStore);
}
