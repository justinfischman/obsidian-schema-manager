import { beforeEach, describe, expect, it } from 'vitest';
import type { ChangeSuppressor } from '../../../src/ports/ChangeSuppressor';
import { MigrationRunner } from '../../../src/services/migration/MigrationRunner';
import { UndoLog } from '../../../src/services/migration/UndoLog';
import { MigrationInProgressError } from '../../../src/services/migration/types';
import type { MigrationPlan } from '../../../src/services/migration/types';
import { FixedClock } from '../../fakes/FixedClock';
import { InMemoryVault } from '../../fakes/InMemoryVault';

const PATHS = ['n1.md', 'n2.md', 'n3.md', 'n4.md', 'n5.md'];

class CountingSuppressor implements ChangeSuppressor {
	calls = 0;
	async suppress<T>(work: () => Promise<T>): Promise<T> {
		this.calls++;
		return work();
	}
}

let vault: InMemoryVault;
let undo: UndoLog;
let suppressor: CountingSuppressor;
let runner: MigrationRunner;
let plan: MigrationPlan;

beforeEach(() => {
	vault = new InMemoryVault();
	for (const path of PATHS) vault.seedNote(path, { first: 1, old: `v-${path}`, last: 2 }, `body ${path}`);
	undo = new UndoLog(vault.hiddenStore, new FixedClock(new Date('2026-01-01T00:00:00.000Z')));
	suppressor = new CountingSuppressor();
	runner = new MigrationRunner(vault.frontmatter, undo, suppressor);
	plan = {
		typeId: 'person',
		operations: [],
		notes: PATHS.map((path) => ({ path, changes: [{ kind: 'rename', fromKey: 'old', toKey: 'new' }] })),
	};
});

describe('MigrationRunner rename', () => {
	it('renames keys in place, keeps values and bodies, batches and reports progress', async () => {
		const progress: number[] = [];
		const result = await runner.run(plan, { batchSize: 2, onProgress: (p) => progress.push(p.done) });
		expect(result).toMatchObject({ applied: 5, skipped: 0, failed: [] });
		expect(Object.entries(await vault.frontmatter.read('n1.md'))).toEqual([['first', 1], ['new', 'v-n1.md'], ['last', 2]]);
		expect(vault.bodyOf('n3.md')).toBe('body n3.md');
		expect(progress).toEqual([2, 4, 5]);
		expect(suppressor.calls).toBe(3);
		expect((await undo.load(result.recordId)).complete).toBe(true);
	});

	it('undo restores the original frontmatter, including pre-existing absent and present keys', async () => {
		vault.seedNote('n2.md', { first: 1, old: 'o', new: 'pre' }); // would be a conflict, but force the plan
		const result = await runner.run(plan, { batchSize: 10 });
		expect(result.failed).toEqual([]);
		const record = await undo.load(result.recordId);
		const failures = await undo.undo(record, vault.frontmatter);
		expect(failures).toEqual([]);
		expect(await vault.frontmatter.read('n1.md')).toEqual({ first: 1, old: 'v-n1.md', last: 2 });
		expect(await vault.frontmatter.read('n2.md')).toEqual({ first: 1, old: 'o', new: 'pre' });
	});

	it('keeps going after a mid-batch failure and the partial record can be undone', async () => {
		vault.failOn('updateFrontmatter', { skip: 1, times: 1 });
		const result = await runner.run(plan, { batchSize: 3 });
		expect(result.applied).toBe(4);
		expect(result.failed.map((f) => f.path)).toEqual(['n2.md']);
		expect(await vault.frontmatter.read('n2.md')).toHaveProperty('old');
		expect(await vault.frontmatter.read('n3.md')).toHaveProperty('new');
		const record = await undo.load(result.recordId);
		// The failed note keeps its entry (it may be half edited) and stays pending.
		expect(record.entries.map((e) => e.path)).toEqual(PATHS);
		expect(record.pendingPaths).toEqual(['n2.md']);
		expect(await undo.undo(record, vault.frontmatter)).toEqual([]);
		expect(await vault.frontmatter.read('n3.md')).toEqual({ first: 1, old: 'v-n3.md', last: 2 });
		expect(await vault.frontmatter.read('n2.md')).toEqual({ first: 1, old: 'v-n2.md', last: 2 });
	});

	it('records the original key order and undo restores it', async () => {
		const result = await runner.run(plan, { batchSize: 5 });
		const record = await undo.load(result.recordId);
		expect(record.entries[0]?.order).toEqual(['first', 'old', 'last']);
		await runner.undoRecord(record);
		expect(Object.keys(await vault.frontmatter.read('n1.md'))).toEqual(['first', 'old', 'last']);
	});

	it('undoRecord shares the lock with run, in both directions', async () => {
		const done = await runner.run(plan, { batchSize: 5 });
		const record = await undo.load(done.recordId);
		const running = runner.run(plan, { batchSize: 5 });
		await expect(runner.undoRecord(record)).rejects.toBeInstanceOf(MigrationInProgressError);
		await running;
		const undoing = runner.undoRecord(record);
		await expect(runner.run(plan, { batchSize: 5 })).rejects.toBeInstanceOf(MigrationInProgressError);
		expect(await undoing).toEqual([]);
	});

	it('undoRecord runs inside the change suppressor', async () => {
		const result = await runner.run(plan, { batchSize: 5 });
		const before = suppressor.calls;
		await runner.undoRecord(await undo.load(result.recordId));
		expect(suppressor.calls).toBe(before + 1);
	});

	it('resumes a partial record, skipping finished notes and reusing its id', async () => {
		vault.failOn('updateFrontmatter', { skip: 2, times: 3 });
		const first = await runner.run(plan, { batchSize: 2 });
		expect(first.applied).toBe(2);
		expect(first.failed).toHaveLength(3);
		const partial = await undo.load(first.recordId);
		const second = await runner.run(plan, { batchSize: 2, resume: partial });
		expect(second).toMatchObject({ recordId: first.recordId, applied: 3, skipped: 2, failed: [] });
		const record = await undo.load(first.recordId);
		expect(record.entries).toHaveLength(5);
		expect(record.complete).toBe(true);
	});

	it('refuses to resume an undone record', async () => {
		const result = await runner.run(plan, { batchSize: 5 });
		await undo.undo(await undo.load(result.recordId), vault.frontmatter);
		const undone = await undo.load(result.recordId);
		await expect(runner.run(plan, { batchSize: 5, resume: undone })).rejects.toThrow('already undone');
	});

	it('rejects a concurrent run and releases the lock afterwards', async () => {
		const first = runner.run(plan, { batchSize: 5 });
		await expect(runner.run(plan, { batchSize: 5 })).rejects.toBeInstanceOf(MigrationInProgressError);
		await first;
		await expect(runner.run({ ...plan, notes: [] }, { batchSize: 5 })).resolves.toMatchObject({ applied: 0 });
	});

	it('does not overwrite a corrupt undo file and reports the failure', async () => {
		const id = '2026-01-01T00-00-00-000Z';
		await vault.hiddenStore.write(`.schema-manager/migrations/${id}.json`, '{broken');
		await expect(runner.run(plan, { batchSize: 5 })).rejects.toThrow('Refusing to modify');
		expect(await vault.hiddenStore.read(`.schema-manager/migrations/${id}.json`)).toBe('{broken');
	});

	it('leaves undo data for every edited note when the post-edit save fails', async () => {
		vault.failOn('hiddenWrite', { skip: 1 }); // first (pre-edit) save ok, second (post-edit) fails
		await expect(runner.run(plan, { batchSize: 5 })).rejects.toThrow('Injected hiddenWrite');
		vault.clearFailures();
		const [record] = await undo.list();
		expect(record?.entries).toHaveLength(5);
		expect(record?.pendingPaths).toEqual(PATHS);
		expect(await vault.frontmatter.read('n4.md')).toHaveProperty('new');
		expect(await undo.undo(record!, vault.frontmatter)).toEqual([]);
		expect(await vault.frontmatter.read('n4.md')).toEqual({ first: 1, old: 'v-n4.md', last: 2 });
	});

	it('aborts before editing when the pre-edit save fails', async () => {
		vault.failOn('hiddenWrite');
		await expect(runner.run(plan, { batchSize: 5 })).rejects.toThrow('Injected hiddenWrite');
		expect(await vault.frontmatter.read('n1.md')).toHaveProperty('old');
	});

	it('resumes pending paths by re-running the edit and keeping their entry', async () => {
		vault.failOn('hiddenWrite', { skip: 1 });
		await expect(runner.run(plan, { batchSize: 5 })).rejects.toThrow();
		vault.clearFailures();
		const crashed = (await undo.list())[0]!;
		const result = await runner.run(plan, { batchSize: 5, resume: crashed });
		expect(result).toMatchObject({ applied: 5, skipped: 0, failed: [] });
		const record = await undo.load(crashed.id);
		expect(record.pendingPaths).toBeUndefined();
		expect(record.entries[0]?.before).toEqual(crashed.entries[0]?.before);
		await undo.undo(record, vault.frontmatter);
		expect(await vault.frontmatter.read('n1.md')).toEqual({ first: 1, old: 'v-n1.md', last: 2 });
	});

	it('rejects resuming a record of another type', async () => {
		const result = await runner.run({ ...plan, notes: [] }, { batchSize: 5 });
		const other = await undo.load(result.recordId);
		await expect(runner.run({ ...plan, typeId: 'company' }, { batchSize: 5, resume: other })).rejects.toThrow('not company');
	});
});
