/**
 * What floats over the page, written once: the panel look, and the order of the layers.
 * The modal's own classes are in `dialog-shell.ts`.
 */

/**
 * The layers, lowest first. A `z-10` inside a component only orders siblings and is not one of
 * these. Anything that covers the page takes its layer from here, so a new overlay cannot land
 * above the tooltip or under the scrim by accident. Only the skip links in AppShell sit higher
 * (`focus:z-100`): they must show over everything when focused.
 */
export const layerClass = {
	/** The veil behind a modal or a drawer. */
	overlay: 'z-40',
	/** Popovers, menus, drawers and the modal card. */
	floating: 'z-50',
	/** Tooltips: above an open popover, whose buttons have them. */
	tooltip: 'z-60'
} as const;

/** A popover, a menu, a dropdown list: the card that floats next to its trigger. */
export const floatingSurfaceClass = `${layerClass.floating} rounded-lg border border-line bg-base-200 shadow-xl`;
