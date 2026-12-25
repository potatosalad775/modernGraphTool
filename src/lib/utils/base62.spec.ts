import { describe, it, expect } from 'vitest';
import Base62 from './base62.js';

describe('Base62', () => {
	describe('encode', () => {
		it('returns "0" for an empty string', () => {
			expect(Base62.encode('')).toBe('0');
		});

		it('encodes a single character', () => {
			const encoded = Base62.encode('A');
			expect(encoded).toBeTruthy();
			expect(typeof encoded).toBe('string');
		});

		it('encodes a simple ASCII string', () => {
			const encoded = Base62.encode('hello');
			expect(encoded).toBeTruthy();
			expect(encoded.length).toBeGreaterThan(0);
		});

		it('only uses Base62 charset characters', () => {
			const charset = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
			const encoded = Base62.encode('test string with spaces!');
			for (const ch of encoded) {
				expect(charset).toContain(ch);
			}
		});
	});
});
