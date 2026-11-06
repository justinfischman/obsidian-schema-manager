import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, loadSettings, settingsVersion } from '../src/settings';

describe('loadSettings', () => {
	it.each([undefined, null, 'x', 5, []])('returns defaults for %j', (raw) => {
		expect(loadSettings(raw)).toEqual(DEFAULT_SETTINGS);
	});

	it('keeps valid values', () => {
		const valid = {
			settingsVersion,
			entityTypeKey: 'kind',
			removedPropertyPolicy: 'delete',
			backupBeforeMigration: false,
			templateEngine: 'builtin',
			linkStyle: 'path',
			migrationBatchSize: 10,
			syncTemplatesOnChange: false,
			regenerateBasesOnChange: false,
			allowUriMutations: true,
			confirmUriMutations: false,
		};
		expect(loadSettings(valid)).toEqual(valid);
	});

	it('falls back per field for bad values', () => {
		const result = loadSettings({
			settingsVersion,
			entityTypeKey: '  ',
			removedPropertyPolicy: 'nuke',
			backupBeforeMigration: 'yes',
			templateEngine: 3,
			linkStyle: 'html',
			migrationBatchSize: -2,
			syncTemplatesOnChange: 'no',
			regenerateBasesOnChange: 0,
			allowUriMutations: 'yes',
			confirmUriMutations: 1,
			linkStyleExtra: 1,
		});
		expect(result).toEqual(DEFAULT_SETTINGS);
	});

	it('rejects non-integer batch sizes but keeps other valid fields', () => {
		const result = loadSettings({ settingsVersion, migrationBatchSize: 1.5, linkStyle: 'alias' });
		expect(result.migrationBatchSize).toBe(DEFAULT_SETTINGS.migrationBatchSize);
		expect(result.linkStyle).toBe('alias');
	});

	it('migrates legacy typeKey for version 0 and absent version', () => {
		expect(loadSettings({ typeKey: 'kind' }).entityTypeKey).toBe('kind');
		expect(loadSettings({ settingsVersion: 0, typeKey: 'kind' }).entityTypeKey).toBe('kind');
	});

	it('prefers an existing entityTypeKey over the legacy key and stamps the version', () => {
		const result = loadSettings({ typeKey: 'old', entityTypeKey: 'new' });
		expect(result.entityTypeKey).toBe('new');
		expect(result.settingsVersion).toBe(settingsVersion);
	});

	it('ignores typeKey once at the current version', () => {
		expect(loadSettings({ settingsVersion, typeKey: 'kind' }).entityTypeKey).toBe('entityType');
	});

	it('loads version 1 data without the link fields: defaults for them, other values kept', () => {
		const result = loadSettings({ settingsVersion: 1, entityTypeKey: 'kind', linkStyle: 'path', migrationBatchSize: 7 });
		expect(result.allowUriMutations).toBe(false);
		expect(result.confirmUriMutations).toBe(true);
		expect(result.entityTypeKey).toBe('kind');
		expect(result.linkStyle).toBe('path');
		expect(result.migrationBatchSize).toBe(7);
		expect(result.settingsVersion).toBe(2);
	});
});
