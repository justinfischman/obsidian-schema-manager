import { describe, expect, it } from 'vitest';
import { EntityRef } from '../../../src/domain/EntityRef';
import { FieldRendererRegistry } from '../../../src/ui/fields/FieldRendererRegistry';
import type { FieldRenderer } from '../../../src/ui/fields/FieldRenderer';
import { buildReferenceOptions } from '../../../src/ui/fields/ReferenceOptions';

const ada = new EntityRef('person', 'People/Ada.md', 'Ada');

describe('buildReferenceOptions', () => {
	it('maps entities to wikilink options', () => {
		expect(buildReferenceOptions([ada], null)).toEqual([{ value: '[[People/Ada|Ada]]', label: 'Ada' }]);
	});
	it('keeps a current value that is not in the list', () => {
		expect(buildReferenceOptions([ada], '[[Gone]]')).toEqual([
			{ value: '[[People/Ada|Ada]]', label: 'Ada' },
			{ value: '[[Gone]]', label: '[[Gone]]' },
		]);
	});
	it('does not duplicate a current value that is listed', () => {
		expect(buildReferenceOptions([ada], '[[People/Ada|Ada]]')).toHaveLength(1);
	});
});

describe('FieldRendererRegistry', () => {
	const text: FieldRenderer = { kind: 'text', render: () => undefined };
	it('returns registered renderers and rejects duplicates and unknown kinds', () => {
		const registry = new FieldRendererRegistry([text]);
		expect(registry.get('text')).toBe(text);
		expect(() => registry.register(text)).toThrow('already registered');
		expect(() => registry.get('number')).toThrow('No field renderer');
	});
});
