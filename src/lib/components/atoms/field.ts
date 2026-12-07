/**
 * The look of a box you type or pick in, shared by `Input`, `NumberField` and `NativeSelect`,
 * so the three are the same box at the same height. Heights come from the control scale in
 * layout.css, the one `Button` reads, which is what lines a field up with the button beside it.
 */

/** Border, surface, focus ring and the disabled / invalid states. */
export const fieldClass =
	'rounded-md border border-line-control bg-base-100 text-base-content transition-colors placeholder:text-subtle focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-[invalid=true]:border-error';

/** Height, side padding and text size. `xs` is for a number inside a dense row. */
export const fieldSizeClass = {
	xs: 'h-(--control-xs) px-1 text-xs',
	sm: 'h-(--control-sm) px-2 text-xs',
	md: 'h-(--control-md) px-2.5 text-sm',
	lg: 'h-(--control-lg) px-3 text-sm'
} as const;

export type FieldSize = keyof typeof fieldSizeClass;
