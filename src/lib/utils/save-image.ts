import { downloadBlob } from './download-text.js';

/** iPadOS Safari calls itself a Mac, and no Mac has a touch screen. */
function isIos(): boolean {
	const { userAgent, maxTouchPoints } = navigator;
	return (
		/iPad|iPhone|iPod/.test(userAgent) || (userAgent.includes('Macintosh') && maxTouchPoints > 1)
	);
}

/**
 * Hands `image` to the visitor: the share sheet on iOS, a download everywhere else. Resolves to
 * `false` when the visitor closed the sheet.
 *
 * iOS only, since its sheet can save to Photos and to Files. Android's lists apps to send to and
 * usually has no way to save, which its download does.
 *
 * The sheet only opens within 5 seconds of a tap, which drawing the image can outlast. Then
 * `onTapExpired` is called instead, and this resolves to `false`: ask for a tap, and call again
 * without it.
 */
export async function saveImage(
	image: Blob,
	filename: string,
	onTapExpired?: () => void
): Promise<boolean> {
	const files = [new File([image], filename, { type: image.type })];
	if (isIos() && 'canShare' in navigator && navigator.canShare({ files })) {
		try {
			await navigator.share({ files });
			return true;
		} catch (error) {
			const reason = error instanceof DOMException ? error.name : '';
			if (reason === 'AbortError') return false;
			if (reason === 'NotAllowedError' && onTapExpired) {
				onTapExpired();
				return false;
			}
			console.warn('Share sheet unavailable, downloading instead:', error);
		}
	}
	downloadBlob(image, filename);
	return true;
}
