import { describe, expect, it } from 'vitest';
import { Plugin } from 'obsidian';

describe('test setup', () => {
	it('resolves the obsidian stub', () => {
		expect(typeof Plugin).toBe('function');
	});
});
