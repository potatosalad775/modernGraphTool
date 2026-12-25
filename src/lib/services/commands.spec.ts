import { describe, it, expect, beforeEach } from 'vitest';
import {
	AddFRDataCommand,
	RemoveFRDataCommand,
	UpdateDisplayChannelCommand,
	UpdateDashPatternCommand,
	UpdateVisibilityCommand,
	UpdateFRDataWithRawDataCommand,
	UpdateYOffsetCommand,
	UpdateSampleDisplayCommand
} from './commands.js';
import type { FRStoreWriteAPI } from './command-history.svelte.js';
import type { FRDataObject } from '#lib/types/data-types.js';

/** Simple in-memory store for testing */
function createMockStore(): FRStoreWriteAPI & { data: Map<string, FRDataObject> } {
	const data = new Map<string, FRDataObject>();
	return {
		data,
		get(uuid: string) {
			return data.get(uuid) ?? null;
		},
		set(uuid: string, obj: FRDataObject) {
			data.set(uuid, obj);
		},
		delete(uuid: string) {
			data.delete(uuid);
		}
	};
}

function makeFRDataObject(uuid: string, overrides: Partial<FRDataObject> = {}): FRDataObject {
	return {
		uuid,
		type: 'phone',
		identifier: `Test ${uuid}`,
		channels: {
			L: { data: [[1000, 80]], metadata: { minFreq: 20, maxFreq: 20000 } },
			R: { data: [[1000, 78]], metadata: { minFreq: 20, maxFreq: 20000 } },
			AVG: { data: [[1000, 79]], metadata: { minFreq: 20, maxFreq: 20000 } }
		},
		dispChannel: ['AVG'],
		colors: { L: '#ff0000', R: '#0000ff', AVG: '#00ff00' },
		dash: '',
		...overrides
	};
}

describe('Commands', () => {
	let store: ReturnType<typeof createMockStore>;

	beforeEach(() => {
		store = createMockStore();
	});

	describe('AddFRDataCommand', () => {
		it('deep-copies the input (no shared references)', () => {
			const obj = makeFRDataObject('a');
			const cmd = new AddFRDataCommand(obj);
			obj.identifier = 'mutated';
			cmd.execute(store);
			expect(store.data.get('a')!.identifier).toBe('Test a');
		});
	});

	describe('RemoveFRDataCommand', () => {
		it('is safe to undo when item was not in store', () => {
			const cmd = new RemoveFRDataCommand('nonexistent');
			cmd.execute(store);
			cmd.undo(store);
			expect(store.data.has('nonexistent')).toBe(false);
		});
	});

	describe('UpdateDisplayChannelCommand', () => {
		it('restores previous channel on undo', () => {
			store.set('a', makeFRDataObject('a', { dispChannel: ['AVG'] }));
			const cmd = new UpdateDisplayChannelCommand('a', ['L', 'R']);
			cmd.execute(store);
			cmd.undo(store);
			expect(store.data.get('a')!.dispChannel).toEqual(['AVG']);
		});

		it('does nothing for non-existent uuid', () => {
			const cmd = new UpdateDisplayChannelCommand('nonexistent', ['L']);
			cmd.execute(store);
			expect(store.data.size).toBe(0);
		});
	});

	describe('UpdateDashPatternCommand', () => {
		it('restores previous dash on undo', () => {
			store.set('a', makeFRDataObject('a', { dash: '' }));
			const cmd = new UpdateDashPatternCommand('a', '5,5');
			cmd.execute(store);
			cmd.undo(store);
			expect(store.data.get('a')!.dash).toBe('');
		});
	});

	describe('UpdateFRDataWithRawDataCommand', () => {
		it('replaces the entire FRDataObject', () => {
			store.set('a', makeFRDataObject('a'));
			const newObj = makeFRDataObject('a', { identifier: 'Updated' });
			const cmd = new UpdateFRDataWithRawDataCommand('a', newObj);
			cmd.execute(store);
			expect(store.data.get('a')!.identifier).toBe('Updated');
		});

		it('restores previous object on undo', () => {
			store.set('a', makeFRDataObject('a'));
			const newObj = makeFRDataObject('a', { identifier: 'Updated' });
			const cmd = new UpdateFRDataWithRawDataCommand('a', newObj);
			cmd.execute(store);
			cmd.undo(store);
			expect(store.data.get('a')!.identifier).toBe('Test a');
		});
	});

	describe('UpdateYOffsetCommand', () => {
		it("mergeWith takes over the previous command's starting offset", () => {
			store.set('a', makeFRDataObject('a', { yOffset: 2 }));
			const first = new UpdateYOffsetCommand('a', 3);
			first.execute(store);
			const second = new UpdateYOffsetCommand('a', 4);
			expect(second.mergeWith(first)).toBe(true);
			second.execute(store);
			second.undo(store);
			expect(store.data.get('a')!.yOffset).toBe(2);
			// A redo-undo round trip keeps restoring the original.
			second.execute(store);
			expect(store.data.get('a')!.yOffset).toBe(4);
			second.undo(store);
			expect(store.data.get('a')!.yOffset).toBe(2);
		});

		it('mergeWith refuses another curve and other command kinds', () => {
			store.set('a', makeFRDataObject('a'));
			store.set('b', makeFRDataObject('b'));
			const onA = new UpdateYOffsetCommand('a', 1);
			onA.execute(store);
			expect(new UpdateYOffsetCommand('b', 1).mergeWith(onA)).toBe(false);
			const other = new UpdateVisibilityCommand('a', true);
			other.execute(store);
			expect(new UpdateYOffsetCommand('a', 2).mergeWith(other)).toBe(false);
		});
	});

	describe('UpdateSampleDisplayCommand', () => {
		it('defaults to empty array when no previous dispSamples', () => {
			store.set('a', makeFRDataObject('a'));
			const cmd = new UpdateSampleDisplayCommand('a', ['sample0_L']);
			cmd.execute(store);
			cmd.undo(store);
			expect(store.data.get('a')!.dispSamples).toEqual([]);
		});

		it('does nothing for non-existent uuid', () => {
			const cmd = new UpdateSampleDisplayCommand('nonexistent', ['sample0_L']);
			cmd.execute(store);
			expect(store.data.size).toBe(0);
		});

		it('undoes to fill off and average on when the item carried no toggles', () => {
			// A plain curve has neither field set, and `showAvg` absent must mean
			// "drawn" — otherwise undo would make an ordinary phone disappear.
			store.set('a', makeFRDataObject('a'));
			const cmd = new UpdateSampleDisplayCommand('a', ['sample0_AVG'], true, false);
			cmd.execute(store);
			cmd.undo(store);
			expect(store.data.get('a')!.showFill).toBe(false);
			expect(store.data.get('a')!.showAvg).toBe(true);
		});
	});
});
