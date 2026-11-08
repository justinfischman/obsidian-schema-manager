import { beforeEach, describe, expect, it } from 'vitest';
import { LOG_TYPE_FORMAT, LOG_TYPE_FORMAT_VERSION } from '../../src/domain/logs/logTypeJson';
import type { HiddenFileStore } from '../../src/ports/HiddenFileStore';
import { LOG_TYPE_FOLDER, LogTypeStore } from '../../src/services/LogTypeStore';
import { SchemaFileProtectedError } from '../../src/services/SchemaStore';
import { expenseType, notesType, registry } from '../domain/logs/fixtures';
import { InMemoryVault } from '../fakes/InMemoryVault';

const EXPENSE_PATH = `${LOG_TYPE_FOLDER}/expense.json`;

/** A hidden store that remembers every path written or removed. */
function recording(inner: HiddenFileStore): { store: HiddenFileStore; touched: string[] } {
	const touched: string[] = [];
	const store: HiddenFileStore = {
		...inner,
		write: (path, content) => {
			touched.push(path);
			return inner.write(path, content);
		},
		remove: (path) => {
			touched.push(path);
			return inner.remove(path);
		},
		removeFolder: (path) => {
			touched.push(path);
			return inner.removeFolder(path);
		},
	};
	return { store, touched };
}

describe('LogTypeStore', () => {
	let vault: InMemoryVault;
	let store: LogTypeStore;
	let touched: string[];

	beforeEach(() => {
		vault = new InMemoryVault();
		const spy = recording(vault.hiddenStore);
		touched = spy.touched;
		store = new LogTypeStore(spy.store, registry);
	});

	it('round trips a log type, including list and reference options', async () => {
		await store.save(expenseType({ addTag: true, dateKey: 'on' }));
		const { types, problems } = await store.loadAll();
		expect(problems).toEqual([]);
		expect(types).toEqual([expenseType({ addTag: true, dateKey: 'on' })]);
	});

	it('writes format and version first, as 2-space JSON', async () => {
		await store.save(expenseType());
		const text = await vault.hiddenStore.read(EXPENSE_PATH);
		expect(text.startsWith(`{\n  "format": "${LOG_TYPE_FORMAT}",\n  "version": ${LOG_TYPE_FORMAT_VERSION},\n  "id": "expense"`)).toBe(true);
	});

	it('survives a restart: a new store instance loads equal types', async () => {
		await store.save(expenseType());
		await store.save(notesType());
		const restarted = new LogTypeStore(vault.hiddenStore, registry);
		const { types } = await restarted.loadAll();
		expect(types).toEqual([expenseType(), notesType()]);
	});

	it('removes a file and tolerates a missing one', async () => {
		await store.save(expenseType());
		await store.remove('expense');
		expect(await vault.hiddenStore.exists(EXPENSE_PATH)).toBe(false);
		await expect(store.remove('expense')).resolves.toBeUndefined();
	});

	it('reports a corrupt file in the result and leaves it untouched', async () => {
		await vault.hiddenStore.write(EXPENSE_PATH, '{not json');
		await vault.hiddenStore.write(`${LOG_TYPE_FOLDER}/note.json`, store.snapshot(notesType()));
		const { types, problems } = await store.loadAll();
		expect(types.map((t) => t.id)).toEqual(['note']);
		expect(problems).toEqual([{ path: EXPENSE_PATH, reason: 'invalid JSON' }]);
		expect(await vault.hiddenStore.read(EXPENSE_PATH)).toBe('{not json');
	});

	it('reports a file whose id does not match its name, a newer version and an unknown property type', async () => {
		const doc = JSON.parse(store.snapshot(expenseType())) as Record<string, unknown>;
		await vault.hiddenStore.write(`${LOG_TYPE_FOLDER}/other.json`, JSON.stringify(doc));
		await vault.hiddenStore.write(EXPENSE_PATH, JSON.stringify({ ...doc, version: 99 }));
		const props = (doc['schema'] as { properties: Record<string, unknown>[] }).properties;
		const bad = { ...doc, id: 'bad', schema: { version: 1, properties: [{ ...props[0], typeId: 'nope' }] } };
		await vault.hiddenStore.write(`${LOG_TYPE_FOLDER}/bad.json`, JSON.stringify(bad));
		const { types, problems } = await store.loadAll();
		expect(types).toEqual([]);
		expect(problems.map((p) => p.reason)).toEqual([
			expect.stringContaining('unknown property type'),
			expect.stringContaining('newer than supported'),
			expect.stringContaining('does not match file name'),
		]);
	});

	it('does not throw when listing fails', async () => {
		const failing = new LogTypeStore({ ...vault.hiddenStore, list: () => Promise.reject(new Error('boom')) }, registry);
		const { types, problems } = await failing.loadAll();
		expect(types).toEqual([]);
		expect(problems[0]).toEqual({ path: LOG_TYPE_FOLDER, reason: 'cannot list files: boom' });
	});

	it('refuses to overwrite or remove a protected (unreadable) file', async () => {
		await vault.hiddenStore.write(EXPENSE_PATH, '{not json');
		await expect(store.save(expenseType())).rejects.toBeInstanceOf(SchemaFileProtectedError);
		await expect(store.remove('expense')).rejects.toBeInstanceOf(SchemaFileProtectedError);
		await expect(store.validateForSave(expenseType())).rejects.toBeInstanceOf(SchemaFileProtectedError);
		expect(await vault.hiddenStore.read(EXPENSE_PATH)).toBe('{not json');
		expect(touched).toEqual([]);
	});

	it('rejects an unsafe id on remove', async () => {
		await expect(store.remove('../schemas/person')).rejects.toThrow('Invalid log type id');
		expect(touched).toEqual([]);
	});

	it('only ever writes .schema-manager/logtypes/*.json', async () => {
		await store.save(expenseType());
		await store.save(notesType());
		await store.save(expenseType({ addTag: true }));
		await store.remove('note');
		expect(touched.length).toBeGreaterThan(0);
		for (const path of touched) expect(path).toMatch(/^\.schema-manager\/logtypes\/[a-z][a-z0-9_-]*\.json$/);
	});
});
