import { describe, expect, it } from 'vitest';
import { EntityType } from '../../src/domain/EntityType';
import { Schema } from '../../src/domain/Schema';
import { UndoLastMigrationCommand } from '../../src/commands/undoLastMigration';
import type { MigrationPlan } from '../../src/services/migration/types';
import { createFixture, type CommandFixture } from './CommandFixture';

const PATHS = ['Books/a.md', 'Books/b.md', 'Books/c.md'];

async function migrate(f: CommandFixture): Promise<string> {
	for (const p of PATHS) f.vault.seedNote(p, { old: p });
	const plan: MigrationPlan = {
		typeId: 'book',
		operations: [],
		notes: PATHS.map((path) => ({ path, changes: [{ kind: 'rename', fromKey: 'old', toKey: 'new' }] })),
	};
	return (await f.runner.run(plan, { batchSize: 10 })).recordId;
}

describe('UndoLastMigrationCommand', () => {
	it('has a stable id', () => {
		expect(new UndoLastMigrationCommand(createFixture().context).id).toBe('undo-last-migration');
	});

	it('reports when there is nothing to undo and does not ask', async () => {
		const f = createFixture();
		await new UndoLastMigrationCommand(f.context).run();
		expect(f.notifier.infos).toEqual(['No migration to undo']);
		expect(f.confirmations).toEqual([]);
	});

	it('restores notes after confirmation and marks the record undone', async () => {
		const f = createFixture();
		const id = await migrate(f);
		await new UndoLastMigrationCommand(f.context).run();
		expect(f.confirmations).toHaveLength(1);
		expect(await f.vault.frontmatter.read('Books/a.md')).toEqual({ old: 'Books/a.md' });
		expect((await f.undoLog.load(id)).undoneAt).toBeDefined();
		expect(f.notifier.errors).toEqual([]);
	});

	it('restores the saved schema and registry when the record holds a snapshot', async () => {
		const f = createFixture();
		const before = f.context.schemas.get('book');
		if (!before) throw new Error('missing book');
		const snapshot = f.context.schemaStore.snapshot(before);
		for (const p of PATHS) f.vault.seedNote(p, { old: p });
		const plan: MigrationPlan = {
			typeId: 'book',
			operations: [],
			notes: PATHS.map((path) => ({ path, changes: [{ kind: 'rename', fromKey: 'old', toKey: 'new' }] })),
		};
		await f.runner.run(plan, { batchSize: 10, schemaBefore: snapshot });
		f.context.schemas.set(new EntityType({ ...before, name: 'Edited', schema: new Schema(before.schema.version + 1, before.schema.properties) }));
		await new UndoLastMigrationCommand(f.context).run();
		expect(f.context.schemas.get('book')?.name).toBe(before.name);
		expect(f.saved.at(-1)?.name).toBe(before.name);
		expect(f.confirmations[0]).toContain('schema');
	});

	it('leaves the schema alone when notes fail to restore', async () => {
		const f = createFixture();
		const before = f.context.schemas.get('book');
		if (!before) throw new Error('missing book');
		await migrate(f);
		const record = (await f.undoLog.list())[0];
		if (!record) throw new Error('no record');
		await f.undoLog.save({ ...record, schemaBefore: f.context.schemaStore.snapshot(new EntityType({ ...before, name: 'Old' })) });
		f.vault.failOn('updateFrontmatter', { skip: 1, times: 1 });
		await new UndoLastMigrationCommand(f.context).run();
		expect(f.context.schemas.get('book')?.name).toBe(before.name);
		expect(f.saved).toEqual([]);
	});

	it('changes nothing when the user declines', async () => {
		const f = createFixture();
		const id = await migrate(f);
		f.state.answer = false;
		await new UndoLastMigrationCommand(f.context).run();
		expect(await f.vault.frontmatter.read('Books/a.md')).toHaveProperty('new');
		expect((await f.undoLog.load(id)).undoneAt).toBeUndefined();
	});

	it('is a no-op the second time because the record is already undone', async () => {
		const f = createFixture();
		await migrate(f);
		const command = new UndoLastMigrationCommand(f.context);
		await command.run();
		await command.run();
		expect(f.confirmations).toHaveLength(1);
		expect(f.notifier.infos.at(-1)).toBe('No migration to undo');
	});

	it('reports an undo that raced with another undo as already undone', async () => {
		const f = createFixture();
		const id = await migrate(f);
		const stale = await f.undoLog.load(id);
		await f.runner.undoRecord(stale);
		// A list that still returns the stale copy simulates the race.
		const context = { ...f.context, undoLog: { list: async () => [stale] } as unknown as typeof f.undoLog };
		await new UndoLastMigrationCommand(context).run();
		expect(f.notifier.errors).toEqual(['That migration was already undone']);
	});

	it('reports partial failure, leaves the record retryable, and succeeds on retry', async () => {
		const f = createFixture();
		const id = await migrate(f);
		f.vault.failOn('updateFrontmatter', { skip: 1, times: 1 });
		const command = new UndoLastMigrationCommand(f.context);
		await command.run();
		expect(f.notifier.errors).toHaveLength(1);
		expect(f.notifier.errors[0]).toMatch(/restored 2 of 3 notes/);
		expect(f.notifier.errors[0]).toMatch(/Books\/b\.md/);
		expect((await f.undoLog.load(id)).undoneAt).toBeUndefined();

		await command.run();
		expect(f.notifier.errors).toHaveLength(1);
		for (const p of PATHS) expect(await f.vault.frontmatter.read(p)).toEqual({ old: p });
		expect((await f.undoLog.load(id)).undoneAt).toBeDefined();
	});

	it('undoes the latest record; the older one was pruned', async () => {
		const f = createFixture();
		const first = await migrate(f);
		f.clock.advance(1000);
		const second = await migrate(f);
		await new UndoLastMigrationCommand(f.context).run();
		expect((await f.undoLog.load(second)).undoneAt).toBeDefined();
		await expect(f.undoLog.load(first)).rejects.toThrow('not found');
	});
});
