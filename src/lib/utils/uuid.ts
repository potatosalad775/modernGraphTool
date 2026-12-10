/**
 * A random version 4 UUID, for a curve's id.
 *
 * `crypto.randomUUID` exists only in a secure context: HTTPS or `localhost`. A site served
 * over plain HTTP from another address (a dev server opened from a phone on the same network,
 * a NAS on a home LAN) does not have it, and every curve failed to load there. So where it is
 * missing the id is built from `crypto.getRandomValues`, which has no such limit.
 */
export function randomUuid(): string {
	// The types say it is always there. Outside a secure context it is not.
	const maybe: Partial<Pick<Crypto, 'randomUUID'>> = crypto;
	// eslint-disable-next-line no-restricted-properties -- the one place that may call it
	if (maybe.randomUUID) return crypto.randomUUID();

	const bytes = crypto.getRandomValues(new Uint8Array(16));
	bytes[6] = (bytes[6] & 0x0f) | 0x40; // version 4
	bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant 10xx
	const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));
	return [
		hex.slice(0, 4).join(''),
		hex.slice(4, 6).join(''),
		hex.slice(6, 8).join(''),
		hex.slice(8, 10).join(''),
		hex.slice(10).join('')
	].join('-');
}
