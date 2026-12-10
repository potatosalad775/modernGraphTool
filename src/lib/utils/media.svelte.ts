import { MediaQuery } from 'svelte/reactivity';

/**
 * A phone held upright: narrower than Tailwind's `sm` step. Not `appStore.isMobile`, which is
 * the stacked layout and takes in a tablet. By width and not by touch: a tablet has a touch
 * screen and room for a popover. `false` where there is no `window`.
 */
export const narrowScreen = new MediaQuery('width < 40rem', false);

/** A finger, not a cursor: the primary pointer is coarse. For what CSS's `pointer-coarse:` cannot reach, such as a prop. */
export const coarsePointer = new MediaQuery('pointer: coarse', false);
