import { describe, expect, it } from 'vitest';
import { createDefaultPropertyTypes } from '../../../src/domain/properties/defaultPropertyTypes';

describe('createDefaultPropertyTypes', () => {
	it('registers all ten built-in types', () => {
		const ids = createDefaultPropertyTypes().list().map((t) => t.id).sort();
		expect(ids).toEqual([
			'checkbox', 'date', 'datetime', 'entityReference', 'longText',
			'multiSelect', 'number', 'select', 'text', 'url',
		]);
	});

	it('returns an independent registry each call', () => {
		expect(createDefaultPropertyTypes()).not.toBe(createDefaultPropertyTypes());
	});
});
