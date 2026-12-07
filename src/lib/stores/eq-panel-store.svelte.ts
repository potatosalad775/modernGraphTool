export type EqTab = 'filters' | 'autoeq' | 'history' | 'device';

/**
 * The Equalizer panel's selected tab. Kept here, not in the panel, because the panel unmounts on
 * every panel switch and the user comes back to the tab they left. Not persisted: a reload opens
 * on Filters.
 */
class EqPanelStore {
	tab = $state<EqTab>('filters');
}

export const eqPanelStore = new EqPanelStore();
