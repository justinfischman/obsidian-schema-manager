import { describe, expect, it } from 'vitest';
import { EntityType } from '../../../src/domain/EntityType';
import type { PropertyDefinition } from '../../../src/domain/PropertyDefinition';
import { Schema } from '../../../src/domain/Schema';
import { NumberPropertyType } from '../../../src/domain/properties/NumberPropertyType';
import { PropertyTypeRegistry } from '../../../src/domain/properties/PropertyTypeRegistry';
import { SelectPropertyType } from '../../../src/domain/properties/SelectPropertyType';
import { TextPropertyType } from '../../../src/domain/properties/TextPropertyType';
import { FormState } from '../../../src/ui/state/FormState';

function def(id: string, overrides: Partial<PropertyDefinition> = {}): PropertyDefinition {
	return { id, key: id, label: id, typeId: 'text', required: false, options: {}, ...overrides };
}

function registry(): PropertyTypeRegistry {
	const r = new PropertyTypeRegistry();
	r.register(new TextPropertyType());
	r.register(new NumberPropertyType());
	r.register(new SelectPropertyType());
	return r;
}

function typeOf(...props: PropertyDefinition[]): EntityType {
	return new EntityType({ id: 'thing', name: 'Thing', folder: 'Things', schema: new Schema(1, props) });
}

describe('FormState', () => {
	it('builds fields with descriptors and defaults', () => {
		const form = new FormState(
			typeOf(
				def('title', { required: true }),
				def('rank', { typeId: 'number', defaultValue: 3 }),
				def('kind', { typeId: 'select', options: { choices: ['a', 'b'] } }),
			),
			registry(),
		);
		const fields = form.fields();
		expect(fields.map((f) => f.descriptor.kind)).toEqual(['text', 'number', 'select']);
		expect(fields[1]?.raw).toBe(3);
		expect(fields[2]?.descriptor.choices).toEqual(['a', 'b']);
	});

	it('uses initial values over defaults', () => {
		const form = new FormState(typeOf(def('title', { defaultValue: 'x' })), registry(), { title: 'Hello' });
		expect(form.fields()[0]?.raw).toBe('Hello');
	});

	it('submits coerced values', () => {
		const form = new FormState(typeOf(def('title'), def('rank', { typeId: 'number' })), registry());
		form.setValue('title', 'Hi');
		form.setValue('rank', ' 42 ');
		expect(form.submit()).toEqual({ ok: true, values: { title: 'Hi', rank: 42 } });
	});

	it('reports required, coercion and validation errors per field', () => {
		const form = new FormState(
			typeOf(
				def('title', { required: true }),
				def('rank', { typeId: 'number' }),
				def('kind', { typeId: 'select', options: { choices: ['a'] } }),
			),
			registry(),
		);
		form.setValue('rank', 'abc');
		form.setValue('kind', 'z');
		const result = form.submit();
		expect(result.ok).toBe(false);
		if (result.ok) return;
		expect(Object.keys(result.errors).sort()).toEqual(['kind', 'rank', 'title']);
		expect(result.errors.title).toMatch(/required/);
		expect(form.fields().every((f) => f.error !== null)).toBe(true);
	});

	it('clears a field error when the value changes', () => {
		const form = new FormState(typeOf(def('title', { required: true })), registry());
		form.submit();
		form.setValue('title', 'ok');
		expect(form.fields()[0]?.error).toBeNull();
		expect(form.submit().ok).toBe(true);
	});

	it('allows empty optional fields as null', () => {
		const form = new FormState(typeOf(def('rank', { typeId: 'number' })), registry());
		expect(form.submit()).toEqual({ ok: true, values: { rank: null } });
	});

	it('rejects an unknown field', () => {
		expect(() => new FormState(typeOf(def('a')), registry()).setValue('nope', 'x')).toThrow(/Unknown/);
	});
});

describe('FormState list fields', () => {
	it('flags multiple only for kinds that can be lists and coerces each item', () => {
		const form = new FormState(
			typeOf(
				def('tags', { options: { multiple: true } }),
				def('ranks', { typeId: 'number', options: { multiple: true } }),
				def('one'),
			),
			registry(),
		);
		expect(form.fields().map((f) => f.multiple)).toEqual([true, true, false]);
		form.setValue('tags', ['a', 'b']);
		form.setValue('ranks', ['1', '2']);
		expect(form.submit()).toEqual({ ok: true, values: { tags: ['a', 'b'], ranks: [1, 2], one: null } });
	});

	it('reports an invalid list item on its field', () => {
		const form = new FormState(typeOf(def('ranks', { typeId: 'number', options: { multiple: true } })), registry());
		form.setValue('ranks', ['1', 'x']);
		expect(form.submit().ok).toBe(false);
		expect(form.fields()[0]?.error).not.toBeNull();
	});
});
