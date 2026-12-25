import { describe, it, expect, beforeEach, vi } from 'vitest';

const sonner = vi.hoisted(() => ({
	loading: vi.fn(),
	custom: vi.fn(),
	promise: vi.fn(),
	error: vi.fn(),
	warning: vi.fn()
}));

vi.mock('svelte-sonner', () => ({ toast: sonner }));

import { toast } from './toast.js';

describe('toast', () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it.each(['error', 'warning'] as const)('keeps a %s until dismissed', (type) => {
		toast[type]('Something went wrong');

		expect(sonner[type]).toHaveBeenCalledWith('Something went wrong', {
			duration: Infinity,
			id: `${type}:Something went wrong`
		});
	});

	it.each(['error', 'warning'] as const)('lets a %s pass its own duration', (type) => {
		toast[type]('Heads up', { duration: 1500 });

		expect(sonner[type]).toHaveBeenCalledWith('Heads up', {
			duration: 1500,
			id: `${type}:Heads up`
		});
	});

	it('lets a caller pass its own id, and keeps its other options', () => {
		const action = { label: 'Undo', onClick: () => {} };
		toast.error('Failed', { id: 'mine', description: 'why', action });

		expect(sonner.error).toHaveBeenCalledWith('Failed', {
			duration: Infinity,
			id: 'mine',
			description: 'why',
			action
		});
	});

	it('does not invent an id for a component message', () => {
		const component = () => {};
		toast.error(component as never);

		expect(sonner.error.mock.calls[0][1].id).toBeUndefined();
	});
});
