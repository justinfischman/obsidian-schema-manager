import { beforeEach, describe, expect, it } from 'vitest';
import { EntityType } from '../../src/domain/EntityType';
import type { PropertyDefinition } from '../../src/domain/PropertyDefinition';
import { PropertyTypeRegistry } from '../../src/domain/properties/PropertyTypeRegistry';
import { TextPropertyType } from '../../src/domain/properties/TextPropertyType';
import { Schema } from '../../src/domain/Schema';
import { CURRENT_FORMAT_VERSION, SchemaFileProtectedError, SchemaStore } from '../../src/services/SchemaStore';
import { InMemoryVault } from '../fakes/InMemoryVault';
import { RecordingNotifier } from '../fakes/RecordingNotifier';

const PATH = '.schema-manager/schemas/person.json';

function makeType(overrides: { id?: string; name?: string; typeId?: string } = {}): EntityType {
	const property: PropertyDefinition = {
		id: 'p1',
		key: 'title',
		label: 'Title',
		typeId: overrides.typeId ?? 'text',
		required: true,
		defaultValue: 'x',
		options: {},
	};
	return new EntityType({
		id: overrides.id ?? 'person',
		name: overrides.name ?? 'Person',
		folder: 'People',
		icon: 'user',
		schema: new Schema(1, [property]),
	});
}

describe('SchemaStore', () => {
	let vault: InMemoryVault;
	let notifier: RecordingNotifier;
	let store: SchemaStore;

	beforeEach(() => {
		vault = new InMemoryVault();
		notifier = new RecordingNotifier();
		const registry = new PropertyTypeRegistry();
		registry.register(new TextPropertyType());
		store = new SchemaStore(vault.hiddenStore, registry, notifier);
	});

	it('round trips an entity type', async () => {
		await store.save(makeType());
		const loaded = await store.loadAll();
		expect(loaded).toHaveLength(1);
		expect(loaded[0]).toEqual(makeType());
		expect(notifier.errors).toEqual([]);
	});

	it('does not persist the derived base path', async () => {
		await store.save(makeType());
		const text = await vault.hiddenStore.read(PATH);
		expect(text).not.toContain('basePath');
		expect(text).not.toContain('.base');
		expect((await store.loadAll())[0]?.basePath).toBeUndefined();
	});

	it('writes stable, 2-space JSON with formatVersion first', async () => {
		await store.save(makeType());
		const text = await vault.hiddenStore.read(PATH);
		expect(text.startsWith(`{\n  "formatVersion": ${CURRENT_FORMAT_VERSION},\n  "id": "person"`)).toBe(true);
	});

	it('skips corrupt files, reports the path and leaves them untouched', async () => {
		await vault.hiddenStore.write(PATH, '{not json');
		expect(await store.loadAll()).toEqual([]);
		expect(notifier.errors).toHaveLength(1);
		expect(notifier.errors[0]).toContain(PATH);
		expect(await vault.hiddenStore.read(PATH)).toBe('{not json');
	});

	it('skips files with an invalid shape', async () => {
		const bad = JSON.stringify({ formatVersion: 1, id: 'person', name: 5 });
		await vault.hiddenStore.write(PATH, bad);
		expect(await store.loadAll()).toEqual([]);
		expect(notifier.errors[0]).toContain(PATH);
		expect(await vault.hiddenStore.read(PATH)).toBe(bad);
	});

	it('skips newer-format files and leaves them untouched', async () => {
		const newer = JSON.stringify({ formatVersion: CURRENT_FORMAT_VERSION + 1, id: 'person' });
		await vault.hiddenStore.write(PATH, newer);
		await store.save(makeType({ id: 'other' }));
		const loaded = await store.loadAll();
		expect(loaded.map((t) => t.id)).toEqual(['other']);
		expect(notifier.errors.some((e) => e.includes(PATH))).toBe(true);
		expect(await vault.hiddenStore.read(PATH)).toBe(newer);
	});

	it('refuses to save over a newer-format file', async () => {
		const newer = JSON.stringify({ formatVersion: CURRENT_FORMAT_VERSION + 1, id: 'person' });
		await vault.hiddenStore.write(PATH, newer);
		await expect(store.save(makeType())).rejects.toBeInstanceOf(SchemaFileProtectedError);
		expect(await vault.hiddenStore.read(PATH)).toBe(newer);
	});

	it('refuses to save over or remove a corrupt file', async () => {
		await vault.hiddenStore.write(PATH, 'garbage');
		await expect(store.save(makeType())).rejects.toBeInstanceOf(SchemaFileProtectedError);
		await expect(store.remove('person')).rejects.toBeInstanceOf(SchemaFileProtectedError);
		expect(await vault.hiddenStore.read(PATH)).toBe('garbage');
	});

	it('leaves the previous file intact when the write fails', async () => {
		await store.save(makeType());
		const before = await vault.hiddenStore.read(PATH);
		vault.failOn('hiddenWrite');
		await expect(store.save(makeType({ name: 'Changed' }))).rejects.toThrow('Injected hiddenWrite');
		expect(await vault.hiddenStore.read(PATH)).toBe(before);
	});

	it('skips files with an unknown property type and leaves them untouched', async () => {
		const text = JSON.stringify({
			formatVersion: 1,
			id: 'person',
			name: 'Person',
			folder: 'People',
			schema: {
				version: 1,
				properties: [{ id: 'p1', key: 'k', label: 'K', typeId: 'hologram', required: false, options: {} }],
			},
		});
		await vault.hiddenStore.write(PATH, text);
		expect(await store.loadAll()).toEqual([]);
		expect(notifier.errors[0]).toContain(PATH);
		expect(notifier.errors[0]).toContain('hologram');
		expect(await vault.hiddenStore.read(PATH)).toBe(text);
	});

	it('refuses to save a type with an unknown property type', async () => {
		await expect(store.save(makeType({ typeId: 'hologram' }))).rejects.toThrow('hologram');
		expect(await vault.hiddenStore.exists(PATH)).toBe(false);
	});

	it('rejects ids that are unsafe as file names', async () => {
		await expect(store.save(makeType({ id: '../evil' }))).rejects.toThrow('Invalid entity type id');
	});

	it('removes a saved type and ignores a missing one', async () => {
		await store.save(makeType());
		await store.remove('person');
		expect(await vault.hiddenStore.exists(PATH)).toBe(false);
		await expect(store.remove('person')).resolves.toBeUndefined();
	});

	describe('unsafe content', () => {
		function rawFile(patch: Record<string, unknown>, properties?: unknown[]): string {
			return JSON.stringify({
				formatVersion: 1,
				id: 'person',
				name: 'Person',
				folder: 'People',
				schema: {
					version: 1,
					properties: properties ?? [
						{ id: 'p1', key: 'title', label: 'T', typeId: 'text', required: false, options: {} },
					],
				},
				...patch,
			});
		}

		async function expectSkipped(text: string): Promise<void> {
			await vault.hiddenStore.write(PATH, text);
			expect(await store.loadAll()).toEqual([]);
			expect(notifier.errors[0]).toContain(PATH);
			expect(await vault.hiddenStore.read(PATH)).toBe(text);
		}

		const badFolders = ['', '/abs', 'a//b', 'a/./b', '../x', 'a/..', 'C:/x', '.schema-manager/x', 'a/.schema-manager', '{name}/x', 'a/'];

		it.each(badFolders)('skips a file with folder %j', async (folder) => {
			await expectSkipped(rawFile({ folder }));
		});

		it.each(badFolders.filter((f) => f !== '{name}/x'))('save rejects folder %j', async (folder) => {
			const type = new EntityType({ id: 'person', name: 'P', folder, schema: new Schema(1, []) });
			await expect(store.save(type)).rejects.toThrow('folder');
			expect(await vault.hiddenStore.exists(PATH)).toBe(false);
		});

		it('accepts {name} in a later folder segment', async () => {
			const type = new EntityType({ id: 'person', name: 'P', folder: 'People/{name}', schema: new Schema(1, []) });
			await store.save(type);
			expect((await store.loadAll())[0]?.folder).toBe('People/{name}');
		});

		it('rejects unsafe templatePath and basePath on load and save', async () => {
			await expectSkipped(rawFile({ templatePath: '../t.md' }));
			notifier.errors.length = 0;
			await expectSkipped(rawFile({ basePath: '/abs.base' }));
			const type = new EntityType({
				id: 'person', name: 'P', folder: 'People', templatePath: 'a/../b', schema: new Schema(1, []),
			});
			await expect(store.save(type)).rejects.toThrow('templatePath');
		});

		it('rejects unsafe property keys on load and save', async () => {
			const bad = { id: 'p1', key: 'a: b\n---', label: 'T', typeId: 'text', required: false, options: {} };
			await expectSkipped(rawFile({}, [bad]));
			const type = new EntityType({
				id: 'person', name: 'P', folder: 'People',
				schema: new Schema(1, [{ id: 'p1', key: '1bad', label: 'T', typeId: 'text', required: false, options: {} }]),
			});
			await expect(store.save(type)).rejects.toThrow('safe frontmatter key');
		});

		it('reports duplicate property ids and keys instead of throwing', async () => {
			const a = { id: 'p1', key: 'a', label: 'A', typeId: 'text', required: false, options: {} };
			await expectSkipped(rawFile({}, [a, { ...a, key: 'b' }]));
			notifier.errors.length = 0;
			await expectSkipped(rawFile({}, [a, { ...a, id: 'p2' }]));
		});

		it('rejects negative or non-integer schema versions', async () => {
			for (const version of [-1, 1.5]) {
				notifier.errors.length = 0;
				await expectSkipped(rawFile({ schema: { version, properties: [] } }));
			}
			const type = new EntityType({ id: 'person', name: 'P', folder: 'People', schema: new Schema(-1, []) });
			await expect(store.save(type)).rejects.toThrow('schema.version');
		});
	});
});

describe('SchemaStore snapshot and restore', () => {
	function makeStore(): { store: SchemaStore; vault: InMemoryVault } {
		const registry = new PropertyTypeRegistry();
		registry.register(new TextPropertyType());
		const vault = new InMemoryVault();
		return { store: new SchemaStore(vault.hiddenStore, registry, new RecordingNotifier()), vault };
	}

	it('writes a snapshot back and returns the type', async () => {
		const { store, vault } = makeStore();
		const restored = await store.restore(store.snapshot(makeType()));
		expect(restored.name).toBe('Person');
		expect(await vault.hiddenStore.exists(PATH)).toBe(true);
	});

	it('rejects a snapshot that is not valid', async () => {
		const { store } = makeStore();
		await expect(store.restore('nope')).rejects.toThrow('not valid JSON');
		await expect(store.restore('{"id":"../x"}')).rejects.toThrow('invalid id');
	});
});
