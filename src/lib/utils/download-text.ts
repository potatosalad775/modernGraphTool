/**
 * How long a download's URL stays readable. iOS Safari asks whether to view or download the file and
 * only reads it after the answer, with no event to tell when.
 */
const REVOKE_DELAY_MS = 60_000;

/** Triggers a browser download of `blob` as a file named `filename`. */
export function downloadBlob(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = filename;
	a.click();
	setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

/** Triggers a browser download of `text` as a file named `filename`. */
export function downloadText(text: string, filename: string): void {
	downloadBlob(new Blob([text], { type: 'text/plain' }), filename);
}
