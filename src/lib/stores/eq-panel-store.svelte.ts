export type EqTab = 'filters' | 'autoeq' | 'history' | 'device';

/**
 * The Equalizer panel's selected tab and whether its audio player is open. Kept here, not in the
 * panel, because the panel unmounts on every panel switch and the user comes back to what they
 * left. Not persisted: a reload opens on Filters with the player closed.
 */
class EqPanelStore {
	tab = $state<EqTab>('filters');
	playerOpen = $state(false);
}

export const eqPanelStore = new EqPanelStore();
