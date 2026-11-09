import { describe, expect, it } from 'vitest';
import { CONFIG_FOLDER } from '../src/services/safePaths';
import {
	DEFAULT_SETTINGS,
	inlineTriggerClash,
	inlineTriggerProblem,
	loadSettings,
	logTriggerProblem,
	settingsVersion,
	triggersOverlap,
} from '../src/settings';

describe('loadSettings', () => {
	it.each([undefined, null, 'x', 5, []])('returns defaults for %j', (raw) => {
		expect(loadSettings(raw)).toEqual(DEFAULT_SETTINGS);
	});

	it('keeps valid values', () => {
		const valid = {
			settingsVersion,
			entityTypeKey: 'kind',
			removedPropertyPolicy: 'delete',
			templateEngine: 'builtin',
			migrationBatchSize: 10,
			syncTemplatesOnChange: false,
			regenerateBasesOnChange: false,
			allowUriMutations: true,
			confirmUriMutations: false,
			inlineTrigger: '==',
			logTrigger: '??',
			entitiesRoot: 'Library/Notes',
			typeCommandIds: ['book'],
		};
		expect(loadSettings(valid)).toEqual(valid);
	});

	it('falls back per field for bad values', () => {
		const result = loadSettings({
			settingsVersion,
			entityTypeKey: '  ',
			removedPropertyPolicy: 'nuke',
			templateEngine: 3,
			migrationBatchSize: -2,
			syncTemplatesOnChange: 'no',
			regenerateBasesOnChange: 0,
			allowUriMutations: 'yes',
			confirmUriMutations: 1,
			extraField: 1,
		});
		expect(result).toEqual(DEFAULT_SETTINGS);
	});

	it('rejects non-integer batch sizes but keeps other valid fields', () => {
		const result = loadSettings({ settingsVersion, migrationBatchSize: 1.5, inlineTrigger: '!!' });
		expect(result.migrationBatchSize).toBe(DEFAULT_SETTINGS.migrationBatchSize);
		expect(result.inlineTrigger).toBe('!!');
	});

	it('normalises trailing slashes of the entities root', () => {
		expect(loadSettings({ settingsVersion, entitiesRoot: 'Library//' }).entitiesRoot).toBe('Library');
		expect(loadSettings({ settingsVersion, entitiesRoot: '' }).entitiesRoot).toBe('');
	});

	it.each(['../x', '/abs', 'a\\b', 'a/../b', '.schema-manager', `${CONFIG_FOLDER}/x`, `a/${CONFIG_FOLDER}`, 'a//b', 'C:/x', 'a/{name}', 5, null])(
		'falls back to a blank entities root for %j',
		(bad) => {
			expect(loadSettings({ settingsVersion, entitiesRoot: bad, inlineTrigger: '!!' })).toMatchObject({
				entitiesRoot: '',
				inlineTrigger: '!!',
			});
		},
	);

	it('ignores a stored legacy linkStyle without error', () => {
		const result = loadSettings({ settingsVersion, linkStyle: 'alias', migrationBatchSize: 7 });
		expect(result).toEqual({ ...DEFAULT_SETTINGS, migrationBatchSize: 7 });
		expect('linkStyle' in result).toBe(false);
	});

	it('ignores a stored legacy backupBeforeMigration without error', () => {
		const result = loadSettings({ settingsVersion, backupBeforeMigration: true, migrationBatchSize: 7 });
		expect(result).toEqual({ ...DEFAULT_SETTINGS, migrationBatchSize: 7 });
		expect('backupBeforeMigration' in result).toBe(false);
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
		const result = loadSettings({ settingsVersion: 1, entityTypeKey: 'kind', migrationBatchSize: 7 });
		expect(result.allowUriMutations).toBe(false);
		expect(result.confirmUriMutations).toBe(true);
		expect(result.entityTypeKey).toBe('kind');
		expect(result.migrationBatchSize).toBe(7);
		expect(result.settingsVersion).toBe(settingsVersion);
	});

	it('migrates version 2 data: keeps values, adds the keyboard fields with defaults', () => {
		const result = loadSettings({ settingsVersion: 2, allowUriMutations: true });
		expect(result.settingsVersion).toBe(3);
		expect(result.allowUriMutations).toBe(true);
		expect(result.inlineTrigger).toBe('@@');
		expect(result.typeCommandIds).toEqual([]);
	});

	it.each(['!!', '==', '@@@@', '>>>', '++'])('keeps the valid trigger %j', (trigger) => {
		expect(loadSettings({ inlineTrigger: trigger }).inlineTrigger).toBe(trigger);
	});

	it.each(['', '@', '@@@@@', '@ @', ' @@', '[[', '@]', 'a:', '::', 42, null])('falls back to @@ for the trigger %j', (trigger) => {
		expect(loadSettings({ inlineTrigger: trigger }).inlineTrigger).toBe('@@');
	});

	it('explains why a trigger is invalid', () => {
		expect(inlineTriggerProblem('@')).toMatch(/2 to 4/);
		expect(inlineTriggerProblem('@ @')).toMatch(/whitespace/);
		expect(inlineTriggerProblem('[[')).toMatch(/\[/);
		expect(inlineTriggerProblem('@@')).toBeNull();
	});

	it('defaults the log trigger to !! and keeps a valid one', () => {
		expect(DEFAULT_SETTINGS.logTrigger).toBe('!!');
		expect(loadSettings({}).logTrigger).toBe('!!');
		expect(loadSettings({ logTrigger: '??' }).logTrigger).toBe('??');
	});

	it.each(['', '!', '!!!!!', '! !', '[[', 'a:', 42, null])('falls back to !! for the log trigger %j', (value) => {
		expect(loadSettings({ logTrigger: value }).logTrigger).toBe('!!');
	});

	it.each(['@@', '@@@', '@@@@'])('does not keep a log trigger that overlaps the entity trigger (%j)', (value) => {
		expect(loadSettings({ logTrigger: value }).logTrigger).toBe('!!');
	});

	it('uses a fallback log trigger when the entity trigger is the default log trigger', () => {
		const result = loadSettings({ inlineTrigger: '!!' });
		expect(result.inlineTrigger).toBe('!!');
		expect(result.logTrigger).toBe('&&');
	});

	it('explains why a log trigger is invalid or clashes', () => {
		expect(logTriggerProblem('!', '@@')).toMatch(/2 to 4/);
		expect(logTriggerProblem('@@', '@@')).toMatch(/differ/);
		expect(logTriggerProblem('@@@', '@@')).toMatch(/differ/);
		expect(logTriggerProblem('!!', '@@')).toBeNull();
		expect(inlineTriggerClash('!!', '!!')).toMatch(/log trigger/);
		expect(inlineTriggerClash('@@', '!!')).toBeNull();
		expect(triggersOverlap('@@', '@@@')).toBe(true);
		expect(triggersOverlap('@@', '!!')).toBe(false);
	});

	it('keeps unique non-empty string type ids and drops everything else', () => {
		expect(loadSettings({ typeCommandIds: ['book', 'book', '', '  ', 3, 'film'] }).typeCommandIds).toEqual(['book', 'film']);
		expect(loadSettings({ typeCommandIds: 'book' }).typeCommandIds).toEqual([]);
	});
});
