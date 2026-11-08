import { beforeEach, describe, expect, it } from 'vitest';
import { EntityRef } from '../../../src/domain/EntityRef';
import type { PropertyDefinition } from '../../../src/domain/PropertyDefinition';
import { SchemaDiff } from '../../../src/domain/SchemaDiff';
import type { DiffOperation } from '../../../src/domain/SchemaDiff';
import { NumberPropertyType } from '../../../src/domain/properties/NumberPropertyType';
import { PropertyTypeRegistry } from '../../../src/domain/properties/PropertyTypeRegistry';
import { TextPropertyType } from '../../../src/domain/properties/TextPropertyType';
import type { ChangeSuppressor } from '../../../src/ports/ChangeSuppressor';
import { MigrationBackup } from '../../../src/services/migration/MigrationBackup';
import { MigrationPlanner } from '../../../src/services/migration/MigrationPlanner';
import { MigrationRunner } from '../../../src/services/migration/MigrationRunner';
import { UndoLog } from '../../../src/services/migration/UndoLog';
import type { PlanOptions } from '../../../src/services/migration/types';
import { FixedClock } from '../../fakes/FixedClock';
import { InMemoryVault } from '../../fakes/InMemoryVault';

const passthrough: ChangeSuppressor = { suppress: <T>(work: () => Promise<T>): Promise<T> => work() };

function prop(key: string, typeId: string, defaultValue?: PropertyDefinition['defaultValue']): PropertyDefinition {
	return { id: `id-${key}`, key, label: key, typeId, required: false, options: {}, ...(defaultValue === undefined ? {} : { defaultValue }) };
}

let vault: InMemoryVault;
let planner: MigrationPlanner;
let undo: UndoLog;
let runner: MigrationRunner;
const ORIGINAL = { a: { title: 't', rating: '5' }, b: { title: 'u', rating: 'five' }, c: { title: 'v' }, d: { title: 'w', rating: 7 }, e: { title: 'x', rating: '' } };

beforeEach(() => {
	vault = new InMemoryVault();
	for (const [name, fm] of Object.entries(ORIGINAL)) vault.seedNote(`P/${name}.md`, fm, `body ${name}`);
	const types = new PropertyTypeRegistry();
	types.register(new NumberPropertyType());
	types.register(new TextPropertyType());
	const entities = { list: async (t: string): Promise<EntityRef[]> => (await vault.listNotes('P')).map((p) => new EntityRef(t, p, p)) };
	planner = new MigrationPlanner(entities, vault.frontmatter, types);
	undo = new UndoLog(vault.hiddenStore, new FixedClock(new Date('2026-01-01T00:00:00.000Z')));
	runner = new MigrationRunner(vault.frontmatter, undo, passthrough, new MigrationBackup(vault.reader, vault.hiddenStore));
});

async function snapshot(): Promise<Record<string, unknown>> {
	const out: Record<string, unknown> = {};
	for (const path of await vault.listNotes('P')) out[path] = await vault.frontmatter.read(path);
	return out;
}

async function migrate(op: DiffOperation, options: PlanOptions = {}, backup = false) {
	const before = await snapshot();
	const plan = await planner.plan('person', new SchemaDiff([op]), options);
	const result = await runner.run(plan, { batchSize: 2, backup });
	return { before, plan, result };
}

async function expectUndoRestores(recordId: string, before: Record<string, unknown>): Promise<void> {
	expect(await undo.undo(await undo.load(recordId), vault.frontmatter)).toEqual([]);
	expect(await snapshot()).toEqual(before);
}

describe('add', () => {
	const op: DiffOperation = { kind: 'add', property: prop('status', 'text', 'draft') };

	it('writes the default only to notes lacking the key, and undo removes it', async () => {
		vault.seedNote('P/c.md', { title: 'v', status: 'done' });
		const { before, plan, result } = await migrate(op);
		expect(plan.operations[0]).toMatchObject({ affected: 4, conflicts: 0 });
		expect(result.failed).toEqual([]);
		expect(await vault.frontmatter.read('P/c.md')).toEqual({ title: 'v', status: 'done' });
		expect(await vault.frontmatter.read('P/a.md')).toMatchObject({ status: 'draft' });
		expect(vault.bodyOf('P/a.md')).toBe('body a');
		await expectUndoRestores(result.recordId, before);
	});

	it('adds an empty value when the property has no default', async () => {
		const plan = await planner.plan('person', new SchemaDiff([{ kind: 'add', property: prop('status', 'text') }]));
		expect(plan.notes).toHaveLength(5);
	});

	it('writes an explicit null default', async () => {
		const plan = await planner.plan('person', new SchemaDiff([{ kind: 'add', property: prop('status', 'text', null) }]));
		expect(plan.notes).toHaveLength(5);
	});
});

describe('remove', () => {
	const op: DiffOperation = { kind: 'remove', property: prop('rating', 'number') };

	it('keep changes no note', async () => {
		const { before, plan, result } = await migrate(op, { removedPolicy: 'keep' });
		expect(plan.notes).toEqual([]);
		expect(result.applied).toBe(0);
		expect(await snapshot()).toEqual(before);
	});

	it('delete drops the key from notes that have it and undo restores values exactly', async () => {
		const { before, plan, result } = await migrate(op, { removedPolicy: 'delete' });
		expect(plan.operations[0]).toMatchObject({ affected: 4 });
		expect(await vault.frontmatter.read('P/a.md')).toEqual({ title: 't' });
		expect(await vault.frontmatter.read('P/c.md')).toEqual({ title: 'v' });
		await expectUndoRestores(result.recordId, before);
	});

	it.each([undefined, 'ask'])('rejects policy %s', async (policy) => {
		const options = { removedPolicy: policy } as unknown as PlanOptions;
		await expect(planner.plan('person', new SchemaDiff([op]), options)).rejects.toThrow('policy');
	});
});

describe('retype', () => {
	const op: DiffOperation = { kind: 'retype', propertyId: 'id-rating', key: 'rating', fromTypeId: 'text', toTypeId: 'number' };
	const options: PlanOptions = { properties: [prop('rating', 'number')] };

	it('converts clean values, reports unconvertible ones as conflicts and leaves them alone', async () => {
		const { before, plan, result } = await migrate(op, options);
		expect(plan.operations[0]).toMatchObject({ affected: 2, conflicts: 1, samples: ['P/a.md', 'P/e.md'] });
		expect(plan.notes[0]?.changes).toEqual([{ kind: 'convert', key: 'rating', toTypeId: 'number', value: 5 }]);
		expect(await vault.frontmatter.read('P/a.md')).toMatchObject({ rating: 5 });
		expect(await vault.frontmatter.read('P/e.md')).toMatchObject({ rating: null });
		expect(await vault.frontmatter.read('P/b.md')).toMatchObject({ rating: 'five' });
		expect(await vault.frontmatter.read('P/d.md')).toMatchObject({ rating: 7 });
		expect(await vault.frontmatter.read('P/c.md')).toEqual({ title: 'v' });
		await expectUndoRestores(result.recordId, before);
	});

	it('needs the new definition and a known target type', async () => {
		await expect(planner.plan('person', new SchemaDiff([op]))).rejects.toThrow('new definition');
		const unknown: DiffOperation = { ...op, toTypeId: 'nope' };
		await expect(planner.plan('person', new SchemaDiff([unknown]), options)).rejects.toThrow('Unknown property type');
	});
});

describe('same-key operations in one diff', () => {
	const renameAB: DiffOperation = { kind: 'rename', propertyId: 'id-rating', fromKey: 'rating', toKey: 'score' };

	async function runDiff(ops: DiffOperation[], options: PlanOptions) {
		const before = await snapshot();
		const plan = await planner.plan('person', new SchemaDiff(ops), options);
		const result = await runner.run(plan, { batchSize: 10 });
		return { before, plan, result };
	}

	it('rename then retype of the new key plans against the renamed value', async () => {
		const retype: DiffOperation = { kind: 'retype', propertyId: 'id-score', key: 'score', fromTypeId: 'text', toTypeId: 'number' };
		const { before, plan, result } = await runDiff([renameAB, retype], { properties: [prop('score', 'number')] });
		expect(plan.operations.map((o) => [o.affected, o.conflicts])).toEqual([[4, 0], [2, 1]]);
		expect(await vault.frontmatter.read('P/a.md')).toEqual({ title: 't', score: 5 });
		expect(await vault.frontmatter.read('P/b.md')).toEqual({ title: 'u', score: 'five' });
		await expectUndoRestores(result.recordId, before);
	});

	it('chained renames a->b->c end at c', async () => {
		const second: DiffOperation = { kind: 'rename', propertyId: 'id-rating', fromKey: 'score', toKey: 'grade' };
		const { before, result } = await runDiff([renameAB, second], {});
		expect(await vault.frontmatter.read('P/d.md')).toEqual({ title: 'w', grade: 7 });
		await expectUndoRestores(result.recordId, before);
	});

	it('rename then add of the old key adds it back with the default', async () => {
		const add: DiffOperation = { kind: 'add', property: prop('rating', 'number', 0) };
		const { before, result } = await runDiff([renameAB, add], {});
		expect(await vault.frontmatter.read('P/d.md')).toEqual({ title: 'w', score: 7, rating: 0 });
		expect(await vault.frontmatter.read('P/c.md')).toEqual({ title: 'v', rating: 0 });
		await expectUndoRestores(result.recordId, before);
	});
});

describe('failure mid-batch', () => {
	it('keeps going, and undo restores only what was edited', async () => {
		const op: DiffOperation = { kind: 'remove', property: prop('rating', 'number') };
		const before = await snapshot();
		const plan = await planner.plan('person', new SchemaDiff([op]), { removedPolicy: 'delete' });
		vault.failOn('updateFrontmatter', { skip: 1, times: 1 });
		const result = await runner.run(plan, { batchSize: 4 });
		expect(result.failed.map((f) => f.path)).toEqual(['P/b.md']);
		expect(await vault.frontmatter.read('P/b.md')).toHaveProperty('rating');
		const record = await undo.load(result.recordId);
		expect(record.entries.map((e) => e.path)).toContain('P/b.md');
		expect(record.pendingPaths).toEqual(['P/b.md']);
		await expectUndoRestores(result.recordId, before);
	});
});

describe('backup', () => {
	const op: DiffOperation = { kind: 'remove', property: prop('rating', 'number') };

	it('copies raw content of touched notes only, under the record id', async () => {
		const raw = await vault.reader.read('P/a.md');
		const { result } = await migrate(op, { removedPolicy: 'delete' }, true);
		const base = `.schema-manager/backups/${result.recordId}`;
		expect(await vault.hiddenStore.read(`${base}/P/a.md`)).toBe(raw);
		expect(await vault.hiddenStore.read(`${base}/P/a.md`)).toContain('rating');
		expect(await vault.hiddenStore.exists(`${base}/P/c.md`)).toBe(false);
	});

	it('writes no backup unless the flag is set', async () => {
		const { result } = await migrate(op, { removedPolicy: 'delete' });
		expect(await vault.hiddenStore.exists(`.schema-manager/backups/${result.recordId}/P/a.md`)).toBe(false);
	});

	it('aborts before any edit or undo data when the backup write fails', async () => {
		const plan = await planner.plan('person', new SchemaDiff([op]), { removedPolicy: 'delete' });
		const before = await snapshot();
		vault.failOn('hiddenWrite');
		await expect(runner.run(plan, { batchSize: 10, backup: true })).rejects.toThrow('Injected hiddenWrite');
		vault.clearFailures();
		expect(await snapshot()).toEqual(before);
		expect(await undo.list()).toEqual([]);
	});

	it('aborts when a note path is unsafe, before writing any backup', async () => {
		vault.seedNote('.schema-manager/x.md', { rating: 1 });
		const plan = { typeId: 'person', operations: [], notes: [
			{ path: 'P/a.md', changes: [{ kind: 'remove' as const, key: 'rating' }] },
			{ path: '.schema-manager/x.md', changes: [{ kind: 'remove' as const, key: 'rating' }] },
		] };
		await expect(runner.run(plan, { batchSize: 10, backup: true })).rejects.toThrow('Refusing to back up');
		expect(await vault.hiddenStore.list('.schema-manager/backups')).toEqual([]);
		expect(await vault.frontmatter.read('P/a.md')).toHaveProperty('rating');
	});

	it('rejects the flag when no backup is configured', async () => {
		const bare = new MigrationRunner(vault.frontmatter, undo, passthrough);
		await expect(bare.run({ typeId: 'person', operations: [], notes: [] }, { batchSize: 1, backup: true })).rejects.toThrow('no backup');
	});
});
