import { describe, expect, it, vi } from 'vitest';
import { SettingsStore } from '../../src/services/SettingsStore';
import { DEFAULT_SETTINGS } from '../../src/settings';

describe('SettingsStore', () => {
	it('starts from validated stored data', () => {
		const store = new SettingsStore({ linkStyle: 'path', migrationBatchSize: -3 }, vi.fn());
		expect(store.get().linkStyle).toBe('path');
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
		await expect(store.update({ linkStyle: 'alias' })).rejects.toThrow('disk full');
		expect(store.get().linkStyle).toBe(DEFAULT_SETTINGS.linkStyle);
	});
});
