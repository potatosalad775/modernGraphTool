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
	SampleDisplayMode
} from '#lib/types/data-types.js';

/** Return type for getFRDataFromMetadata, carrying an optional sample set */
export interface FRParseResult extends ParsedFRData {
	_samples?: SampleData[];
	_sampleLabels?: string[];
	_sampleDisplay?: SampleDisplayMode[];
	_sampleDescription?: string;
}

/**
 * Frequency Response Parser
 * Handles parsing and processing of frequency response measurement files
 */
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

	/**
	 * Get frequency response data in structured array format
	 */
	async getFRDataFromFile(
		sourceType: FRDataType,
		files: PhoneFileReference | string
	): Promise<ParsedFRData> {
		const isPhoneData = sourceType === 'phone';
		const channels: Channel[] = isPhoneData ? ['L', 'R'] : ['AVG'];

		const parsedChannels: ParsedFRData = {};

		// Process each channel
		await Promise.all(
			channels.map(async (channel) => {
				let filename: string;
				if (isPhoneData) {
					const phoneFiles = files as PhoneFileReference;
					filename = channel === 'L' ? phoneFiles.L : phoneFiles.R;
				} else {
					filename = files as string;
				}

				try {
					const data = await this._fetchChannel(isPhoneData ? 'phone' : 'target', filename);
					if (data) parsedChannels[channel] = data;
				} catch (error) {
					console.error(`Failed to process ${filename} ${channel} channel:`, error);
				}
			})
		);

		// Add AVG channel for phone data if both L/R are available
		if (isPhoneData && parsedChannels.L && parsedChannels.R) {
			parsedChannels.AVG = this.computeAvgChannel(parsedChannels.L, parsedChannels.R);
		}

		// Return structure matching input type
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
		try {
			const variant = this._findVariant((metaData as PhoneMetadata).files, suffix);

			// Sample-set path: fetch every run, and use their mean as the main channels
			if (variant.sampleFiles?.length) {
				const { samples, averaged } = await FRParser.getFRSampleData(
					variant.sampleFiles,
					variant.sampleLabels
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
		} catch (e) {
			throw new Error(`Invalid FR file type: ${e instanceof Error ? e.message : String(e)}`, {
				cause: e
			});
		}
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
		labels?: string[]
	): Promise<{ samples: SampleData[]; averaged: ParsedFRData }> {
		// Fetch all sample files in parallel
		const samples: SampleData[] = await Promise.all(
			sampleFiles.map(async (fileRef, index) => {
				const sample: SampleData = {};
				if (labels?.[index]) sample.label = labels[index];
				let [left, right] = await Promise.all([
					this._fetchChannel('phone', fileRef.L),
					this._fetchChannel('phone', fileRef.R)
				]);
				// If the primary pair is missing, try the unnumbered fallback (e.g. "Foo L.txt"
				// when "Foo L1.txt" doesn't exist). Only sample index 0 carries a fallback.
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

		// Compute averaged channels from samples
		const averaged: ParsedFRData = {};

		// Average L channels across samples
		const lSamples = samples.flatMap((s) => (s.L ? [s.L] : []));
		if (lSamples.length > 0) {
			averaged.L = this._averageChannelData(lSamples);
		}

		// Average R channels across samples
		const rSamples = samples.flatMap((s) => (s.R ? [s.R] : []));
		if (rSamples.length > 0) {
			averaged.R = this._averageChannelData(rSamples);
		}

		// Compute AVG from averaged L and R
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
		return {
			data: left.data.map(
				([freq, lDb], index) => [freq, (lDb + right.data[index][1]) / 2] as FRDataPoint
			),
			metadata: { ...left.metadata }
		};
	},

	/**
	 * Convert raw frequency response text data to structured format
	 */
	async parseFRData(rawData: string): Promise<ChannelData> {
		const lines = rawData
			.split('\n')
			.map((line) => line.trim())
			.filter((line) => line && !line.startsWith('#'));

		// Improved data extraction with header detection
		const parsed = lines.reduce(
			(acc, line) => {
				const parts = line.split(/[\s,]+/).filter((p) => p !== '');

				// Skip lines with insufficient data or non-numeric values
				if (parts.length < 2 || isNaN(Number(parts[0])) || isNaN(Number(parts[1]))) {
					return acc;
				}

				const freq = this._parseFrequency(parts[0]);
				const db = parseFloat(parts[1]);
				const weight = parts[2] ? parseFloat(parts[2]) : null;

				if (this._isValidDataPoint(freq, db)) {
					acc.data.push([freq, db]);
					if (weight !== null) acc.metadata.weights.push(weight);
				}
				return acc;
			},
			{
				data: [] as FRDataPoint[],
				metadata: {
					weights: [] as number[],
					minFreq: Infinity,
					maxFreq: -Infinity
				}
			}
		);

		if (parsed.data.length !== 0) {
			// Sort data by frequency
			parsed.data.sort((a, b) => a[0] - b[0]);

			// Resample to standard frequencies (1/48oct)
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

	/**
	 * Fetch raw frequency response text data from a file
	 */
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

	/** The frequency column, already known to be numeric (`parseFRData` skips the line otherwise). */
	_parseFrequency(value: string): number {
		return parseFloat(value);
	},

	/**
	 * Resample raw data onto the standard 1/48oct frequencies. `rawData` must be sorted
	 * by frequency (`parseFRData` sorts it), so the cursors follow the ascending targets.
	 *
	 * Where the source is denser than the grid — REW exports and FFT data usually are —
	 * each grid point takes the power mean of the raw points in its 1/48oct cell, so no
	 * sample is skipped. Sparser stretches are linearly interpolated.
	 */
	_resampleToStandard(rawData: FRDataPoint[]): FRDataPoint[] {
		const halfStep = Math.pow(2, 1 / 96);
		let cellStart = 0;
		let cursor = 0;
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

			// First raw point above the target, or rawData.length if there is none
			while (cursor < rawData.length && rawData[cursor][0] <= targetFreq) cursor++;
			const index = cursor === rawData.length ? -1 : cursor;

			if (index === -1) {
				// If beyond last point, return last value
				const lastPoint = rawData[rawData.length - 1];
				return [targetFreq, lastPoint[1]] as FRDataPoint;
			} else if (index === 0) {
				// If before first point, return first value
				const firstPoint = rawData[0];
				return [targetFreq, firstPoint[1]] as FRDataPoint;
			} else {
				// Interpolate between points
				const [freq1, db1] = rawData[index - 1];
				const [freq2, db2] = rawData[index];
				const ratio = (targetFreq - freq1) / (freq2 - freq1);
				const interpolatedDb = db1 + (db2 - db1) * ratio;
				return [targetFreq, interpolatedDb] as FRDataPoint;
			}
		});
	},

	/** Enhanced validation with frequency range checks */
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
