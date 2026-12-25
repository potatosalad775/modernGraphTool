import { describe, it, expect } from 'vitest';
import Base62 from './base62.js';

describe('Base62', () => {
	it('returns "0" for an empty string', () => {
		expect(Base62.encode('')).toBe('0');
	});

	// Shared links use this alphabet. Round trips are in untrusted-input.property.spec.ts.
	it('keeps the format of shared links', () => {
		expect(Base62.charset).toBe('0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz');
		expect(Base62.encode('hello')).toBe('7tQLFHz');
	});
});
