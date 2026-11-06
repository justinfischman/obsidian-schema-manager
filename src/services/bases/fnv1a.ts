const PRIME = 0x01000193;
const OFFSET_A = 0x811c9dc5;
const OFFSET_B = 0x9747b28c;

/**
 * Stable, dependency-free content hash: two FNV-1a 32-bit lanes over the UTF-8 bytes,
 * rendered as 16 hex digits. Detects edits; it is not a security primitive.
 */
export function contentHash(text: string): string {
	const bytes = new TextEncoder().encode(text);
	let a = OFFSET_A;
	let b = OFFSET_B;
	for (const byte of bytes) {
		a = Math.imul(a ^ byte, PRIME) >>> 0;
		b = Math.imul(b ^ (byte + 0x5b), PRIME) >>> 0;
	}
	return `${a.toString(16).padStart(8, '0')}${b.toString(16).padStart(8, '0')}`;
}
