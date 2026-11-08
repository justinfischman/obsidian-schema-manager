import { describe, expect, it, vi } from 'vitest';
import { SettingsStore } from '../../src/services/SettingsStore';
import { DEFAULT_SETTINGS } from '../../src/settings';

describe('SettingsStore', () => {
	it('starts from validated stored data', () => {
		const store = new SettingsStore({ inlineTrigger: '!!', migrationBatchSize: -3 }, vi.fn());
		expect(store.get().inlineTrigger).toBe('!!');
		expect(store.get().migrationBatchSize).toBe(DEFAULT_SETTINGS.migrationBatchSize);
	});

	it('persists a change and then exposes it', async () => {
		const persist = vi.fn().mockResolvedValue(undefined);
		const store = new SettingsStore(undefined, persist);
		await store.update({ backupBeforeMigration: false });
		expect(store.get().backupBeforeMigration).toBe(false);
		expect(persist).toHaveBeenCalledWith(store.get());
	});

	it('replaces an invalid value with its default instead of storing it', async () => {
		const store = new SettingsStore(undefined, vi.fn().mockResolvedValue(undefined));
		await store.update({ migrationBatchSize: 0 });
		expect(store.get().migrationBatchSize).toBe(DEFAULT_SETTINGS.migrationBatchSize);
	});

	it('keeps the old settings when saving fails', async () => {
		const store = new SettingsStore(undefined, vi.fn().mockRejectedValue(new Error('disk full')));
		await expect(store.update({ inlineTrigger: '!!' })).rejects.toThrow('disk full');
		expect(store.get().inlineTrigger).toBe(DEFAULT_SETTINGS.inlineTrigger);
	});

	it('applies updates fired without waiting on the latest state', async () => {
		const persist = vi.fn(async () => {
			await Promise.resolve();
		});
		const store = new SettingsStore(undefined, persist);
		const first = store.update({ typeCommandIds: ['book'] });
		const second = store.update({ migrationBatchSize: 7 });
		await Promise.all([first, second]);
		expect(store.get().migrationBatchSize).toBe(7);
		expect(store.get().typeCommandIds).toEqual(['book']);
		expect(persist).toHaveBeenCalledTimes(2);
	});

	it('keeps the queue running after a failed save', async () => {
		const persist = vi.fn().mockRejectedValueOnce(new Error('disk full')).mockResolvedValue(undefined);
		const store = new SettingsStore(undefined, persist);
		const failed = store.update({ inlineTrigger: '!!' });
		const ok = store.update({ migrationBatchSize: 9 });
		await expect(failed).rejects.toThrow('disk full');
		await ok;
		expect(store.get().migrationBatchSize).toBe(9);
		expect(store.get().inlineTrigger).toBe(DEFAULT_SETTINGS.inlineTrigger);
	});
});
