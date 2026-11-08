import { beforeEach, describe, expect, it } from 'vitest';
import { UndoFileProtectedError, UndoLog } from '../../../src/services/migration/UndoLog';
import type { UndoRecord } from '../../../src/services/migration/types';
import { FixedClock } from '../../fakes/FixedClock';
import { InMemoryVault } from '../../fakes/InMemoryVault';

let vault: InMemoryVault;
let log: UndoLog;

beforeEach(() => {
	vault = new InMemoryVault();
	log = new UndoLog(vault.hiddenStore, new FixedClock(new Date('2026-01-02T03:04:05.678Z')));
});

function recordWithEntries(): UndoRecord {
	return {
		...log.begin('person'),
		complete: true,
		entries: [
			{ path: 'a.md', before: [{ key: 'old', present: true, value: 'x' }, { key: 'new', present: false }] },
			{ path: 'b.md', before: [{ key: 'old', present: false }, { key: 'new', present: true, value: [1, 'two'] }] },
		],
	};
}

describe('UndoLog', () => {
	it('issues unique filesystem-safe ids even at the same instant', () => {
		const a = log.begin('person');
		const b = log.begin('person');
		expect(a.id).toMatch(/^[A-Za-z0-9_-]+$/);
		expect(b.id).not.toBe(a.id);
	});

	it('saves, loads and lists records', async () => {
		const record = recordWithEntries();
		await log.save(record);
		expect(await log.load(record.id)).toEqual(record);
		expect(await log.list()).toEqual([record]);
	});

	describe('retention', () => {
		const at = (iso: string): UndoRecord => ({ ...recordWithEntries(), id: iso.replace(/[:.]/g, '-'), createdAt: iso });

		it('deletes older records and keeps the newest when a record completes', async () => {
			const [a, b, c] = [at('2026-01-01T00:00:00.000Z'), at('2026-01-02T00:00:00.000Z'), at('2026-01-03T00:00:00.000Z')];
			await log.save(a);
			await log.save(b);
			await log.save(c);
			expect((await log.list()).map((r) => r.id)).toEqual([c.id]);
		});

		it('does not prune while the record is incomplete', async () => {
			const old = at('2026-01-01T00:00:00.000Z');
			await log.save(old);
			await log.save({ ...at('2026-01-02T00:00:00.000Z'), complete: false });
			expect(await log.list()).toHaveLength(2);
		});

		it('removes a legacy backups folder when pruning, and ignores failures doing so', async () => {
			await vault.hiddenStore.write('.schema-manager/backups/x/a.md', 'raw');
			await log.save(at('2026-01-01T00:00:00.000Z'));
			expect(await vault.hiddenStore.exists('.schema-manager/backups/x/a.md')).toBe(false);
			vault.failOn('hiddenRemove');
			await expect(log.save(at('2026-01-02T00:00:00.000Z'))).resolves.toBeUndefined();
		});

		it('clear deletes every record and the legacy folder', async () => {
			await log.save({ ...at('2026-01-01T00:00:00.000Z'), complete: false });
			await log.save({ ...at('2026-01-02T00:00:00.000Z'), complete: false });
			await vault.hiddenStore.write('.schema-manager/backups/x/a.md', 'raw');
			await log.clear();
			expect(await log.list()).toEqual([]);
			expect(await vault.hiddenStore.exists('.schema-manager/backups/x/a.md')).toBe(false);
		});
	});

	it('rejects unsafe ids', async () => {
		await expect(log.load('../evil')).rejects.toThrow('Invalid migration id');
	});

	it('restores before-states exactly, present and absent', async () => {
		vault.seedNote('a.md', { new: 'x', keep: 1 }, 'body-a');
		vault.seedNote('b.md', { old: 'stale' }, 'body-b');
		const failures = await log.undo(recordWithEntries(), vault.frontmatter);
		expect(failures).toEqual([]);
		expect(await vault.frontmatter.read('a.md')).toEqual({ old: 'x', keep: 1 });
		expect(await vault.frontmatter.read('b.md')).toEqual({ new: [1, 'two'] });
		expect(vault.bodyOf('a.md')).toBe('body-a');
	});

	it('continues past per-file failures, reports them and stays retryable', async () => {
		vault.seedNote('a.md', { new: 'x' });
		vault.seedNote('b.md', { old: 'stale' });
		const record = recordWithEntries();
		await log.save(record);
		vault.failOn('updateFrontmatter'); // first undo attempt is b.md (reverse order)
		const failures = await log.undo(record, vault.frontmatter);
		expect(failures.map((f) => f.path)).toEqual(['b.md']);
		expect(await vault.frontmatter.read('a.md')).toEqual({ old: 'x' });
		expect((await log.load(record.id)).undoneAt).toBeUndefined();
		vault.clearFailures();
		expect(await log.undo(record, vault.frontmatter)).toEqual([]); // retry restores the rest; a.md again is harmless
		expect(await vault.frontmatter.read('b.md')).toEqual({ new: [1, 'two'] });
		expect((await log.load(record.id)).undoneAt).toBe('2026-01-02T03:04:05.678Z');
	});

	it('refuses to save a record over an undone file, and to undo a stale copy', async () => {
		vault.seedNote('a.md');
		vault.seedNote('b.md');
		const record = recordWithEntries();
		await log.save(record);
		await log.undo(record, vault.frontmatter);
		await expect(log.save(record)).rejects.toBeInstanceOf(UndoFileProtectedError);
		expect((await log.load(record.id)).undoneAt).toBeDefined();
		await expect(log.undo(record, vault.frontmatter)).rejects.toThrow('already undone');
	});

	it('restores the original key order and keeps keys added later', async () => {
		vault.seedNote('a.md', { z: 1, mid: 2, new: 'x', later: 3 });
		const record: UndoRecord = {
			...log.begin('person'),
			complete: true,
			entries: [{ path: 'a.md', before: [{ key: 'old', present: true, value: 'x' }, { key: 'new', present: false }], order: ['z', 'old', 'mid'] }],
		};
		await log.save(record);
		expect(await log.undo(record, vault.frontmatter)).toEqual([]);
		expect(Object.entries(await vault.frontmatter.read('a.md'))).toEqual([['z', 1], ['old', 'x'], ['mid', 2], ['later', 3]]);
	});

	it('writes an own __proto__ key without touching the prototype', async () => {
		vault.seedNote('a.md', {});
		const record: UndoRecord = { ...log.begin('person'), complete: true, entries: [{ path: 'a.md', before: [{ key: '__proto__', present: true, value: 'x' }] }] };
		await log.undo(record, vault.frontmatter);
		expect(Object.getPrototypeOf(await vault.frontmatter.read('a.md'))).toBe(Object.prototype);
		expect(({} as Record<string, unknown>)['x']).toBeUndefined();
	});

	it.each([
		['entry path traversal', { entries: [{ path: '../x.md', before: [] }] }],
		['entry reserved path', { entries: [{ path: '.schema-manager/x.md', before: [] }] }],
		['pending path', { entries: [], pendingPaths: ['/abs.md', ''] }],
		['state value', { entries: [{ path: 'a.md', before: [{ key: 'k', present: true, value: { a: 1 } }] }] }],
		['order', { entries: [{ path: 'a.md', before: [], order: [1] }] }],
	])('rejects a stored record with a bad %s', async (_name, patch) => {
		const record = { ...log.begin('person'), complete: true };
		await vault.hiddenStore.write(`.schema-manager/migrations/${record.id}.json`, JSON.stringify({ ...record, ...patch }));
		await expect(log.load(record.id)).rejects.toThrow();
	});

	it('refuses to undo a record twice', async () => {
		vault.seedNote('a.md');
		vault.seedNote('b.md');
		const record = recordWithEntries();
		await log.save(record);
		await log.undo(record, vault.frontmatter);
		const undone = await log.load(record.id);
		await expect(log.undo(undone, vault.frontmatter)).rejects.toThrow('already undone');
	});

	it.each([
		['corrupt JSON', '{not json'],
		['newer format', JSON.stringify({ formatVersion: 99, id: 'r1', typeId: 't', createdAt: 'x', entries: [], complete: true })],
	])('never overwrites a %s file', async (_label, content) => {
		const path = '.schema-manager/migrations/r1.json';
		await vault.hiddenStore.write(path, content);
		const record: UndoRecord = { ...log.begin('t'), id: 'r1' };
		await expect(log.save(record)).rejects.toBeInstanceOf(UndoFileProtectedError);
		expect(await vault.hiddenStore.read(path)).toBe(content);
		expect(await log.list()).toEqual([]);
	});
});
