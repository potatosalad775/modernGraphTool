import { describe, it, expect, beforeEach } from 'vitest';
import { eqStore } from './eq-store.svelte.js';

describe('EQStore', () => {
	beforeEach(() => {
		eqStore.filters = [];
		eqStore.preamp = 0;
		eqStore.isEnabled = false;
		eqStore.momentaryOverride = null;
		eqStore.momentaryRestore = null;
		eqStore.sourcePhoneUUID = null;
		eqStore.autoEqTargetUUID = null;
		eqStore.channelScope = 'BOTH';
	});

	describe('state updates', () => {
		it('drops the run pick when the source device changes', () => {
			eqStore.sourcePhoneUUID = 'a';
			eqStore.sourceSample = { index: 1, variant: '' };

			eqStore.sourcePhoneUUID = 'a';
			expect(eqStore.sourceSample).toEqual({ index: 1, variant: '' });

			eqStore.sourcePhoneUUID = 'b';
			expect(eqStore.sourceSample).toBeNull();
		});

		it('resets the channel scope when the device changes, not when the first is picked', () => {
			eqStore.channelScope = 'L';
			eqStore.sourcePhoneUUID = 'a';
			expect(eqStore.channelScope).toBe('L');

			eqStore.sourcePhoneUUID = 'a';
			expect(eqStore.channelScope).toBe('L');

			eqStore.sourcePhoneUUID = 'b';
			expect(eqStore.channelScope).toBe('BOTH');
		});
	});

	describe('setEnabled', () => {
		beforeEach(() => {
			eqStore.sourcePhoneUUID = 'source';
		});

		it('sets isEnabled with no hold', () => {
			eqStore.setEnabled(true);
			expect(eqStore.isEnabled).toBe(true);
			expect(eqStore.momentaryRestore).toBeNull();

			eqStore.setEnabled(false);
			expect(eqStore.isEnabled).toBe(false);
		});

		it('during a bypass hold keeps bypassing and lands off on release', () => {
			eqStore.isEnabled = true;
			eqStore.holdMomentary();

			eqStore.setEnabled(false);

			expect(eqStore.isEnabled).toBe(false);
			expect(eqStore.momentaryOverride).toBe('bypass');
			eqStore.releaseMomentary();
			expect(eqStore.isEnabled).toBe(false);
		});

		it('during an audition hold keeps auditioning and lands on on release', () => {
			eqStore.isEnabled = false;
			eqStore.holdMomentary();

			eqStore.setEnabled(true);

			expect(eqStore.isEnabled).toBe(true);
			expect(eqStore.momentaryOverride).toBe('audition');
			eqStore.releaseMomentary();
			expect(eqStore.isEnabled).toBe(true);
		});
	});
});
