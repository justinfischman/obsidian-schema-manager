import { describe, expect, it, vi } from 'vitest';
import { EntityCreator } from '../../src/commands/EntityCreator';
import { TypeCommandSync, type TypeCommandHost } from '../../src/commands/TypeCommandSync';
import { composeKeyboard } from '../../src/composeKeyboard';
import { SettingsStore } from '../../src/services/SettingsStore';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';
import type { SchemaManagerSettings } from '../../src/settings';
import { bookType, createFixture } from './CommandFixture';

class FakeHost implements TypeCommandHost {
	readonly commands = new Map<string, { id: string; name: string; callback: () => void }>();
	readonly removed: string[] = [];
	addCommand(command: { id: string; name: string; callback: () => void }): void {
		if (this.commands.has(command.id)) throw new Error(`duplicate ${command.id}`);
		this.commands.set(command.id, command);
	}
	removeCommand(id: string): void {
		this.removed.push(id);
		this.commands.delete(id);
	}
}

const movie = new EntityType({ id: 'movie', name: 'Movie', folder: 'Movies', schema: new Schema(1, []) });

function setup(typeIds: string[]) {
	const f = createFixture([bookType(), movie]);
	f.state.settings = { ...f.state.settings, typeCommandIds: typeIds };
	const host = new FakeHost();
	const sync = new TypeCommandSync(host, f.context, new EntityCreator(f.context));
	return { f, host, sync };
}

const ids = (host: FakeHost) => [...host.commands.keys()].sort();

describe('TypeCommandSync', () => {
	it('registers one command per opted-in type', () => {
		const { host, sync } = setup(['book', 'movie']);
		sync.sync();
		expect(ids(host)).toEqual(['create-entity-book', 'create-entity-movie']);
		expect(host.commands.get('create-entity-book')?.name).toBe('Create Book');
		expect(sync.commandIds).toHaveLength(2);
	});

	it('ignores opted-in ids that are not known types', () => {
		const { host, sync } = setup(['ghost']);
		sync.sync();
		expect(host.commands.size).toBe(0);
	});

	it('is idempotent', () => {
		const { host, sync } = setup(['book']);
		sync.sync();
		sync.sync();
		expect(host.removed).toEqual([]);
		expect(host.commands.size).toBe(1);
	});

	it('removes a command when its type is toggled off', () => {
		const { f, host, sync } = setup(['book', 'movie']);
		sync.sync();
		f.state.settings = { ...f.state.settings, typeCommandIds: ['movie'] };
		sync.sync();
		expect(ids(host)).toEqual(['create-entity-movie']);
		expect(host.removed).toEqual(['create-entity-book']);
		expect(sync.commandIds).toEqual(['create-entity-movie']);
	});

	it('re-registers under the new name when a type is renamed', () => {
		const { f, host, sync } = setup(['book']);
		sync.sync();
		f.context.schemas.set(new EntityType({ id: 'book', name: 'Tome', folder: 'Books', schema: new Schema(1, []) }));
		sync.sync();
		expect(host.removed).toEqual(['create-entity-book']);
		expect(host.commands.get('create-entity-book')?.name).toBe('Create Tome');
	});

	it('removes the command of a type that no longer exists', () => {
		const { f, host, sync } = setup(['book']);
		sync.sync();
		f.context.schemas.load([movie]);
		sync.sync();
		expect(host.commands.size).toBe(0);
	});

	it('clear removes everything and leaves no leaked ids', () => {
		const { host, sync } = setup(['book', 'movie']);
		sync.sync();
		sync.clear();
		expect(host.commands.size).toBe(0);
		expect(sync.commandIds).toEqual([]);
		sync.sync(); // can register again after clear
		expect(host.commands.size).toBe(2);
	});

	it('a registered command creates and opens the note', async () => {
		const { f, host, sync } = setup(['book']);
		sync.sync();
		f.script.prompt = 'Dune';
		f.script.edit = { pages: 1 };
		host.commands.get('create-entity-book')?.callback();
		await vi.waitFor(() => expect(f.opened).toEqual(['Books/Dune.md']));
	});

	it('a registered command reports a rejected run instead of throwing', async () => {
		const { f, host, sync } = setup(['book']);
		sync.sync();
		f.context.dialogs.prompt.prompt = async () => {
			throw new Error('boom');
		};
		host.commands.get('create-entity-book')?.callback();
		await vi.waitFor(() => expect(f.notifier.errors).toEqual(['boom']));
	});
});

describe('composeKeyboard.startTypeCommands', () => {
	function wire() {
		const { f, host } = setup(['book']);
		let listener: ((s: SchemaManagerSettings) => void) | undefined;
		let watching = 0;
		const keyboard = composeKeyboard({
			context: f.context,
			events: f.events,
			parser: undefined as never,
			suggestions: undefined as never,
			creator: new EntityCreator(f.context),
			updateSettings: async () => undefined,
			watchSettings: (l) => {
				listener = l;
				watching++;
				return () => {
					watching--;
					listener = undefined;
				};
			},
		});
		return { f, host, keyboard, notify: () => listener?.(f.state.settings), watching: () => watching };
	}

	it('registers on start, follows settings and type events, and cleans up on stop', () => {
		const w = wire();
		const stop = w.keyboard.startTypeCommands(w.host);
		expect(ids(w.host)).toEqual(['create-entity-book']);

		w.f.state.settings = { ...w.f.state.settings, typeCommandIds: ['book', 'movie'] };
		w.notify();
		expect(ids(w.host)).toEqual(['create-entity-book', 'create-entity-movie']);

		w.f.state.settings = { ...w.f.state.settings, typeCommandIds: [] };
		w.f.events.emit('types-changed', { count: 2 });
		expect(w.host.commands.size).toBe(0);

		w.f.state.settings = { ...w.f.state.settings, typeCommandIds: ['movie'] };
		w.f.events.emit('types-loaded', { count: 2 });
		expect(ids(w.host)).toEqual(['create-entity-movie']);

		stop();
		expect(w.host.commands.size).toBe(0);
		expect(w.watching()).toBe(0);

		w.f.state.settings = { ...w.f.state.settings, typeCommandIds: ['book'] };
		w.f.events.emit('types-changed', { count: 2 });
		expect(w.host.commands.size).toBe(0);
	});
});

describe('opt-in pruning when a type is deleted', () => {
	function wireStore(typeIds: string[]) {
		const { f, host } = setup(typeIds);
		const saved: SchemaManagerSettings[] = [];
		const store = new SettingsStore({ ...f.state.settings, typeCommandIds: typeIds }, async (next) => {
			saved.push(next);
			f.state.settings = next;
		});
		f.state.settings = store.get();
		const keyboard = composeKeyboard({
			context: f.context,
			events: f.events,
			parser: undefined as never,
			suggestions: undefined as never,
			creator: new EntityCreator(f.context),
			updateSettings: (patch) => store.update(patch),
			watchSettings: (l) => store.subscribe(l),
		});
		const stop = keyboard.startTypeCommands(host);
		return { f, host, store, saved, stop };
	}

	it('a deleted type that is re-created gets no command, and the pruning is saved', async () => {
		const w = wireStore(['book', 'movie']);
		w.f.context.schemas.remove('book');
		await vi.waitFor(() => expect(w.store.get().typeCommandIds).toEqual(['movie']));
		expect(w.saved.at(-1)?.typeCommandIds).toEqual(['movie']);
		w.f.context.schemas.set(bookType());
		expect(ids(w.host)).toEqual(['create-entity-movie']);
		w.stop();
	});

	it('keeps the opt-in while the type exists, including across a rename', async () => {
		const w = wireStore(['book']);
		w.f.context.schemas.set(new EntityType({ id: 'book', name: 'Tome', folder: 'Books', schema: new Schema(1, []) }));
		w.f.context.schemas.remove('movie');
		await Promise.resolve();
		expect(w.store.get().typeCommandIds).toEqual(['book']);
		expect(w.saved).toEqual([]);
		expect(w.host.commands.get('create-entity-book')?.name).toBe('Create Tome');
		w.stop();
	});

	it('loses the opt-in even when the type is re-created before the save runs', async () => {
		const w = wireStore(['book']);
		w.f.context.schemas.remove('book');
		w.f.context.schemas.set(bookType());
		await vi.waitFor(() => expect(w.store.get().typeCommandIds).toEqual([]));
		expect(w.host.commands.size).toBe(0);
		w.stop();
	});
});
