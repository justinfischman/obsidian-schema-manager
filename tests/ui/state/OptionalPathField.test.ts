import { describe, expect, it } from 'vitest';
import { OptionalPathField } from '../../../src/ui/state/OptionalPathField';

describe('OptionalPathField', () => {
	it('treats unset and blank as undefined with no problem', () => {
		for (const initial of [undefined, '', '   ']) {
			const field = new OptionalPathField(initial, 'The base path');
			expect(field.value).toBeUndefined();
			expect(field.text).toBe('');
			expect(field.problem()).toBeUndefined();
		}
	});

	it('round trips a valid path, trimming the input', () => {
		const field = new OptionalPathField('Library/Books.base', 'The base path');
		expect(field.value).toBe('Library/Books.base');
		field.set('  Templates/Book.md ');
		expect(field.value).toBe('Templates/Book.md');
		expect(field.problem()).toBeUndefined();
		field.set('');
		expect(field.value).toBeUndefined();
	});

	it.each(['../x.base', '/abs.base', 'a//b.base', '.schema-manager/x', 'C:x.base', 'a/{name}.base'])('rejects %j', (value) => {
		const field = new OptionalPathField(undefined, 'The base path');
		field.set(value);
		expect(field.problem()).toMatch(/^The base path /);
	});
});
