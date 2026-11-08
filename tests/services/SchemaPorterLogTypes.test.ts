import { beforeEach, describe, expect, it } from 'vitest';
import { EntityType } from '../../src/domain/EntityType';
import { createDefaultPropertyTypes } from '../../src/domain/properties/defaultPropertyTypes';
import { Schema } from '../../src/domain/Schema';
import type { HiddenFileStore } from '../../src/ports/HiddenFileStore';
import { EventBus } from '../../src/services/EventBus';
import { LogTypePorter } from '../../src/services/LogTypePorter';
import { LogTypeRegistry } from '../../src/services/LogTypeRegistry';
import { LOG_TYPE_FOLDER, LogTypeStore } from '../../src/services/LogTypeStore';
import { EXPORT_FORMAT, EXPORT_VERSION, SchemaImportError, SchemaPorter } from '../../src/services/SchemaPorter';
import { SchemaRegistry } from '../../src/services/SchemaRegistry';
import { SchemaStore } from '../../src/services/SchemaStore';
import { expenseType, notesType } from '../domain/logs/fixtures';
import { InMemoryVault } from '../fakes/InMemoryVault';
import { RecordingNotifier } from '../fakes/RecordingNotifier';

function entity(id: string): EntityType {
	return new EntityType({ id, name: id, folder: `E/${id}`, schema: new Schema(1, []) });
}

interface Env {
	vault: InMemoryVault;
	logStore: LogTypeStore;
	logRegistry: LogTypeRegistry;
	schemas: SchemaRegistry;
	porter: SchemaPorter;
}

function setup(wrapLogFiles: (files: HiddenFileStore) => HiddenFileStore = (files) => files): Env {
	const vault = new InMemoryVault();
	const events = new EventBus();
	const propertyTypes = createDefaultPropertyTypes();
	const schemas = new SchemaRegistry(events);
	const schemaStore = new SchemaStore(vault.hiddenStore, propertyTypes, new RecordingNotifier());
	const logRegistry = new LogTypeRegistry(events);
	const logStore = new LogTypeStore(wrapLogFiles(vault.hiddenStore), propertyTypes);
	const porter = new SchemaPorter(schemaStore, schemas, new LogTypePorter(logStore, logRegistry));
	return { vault, logStore, logRegistry, schemas, porter };
}

function personEvent(env: Env): unknown[] {
	const store = new SchemaStore(env.vault.hiddenStore, createDefaultPropertyTypes(), new RecordingNotifier());
	return [entity('person'), entity('event')].map((t) => JSON.parse(store.snapshot(t)) as unknown);
}

function document(entityTypes: unknown[], logTypes?: unknown[]): string {
	return JSON.stringify({ format: EXPORT_FORMAT, version: 1, entityTypes, ...(logTypes === undefined ? {} : { logTypes }) });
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

describe('SchemaPorter with log types', () => {
	let env: Env;

	beforeEach(() => {
		env = setup();
	});

	it('keeps export version 1 and omits logTypes when there are none', () => {
		env.schemas.load([entity('person')]);
		const parsed = JSON.parse(env.porter.exportAll()) as Record<string, unknown>;
		expect(EXPORT_VERSION).toBe(1);
		expect(parsed['version']).toBe(1);
		expect('logTypes' in parsed).toBe(false);
	});

	it('imports a file with no logTypes exactly as before', async () => {
		const plan = await env.porter.prepare(document(personEvent(env)));
		expect(plan.logTypeEntries).toEqual([]);
		const result = await env.porter.apply(plan);
		expect(result).toEqual({ added: 2, replaced: 0, unchanged: 0 });
		expect(env.logRegistry.list()).toEqual([]);
	});

	it('exports log types and imports them into another vault', async () => {
		env.schemas.load([entity('person'), entity('event')]);
		env.logRegistry.load([expenseType(), notesType()]);
		const text = env.porter.exportAll();
		expect((JSON.parse(text) as { logTypes: unknown[] }).logTypes).toHaveLength(2);

		const target = setup();
		const result = await target.porter.apply(await target.porter.prepare(text));
		expect(result.logTypes).toEqual({ added: 2, replaced: 0, unchanged: 0 });
		expect(target.logRegistry.list().map((t) => t.id)).toEqual(['expense', 'note']);
		expect((await target.logStore.loadAll()).types).toEqual([expenseType(), notesType()]);
		const again = await target.porter.prepare(text);
		expect(again.logTypeEntries.every((e) => e.action === 'unchanged')).toBe(true);
	});

	it('accepts targets that exist only in the same file or only in the registry', async () => {
		env.schemas.load([entity('person')]);
		const logTypes = [JSON.parse(env.logStore.snapshot(expenseType())) as unknown];
		const event = personEvent(env)[1];
		await expect(env.porter.prepare(document([event], logTypes))).resolves.toBeDefined();
	});

	it('rejects a log type whose entity-reference target does not exist, writing nothing', async () => {
		const logTypes = [JSON.parse(env.logStore.snapshot(expenseType())) as unknown];
		const message = await rejection(env.porter.prepare(document([personEvent(env)[0]], logTypes)));
		expect(message).toContain('entity type "event" does not exist');
		expect(await env.vault.hiddenStore.list(LOG_TYPE_FOLDER)).toEqual([]);
	});

	it('rejects malformed, duplicate and non-list logTypes', async () => {
		const good = JSON.parse(env.logStore.snapshot(notesType())) as unknown;
		expect(await rejection(env.porter.prepare(document(personEvent(env), [{ id: 'x' }])))).toContain('Log type 1');
		expect(await rejection(env.porter.prepare(document(personEvent(env), [good, good])))).toContain('appears twice');
		const text = JSON.stringify({ format: EXPORT_FORMAT, version: 1, entityTypes: personEvent(env), logTypes: {} });
		expect(await rejection(env.porter.prepare(text))).toContain('must be a list');
	});

	it('rejects logTypes when the porter has no log type support', async () => {
		const bare = new SchemaPorter(
			new SchemaStore(env.vault.hiddenStore, createDefaultPropertyTypes(), new RecordingNotifier()),
			env.schemas,
		);
		const logTypes = [JSON.parse(env.logStore.snapshot(notesType())) as unknown];
		expect(await rejection(bare.prepare(document(personEvent(env), logTypes)))).toContain('log types');
	});

	it('rolls back saved entity and log type files when a later save fails', async () => {
		const logTypes = [JSON.parse(env.logStore.snapshot(notesType())) as unknown];
		const plan = await env.porter.prepare(document(personEvent(env), logTypes));
		await env.vault.hiddenStore.write(`${LOG_TYPE_FOLDER}/note.json`, '{not json');
		await expect(env.porter.apply(plan)).rejects.toThrow();
		expect(await env.vault.hiddenStore.list('.schema-manager/schemas')).toEqual([]);
		expect(await env.vault.hiddenStore.read(`${LOG_TYPE_FOLDER}/note.json`)).toBe('{not json');
		expect(env.schemas.list()).toEqual([]);
	});

	describe('when a log type write lands and then throws', () => {
		const path = `${LOG_TYPE_FOLDER}/note.json`;

		/** Log type files are written, then the write fails; removing them fails too when `lockedRemove` is set. */
		function flaky(lockedRemove: boolean): (files: HiddenFileStore) => HiddenFileStore {
			return (files) => ({
				...files,
				write: async (target, content) => {
					await files.write(target, content);
					if (target === path) throw new Error('disk full');
				},
				remove: (target) =>
					lockedRemove && target === path ? Promise.reject(new Error('locked')) : files.remove(target),
			});
		}

		async function failApply(lockedRemove: boolean): Promise<Error> {
			env = setup(flaky(lockedRemove));
			const logTypes = [JSON.parse(env.logStore.snapshot(notesType())) as unknown];
			const plan = await env.porter.prepare(document(personEvent(env), logTypes));
			try {
				await env.porter.apply(plan);
			} catch (error) {
				return error as Error;
			}
			throw new Error('expected a rejection');
		}

		it('removes the file that was written and leaves no registry entry', async () => {
			const error = await failApply(false);
			expect(error.message).toBe('disk full');
			expect(await env.vault.hiddenStore.exists(path)).toBe(false);
			expect(await env.vault.hiddenStore.list('.schema-manager/schemas')).toEqual([]);
			expect(env.logRegistry.list()).toEqual([]);
		});

		it('names the file when it cannot be put back', async () => {
			const error = await failApply(true);
			expect(error.message).toBe('disk full. Could not undo: note');
		});
	});
});
