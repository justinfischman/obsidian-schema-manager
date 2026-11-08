import { beforeEach, describe, expect, it } from 'vitest';
import { EventBus } from '../../src/services/EventBus';
import { LogTypeRegistry } from '../../src/services/LogTypeRegistry';
import { expenseType, notesType } from '../domain/logs/fixtures';

describe('LogTypeRegistry', () => {
	let registry: LogTypeRegistry;
	let loaded: number[];
	let changed: number[];

	beforeEach(() => {
		const events = new EventBus();
		registry = new LogTypeRegistry(events);
		loaded = [];
		changed = [];
		events.on('log-types-loaded', ({ count }) => loaded.push(count));
		events.on('log-types-changed', ({ count }) => changed.push(count));
	});

	it('lists by name and gets by id', () => {
		registry.set(notesType());
		registry.set(expenseType());
		expect(registry.list().map((t) => t.id)).toEqual(['expense', 'note']);
		expect(registry.get('note')?.name).toBe('Note');
		expect(registry.get('missing')).toBeUndefined();
	});

	it('publishes log-types-changed on set and remove', () => {
		registry.set(expenseType());
		registry.set(expenseType({ addTag: true }));
		expect(registry.remove('expense')).toBe(true);
		expect(changed).toEqual([1, 1, 0]);
	});

	it('does not publish when removing an unknown id', () => {
		expect(registry.remove('nope')).toBe(false);
		expect(changed).toEqual([]);
	});

	it('load replaces the set and publishes log-types-loaded only', () => {
		registry.set(notesType());
		changed.length = 0;
		registry.load([expenseType()]);
		expect(registry.list().map((t) => t.id)).toEqual(['expense']);
		expect(loaded).toEqual([1]);
		expect(changed).toEqual([]);
	});
});
