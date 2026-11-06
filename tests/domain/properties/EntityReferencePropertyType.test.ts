import { describe, expect, it } from 'vitest';
import type { PropertyDefinition } from '../../../src/domain/PropertyDefinition';
import {
	EntityReferencePropertyType,
	parseWikiLink,
} from '../../../src/domain/properties/EntityReferencePropertyType';

const def: PropertyDefinition = {
	id: 'p1', key: 'owner', label: 'Owner', typeId: 'entityReference', required: false,
	options: { targetEntityTypeId: 'person' },
};

describe('parseWikiLink', () => {
	it('parses plain, aliased and foldered links', () => {
		expect(parseWikiLink('[[Ann]]')).toEqual({ target: 'Ann' });
		expect(parseWikiLink('[[Ann|The Boss]]')).toEqual({ target: 'Ann', alias: 'The Boss' });
		expect(parseWikiLink('[[people/Ann]]')).toEqual({ target: 'people/Ann' });
		expect(parseWikiLink(' [[Ann|]] ')).toEqual({ target: 'Ann' });
	});
	it('rejects non-links', () => {
		for (const bad of ['Ann', '[[]]', '[[ ]]', '[[Ann]', '[[A]] x', '[[[A]]]', '']) {
			expect(parseWikiLink(bad)).toBeNull();
		}
	});
});

describe('EntityReferencePropertyType', () => {
	const ref = new EntityReferencePropertyType();
	it('validates wikilinks or null only', () => {
		expect(ref.validate(null)).toBeNull();
		expect(ref.validate('[[Ann]]')).toBeNull();
		expect(ref.validate('Ann')).not.toBeNull();
		expect(ref.validate(3)).not.toBeNull();
	});
	it('coerces names and keeps links', () => {
		expect(ref.coerce(' Ann ')).toEqual({ ok: true, value: '[[Ann]]' });
		expect(ref.coerce('[[Ann|A]]')).toEqual({ ok: true, value: '[[Ann|A]]' });
		expect(ref.coerce(' [[people/Ann]] ')).toEqual({ ok: true, value: '[[people/Ann]]' });
	});
	it('handles empties and invalid input', () => {
		expect(ref.coerce('')).toEqual({ ok: true, value: null });
		expect(ref.coerce('  ')).toEqual({ ok: true, value: null });
		expect(ref.coerce(null)).toEqual({ ok: true, value: null });
		expect(ref.coerce(4).ok).toBe(false);
		expect(ref.coerce('a|b').ok).toBe(false);
	});
	it('defaults, column and field', () => {
		expect(ref.defaultValue({ ...def, defaultValue: '[[Ann]]' })).toBe('[[Ann]]');
		expect(ref.defaultValue({ ...def, defaultValue: 'Ann' })).toBeNull();
		expect(ref.toBaseColumn(def)).toEqual({ key: 'owner', displayName: 'Owner' });
		expect(ref.fieldDescriptor(def)).toEqual({ kind: 'entityReference', targetEntityTypeId: 'person' });
		expect(ref.fieldDescriptor({ ...def, options: {} })).toEqual({ kind: 'entityReference' });
	});
});
