/**
 * Equalizer utility — biquad filter math + AutoEQ algorithm.
 * Ported from legacy src/features/equalizer/util/equalizer.ts
 */

/**
 * eqcaps' filter types, with the app's own shelf spelling (`LSQ`/`HSQ` for eqcaps' `LSC`/`HSC`;
 * `eq-constraint.ts` converts at the boundary). The gainless ones (`LPQ HPQ BP NO AP`) come from
 * devices and imported configs; AutoEQ never makes them and keeps them in place.
 */
export const EQ_FILTER_TYPES = ['PK', 'LSQ', 'HSQ', 'LPQ', 'HPQ', 'BP', 'NO', 'AP'] as const;
export type EQFilterType = (typeof EQ_FILTER_TYPES)[number];

/** The types AutoEQ produces. Any other band is kept as it is, and fitted around. */
export const AUTOEQ_TYPES: readonly EQFilterType[] = ['PK', 'LSQ', 'HSQ'];

/** Whether the type takes `gain`. A gainless band's gain is always 0. */
export function usesGain(type: EQFilterType): boolean {
	return type === 'PK' || type === 'LSQ' || type === 'HSQ';
}

/**
 * Whether a band is a playable band: enabled, with every value filled in, so it shapes the graph,
 * the audio and the preamp alike. `null` is a freshly added band's "not filled in yet". The test
 * is `!= null`, not truthiness: a 0 dB band is a real filter, and a gainless type's gain is
 * always 0.
 */
export function isPlayableBand(f: EQFilter): f is CompleteBand {
	return f.enabled && f.freq != null && f.q != null && f.gain != null;
}

export interface EQFilter {
	enabled: boolean;
	type: EQFilterType;
	freq: number | null;
	q: number | null;
	gain: number | null;
	/**
	 * Which ear this band applies to. **Absent means shared** — the band shapes
	 * both channels, which is what every filter was before per-channel EQ landed.
	 *
	 * Keeping it optional is what makes the whole feature backwards-compatible:
	 * `JSON.stringify` drops `undefined`, so a shared-only EQ produces the same
	 * `?state=` payload, history snapshot and device-PEQ mapping it always did,
	 * and an old share link decodes to shared bands — which is what it meant.
	 *
	 * The math below is channel-blind; callers hand it a set already narrowed by
	 * `effectiveFilters()` in `eq-channel.ts`.
	 */
	channel?: 'L' | 'R';
	/**
	 * The id of the site filter (`EQUALIZER.FILTERS`) this band was added as. While `siteFiltersIn`
	 * (`services/eq-site-filter.ts`) counts it as that filter, or as one of the two shelves of a
	 * tilt, only its switch and gain take edits; otherwise it is an ordinary band. Absent on every other band, so their
	 * payloads are unchanged, and a build without site filters reads it as an ordinary band.
	 */
	siteFilter?: string;
}

/** A band with every value filled in: a playable band, and every band AutoEQ builds. */
export type CompleteBand = EQFilter & { freq: number; q: number; gain: number };

/** A band AutoEQ's search proposes, before it is switched on. */
type Candidate = Omit<CompleteBand, 'enabled' | 'channel'>;

/**
 * Full field-wise equality. `channel` has to be in here — retargeting a band
 * from shared to one ear changes nothing else about it, so leaving the field
 * out makes the coalescer read the edit as a no-op burst and drop it.
 * Normalized because absent and `undefined` are the same bucket. `siteFilter` is left out: it
 * names the band and changes nothing that is heard or written to a device.
 */
export function eqFiltersEqual(a: EQFilter, b: EQFilter): boolean {
	return (
		a.enabled === b.enabled &&
		a.type === b.type &&
		a.freq === b.freq &&
		a.q === b.q &&
		a.gain === b.gain &&
		(a.channel ?? null) === (b.channel ?? null)
	);
}

type FreqPoint = [number, number];

interface EqualizerConfig {
	DefaultSampleRate: number;
	TrebleStartFrom: number;
	AutoEQRange: [number, number];
	OptimizeQRange: [number, number];
	OptimizeGainRange: [number, number];
	OptimizeDeltas: [number, number, number, number, number, number][];
	GraphicEQRawFrequences: number[];
	GraphicEQFrequences: number[];
}

interface AutoEQOptions {
	maxFilters?: number;
	freqRange?: [number, number];
	qRange?: [number, number];
	gainRange?: [number, number];
	useShelfFilter?: boolean;
}

export class Equalizer {
	config: EqualizerConfig;

	constructor() {
		this.config = {
			DefaultSampleRate: 48000,
			TrebleStartFrom: 7000,
			AutoEQRange: [20, 15000],
			OptimizeQRange: [0.5, 2],
			OptimizeGainRange: [-12, 12],
			OptimizeDeltas: [
				[10, 10, 10, 5, 0.1, 0.5],
				[10, 10, 10, 2, 0.1, 0.2],
				[10, 10, 10, 1, 0.1, 0.1]
			],
			GraphicEQRawFrequences: new Array(Math.ceil(Math.log(20000 / 20) / Math.log(1.0072)))
				.fill(null)
				.map((_: null, i: number) => 20 * Math.pow(1.0072, i)),
			GraphicEQFrequences: Array.from(
				new Set(
					new Array(Math.ceil(Math.log(20000 / 20) / Math.log(1.0563)))
						.fill(null)
						.map((_: null, i: number) => Math.floor(20 * Math.pow(1.0563, i)))
				)
			).sort((a: number, b: number) => a - b)
		};
	}

	_interpolate(fv: number[], fr: FreqPoint[]): FreqPoint[] {
		let i = 0;
		return fv.map((f) => {
			for (; i < fr.length - 1; ++i) {
				const [f0, v0] = fr[i];
				const [f1, v1] = fr[i + 1];
				if (i === 0 && f < f0) {
					return [f, v0];
				} else if (f >= f0 && f < f1) {
					const v = v0 + ((v1 - v0) * (f - f0)) / (f1 - f0);
					return [f, v];
				}
			}
			return [f, fr[fr.length - 1][1]];
		});
	}

	_lowshelf(freq: number, q: number, gain: number): number[] {
		freq = freq / this.config.DefaultSampleRate;
		freq = Math.max(1e-6, Math.min(freq, 1));
		q = Math.max(1e-4, Math.min(q, 1000));
		gain = Math.max(-40, Math.min(gain, 40));

		const w0 = 2 * Math.PI * freq;
		const sin = Math.sin(w0);
		const cos = Math.cos(w0);
		const a = Math.pow(10, gain / 40);
		const alpha = sin / (2 * q);
		const alphamod = 2 * Math.sqrt(a) * alpha || 0;

		const a0 = a + 1 + (a - 1) * cos + alphamod;
		const a1 = -2 * (a - 1 + (a + 1) * cos);
		const a2 = a + 1 + (a - 1) * cos - alphamod;
		const b0 = a * (a + 1 - (a - 1) * cos + alphamod);
		const b1 = 2 * a * (a - 1 - (a + 1) * cos);
		const b2 = a * (a + 1 - (a - 1) * cos - alphamod);

		return [1.0, a1 / a0, a2 / a0, b0 / a0, b1 / a0, b2 / a0];
	}

	_highshelf(freq: number, q: number, gain: number): number[] {
		freq = freq / this.config.DefaultSampleRate;
		freq = Math.max(1e-6, Math.min(freq, 1));
		q = Math.max(1e-4, Math.min(q, 1000));
		gain = Math.max(-40, Math.min(gain, 40));

		const w0 = 2 * Math.PI * freq;
		const sin = Math.sin(w0);
		const cos = Math.cos(w0);
		const a = Math.pow(10, gain / 40);
		const alpha = sin / (2 * q);
		const alphamod = 2 * Math.sqrt(a) * alpha || 0;

		const a0 = a + 1 - (a - 1) * cos + alphamod;
		const a1 = 2 * (a - 1 - (a + 1) * cos);
		const a2 = a + 1 - (a - 1) * cos - alphamod;
		const b0 = a * (a + 1 + (a - 1) * cos + alphamod);
		const b1 = -2 * a * (a - 1 + (a + 1) * cos);
		const b2 = a * (a + 1 + (a - 1) * cos - alphamod);

		return [1.0, a1 / a0, a2 / a0, b0 / a0, b1 / a0, b2 / a0];
	}

	_peaking(freq: number, q: number, gain: number): number[] {
		freq = freq / this.config.DefaultSampleRate;
		freq = Math.max(1e-6, Math.min(freq, 1));
		q = Math.max(1e-4, Math.min(q, 1000));
		gain = Math.max(-40, Math.min(gain, 40));

		const w0 = 2 * Math.PI * freq;
		const sin = Math.sin(w0);
		const cos = Math.cos(w0);
		const alpha = sin / (2 * q);
		const a = Math.pow(10, gain / 40);

		const a0 = 1 + alpha / a;
		const a1 = -2 * cos;
		const a2 = 1 - alpha / a;
		const b0 = 1 + alpha * a;
		const b1 = -2 * cos;
		const b2 = 1 - alpha * a;

		return [1.0, a1 / a0, a2 / a0, b0 / a0, b1 / a0, b2 / a0];
	}

	/** The gainless RBJ cookbook filters: low/high pass, band pass (0 dB peak), notch, all pass. */
	_gainless(type: EQFilterType, freq: number, q: number): number[] {
		freq = freq / this.config.DefaultSampleRate;
		freq = Math.max(1e-6, Math.min(freq, 1));
		q = Math.max(1e-4, Math.min(q, 1000));

		const w0 = 2 * Math.PI * freq;
		const cos = Math.cos(w0);
		const alpha = Math.sin(w0) / (2 * q);
		const a0 = 1 + alpha;
		const a1 = -2 * cos;
		const a2 = 1 - alpha;
		let b: [number, number, number];
		if (type === 'LPQ') b = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
		else if (type === 'HPQ') b = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
		else if (type === 'BP') b = [alpha, 0, -alpha];
		else if (type === 'NO') b = [1, -2 * cos, 1];
		else b = [1 - alpha, -2 * cos, 1 + alpha];

		return [1.0, a1 / a0, a2 / a0, b[0] / a0, b[1] / a0, b[2] / a0];
	}

	_calculateGains(freqs: number[], coeffs: number[][]): number[] {
		const n = freqs.length;
		const gains = new Array<number>(n).fill(0);
		if (coeffs.length === 0) return gains;

		const wScale = (2 * Math.PI) / this.config.DefaultSampleRate;
		const phi = new Float64Array(n);
		for (let j = 0; j < n; ++j) {
			const s = Math.sin((freqs[j] * wScale) / 2);
			phi[j] = 4 * s * s;
		}

		const inv10ln10 = 10 / Math.LN10;

		for (const [a0, a1, a2, b0, b1, b2] of coeffs) {
			const bSum = b0 + b1 + b2;
			const aSum = a0 + a1 + a2;
			const bSum2 = bSum * bSum;
			const aSum2 = aSum * aSum;
			const bQuad = b0 * b2;
			const aQuad = a0 * a2;
			const bLinear = -(b1 * (b0 + b2) + 4 * bQuad);
			const aLinear = -(a1 * (a0 + a2) + 4 * aQuad);

			for (let j = 0; j < n; ++j) {
				const p = phi[j];
				const num = bSum2 + (bLinear + bQuad * p) * p;
				const den = aSum2 + (aLinear + aQuad * p) * p;
				// Floored at -200 dB: a notch's centre or a low pass at Nyquist is an exact zero,
				// and -Infinity would break every curve it is summed into.
				gains[j] += inv10ln10 * Math.log(Math.max(num / den, 1e-20));
			}
		}
		return gains;
	}

	calculateGainsFromFilter(freqs: number[], filters: EQFilter[]): number[] {
		const coeffs = this._filtersToCoeffs(filters);
		return this._calculateGains(freqs, coeffs);
	}

	calculatePreamp(source: FreqPoint[], filters: EQFilter[]): number {
		const fr2 = this.applyFilters(source, filters);
		let maxGain = -Infinity;
		for (let i = 0; i < source.length; ++i) {
			maxGain = Math.max(maxGain, fr2[i][1] - source[i][1]);
		}
		return -maxGain;
	}

	_calculateDistance(fr1: FreqPoint[], fr2: FreqPoint[]): number {
		let distance = 0;
		for (let i = 0; i < fr1.length; ++i) {
			const d = Math.abs(fr1[i][1] - fr2[i][1]);
			distance += d >= 0.1 ? d : 0;
		}
		return distance / fr1.length;
	}

	_filtersToCoeffs(filters: EQFilter[]): number[][] {
		return filters
			.map((f) => {
				if (!f.freq || !f.q) {
					return null;
				} else if (!usesGain(f.type)) {
					return this._gainless(f.type, f.freq, f.q);
				} else if (!f.gain) {
					return null;
				} else if (f.type === 'LSQ') {
					return this._lowshelf(f.freq, f.q, f.gain);
				} else if (f.type === 'HSQ') {
					return this._highshelf(f.freq, f.q, f.gain);
				} else if (f.type === 'PK') {
					return this._peaking(f.freq, f.q, f.gain);
				}
				return null;
			})
			.filter((f): f is number[] => f !== null);
	}

	_normalizeResolution(
		source: FreqPoint[],
		target: FreqPoint[]
	): { source: FreqPoint[]; target: FreqPoint[] } {
		const frequencies: number[] = [20];
		const step = Math.pow(2, 1 / 48);
		while (frequencies[frequencies.length - 1] < 20000) {
			frequencies.push(frequencies[frequencies.length - 1] * step);
		}

		const normalizedSource = this._interpolatePoints(frequencies, source);
		const normalizedTarget = this._interpolatePoints(frequencies, target);

		const refFreq = 1000;
		const sourceRefIdx = frequencies.findIndex((f) => f >= refFreq);

		const offset = normalizedSource[sourceRefIdx][1] - normalizedTarget[sourceRefIdx][1];
		const alignedTarget = normalizedTarget.map(
			(point) => [point[0], point[1] + offset] as FreqPoint
		);

		return { source: normalizedSource, target: alignedTarget };
	}

	/** A null `points` reads as flat: the AutoEQ fallback optimizes a missing source against silence. */
	_interpolatePoints(freqs: number[], points: FreqPoint[] | null): FreqPoint[] {
		if (!points || points.length === 0) return freqs.map((f) => [f, 0]);

		const sortedPoints = [...points].sort((a, b) => a[0] - b[0]);

		return freqs.map((f) => {
			let i = 0;
			while (i < sortedPoints.length - 1 && sortedPoints[i + 1][0] < f) {
				i++;
			}

			if (i >= sortedPoints.length - 1) {
				return [f, sortedPoints[sortedPoints.length - 1][1]];
			} else if (i < 0 || f <= sortedPoints[0][0]) {
				return [f, sortedPoints[0][1]];
			} else {
				const [f0, v0] = sortedPoints[i];
				const [f1, v1] = sortedPoints[i + 1];
				const ratio = Math.log(f / f0) / Math.log(f1 / f0);
				const v = v0 + ratio * (v1 - v0);
				return [f, v];
			}
		});
	}

	applyFilters(fr: FreqPoint[], filters: EQFilter[]): FreqPoint[] {
		const freqs = fr.map((p) => p[0]);
		const coeffs = this._filtersToCoeffs(filters);
		const gains = this._calculateGains(freqs, coeffs);
		return freqs.map((f, i) => [f, fr[i][1] + gains[i]]);
	}

	_searchCandidates(fr: FreqPoint[], frTarget: FreqPoint[], threshold: number): Candidate[] {
		let state = 0;
		let startIndex = -1;
		const candidates: Candidate[] = [];
		const [minFreq, maxFreq] = this.config.AutoEQRange;

		for (let i = 0; i < fr.length; ++i) {
			const [f, v0] = fr[i];
			const v1 = frTarget[i][1];
			const delta = v0 - v1;
			const deltaAbs = Math.abs(delta);
			const nextState = deltaAbs < threshold ? 0 : delta / deltaAbs;

			if (nextState === state) continue;

			if (startIndex >= 0) {
				if (state !== 0) {
					const start = fr[startIndex][0];
					const end = f;
					const center = Math.sqrt(start * end);
					const gain =
						this._interpolate([center], frTarget.slice(startIndex, i))[0][1] -
						this._interpolate([center], fr.slice(startIndex, i))[0][1];
					const q = center / (end - start);
					if (center >= minFreq && center <= maxFreq) {
						candidates.push({ type: 'PK', freq: center, q, gain });
					}
				}
				startIndex = -1;
			} else {
				startIndex = i;
			}
			state = nextState;
		}
		return candidates;
	}

	_freqUnit(freq: number): number {
		if (freq < 100) return 1;
		if (freq < 1000) return 10;
		if (freq < 10000) return 100;
		return 1000;
	}

	_round(value: number, decimals = 1): number {
		const factor = Math.pow(10, decimals);
		return Math.round(value * factor) / factor;
	}

	_stripFilters(filters: CompleteBand[]): CompleteBand[] {
		const [minQ, maxQ] = this.config.OptimizeQRange;
		const [minGain, maxGain] = this.config.OptimizeGainRange;
		return filters.map((f) => ({
			enabled: f.enabled,
			type: f.type,
			freq: Math.floor(f.freq - (f.freq % this._freqUnit(f.freq))),
			q: Math.min(Math.max(f.q, minQ), maxQ),
			gain: Math.min(Math.max(f.gain, minGain), maxGain)
		}));
	}

	convertFilterAsGraphicEQ(filters: EQFilter[]): FreqPoint[] {
		const rawFreq = this.config.GraphicEQRawFrequences;
		const eqFreq = this.config.GraphicEQFrequences;
		const coeffs = this._filtersToCoeffs(filters);
		const gains = this._calculateGains(rawFreq, coeffs);
		const rawFR = rawFreq.map((f, i) => [f, gains[i]] as FreqPoint);
		let i = 0;
		const resultFR: FreqPoint[] = eqFreq.map((f, j) => {
			const freqTo = j < eqFreq.length - 1 ? Math.sqrt(f * eqFreq[j + 1]) : 20000;
			const points: number[] = [];
			for (; i < rawFreq.length; ++i) {
				if (rawFreq[i] < freqTo) {
					points.push(rawFR[i][1]);
				} else {
					break;
				}
			}
			const avg = points.reduce((a, b) => a + b, 0) / points.length;
			return [f, avg];
		});
		const maxGain = resultFR.reduce((a, b) => (a > b[1] ? a : b[1]), -Infinity);
		return resultFR.map(([f, v]) => [f, v - maxGain]);
	}

	_optimize(
		fr: FreqPoint[],
		frTarget: FreqPoint[],
		filters: CompleteBand[],
		iteration: number,
		dir = false
	): CompleteBand[] {
		filters = this._stripFilters(filters);
		const [begin, end, step] = dir ? [filters.length - 1, -1, -1] : [0, filters.length, 1];

		for (let i = begin; i !== end; i += step) {
			const others = this.applyFilters(
				fr,
				filters.filter((_f, fi) => fi !== i)
			);
			filters[i] = this._optimizeBand(others, frTarget, filters[i], iteration);
		}
		return filters.sort((a, b) => a.freq - b.freq);
	}

	/** The frequency and Q a band may move within. A shelf keeps to its own end of the spectrum. */
	_searchBounds(type: EQFilterType): { freq: [number, number]; q: [number, number] } {
		if (type === 'LSQ') return { freq: [20, 400], q: [0.3, 1.5] };
		if (type === 'HSQ') return { freq: [4000, 16000], q: [0.3, 1.5] };
		return { freq: this.config.AutoEQRange, q: this.config.OptimizeQRange };
	}

	/**
	 * Move one band toward the target, with every other band already applied to `fr`: first one
	 * axis at a time until no single step helps, then over the whole neighbourhood of that result.
	 */
	_optimizeBand(
		fr: FreqPoint[],
		frTarget: FreqPoint[],
		start: CompleteBand,
		iteration: number
	): CompleteBand {
		const [maxDF, maxDQ, maxDG, stepDF, stepDQ, stepDG] = this.config.OptimizeDeltas[iteration];
		const [minGain, maxGain] = this.config.OptimizeGainRange;
		const bounds = this._searchBounds(start.type);
		const inRange = (value: number, [min, max]: [number, number]) => value >= min && value <= max;

		// Steps are measured from `origin`; `best` is the closest band found so far
		let origin = start;
		let best = start;
		let bestDistance = this._calculateDistance(this.applyFilters(fr, [start]), frTarget);

		const tryStep = (df: number, dq: number, dg: number): boolean => {
			const freq = origin.freq + df * this._freqUnit(origin.freq) * stepDF;
			const q = origin.q + dq * stepDQ;
			const gain = origin.gain + dg * stepDG;
			if (
				!inRange(freq, bounds.freq) ||
				!inRange(q, bounds.q) ||
				!inRange(gain, [minGain, maxGain])
			) {
				return false;
			}
			const candidate: CompleteBand = { ...origin, freq, q, gain };
			const distance = this._calculateDistance(this.applyFilters(fr, [candidate]), frTarget);
			if (distance < bestDistance) {
				best = candidate;
				bestDistance = distance;
				return true;
			}
			return false;
		};

		const axes: [number, (d: number) => boolean][] = [
			[maxDF, (d) => tryStep(d, 0, 0)],
			[maxDQ, (d) => tryStep(0, d, 0)],
			[maxDG, (d) => tryStep(0, 0, d)]
		];
		/** Take the first single-axis step that improves the band, and move the origin there. */
		const stepOnce = (): boolean => {
			for (const [max, tryAxis] of axes) {
				for (let d = -max; d <= max; d++) {
					if (d !== 0 && tryAxis(d)) {
						origin = best;
						return true;
					}
				}
			}
			return false;
		};
		for (let round = 0; round < 50 && stepOnce(); round++);

		for (let df = -maxDF; df <= maxDF; ++df) {
			for (let dq = maxDQ; dq >= -maxDQ; --dq) {
				for (let dg = 0; dg <= maxDG; ++dg) {
					if (!tryStep(df, dq, dg)) break;
				}
				for (let dg = 0; dg >= -maxDG; --dg) {
					if (!tryStep(df, dq, dg)) break;
				}
			}
		}
		return best;
	}

	_analyzeShelfOpportunities(fr: FreqPoint[], frTarget: FreqPoint[]): Candidate[] {
		const [minFreq, maxFreq] = this.config.AutoEQRange;
		const shelfFilters: Candidate[] = [];

		const lowFreqPoints = fr.filter((p) => p[0] >= minFreq && p[0] <= 200);
		const lowFreqTargetPoints = frTarget.filter((p) => p[0] >= minFreq && p[0] <= 200);

		if (lowFreqPoints.length > 0 && lowFreqTargetPoints.length > 0) {
			let totalDelta = 0;
			for (let i = 0; i < lowFreqPoints.length; i++) {
				totalDelta += lowFreqTargetPoints[i][1] - lowFreqPoints[i][1];
			}
			const avgDelta = totalDelta / lowFreqPoints.length;
			if (Math.abs(avgDelta) > 1.5) {
				let shelfFreq = 100;
				for (let i = lowFreqPoints.length - 1; i >= 0; i--) {
					const delta = lowFreqTargetPoints[i][1] - lowFreqPoints[i][1];
					if (Math.sign(delta) === Math.sign(avgDelta) && Math.abs(delta) > 1) {
						shelfFreq = lowFreqPoints[i][0];
					} else {
						break;
					}
				}
				shelfFilters.push({
					type: 'LSQ',
					freq: Math.max(shelfFreq, 50),
					q: 0.7,
					gain: avgDelta
				});
			}
		}

		const highFreqPoints = fr.filter((p) => p[0] >= 8000 && p[0] <= maxFreq);
		const highFreqTargetPoints = frTarget.filter((p) => p[0] >= 8000 && p[0] <= maxFreq);

		if (highFreqPoints.length > 0 && highFreqTargetPoints.length > 0) {
			let totalDelta = 0;
			for (let i = 0; i < highFreqPoints.length; i++) {
				totalDelta += highFreqTargetPoints[i][1] - highFreqPoints[i][1];
			}
			const avgDelta = totalDelta / highFreqPoints.length;
			if (Math.abs(avgDelta) > 1.5) {
				let shelfFreq = 8000;
				for (let i = 0; i < highFreqPoints.length; i++) {
					const delta = highFreqTargetPoints[i][1] - highFreqPoints[i][1];
					if (Math.sign(delta) === Math.sign(avgDelta) && Math.abs(delta) > 1) {
						shelfFreq = highFreqPoints[i][0];
						break;
					}
				}
				shelfFilters.push({
					type: 'HSQ',
					freq: Math.min(shelfFreq, 12000),
					q: 0.7,
					gain: avgDelta
				});
			}
		}

		return shelfFilters;
	}

	_calculateWeightedError(fr1: FreqPoint[], fr2: FreqPoint[]): number {
		let error = 0;
		for (let i = 0; i < fr1.length; i++) {
			const diff = Math.abs(fr1[i][1] - fr2[i][1]);
			error += diff * diff;
		}
		return Math.sqrt(error / fr1.length);
	}

	_scoreCandidates(
		fr: FreqPoint[],
		frTarget: FreqPoint[],
		candidates: Candidate[]
	): (Candidate & { score: number })[] {
		return candidates
			.map((c) => {
				const newFR = this.applyFilters(fr, [c as EQFilter]);
				const originalError = this._calculateWeightedError(fr, frTarget);
				const newError = this._calculateWeightedError(newFR, frTarget);
				return { ...c, score: originalError - newError };
			})
			.filter((c) => c.score > 0)
			.sort((a, b) => b.score - a.score);
	}

	_optimizeShelfFilter(fr: FreqPoint[], frTarget: FreqPoint[], filter: Candidate): CompleteBand {
		const isLowShelf = filter.type === 'LSQ';
		const [minGain, maxGain] = this.config.OptimizeGainRange;

		let bestFilter: CompleteBand = { enabled: true, ...filter };
		let bestError = this._calculateWeightedError(this.applyFilters(fr, [bestFilter]), frTarget);

		const freqSteps = isLowShelf
			? [30, 50, 70, 100, 120, 150, 200, 250, 300]
			: [4000, 5000, 6000, 7000, 8000, 9000, 10000, 11000, 12000];
		const qSteps = [0.4, 0.5, 0.6, 0.7, 0.8, 1.0, 1.2, 1.5];

		for (const freq of freqSteps) {
			for (const q of qSteps) {
				let lowGain = minGain;
				let highGain = maxGain;
				while (highGain - lowGain > 0.2) {
					const midGain = (lowGain + highGain) / 2;
					const t1: EQFilter = {
						enabled: true,
						type: filter.type,
						freq,
						q,
						gain: midGain - 0.5
					};
					const t2: EQFilter = {
						enabled: true,
						type: filter.type,
						freq,
						q,
						gain: midGain + 0.5
					};
					if (
						this._calculateWeightedError(this.applyFilters(fr, [t1]), frTarget) <
						this._calculateWeightedError(this.applyFilters(fr, [t2]), frTarget)
					) {
						highGain = midGain;
					} else {
						lowGain = midGain;
					}
				}
				const testFilter: CompleteBand = {
					enabled: true,
					type: filter.type,
					freq,
					q,
					gain: (lowGain + highGain) / 2
				};
				const error = this._calculateWeightedError(this.applyFilters(fr, [testFilter]), frTarget);
				if (error < bestError) {
					bestFilter = testFilter;
					bestError = error;
				}
			}
		}
		return bestFilter;
	}

	_iterativeBatchOptimization(
		fr: FreqPoint[],
		frTarget: FreqPoint[],
		initialFilters: CompleteBand[],
		maxFilters: number
	): CompleteBand[] {
		let filters = [...initialFilters];
		let currentFR = this.applyFilters(fr, filters);

		while (filters.length < maxFilters) {
			const candidates = this._searchCandidates(currentFR, frTarget, 0.3);
			if (candidates.length === 0) break;
			const scoredCandidates = this._scoreCandidates(currentFR, frTarget, candidates);
			if (scoredCandidates.length === 0) break;

			const best = scoredCandidates[0];
			filters.push({
				enabled: true,
				type: best.type,
				freq: best.freq,
				q: best.q,
				gain: best.gain
			});

			for (let i = 0; i < this.config.OptimizeDeltas.length; i++) {
				filters = this._optimize(fr, frTarget, filters, i);
				filters = this._optimize(fr, frTarget, filters, i, true);
			}
			currentFR = this.applyFilters(fr, filters);
			if (this._calculateWeightedError(currentFR, frTarget) < 0.5) break;
		}
		return filters;
	}

	autoEQ(source: FreqPoint[], target: FreqPoint[], options: AutoEQOptions = {}): EQFilter[] {
		const maxFilters = options.maxFilters ?? 8;
		const freqRange = options.freqRange ?? this.config.AutoEQRange;
		const qRange = options.qRange ?? this.config.OptimizeQRange;
		const gainRange = options.gainRange ?? this.config.OptimizeGainRange;
		const useShelfFilter = options.useShelfFilter !== false;

		this.config.AutoEQRange = freqRange;
		this.config.OptimizeQRange = qRange;
		this.config.OptimizeGainRange = gainRange;

		const normalizedData = this._normalizeResolution(source, target);
		const fr = normalizedData.source.filter((p) => p[0] >= freqRange[0] && p[0] <= freqRange[1]);
		const frTarget = normalizedData.target.filter(
			(p) => p[0] >= freqRange[0] && p[0] <= freqRange[1]
		);

		const initialFilters: CompleteBand[] = [];
		let remainingFilterSlots = maxFilters;

		if (useShelfFilter) {
			const shelfSuggestions = this._analyzeShelfOpportunities(fr, frTarget);
			for (const shelf of shelfSuggestions) {
				if (remainingFilterSlots <= 2) break;
				const optimizedShelf = this._optimizeShelfFilter(fr, frTarget, shelf);
				const withShelf = this.applyFilters(fr, [...initialFilters, optimizedShelf]);
				const withoutShelf = this.applyFilters(fr, initialFilters);
				if (
					this._calculateWeightedError(withoutShelf, frTarget) -
						this._calculateWeightedError(withShelf, frTarget) >
					0.3
				) {
					initialFilters.push(optimizedShelf);
					remainingFilterSlots--;
				}
			}
		}

		let allFilters = this._iterativeBatchOptimization(fr, frTarget, initialFilters, maxFilters);

		for (let i = 0; i < this.config.OptimizeDeltas.length; i++) {
			allFilters = this._optimize(fr, frTarget, allFilters, i);
			allFilters = this._optimize(fr, frTarget, allFilters, i, true);
		}

		allFilters = this._pruneIneffectiveFilters(fr, frTarget, allFilters);

		return allFilters
			.map((f) => ({
				enabled: true,
				type: f.type,
				freq: this._round(f.freq, 0),
				q: this._round(f.q, 2),
				gain: this._round(f.gain, 1)
			}))
			.sort((a, b) => a.freq - b.freq);
	}

	_pruneIneffectiveFilters(
		fr: FreqPoint[],
		frTarget: FreqPoint[],
		filters: CompleteBand[]
	): CompleteBand[] {
		const baselineError = this._calculateWeightedError(this.applyFilters(fr, filters), frTarget);
		return filters.filter((_filter, index) => {
			const withoutThisFilter = filters.filter((_, i) => i !== index);
			const errorWithout = this._calculateWeightedError(
				this.applyFilters(fr, withoutThisFilter),
				frTarget
			);
			return errorWithout - baselineError > 0.1;
		});
	}
}
