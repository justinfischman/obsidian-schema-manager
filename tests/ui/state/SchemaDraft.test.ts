import { describe, expect, it } from 'vitest';
import type { PropertyDefinition } from '../../../src/domain/PropertyDefinition';
import { Schema } from '../../../src/domain/Schema';
import { SchemaDraft } from '../../../src/ui/state/SchemaDraft';

function def(id: string, overrides: Partial<PropertyDefinition> = {}): PropertyDefinition {
	return { id, key: id, label: id, typeId: 'text', required: false, options: {}, ...overrides };
}

function draft(...props: PropertyDefinition[]): SchemaDraft {
	let n = 0;
	return new SchemaDraft(new Schema(2, props), () => `new-${++n}`);
}

const keys = (d: SchemaDraft): string[] => d.properties().map((p) => p.key);

describe('SchemaDraft', () => {
	it('is clean and produces an equal schema when untouched', () => {
		const d = draft(def('a'), def('b'));
		expect(d.isDirty()).toBe(false);
		expect(d.toSchema().version).toBe(2);
		expect(d.diff().isEmpty()).toBe(true);
	});

	it('adds with a generated stable id and reports an add', () => {
		const d = draft(def('a'));
		const id = d.add({ key: 'b', typeId: 'number' });
		expect(id).toBe('new-1');
		expect(d.diff().operations).toMatchObject([{ kind: 'add', property: { id: 'new-1', key: 'b' } }]);
	});

	it('removes and reports a destructive remove', () => {
		const d = draft(def('a'), def('b'));
		d.remove('a');
		expect(keys(d)).toEqual(['b']);
		expect(d.diff().isDestructive()).toBe(true);
		expect(() => d.remove('zzz')).toThrow(/Unknown/);
	});

	it('renames a key keeping the id, so the diff is a rename', () => {
		const d = draft(def('a'));
		d.rename('a', 'alpha');
		expect(d.diff().operations).toEqual([{ kind: 'rename', propertyId: 'a', fromKey: 'a', toKey: 'alpha' }]);
	});

	it('retypes, resets default and options, and reports a destructive retype', () => {
		const d = draft(def('a', { typeId: 'select', defaultValue: 'x', options: { choices: ['x'] } }));
		d.retype('a', 'text');
		expect(d.properties()[0]).toMatchObject({ typeId: 'text', defaultValue: undefined, options: {} });
		expect(d.diff().isDestructive()).toBe(true);
	});

	it('reports a default change', () => {
		const d = draft(def('a'));
		d.setDefault('a', 'hi');
		expect(d.diff().operations).toMatchObject([{ kind: 'defaultChange', to: 'hi' }]);
	});

	it('moves up and down, stopping at the ends, and reports reorders', () => {
		const d = draft(def('a'), def('b'), def('c'));
		expect(d.moveUp('a')).toBe(false);
		expect(d.moveDown('c')).toBe(false);
		expect(d.moveDown('a')).toBe(true);
		expect(keys(d)).toEqual(['b', 'a', 'c']);
		expect(d.moveUp('c')).toBe(true);
		expect(keys(d)).toEqual(['b', 'c', 'a']);
		expect(d.diff().operations.every((o) => o.kind === 'reorder')).toBe(true);
		expect(d.diff().isDestructive()).toBe(false);
	});

	it('flags empty, duplicate, unsafe and reserved keys and refuses toSchema', () => {
		const d = draft(def('a'), def('b'), def('c'), def('d'));
		d.rename('a', '');
		d.rename('b', 'c');
		d.rename('d', 'true');
		const messages = d.problems().map((p) => p.message);
		expect(messages.some((m) => /required/.test(m))).toBe(true);
		expect(messages.some((m) => /more than once/.test(m))).toBe(true);
		expect(messages.some((m) => /reserved/.test(m))).toBe(true);
		expect(d.isValid()).toBe(false);
		expect(d.isDirty()).toBe(true);
		expect(() => d.toSchema()).toThrow();
	});

	it('rejects the plugin entityType key', () => {
		const d = draft(def('a'));
		d.rename('a', 'entityType');
		expect(d.problems()).toHaveLength(1);
		d.rename('a', '../x');
		expect(d.problems()[0]?.message).toMatch(/safe/);
	});

	it('does not touch the original schema', () => {
		const original = new Schema(1, [def('a')]);
		const d = new SchemaDraft(original, () => 'n');
		d.remove('a');
		expect(original.properties).toHaveLength(1);
	});
});

describe('SchemaDraft multiple', () => {
	it('sets and clears multiple without leaving the key behind', () => {
		const d = draft(def('a', { options: { choices: ['x'] } }));
		d.setMultiple('a', true);
		expect(d.properties()[0]?.options).toEqual({ choices: ['x'], multiple: true });
		d.setMultiple('a', false);
		expect(d.properties()[0]?.options).toEqual({ choices: ['x'] });
		expect('multiple' in (d.properties()[0]?.options ?? {})).toBe(false);
	});

	it('drops multiple when the field is retyped', () => {
		const d = draft(def('a', { options: { multiple: true } }));
		d.retype('a', 'number');
		expect(d.properties()[0]?.options).toEqual({});
	});
});
