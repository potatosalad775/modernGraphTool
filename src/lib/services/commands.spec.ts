import { describe, it, expect, beforeEach } from 'vitest';
import {
	AddFRDataCommand,
	RemoveFRDataCommand,
	UpdateFieldsCommand,
	UpdateYOffsetCommand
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

	describe('UpdateFieldsCommand', () => {
		it('restores only the touched fields on undo', () => {
			store.set('a', makeFRDataObject('a', { dispChannel: ['AVG'] }));
			const cmd = new UpdateFieldsCommand('a', { dispChannel: ['L', 'R'] });
			cmd.execute(store);
			store.set('a', { ...store.data.get('a')!, dash: '5,5' });
			cmd.undo(store);
			expect(store.data.get('a')!.dispChannel).toEqual(['AVG']);
			expect(store.data.get('a')!.dash).toBe('5,5');
		});

		it('does nothing for non-existent uuid', () => {
			const cmd = new UpdateFieldsCommand('nonexistent', { hidden: true });
			cmd.execute(store);
			cmd.undo(store);
			expect(store.data.size).toBe(0);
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
			const other = new UpdateFieldsCommand('a', { hidden: true });
			other.execute(store);
			expect(new UpdateYOffsetCommand('a', 2).mergeWith(other)).toBe(false);
		});
	});
});
