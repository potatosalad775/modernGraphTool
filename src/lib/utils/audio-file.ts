const AUDIO_EXTENSIONS = [
	'mp3',
	'm4a',
	'm4b',
	'aac',
	'flac',
	'wav',
	'aif',
	'aiff',
	'ogg',
	'oga',
	'opus',
	'weba',
	'caf'
];
const AUDIO_NAME = new RegExp(`\\.(${AUDIO_EXTENSIONS.join('|')})$`, 'i');

/** The file picker's `accept`. */
export const AUDIO_FILE_ACCEPT = ['audio/*', ...AUDIO_EXTENSIONS.map((ext) => `.${ext}`)].join(',');

/**
 * Whether a file from a picked folder is a track, by its extension. The MIME type is no help: a
 * playlist is `audio/x-mpegurl`, and a folder also holds its cover, cue sheet and rip log.
 */
export function isAudioFile(file: File): boolean {
	return AUDIO_NAME.test(file.name);
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/**
 * By folder, then name, with numbers by value: "2 Intro" before "10 Outro". A folder's own files
 * come before its subfolders', so a "1 bonus" folder does not land among the album's tracks.
 */
export function compareFilePaths(a: File, b: File): number {
	const pathA = (a.webkitRelativePath || a.name).split('/');
	const pathB = (b.webkitRelativePath || b.name).split('/');
	for (let i = 0; i < Math.min(pathA.length, pathB.length) - 1; i++) {
		const order = collator.compare(pathA[i], pathB[i]);
		if (order !== 0) return order;
	}
	// Under the same folders so far: the shorter path is a file there, the longer a subfolder.
	if (pathA.length !== pathB.length) return pathA.length - pathB.length;
	const last = pathA.length - 1;
	return collator.compare(pathA[last], pathB[last]);
}

export interface AudioTags {
	/** Empty when the tags name none. */
	title: string;
	artist: string;
	album: string;
	cover: Blob | null;
}

/**
 * The title, artist, album and cover a file's tags give. The tag reader is a chunk of its own, loaded
 * on the first call. Rejects on a file whose format it doesn't know.
 */
export async function readAudioTags(file: File): Promise<AudioTags> {
	const { parseBlob, selectCover } = await import('music-metadata');
	const { common } = await parseBlob(file);
	const picture = selectCover(common.picture);
	return {
		title: common.title ?? '',
		artist: common.artist ?? '',
		album: common.album ?? '',
		cover: picture ? new Blob([picture.data.slice()], { type: picture.format }) : null
	};
}

/**
 * The codec the file's header names, such as `ALAC` or `MPEG-4/AAC`, read by the tag reader. Null
 * when it can't parse the file.
 */
export async function readAudioCodec(file: File): Promise<string | null> {
	try {
		const { parseBlob } = await import('music-metadata');
		const { format } = await parseBlob(file, { skipCovers: true });
		return format.codec ?? null;
	} catch {
		return null;
	}
}
