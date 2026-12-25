import { createAttachmentKey } from 'svelte/attachments';

/**
 * Spread onto an `<input type="number">` whose value is also derived from what it
 * applies. A plain `value={…}` rewrites the box mid-typing: the `3` of `30` is
 * clamped or reformatted before the `0` arrives. So the box is written only while
 * unfocused or once the edit is committed, and a partial or out-of-range number
 * is not applied until then.
 */
export function numberField(
	shown: () => string | number,
	min: number,
	max: number,
	apply: (value: number) => void
) {
	const show = (input: HTMLInputElement) => (input.value = String(shown()));
	return {
		min,
		max,
		defaultValue: String(shown()),
		oninput(event: { currentTarget: HTMLInputElement }) {
			const value = event.currentTarget.valueAsNumber;
			if (value >= min && value <= max) apply(value);
		},
		onchange(event: { currentTarget: HTMLInputElement }) {
			const value = event.currentTarget.valueAsNumber;
			if (!Number.isNaN(value)) apply(Math.max(min, Math.min(max, value)));
			show(event.currentTarget);
		},
		// No `apply`: the shown text is rounded, so re-applying it would nudge the colour.
		onblur(event: { currentTarget: HTMLInputElement }) {
			show(event.currentTarget);
		},
		[createAttachmentKey()]: (input: HTMLInputElement) => {
			const text = String(shown());
			if (input !== document.activeElement) input.value = text;
		}
	};
}
