import { vi } from 'vitest';
import type { DeviceConnection, PeqCapabilities } from '#lib/device-peq/types.js';
import { hardwareProfile } from './eq-profiles.js';

/** A FiiO KA17's capabilities. Its bypass preset, slot 240, reads as "EQ off". */
export const HARDWARE_CAPS: PeqCapabilities = {
	canRead: true,
	canWrite: true,
	readsPreamp: false,
	readsSlot: false,
	writesPreamp: true,
	writesSlot: false,
	readsCurrentSlot: true,
	readsEnabled: false,
	canEnable: true,
	slots: [
		{ id: 0, name: 'Jazz' },
		{ id: 160, name: 'USER1' },
		{ id: 240, name: 'BYPASS', bypass: true }
	],
	disconnectOnSave: false,
	experimental: false
};

/** A connected FiiO KA17 over USB HID. */
export function hardwareConnection(overrides: Partial<DeviceConnection> = {}): DeviceConnection {
	return {
		device: {
			capabilities: HARDWARE_CAPS,
			pull: vi.fn(),
			push: vi.fn(),
			currentSlot: vi.fn(),
			eqEnabled: vi.fn(),
			setEnabled: vi.fn(),
			close: vi.fn()
		},
		connectionType: 'hid',
		name: 'FiiO KA17',
		profile: hardwareProfile('fiio-ka17', { bandCount: 10 }),
		profileSource: 'device',
		profileId: 'fiio-ka17',
		identity: {},
		...overrides
	};
}
