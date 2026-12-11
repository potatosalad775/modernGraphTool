/**
 * Curve color palette utilities.
 *
 * Picks the next color for a graph curve in two tiers:
 *  1. A curated palette (operator-configured or Okabe-Ito default).
 *  2. OKLCH golden-angle generation with farthest-point sampling against
 *     all already-used colors.
 *
 * All public output is an `oklch(L C H)` string. Inputs may be hex, oklch, hsl,
 * or rgb — anything that resolves through the browser is normalized to OKLCH
 * via a sRGB → OKLab pipeline (Björn Ottosson's reference math).
 */

const OKABE_ITO_HEX = [
	'#0072B2',
	'#E69F00',
	'#009E73',
	'#CC79A7',
	'#56B4E9',
	'#D55E00',
	'#F0E442'
] as const;

const GOLDEN_ANGLE_DEG = 137.508;
const DEFAULT_GEN_L = 0.68;
const DEFAULT_GEN_C = 0.16;
const PALETTE_DEDUP_THRESHOLD = 0.1;

// ── OKLCH ↔ sRGB conversion (Björn Ottosson) ────────────────────────────────

function srgbToLinear(c: number): number {
	return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(c: number): number {
	return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
}

function linearRgbToOklab(r: number, g: number, b: number): [number, number, number] {
	const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
	const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
	const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
	const l_ = Math.cbrt(l);
	const m_ = Math.cbrt(m);
	const s_ = Math.cbrt(s);
	return [
		0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
		1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
		0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_
	];
}

function oklabToLinearRgb(L: number, a: number, b: number): [number, number, number] {
	const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
	const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
	const s_ = L - 0.0894841775 * a - 1.291485548 * b;
	const l = l_ ** 3;
	const m = m_ ** 3;
	const s = s_ ** 3;
	return [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
	];
}

function oklabToOklch(L: number, a: number, b: number): [number, number, number] {
	const C = Math.hypot(a, b);
	let H = (Math.atan2(b, a) * 180) / Math.PI;
	if (H < 0) H += 360;
	return [L, C, H];
}

function oklchToOklab(L: number, C: number, H: number): [number, number, number] {
	const rad = (H * Math.PI) / 180;
	return [L, C * Math.cos(rad), C * Math.sin(rad)];
}

// ── Public conversion helpers ──────────────────────────────────────────────

export function hexToOklch(hex: string): [number, number, number] {
	const h = hex.replace(/^#/, '');
	const full =
		h.length === 3
			? h
					.split('')
					.map((c) => c + c)
					.join('')
			: h;
	const r = srgbToLinear(parseInt(full.slice(0, 2), 16) / 255);
	const g = srgbToLinear(parseInt(full.slice(2, 4), 16) / 255);
	const b = srgbToLinear(parseInt(full.slice(4, 6), 16) / 255);
	const [L, a, bLab] = linearRgbToOklab(r, g, b);
	return oklabToOklch(L, a, bLab);
}

export function oklchToHex(L: number, C: number, H: number): string {
	const [LL, a, b] = oklchToOklab(L, C, H);
	const [lr, lg, lb] = oklabToLinearRgb(LL, a, b);
	const toHex = (c: number) => {
		const v = Math.max(0, Math.min(1, linearToSrgb(c)));
		return Math.round(v * 255)
			.toString(16)
			.padStart(2, '0');
	};
	return `#${toHex(lr)}${toHex(lg)}${toHex(lb)}`;
}

export function formatOklch(L: number, C: number, H: number): string {
	const rL = Math.round(L * 1000) / 1000;
	const rC = Math.round(C * 1000) / 1000;
	// Wrap after rounding: anything from 359.95 up would otherwise print as 360.
	const rH = (Math.round(H * 10) / 10) % 360;
	return `oklch(${rL} ${rC} ${rH})`;
}

// L may be written as a percentage (`oklch(98% …)`), which is how theme.css spells it.
const OKLCH_RE = /oklch\(\s*([0-9.+-]+)(%?)\s+([0-9.+-]+)\s+([0-9.+-]+)/i;

export function parseOklch(color: string): [number, number, number] {
	const m = OKLCH_RE.exec(color);
	if (m) {
		const L = parseFloat(m[1]);
		return [m[2] ? L / 100 : L, parseFloat(m[3]), parseFloat(m[4])];
	}
	if (color.startsWith('#')) return hexToOklch(color);
	// Fallback: round-trip through a canvas for hsl()/rgb()/named colors.
	const hex = anyColorToHex(color);
	return hex ? hexToOklch(hex) : [DEFAULT_GEN_L, DEFAULT_GEN_C, 0];
}

/**
 * {@link parseOklch} for a string an operator typed: `null` instead of a stand-in color when it
 * is not an opaque color this module can read (a misspelling, a short hex, an alpha, `color()`).
 */
export function tryParseOklch(color: string): [number, number, number] | null {
	let parsed: [number, number, number] | null = null;
	if (OKLCH_RE.test(color)) parsed = parseOklch(color);
	else if (color.startsWith('#')) {
		if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color)) parsed = hexToOklch(color);
	} else {
		const hex = anyColorToHex(color, true);
		if (hex) parsed = hexToOklch(hex);
	}
	return parsed?.every(Number.isFinite) ? parsed : null;
}

/** `strict` tells a string the canvas rejected from black, which reads back the same. */
function anyColorToHex(color: string, strict = false): string | null {
	if (typeof document === 'undefined') return null;
	const ctx = document.createElement('canvas').getContext('2d');
	if (!ctx) return null;
	ctx.fillStyle = '#000';
	ctx.fillStyle = color;
	const v = ctx.fillStyle;
	if (typeof v !== 'string' || !v.startsWith('#')) return null;
	if (strict && v === '#000000') {
		ctx.fillStyle = '#fff';
		ctx.fillStyle = color;
		if (ctx.fillStyle !== v) return null;
	}
	return v;
}

// ── Distance ───────────────────────────────────────────────────────────────

function oklabDistance(a: [number, number, number], b: [number, number, number]): number {
	const [L1, a1, b1] = oklchToOklab(...a);
	const [L2, a2, b2] = oklchToOklab(...b);
	return Math.hypot(L1 - L2, a1 - a2, b1 - b2);
}

// ── Default palette (lazy-converted) ───────────────────────────────────────

let _okabeItoOklch: [number, number, number][] | null = null;
function okabeItoOklch(): [number, number, number][] {
	_okabeItoOklch ??= OKABE_ITO_HEX.map(hexToOklch);
	return _okabeItoOklch;
}

// ── Palette resolution (with optional once-per-session shuffle) ─────────────

let _shuffledPalette: { sourceKey: string; shuffled: string[] } | null = null;

export function resolveCurvePalette(
	palette: string[] | undefined,
	randomize: boolean
): string[] | undefined {
	if (!palette || palette.length === 0) return palette;
	if (!randomize) return palette;
	const sourceKey = palette.join('|');
	if (_shuffledPalette?.sourceKey === sourceKey) {
		return _shuffledPalette.shuffled;
	}
	const shuffled = palette.slice();
	for (let i = shuffled.length - 1; i > 0; i--) {
		const j = Math.floor(Math.random() * (i + 1));
		[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
	}
	_shuffledPalette = { sourceKey, shuffled };
	return shuffled;
}

// ── Readable lightness ─────────────────────────────────────────────────────

/**
 * Curve lightness that stays legible against the graph background: mid-dark
 * on a light background, mid-light on a dark one. Without a known background
 * (no DOM) the band stays around the default generation lightness.
 */
export function readableLightnessBand(backgroundL?: number): [number, number] {
	if (backgroundL === undefined || !Number.isFinite(backgroundL)) return [0.6, 0.75];
	return backgroundL >= 0.5 ? [0.45, 0.7] : [0.65, 0.88];
}

/**
 * OKLCH lightness of the surface curves are drawn on: `--color-graph-bg`, or
 * `--color-base-100` behind it when the graph background is transparent (the
 * shipped default). Read live, so it follows the theme toggle and operator themes.
 */
export function graphBackgroundLightness(): number | undefined {
	if (typeof document === 'undefined') return undefined;
	const style = getComputedStyle(document.documentElement);
	let bg = style.getPropertyValue('--color-graph-bg').trim();
	if (!bg || bg === 'transparent') bg = style.getPropertyValue('--color-base-100').trim();
	return bg ? parseOklch(bg)[0] : undefined;
}

function inSrgbGamut(L: number, C: number, H: number): boolean {
	const eps = 1e-4;
	return oklabToLinearRgb(...oklchToOklab(L, C, H)).every((c) => c >= -eps && c <= 1 + eps);
}

/** Lower chroma until the color fits sRGB, so the hex field shows what is drawn. */
function fitChroma(L: number, C: number, H: number): number {
	let c = C;
	while (c > 0 && !inSrgbGamut(L, c, H)) c = Math.max(0, c - 0.005);
	return c;
}

// ── runShade ───────────────────────────────────────────────────────────────

const RUN_L_STEP = 0.06;
const RUN_L_SPAN = 0.24;
const RUN_L_RANGE: [number, number] = [0.35, 0.9];
const RUN_SHADE_CACHE_MAX = 512;
const _runShades = new Map<string, string>();

/**
 * The color of run `index` in a sample set of `count` runs drawn in `base`: the
 * same hue, on a lightness ramp centred on the base (first run darkest). Hue is
 * left alone because it already tells L from R and one device from the next.
 * The ramp is capped at {@link RUN_L_SPAN}, so past five runs the steps shrink
 * instead of the ends washing out. A single run keeps `base` as written.
 */
export function runShade(base: string, index: number, count: number): string {
	if (count < 2) return base;
	const cacheKey = `${base}|${index}|${count}`;
	const cached = _runShades.get(cacheKey);
	if (cached) return cached;

	const [L, C, H] = parseOklch(base);
	const span = Math.min(RUN_L_SPAN, RUN_L_STEP * (count - 1));
	const [minL, maxL] = RUN_L_RANGE;
	// Slide the ramp back inside the range rather than squash it against one end.
	const low = Math.max(minL, Math.min(maxL - span, L - span / 2));
	const shadeL = low + (span * index) / (count - 1);
	const shade = formatOklch(shadeL, fitChroma(shadeL, C, H), H);

	if (_runShades.size >= RUN_SHADE_CACHE_MAX) _runShades.clear();
	_runShades.set(cacheKey, shade);
	return shade;
}

// ── randomCurveColor ───────────────────────────────────────────────────────

export interface RandomCurveColorOptions {
	/** The curve's own color — never picked again on the next click. */
	current?: string;
	/** Colors of the other curves on the graph, avoided while anything else is free. */
	used?: string[];
	/** OKLCH lightness of the graph background; see {@link graphBackgroundLightness}. */
	backgroundL?: number;
}

const RANDOM_MIN_DIST = 0.12;
const RANDOM_CANDIDATES = 48;
const RANDOM_C_RANGE: [number, number] = [0.1, 0.19];

/**
 * Pick a random color for the color-picker "Random" button.
 *
 * Unlike {@link nextCurveColor} (deterministic auto-assignment on add), this
 * returns a fresh random pick on every call, avoiding `current` and `used` by
 * OKLab distance rather than by string, since palette entries come in any notation:
 *  - With a configured palette: a random entry far enough from all of them.
 *    The operator's entries are used as written — no lightness clamp.
 *  - Otherwise, or once every palette entry is taken: a random color across
 *    lightness, chroma and hue, within {@link readableLightnessBand}.
 *
 * Output is always an `oklch(L C H)` string.
 */
export function randomCurveColor(palette?: string[], opts: RandomCurveColorOptions = {}): string {
	const avoid = [...(opts.current ? [opts.current] : []), ...(opts.used ?? [])].map(parseOklch);
	const minDist = (c: [number, number, number]) =>
		avoid.length ? Math.min(...avoid.map((a) => oklabDistance(c, a))) : Infinity;

	if (palette && palette.length > 0) {
		const free = palette.map(parseOklch).filter((c) => minDist(c) > PALETTE_DEDUP_THRESHOLD);
		if (free.length > 0) return formatOklch(...free[Math.floor(Math.random() * free.length)]);
	}

	// Take the first random candidate clear of everything in use; if none is,
	// the farthest one seen. Stopping at the first keeps picks varied — always
	// taking the farthest would bounce between near-complementary colors.
	const [minL, maxL] = readableLightnessBand(opts.backgroundL);
	const [minC, maxC] = RANDOM_C_RANGE;
	let best: [number, number, number] | null = null;
	let bestDist = -Infinity;
	for (let i = 0; i < RANDOM_CANDIDATES; i++) {
		const L = minL + Math.random() * (maxL - minL);
		const H = Math.random() * 360;
		const candidate: [number, number, number] = [
			L,
			fitChroma(L, minC + Math.random() * (maxC - minC), H),
			H
		];
		const d = minDist(candidate);
		if (d > RANDOM_MIN_DIST) return formatOklch(...candidate);
		if (d > bestDist) {
			bestDist = d;
			best = candidate;
		}
	}
	if (!best) throw new Error('randomCurveColor: RANDOM_CANDIDATES must be positive');
	return formatOklch(...best);
}

// ── nextCurveColor ─────────────────────────────────────────────────────────

export interface NextCurveColorOptions {
	isTarget?: boolean;
}

type Oklch = [number, number, number];

const CURVE_GEN_STEPS: [number, number][] = [
	[DEFAULT_GEN_L, DEFAULT_GEN_C],
	[DEFAULT_GEN_L - 0.1, DEFAULT_GEN_C],
	[DEFAULT_GEN_L + 0.1, DEFAULT_GEN_C - 0.04],
	[DEFAULT_GEN_L - 0.2, DEFAULT_GEN_C - 0.04]
];

/**
 * Chroma of a target's default shade: enough to tell two targets apart, far below a
 * measurement's ({@link DEFAULT_GEN_C}), so a target never reads as one.
 */
const TARGET_SHADE_C = 0.07;

/**
 * The shades targets take in order. The first is the neutral grey every target used to share,
 * so a graph with one target looks as it did. Lightness stays readable on both themes, and
 * every pair is further apart than {@link TARGET_DEDUP_THRESHOLD}.
 */
const TARGET_SHADES: Oklch[] = [
	[0.65, 0, 0],
	[0.62, TARGET_SHADE_C, 250],
	[0.68, TARGET_SHADE_C, 70],
	[0.62, TARGET_SHADE_C, 160],
	[0.66, TARGET_SHADE_C, 340],
	[0.7, TARGET_SHADE_C, 205],
	[0.58, TARGET_SHADE_C, 300],
	[0.6, TARGET_SHADE_C, 30]
];
const TARGET_DEDUP_THRESHOLD = 0.05;

/**
 * Whether `color` is as muted as a target's default shade. Several shades sit closer to an
 * Okabe-Ito color than {@link PALETTE_DEDUP_THRESHOLD}, so a target in one must not count as
 * a used color when a measurement picks its own.
 */
export function isMutedTargetShade(color: string): boolean {
	return parseOklch(color)[1] <= TARGET_SHADE_C + 1e-6;
}
const TARGET_GEN_STEPS: [number, number][] = [
	[0.65, TARGET_SHADE_C],
	[0.55, TARGET_SHADE_C],
	[0.75, TARGET_SHADE_C - 0.01],
	[0.6, TARGET_SHADE_C / 2]
];

/**
 * The color a newly added curve gets. A measurement walks `palette` (Okabe-Ito without one); a
 * target walks {@link TARGET_SHADES} and ignores `palette`, so it never takes a palette slot.
 * Either way an entry is skipped while a color in use is too close to it, and once none is left
 * the color is generated. Deterministic, so undo / redo and screenshots stay stable.
 */
export function nextCurveColor(
	usedColors: string[],
	palette?: string[],
	opts: NextCurveColorOptions = {}
): string {
	const usedOklch = usedColors.map(parseOklch);
	const minDistTo = (candidate: Oklch) =>
		usedOklch.length ? Math.min(...usedOklch.map((u) => oklabDistance(candidate, u))) : Infinity;

	const source = opts.isTarget
		? TARGET_SHADES
		: palette && palette.length > 0
			? palette.map(parseOklch)
			: okabeItoOklch();
	const threshold = opts.isTarget ? TARGET_DEDUP_THRESHOLD : PALETTE_DEDUP_THRESHOLD;

	// Tier 1: the list — first entry far enough from every used color.
	for (const candidate of source) {
		if (minDistTo(candidate) > threshold) return formatOklch(...candidate);
	}

	// Tier 2: OKLCH golden-angle generation, farthest-point selection.
	const baseHue =
		usedOklch.length > 0 ? (usedOklch[usedOklch.length - 1][2] + GOLDEN_ANGLE_DEG) % 360 : 0;
	const lcSteps = opts.isTarget ? TARGET_GEN_STEPS : CURVE_GEN_STEPS;

	let best: Oklch = [lcSteps[0][0], lcSteps[0][1], baseHue];
	let bestMinDist = -Infinity;

	for (const [L, C] of lcSteps) {
		for (let i = 0; i < 24; i++) {
			const candidate: Oklch = [L, C, (baseHue + i * GOLDEN_ANGLE_DEG) % 360];
			const minDist = minDistTo(candidate);
			if (minDist > bestMinDist) {
				bestMinDist = minDist;
				best = candidate;
			}
		}
	}

	return formatOklch(...best);
}
