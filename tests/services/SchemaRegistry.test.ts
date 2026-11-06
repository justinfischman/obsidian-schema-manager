import { describe, expect, it, vi } from 'vitest';
import { EntityType } from '../../src/domain/EntityType';
import type { PropertyDefinition } from '../../src/domain/PropertyDefinition';
import { Schema } from '../../src/domain/Schema';
import { EventBus } from '../../src/services/EventBus';
import { SchemaRegistry } from '../../src/services/SchemaRegistry';

const nameProperty: PropertyDefinition = {
	id: 'p1',
	key: 'name',
	label: 'Name',
	typeId: 'text',
	required: false,
	options: {},
};

function makeType(id: string, properties: PropertyDefinition[] = [nameProperty]): EntityType {
	return new EntityType({ id, name: id, folder: id, schema: new Schema(1, properties) });
}

describe('EventBus', () => {
	it('delivers events and stops after unsubscribe', () => {
		const bus = new EventBus();
		const handler = vi.fn();
		const off = bus.on('types-loaded', handler);
		bus.emit('types-loaded', { count: 1 });
		off();
		bus.emit('types-loaded', { count: 2 });
		expect(handler).toHaveBeenCalledTimes(1);
		expect(handler).toHaveBeenCalledWith({ count: 1 });
	});

	it('keeps delivering when one handler throws', () => {
		const bus = new EventBus();
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const second = vi.fn();
		bus.on('types-loaded', () => {
			throw new Error('boom');
		});
		bus.on('types-loaded', second);
		bus.emit('types-loaded', { count: 0 });
		expect(second).toHaveBeenCalled();
		error.mockRestore();
	});
});

describe('SchemaRegistry', () => {
	it('loads types, lists them sorted by name and announces the load', () => {
		const events = new EventBus();
		const loaded = vi.fn();
		events.on('types-loaded', loaded);
		const registry = new SchemaRegistry(events);
		registry.load([makeType('b'), makeType('a')]);
		expect(registry.list().map((t) => t.id)).toEqual(['a', 'b']);
		expect(loaded).toHaveBeenCalledWith({ count: 2 });
	});

	it('emits schema-changed only when the schema differs', () => {
		const events = new EventBus();
		const changed = vi.fn();
		events.on('schema-changed', changed);
		const registry = new SchemaRegistry(events);
		registry.set(makeType('a'));
		registry.set(makeType('a'));
		expect(changed).not.toHaveBeenCalled();
		registry.set(makeType('a', [nameProperty, { ...nameProperty, id: 'p2', key: 'age' }]));
		expect(changed).toHaveBeenCalledTimes(1);
	});

	it('removes types', () => {
		const registry = new SchemaRegistry(new EventBus());
		registry.set(makeType('a'));
		expect(registry.remove('a')).toBe(true);
		expect(registry.get('a')).toBeUndefined();
	});
});
