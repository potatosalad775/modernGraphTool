/**
 * Test audio: silent mono WAVs a browser decodes, tagged the way Picard and foobar2000 tag a WAV,
 * with an ID3v2.4 tag in an `id3 ` chunk; and sample-less M4As that name only their codec.
 */

export interface WavTags {
	title?: string;
	artist?: string;
	album?: string;
	/** PNG bytes. */
	cover?: Uint8Array;
}

/** A 1×1 PNG. */
export const TINY_PNG = Uint8Array.from(
	atob(
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
	),
	(c) => c.charCodeAt(0)
);

const RATE = 8000;
const utf8 = new TextEncoder();

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let at = 0;
	for (const p of parts) {
		out.set(p, at);
		at += p.length;
	}
	return out;
}

/** ID3v2.4 sizes keep the top bit of each byte clear. */
function syncsafe(n: number): Uint8Array {
	return Uint8Array.of((n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f);
}

function frame(id: string, body: Uint8Array): Uint8Array {
	return concat([utf8.encode(id), syncsafe(body.length), Uint8Array.of(0, 0), body]);
}

const UTF8 = 3;

function id3(tags: WavTags): Uint8Array {
	const frames: Uint8Array[] = [];
	const text = (value: string) => concat([Uint8Array.of(UTF8), utf8.encode(value)]);
	if (tags.title) frames.push(frame('TIT2', text(tags.title)));
	if (tags.artist) frames.push(frame('TPE1', text(tags.artist)));
	if (tags.album) frames.push(frame('TALB', text(tags.album)));
	if (tags.cover) {
		// Encoding, MIME type, picture type 3 (front cover), an empty description, the image.
		const head = concat([Uint8Array.of(UTF8), utf8.encode('image/png'), Uint8Array.of(0, 3, 0)]);
		frames.push(frame('APIC', concat([head, tags.cover])));
	}
	const body = concat(frames);
	return concat([utf8.encode('ID3'), Uint8Array.of(4, 0, 0), syncsafe(body.length), body]);
}

function chunk(id: string, body: Uint8Array): Uint8Array<ArrayBuffer> {
	const size = new Uint8Array(4);
	new DataView(size.buffer).setUint32(0, body.length, true);
	return concat([
		utf8.encode(id),
		size,
		body,
		body.length % 2 ? Uint8Array.of(0) : Uint8Array.of()
	]);
}

/** Silent 8-bit mono at 8 kHz: 8 kB a second. */
export function silentWav(
	name: string,
	{ seconds = 1, tags }: { seconds?: number; tags?: WavTags } = {}
): File {
	const fmt = new Uint8Array(16);
	const view = new DataView(fmt.buffer);
	view.setUint16(0, 1, true); // PCM
	view.setUint16(2, 1, true); // mono
	view.setUint32(4, RATE, true);
	view.setUint32(8, RATE, true); // byte rate
	view.setUint16(12, 1, true); // block align
	view.setUint16(14, 8, true); // bits per sample
	// 8-bit PCM is unsigned: 128 is silence.
	const data = new Uint8Array(Math.round(seconds * RATE)).fill(128);
	const chunks = [
		chunk('fmt ', fmt),
		...(tags ? [chunk('id3 ', id3(tags))] : []),
		chunk('data', data)
	];
	const riff = chunk('RIFF', concat([utf8.encode('WAVE'), ...chunks]));
	return new File([riff], name, { type: 'audio/wav' });
}

function u32(n: number): Uint8Array<ArrayBuffer> {
	const bytes = new Uint8Array(4);
	new DataView(bytes.buffer).setUint32(0, n);
	return bytes;
}

function box(type: string, ...body: Uint8Array[]): Uint8Array<ArrayBuffer> {
	const content = concat(body);
	return concat([u32(8 + content.length), utf8.encode(type), content]);
}

/** A box whose version and flags, both zero, come before its fields. */
const fullBox = (type: string, ...body: Uint8Array[]) => box(type, new Uint8Array(4), ...body);

/**
 * An M4A whose one track is described but has no samples: enough for the tag reader to name its
 * codec, `alac` for Apple Lossless or `mp4a` for AAC. Nothing decodes it.
 */
export function emptyM4a(name: string, codec: 'alac' | 'mp4a'): File {
	const sampleEntry = box(
		codec,
		new Uint8Array(6),
		Uint8Array.of(0, 1), // data reference index
		new Uint8Array(8),
		Uint8Array.of(0, 1, 0, 16), // mono, 16-bit
		new Uint8Array(4),
		u32(RATE << 16) // 16.16 fixed point
	);
	// Creation and modification times, track ID 1, then zeros through the matrix and the size.
	const trackHeader = fullBox('tkhd', new Uint8Array(8), u32(1), new Uint8Array(68));
	const sampleTable = box('stbl', fullBox('stsd', u32(1), sampleEntry));
	const moov = box('moov', box('trak', trackHeader, box('mdia', box('minf', sampleTable))));
	const ftyp = box('ftyp', utf8.encode('M4A '), u32(0), utf8.encode('M4A isom'));
	return new File([concat([ftyp, moov])], name, { type: 'audio/mp4' });
}
