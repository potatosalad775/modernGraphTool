import { describe, it, expect } from 'vitest';
import { compareFilePaths, isAudioFile, readAudioCodec, readAudioTags } from './audio-file.js';
import { emptyM4a, silentWav, TINY_PNG } from './__fixtures__/audio-files.js';

const named = (name: string) => new File([], name);

describe('readAudioTags', () => {
	it('reads the title, the artist, the album and the cover', async () => {
		const file = silentWav('take-5.wav', {
			tags: {
				title: 'Take Five',
				artist: 'The Dave Brubeck Quartet',
				album: 'Time Out',
				cover: TINY_PNG
			}
		});

		const tags = await readAudioTags(file);

		expect(tags.title).toBe('Take Five');
		expect(tags.artist).toBe('The Dave Brubeck Quartet');
		expect(tags.album).toBe('Time Out');
		expect(tags.cover?.type).toBe('image/png');
		expect(new Uint8Array(await tags.cover!.arrayBuffer())).toEqual(TINY_PNG);
	});

	it('gives empty fields for a file without tags', async () => {
		expect(await readAudioTags(silentWav('take-3.wav'))).toEqual({
			title: '',
			artist: '',
			album: '',
			cover: null
		});
	});

	it('rejects a file it cannot read', async () => {
		await expect(readAudioTags(new File(['not audio'], 'notes.txt'))).rejects.toThrow();
	});
});

describe('readAudioCodec', () => {
	it('tells Apple Lossless from the AAC an M4A usually holds', async () => {
		expect(await readAudioCodec(emptyM4a('lossless.m4a', 'alac'))).toBe('ALAC');
		expect(await readAudioCodec(emptyM4a('lossy.m4a', 'mp4a'))).toBe('MPEG-4/AAC');
	});

	it('is null for a file it cannot read', async () => {
		expect(await readAudioCodec(new File(['not audio'], 'notes.m4a'))).toBeNull();
	});
});

describe('isAudioFile', () => {
	it('keeps the tracks of a folder and leaves the rest out', () => {
		const kept = ['01 Intro.flac', '02 Song.MP3', 'live.m4a', 'take.wav', 'demo.opus', 'set.weba'];
		const left = ['cover.jpg', 'album.cue', 'rip.log', 'playlist.m3u', 'flac'];
		expect(
			kept
				.map(named)
				.filter(isAudioFile)
				.map((f) => f.name)
		).toEqual(kept);
		expect(left.map(named).filter(isAudioFile)).toEqual([]);
	});
});

describe('compareFilePaths', () => {
	it('orders numbered names by value', () => {
		const files = ['10 Outro.flac', '2 Song.flac', '1 Intro.flac'].map(named);
		expect(files.sort(compareFilePaths).map((f) => f.name)).toEqual([
			'1 Intro.flac',
			'2 Song.flac',
			'10 Outro.flac'
		]);
	});

	it("orders a folder's own files before its subfolders'", () => {
		const inFolder = (path: string) => {
			const file = named(path.split('/').at(-1)!);
			Object.defineProperty(file, 'webkitRelativePath', { value: path });
			return file;
		};
		const files = ['Album/1 bonus/x.mp3', 'Album/2.mp3', 'B-sides/1.mp3', 'Album/1.mp3'].map(
			inFolder
		);
		expect(files.sort(compareFilePaths).map((f) => f.webkitRelativePath)).toEqual([
			'Album/1.mp3',
			'Album/2.mp3',
			'Album/1 bonus/x.mp3',
			'B-sides/1.mp3'
		]);
	});
});
