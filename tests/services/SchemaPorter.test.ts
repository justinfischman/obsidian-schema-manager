import { beforeEach, describe, expect, it } from 'vitest';
import { EntityType } from '../../src/domain/EntityType';
import { createDefaultPropertyTypes } from '../../src/domain/properties/defaultPropertyTypes';
import { Schema } from '../../src/domain/Schema';
import { EventBus } from '../../src/services/EventBus';
import { SchemaImportError, SchemaPorter, EXPORT_FORMAT } from '../../src/services/SchemaPorter';
import { SchemaRegistry } from '../../src/services/SchemaRegistry';
import { SchemaStore } from '../../src/services/SchemaStore';
import { InMemoryVault } from '../fakes/InMemoryVault';
import { RecordingNotifier } from '../fakes/RecordingNotifier';

function type(id: string, name: string, folder: string, keys: readonly string[] = ['title'], version = 1): EntityType {
	return new EntityType({
		id,
		name,
		folder,
		schema: new Schema(
			version,
			keys.map((key, index) => ({ id: `${id}-${index}`, key, label: key, typeId: 'text', required: false, options: {} })),
		),
	});
}

interface Env {
	vault: InMemoryVault;
	store: SchemaStore;
	registry: SchemaRegistry;
	porter: SchemaPorter;
	changes: string[];
}

function setup(existing: readonly EntityType[] = []): Env {
	const vault = new InMemoryVault();
	const events = new EventBus();
	const registry = new SchemaRegistry(events);
	const store = new SchemaStore(vault.hiddenStore, createDefaultPropertyTypes(), new RecordingNotifier());
	registry.load(existing);
	const changes: string[] = [];
	events.on('schema-changed', ({ entityType }) => changes.push(entityType.id));
	return { vault, store, registry, porter: new SchemaPorter(store, registry), changes };
}

async function seed(env: Env, types: readonly EntityType[]): Promise<void> {
	for (const t of types) await env.store.save(t);
	env.registry.load(types);
}

function envelope(...items: unknown[]): string {
	return JSON.stringify({ format: EXPORT_FORMAT, version: 1, entityTypes: items });
}

function documentOf(env: Env, ...types: EntityType[]): unknown[] {
	return types.map((t) => JSON.parse(env.store.snapshot(t)) as unknown);
}

async function rejection(promise: Promise<unknown>): Promise<string> {
	try {
		await promise;
	} catch (error) {
		expect(error).toBeInstanceOf(SchemaImportError);
		return (error as Error).message;
	}
	throw new Error('expected a rejection');
}

describe('SchemaPorter', () => {
	let env: Env;
	beforeEach(() => {
		env = setup();
	});

	describe('export', () => {
		it('wraps every type in a versioned envelope', async () => {
			await seed(env, [type('book', 'Book', 'Books'), type('author', 'Author', 'Authors')]);
			const parsed = JSON.parse(env.porter.exportAll()) as { format: string; version: number; entityTypes: { id: string }[] };
			expect(parsed.format).toBe(EXPORT_FORMAT);
			expect(parsed.version).toBe(1);
			expect(parsed.entityTypes.map((t) => t.id)).toEqual(['author', 'book']);
		});

		it('round trips into an empty vault', async () => {
			const source = [type('book', 'Book', 'Books', ['title', 'pages']), type('author', 'Author', 'Authors')];
			await seed(env, source);
			const text = env.porter.exportAll();
			const target = setup();
			const result = await target.porter.apply(await target.porter.prepare(text));
			expect(result).toEqual({ added: 2, replaced: 0, unchanged: 0 });
			expect(target.registry.get('book')).toEqual(source[0]);
			expect((await target.store.loadAll()).map((t) => t.id).sort()).toEqual(['author', 'book']);
		});
	});

	describe('rejecting input', () => {
		it.each([
			['not json', 'not valid JSON'],
			['[]', 'not a Schema Manager export'],
			[JSON.stringify({ format: 'other', version: 1, entityTypes: [] }), 'not a Schema Manager export'],
			[JSON.stringify({ format: EXPORT_FORMAT, version: 2, entityTypes: [] }), 'newer than this plugin'],
			[JSON.stringify({ format: EXPORT_FORMAT, entityTypes: [] }), 'unknown version'],
			[JSON.stringify({ format: EXPORT_FORMAT, version: 1 }), 'no entityTypes'],
			[envelope(), 'no entity types'],
		])('rejects %s', async (text, message) => {
			expect(await rejection(env.porter.prepare(text))).toContain(message);
		});

		it('rejects an invalid schema and names its position', async () => {
			const good = documentOf(env, type('book', 'Book', 'Books'))[0] as Record<string, unknown>;
			const bad = { ...good, id: 'author', name: 'Author', folder: 'Authors', formatVersion: 99 };
			const message = await rejection(env.porter.prepare(envelope(good, bad)));
			expect(message).toContain('Entity type 2');
			expect(message).toContain('newer than supported');
		});

		it('rejects an unknown property type', async () => {
			const raw = documentOf(env, type('book', 'Book', 'Books'))[0] as { schema: { properties: { typeId: string }[] } };
			raw.schema.properties[0]!.typeId = 'hologram';
			expect(await rejection(env.porter.prepare(envelope(raw)))).toContain('unknown property type');
		});

		it('rejects an unsafe folder', async () => {
			const raw = documentOf(env, type('book', 'Book', 'Books'))[0] as { folder: string };
			raw.folder = '../outside';
			expect(await rejection(env.porter.prepare(envelope(raw)))).toContain('folder');
		});

		it('rejects duplicate ids inside the import', async () => {
			const [a] = documentOf(env, type('book', 'Book', 'Books'));
			expect(await rejection(env.porter.prepare(envelope(a, a)))).toContain('already exists');
		});

		it('rejects a name or folder clash with a stored type of another id', async () => {
			env = setup([type('book', 'Book', 'Books')]);
			const sameName = documentOf(env, type('tome', 'Book', 'Tomes'));
			expect(await rejection(env.porter.prepare(envelope(...sameName)))).toContain('named Book already exists');
			const nested = documentOf(env, type('tome', 'Tome', 'Books/Old'));
			expect(await rejection(env.porter.prepare(envelope(...nested)))).toContain('overlaps');
		});

		it('writes nothing when any entry is invalid', async () => {
			const good = documentOf(env, type('book', 'Book', 'Books'))[0];
			await rejection(env.porter.prepare(envelope(good, { id: 'x' })));
			expect(await env.store.loadAll()).toEqual([]);
			expect(env.registry.list()).toEqual([]);
		});
	});

	describe('conflicts', () => {
		it('reports add, replace and unchanged', async () => {
			const book = type('book', 'Book', 'Books', ['title']);
			const author = type('author', 'Author', 'Authors');
			await seed(env, [book, author]);
			const edited = type('book', 'Book', 'Books', ['title', 'pages']);
			const fresh = type('place', 'Place', 'Places');
			const plan = await env.porter.prepare(envelope(...documentOf(env, edited, author, fresh)));
			expect(plan.entries.map((e) => [e.type.id, e.action])).toEqual([
				['book', 'replace'],
				['author', 'unchanged'],
				['place', 'add'],
			]);
		});

		it('raises the schema version of a replaced type whose schema differs', async () => {
			await seed(env, [type('book', 'Book', 'Books', ['title'], 3)]);
			const plan = await env.porter.prepare(envelope(...documentOf(env, type('book', 'Book', 'Books', ['title', 'pages'], 1))));
			expect(plan.entries[0]?.type.schema.version).toBe(4);
		});

		it('keeps the imported version when it is already higher', async () => {
			await seed(env, [type('book', 'Book', 'Books', ['title'], 1)]);
			const plan = await env.porter.prepare(envelope(...documentOf(env, type('book', 'Book', 'Books', ['title', 'pages'], 7))));
			expect(plan.entries[0]?.type.schema.version).toBe(7);
		});
	});

	describe('apply', () => {
		it('saves, updates the registry and fires schema-changed for a replaced schema', async () => {
			await seed(env, [type('book', 'Book', 'Books', ['title'])]);
			const plan = await env.porter.prepare(envelope(...documentOf(env, type('book', 'Book', 'Books', ['title', 'pages']), type('place', 'Place', 'Places'))));
			const result = await env.porter.apply(plan);
			expect(result).toEqual({ added: 1, replaced: 1, unchanged: 0 });
			expect(env.changes).toEqual(['book']);
			expect(env.registry.get('book')?.schema.properties.map((p) => p.key)).toEqual(['title', 'pages']);
			expect(env.registry.get('place')).toBeDefined();
			const stored = (await env.store.loadAll()).find((t) => t.id === 'book');
			expect(stored?.schema.version).toBe(2);
		});

		it('leaves unchanged types untouched', async () => {
			const book = type('book', 'Book', 'Books');
			await seed(env, [book]);
			const result = await env.porter.apply(await env.porter.prepare(envelope(...documentOf(env, book))));
			expect(result).toEqual({ added: 0, replaced: 0, unchanged: 1 });
			expect(env.changes).toEqual([]);
		});

		it('puts earlier files back when a later save fails, and leaves the registry alone', async () => {
			const book = type('book', 'Book', 'Books', ['title']);
			await seed(env, [book]);
			const plan = await env.porter.prepare(envelope(...documentOf(env, type('book', 'Book', 'Books', ['title', 'pages']), type('place', 'Place', 'Places'))));
			const realSave = env.store.save.bind(env.store);
			let calls = 0;
			env.store.save = async (t: EntityType): Promise<void> => {
				calls += 1;
				if (calls === 2) throw new Error('disk full');
				await realSave(t);
			};
			await expect(env.porter.apply(plan)).rejects.toThrow('disk full');
			env.store.save = realSave;
			const stored = await env.store.loadAll();
			expect(stored).toEqual([book]);
			expect(env.registry.list()).toEqual([book]);
			expect(env.changes).toEqual([]);
		});

		it('removes a newly added file during rollback', async () => {
			const plan = await env.porter.prepare(envelope(...documentOf(env, type('a', 'Alpha', 'Alpha'), type('b', 'Beta', 'Beta'))));
			const realSave = env.store.save.bind(env.store);
			let calls = 0;
			env.store.save = async (t: EntityType): Promise<void> => {
				calls += 1;
				if (calls === 2) throw new Error('boom');
				await realSave(t);
			};
			await expect(env.porter.apply(plan)).rejects.toThrow('boom');
			env.store.save = realSave;
			expect(await env.store.loadAll()).toEqual([]);
		});
	});
});
