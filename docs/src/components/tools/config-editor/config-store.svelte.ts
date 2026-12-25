import { createDefaultConfig, type ConfigFormState } from '../../../utils/configDefaults';

/** One editor per page, so ConfigEditor and the sections share a module-level singleton. */
class ConfigEditorStore {
	config = $state<ConfigFormState>(createDefaultConfig());

	/** Replace the whole config — used by the three import paths. */
	load(next: ConfigFormState) {
		this.config = next;
	}

	reset() {
		this.config = createDefaultConfig();
	}
}

export const configEditor = new ConfigEditorStore();
