export const settingsVersion = 2;

export type RemovedPropertyPolicy = 'ask' | 'keep' | 'delete';
export type TemplateEngine = 'auto' | 'templater' | 'builtin';
export type LinkStyle = 'wikilink' | 'alias' | 'path';

export interface SchemaManagerSettings {
	readonly settingsVersion: number;
	readonly entityTypeKey: string;
	readonly removedPropertyPolicy: RemovedPropertyPolicy;
	readonly backupBeforeMigration: boolean;
	readonly templateEngine: TemplateEngine;
	readonly linkStyle: LinkStyle;
	readonly migrationBatchSize: number;
	readonly syncTemplatesOnChange: boolean;
	readonly regenerateBasesOnChange: boolean;
	/** Lets obsidian:// links create notes. */
	readonly allowUriMutations: boolean;
	/** Asks before a link creates a note. */
	readonly confirmUriMutations: boolean;
}

export const DEFAULT_SETTINGS: SchemaManagerSettings = {
	settingsVersion,
	entityTypeKey: 'entityType',
	removedPropertyPolicy: 'ask',
	backupBeforeMigration: true,
	templateEngine: 'auto',
	linkStyle: 'wikilink',
	migrationBatchSize: 50,
	syncTemplatesOnChange: true,
	regenerateBasesOnChange: true,
	allowUriMutations: false,
	confirmUriMutations: true,
};

const POLICIES: readonly RemovedPropertyPolicy[] = ['ask', 'keep', 'delete'];
const ENGINES: readonly TemplateEngine[] = ['auto', 'templater', 'builtin'];
const LINK_STYLES: readonly LinkStyle[] = ['wikilink', 'alias', 'path'];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function flag(value: unknown, fallback: boolean): boolean {
	return typeof value === 'boolean' ? value : fallback;
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
	return allowed.find((candidate) => candidate === value) ?? fallback;
}

/** Applies older-version renames. Version 0 or absent: `typeKey` became `entityTypeKey`. */
function migrate(data: Record<string, unknown>): Record<string, unknown> {
	const version = typeof data.settingsVersion === 'number' ? data.settingsVersion : 0;
	if (version >= 1) return data;
	const { typeKey, ...rest } = data;
	return data.entityTypeKey === undefined && typeKey !== undefined
		? { ...rest, entityTypeKey: typeKey }
		: rest;
}

/** Validates stored data field by field; bad or missing values fall back to defaults. */
export function loadSettings(raw: unknown): SchemaManagerSettings {
	if (!isRecord(raw)) return { ...DEFAULT_SETTINGS };
	const data = migrate(raw);
	const key = data.entityTypeKey;
	const batch = data.migrationBatchSize;
	return {
		settingsVersion,
		entityTypeKey:
			typeof key === 'string' && key.trim() !== '' ? key.trim() : DEFAULT_SETTINGS.entityTypeKey,
		removedPropertyPolicy: pick(
			data.removedPropertyPolicy,
			POLICIES,
			DEFAULT_SETTINGS.removedPropertyPolicy,
		),
		backupBeforeMigration: flag(data.backupBeforeMigration, DEFAULT_SETTINGS.backupBeforeMigration),
		syncTemplatesOnChange: flag(data.syncTemplatesOnChange, DEFAULT_SETTINGS.syncTemplatesOnChange),
		regenerateBasesOnChange: flag(data.regenerateBasesOnChange, DEFAULT_SETTINGS.regenerateBasesOnChange),
		allowUriMutations: flag(data.allowUriMutations, DEFAULT_SETTINGS.allowUriMutations),
		confirmUriMutations: flag(data.confirmUriMutations, DEFAULT_SETTINGS.confirmUriMutations),
		templateEngine: pick(data.templateEngine, ENGINES, DEFAULT_SETTINGS.templateEngine),
		linkStyle: pick(data.linkStyle, LINK_STYLES, DEFAULT_SETTINGS.linkStyle),
		migrationBatchSize:
			typeof batch === 'number' && Number.isInteger(batch) && batch > 0
				? batch
				: DEFAULT_SETTINGS.migrationBatchSize,
	};
}
