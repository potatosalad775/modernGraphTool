import { getConfigValue } from './config.js';
import type {
	Channel,
	FRDataType,
	FRDataPoint,
	ChannelData,
	ParsedFRData,
	PhoneFileReference,
	PhoneFileVariant,
	PhoneMetadata,
	TargetMetadata,
	SampleData,
	SampleDisplayMode,
	SampleAlign,
	SampleFillRange
} from '#lib/types/data-types.js';
import { alignSamples } from './sample-align.js';

/** Return type for getFRDataFromMetadata, carrying an optional sample set */
export interface FRParseResult extends ParsedFRData {
	_samples?: SampleData[];
	_sampleLabels?: string[];
	_sampleDisplay?: SampleDisplayMode[];
	_sampleFillRange?: SampleFillRange;
	_sampleDescription?: string;
}

const FRParser = {
	standardFrequencies: (function () {
		const frequencies = [20];
		const step = Math.pow(2, 1 / 48); // 1/48 octave steps
		while (frequencies[frequencies.length - 1] < 20000) {
			const next = frequencies[frequencies.length - 1] * step;
			if (next > 20000) break;
			frequencies.push(next);
		}
		return frequencies;
	})(),

	async getFRDataFromFile(
		sourceType: FRDataType,
		files: PhoneFileReference | string
	): Promise<ParsedFRData> {
		const isPhoneData = sourceType === 'phone';
		const channels: Channel[] = isPhoneData ? ['L', 'R'] : ['AVG'];

		const parsedChannels: ParsedFRData = {};

		await Promise.all(
			channels.map(async (channel) => {
				let filename: string;
				if (isPhoneData) {
					const phoneFiles = files as PhoneFileReference;
					filename = channel === 'L' ? phoneFiles.L : phoneFiles.R;
				} else {
					filename = files as string;
				}

				const data = await this._fetchChannel(isPhoneData ? 'phone' : 'target', filename);
				if (data) parsedChannels[channel] = data;
			})
		);

		if (isPhoneData && parsedChannels.L && parsedChannels.R) {
			parsedChannels.AVG = this.computeAvgChannel(parsedChannels.L, parsedChannels.R);
		}

		return parsedChannels;
	},

	/**
	 * The variant with `suffix`, or the first one when none is asked for. `''` falls back to the
	 * first one too: it is also what an item without a suffix, such as a target, carries.
	 */
	_findVariant(files: PhoneFileVariant[], suffix: string | undefined): PhoneFileVariant {
		const variant =
			files.find((file) => file.suffix === suffix) ?? (suffix ? undefined : files.at(0));
		if (!variant) throw new Error(`No file found with suffix: ${suffix}`);
		return variant;
	},

	/** Get the data of the variant `_findVariant` picks. */
	async getFRDataFromMetadata(
		sourceType: FRDataType,
		metaData: PhoneMetadata | TargetMetadata | undefined,
		suffix?: string
	): Promise<FRParseResult> {
		const variant = this._findVariant((metaData as PhoneMetadata).files, suffix);

		// Sample-set path: fetch every run, and use their mean as the main channels
		if (variant.sampleFiles?.length) {
			const { samples, averaged } = await FRParser.getFRSampleData(
				variant.sampleFiles,
				variant.sampleLabels,
				variant.sampleAlign
			);
			// A run that 404s is tolerated — the average is taken over whatever
			// loaded. Every run failing is not: `addFRData` relies on the throw to
			// avoid inserting an item with no curve at all.
			if (!averaged.L && !averaged.R && !averaged.AVG) {
				throw new Error(`No sample data could be loaded for: ${variant.fullName}`);
			}
			return {
				...averaged,
				_samples: samples,
				...(variant.sampleLabels && { _sampleLabels: variant.sampleLabels }),
				...(variant.sampleDisplay && { _sampleDisplay: variant.sampleDisplay }),
				...(variant.sampleFillRange && { _sampleFillRange: variant.sampleFillRange }),
				...(variant.sampleDescription && { _sampleDescription: variant.sampleDescription })
			};
		}

		// Standard path: single L/R pair
		if (!variant.files) {
			throw new Error(`Variant has neither sample files nor an L/R pair: ${variant.fullName}`);
		}
		const channels = await FRParser.getFRDataFromFile(sourceType, variant.files);
		if (Object.keys(channels).length === 0) {
			throw new Error(`No data could be loaded from ${JSON.stringify(variant.files)}`);
		}
		return channels;
	},

	/**
	 * Fetch and parse a sample set, computing the averaged channels that become
	 * the item's main curve.
	 *
	 * One path for both filename conventions. `labels` is optional curator
	 * metadata; the unnumbered fallback only ever applies to run 1 of the
	 * `count` form, since that's the only layout where `Foo L.txt` and
	 * `Foo L1.txt` can name the same measurement.
	 */
	async getFRSampleData(
		sampleFiles: PhoneFileReference[],
		labels?: string[],
		align: SampleAlign = 'none'
	): Promise<{ samples: SampleData[]; averaged: ParsedFRData }> {
		const loaded: SampleData[] = await Promise.all(
			sampleFiles.map(async (fileRef, index) => {
				const sample: SampleData = {};
				if (labels?.[index]) sample.label = labels[index];
				let [left, right] = await Promise.all([
					this._fetchChannel('phone', fileRef.L),
					this._fetchChannel('phone', fileRef.R)
				]);
				if (!left && !right && fileRef.fallback) {
					[left, right] = await Promise.all([
						this._fetchChannel('phone', fileRef.fallback.L),
						this._fetchChannel('phone', fileRef.fallback.R)
					]);
				}
				if (left) sample.L = left;
				if (right) sample.R = right;
				return sample;
			})
		);

		const samples = alignSamples(loaded, align);
		const averaged: ParsedFRData = {};

		const lSamples = samples.flatMap((s) => (s.L ? [s.L] : []));
		if (lSamples.length > 0) {
			averaged.L = this._averageChannelData(lSamples);
		}

		const rSamples = samples.flatMap((s) => (s.R ? [s.R] : []));
		if (rSamples.length > 0) {
			averaged.R = this._averageChannelData(rSamples);
		}

		if (averaged.L && averaged.R) {
			averaged.AVG = this.computeAvgChannel(averaged.L, averaged.R);
		}

		return { samples, averaged };
	},

	/** Average multiple ChannelData arrays point-by-point */
	_averageChannelData(channels: ChannelData[]): ChannelData {
		const count = channels.length;
		const data: FRDataPoint[] = channels[0].data.map(([freq], index) => [
			freq,
			channels.reduce((sum, ch) => sum + ch.data[index][1], 0) / count
		]);
		return {
			data,
			metadata: { ...channels[0].metadata }
		};
	},

	/** Compute the AVG channel as the per-point mean of L and R. Both channels are
	 *  interpolated to the same standard frequencies, so averaging by index is safe. */
	computeAvgChannel(left: ChannelData, right: ChannelData): ChannelData {
		return this._averageChannelData([left, right]);
	},

	async parseFRData(rawData: string): Promise<ChannelData> {
		const lines = rawData.split('\n');

		const parsed = lines.reduce(
			(acc, line) => {
				const parts = line.split(/[\s,]+/).filter((p) => p !== '');

				// Skip lines with insufficient data or non-numeric values
				if (parts.length < 2 || isNaN(Number(parts[0])) || isNaN(Number(parts[1]))) {
					return acc;
				}

				const freq = parseFloat(parts[0]);
				const db = parseFloat(parts[1]);

				if (this._isValidDataPoint(freq, db)) {
					acc.data.push([freq, db]);
				}
				return acc;
			},
			{
				data: [] as FRDataPoint[],
				metadata: {
					minFreq: Infinity,
					maxFreq: -Infinity
				}
			}
		);

		if (parsed.data.length !== 0) {
			parsed.data.sort((a, b) => a[0] - b[0]);

			parsed.data = this._resampleToStandard(parsed.data);

			// Update metadata with standard frequency range
			parsed.metadata.minFreq = this.standardFrequencies[0];
			parsed.metadata.maxFreq = this.standardFrequencies[this.standardFrequencies.length - 1];
		}

		return parsed;
	},

	/**
	 * One measurement file, parsed, or null when it is missing. A server may answer a missing file
	 * with a page and a 200, as the bundled .htaccess does, so text without a data point is missing.
	 */
	async _fetchChannel(sourceType: string, fileName: string): Promise<ChannelData | null> {
		const raw = await this._fetchFRTextData(sourceType, fileName);
		if (!raw) return null;
		const channel = await this.parseFRData(raw);
		return channel.data.length > 0 ? channel : null;
	},

	async _fetchFRTextData(sourceType: string, fileName: string): Promise<string | null> {
		const phonePath = getConfigValue('PATH.PHONE_MEASUREMENT') as string;
		const targetPath = getConfigValue('PATH.TARGET_MEASUREMENT') as string;
		const base = sourceType === 'phone' ? phonePath : targetPath;
		const basePath = base ? `${base}${base.endsWith('/') ? '' : '/'}${fileName}` : fileName;

		try {
			const response = await fetch(basePath);
			if (!response.ok) {
				return null;
			}
			return await response.text();
		} catch (error) {
			console.error(`Failed to load ${sourceType}: ${fileName}`, error);
			return null;
		}
	},

	/**
	 * Resample raw data onto the standard 1/48oct frequencies. `rawData` must be sorted
	 * by frequency (`parseFRData` sorts it), so the cursors follow the ascending targets.
	 *
	 * Where the source is denser than the grid — REW exports and FFT data usually are —
	 * each grid point takes the power mean of the raw points in its 1/48oct cell, so no
	 * sample is skipped. Sparser stretches are linearly interpolated between distinct frequencies.
	 */
	_resampleToStandard(rawData: FRDataPoint[]): FRDataPoint[] {
		const halfStep = Math.pow(2, 1 / 96);
		let cellStart = 0;
		let cursor = 0;

		// Interpolate from one level per frequency, including at the two ends. Keep the
		// original rows intact so a dense cell still weights every measurement equally.
		const nextAnchor = (): FRDataPoint => {
			const start = cursor;
			const point = rawData[cursor++];
			if (cursor === rawData.length || rawData[cursor][0] !== point[0]) return point;
			let power = Math.pow(10, point[1] / 10);
			while (cursor < rawData.length && rawData[cursor][0] === point[0]) {
				power += Math.pow(10, rawData[cursor++][1] / 10);
			}
			return [point[0], 10 * Math.log10(power / (cursor - start))];
		};
		let right = nextAnchor();
		let left = right;

		return this.standardFrequencies.map((targetFreq) => {
			// The cell is half-open, so a raw point on a boundary counts in one cell only
			const lower = targetFreq / halfStep;
			const upper = targetFreq * halfStep;
			while (cellStart < rawData.length && rawData[cellStart][0] < lower) cellStart++;
			let power = 0;
			let members = 0;
			for (let i = cellStart; i < rawData.length && rawData[i][0] < upper; i++) {
				power += Math.pow(10, rawData[i][1] / 10);
				members++;
			}
			if (members > 1) return [targetFreq, 10 * Math.log10(power / members)] as FRDataPoint;

			while (right[0] <= targetFreq && cursor < rawData.length) {
				left = right;
				right = nextAnchor();
			}
			if (targetFreq <= left[0]) return [targetFreq, left[1]] as FRDataPoint;
			if (targetFreq >= right[0]) return [targetFreq, right[1]] as FRDataPoint;
			const ratio = (targetFreq - left[0]) / (right[0] - left[0]);
			return [targetFreq, left[1] + (right[1] - left[1]) * ratio] as FRDataPoint;
		});
	},

	_isValidDataPoint(freq: number, db: number): boolean {
		return (
			Number.isFinite(freq) &&
			Number.isFinite(db) &&
			freq >= 20 &&
			freq <= 20000 &&
			db >= -40 &&
			db <= 120
		);
	}
};

export default FRParser;
