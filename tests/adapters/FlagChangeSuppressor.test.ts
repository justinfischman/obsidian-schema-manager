import { describe, expect, it } from 'vitest';
import { FlagChangeSuppressor } from '../../src/adapters/FlagChangeSuppressor';

describe('FlagChangeSuppressor', () => {
	it('is active only while work runs and returns its result', async () => {
		const s = new FlagChangeSuppressor();
		expect(s.active).toBe(false);
		const result = await s.suppress(async () => {
			expect(s.active).toBe(true);
			return 42;
		});
		expect(result).toBe(42);
		expect(s.active).toBe(false);
	});

	it('stays active until the outermost nested call ends', async () => {
		const s = new FlagChangeSuppressor();
		await s.suppress(async () => {
			await s.suppress(async () => undefined);
			expect(s.active).toBe(true);
		});
		expect(s.active).toBe(false);
	});

	it('resets after rejecting work and rethrows', async () => {
		const s = new FlagChangeSuppressor();
		await expect(s.suppress(async () => Promise.reject(new Error('bad')))).rejects.toThrow('bad');
		expect(s.active).toBe(false);
	});

	it('handles concurrent calls', async () => {
		const s = new FlagChangeSuppressor();
		let releaseA: () => void = () => undefined;
		const a = s.suppress(() => new Promise<void>((resolve) => (releaseA = resolve)));
		const b = s.suppress(async () => undefined);
		await b;
		expect(s.active).toBe(true);
		releaseA();
		await a;
		expect(s.active).toBe(false);
	});
});
