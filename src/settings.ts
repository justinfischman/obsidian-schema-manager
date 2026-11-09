import { entitiesRootProblem, normalizeEntitiesRoot } from './services/safePaths';

export const settingsVersion = 3;

export type RemovedPropertyPolicy = 'ask' | 'keep' | 'delete';
export type TemplateEngine = 'auto' | 'templater' | 'builtin';

export interface SchemaManagerSettings {
	readonly settingsVersion: number;
	readonly entityTypeKey: string;
	readonly removedPropertyPolicy: RemovedPropertyPolicy;
	readonly templateEngine: TemplateEngine;
	readonly migrationBatchSize: number;
	readonly syncTemplatesOnChange: boolean;
	readonly regenerateBasesOnChange: boolean;
	/** Lets obsidian:// links create notes. */
	readonly allowUriMutations: boolean;
	/** Asks before a link creates a note. */
	readonly confirmUriMutations: boolean;
	/** Text that starts inline entity creation, as in `@@book:Dune`. See `inlineTriggerProblem`. */
	readonly inlineTrigger: string;
	/** Text that starts an inline log line, as in `!!expense`. Never equal to, or overlapping, `inlineTrigger`. */
	readonly logTrigger: string;
	/** Vault folder that contains every entity type folder. Blank means the vault root. Notes are never moved when it changes. */
	readonly entitiesRoot: string;
	/** Ids of entity types that get their own "Create <Name>" command. */
	readonly typeCommandIds: readonly string[];
}

export const DEFAULT_SETTINGS: SchemaManagerSettings = {
	settingsVersion,
	entityTypeKey: 'entityType',
	removedPropertyPolicy: 'ask',
	templateEngine: 'auto',
	migrationBatchSize: 50,
	syncTemplatesOnChange: true,
	regenerateBasesOnChange: true,
	allowUriMutations: false,
	confirmUriMutations: true,
	inlineTrigger: '@@',
	logTrigger: '!!',
	entitiesRoot: '',
	typeCommandIds: [],
};

/** Returns why `trigger` cannot start inline creation, or null when it is usable. */
export function inlineTriggerProblem(trigger: string): string | null {
	if (trigger.length < 2 || trigger.length > 4) return 'Use 2 to 4 characters.';
	if (/\s/.test(trigger)) return 'Do not use spaces or other whitespace.';
	if (/[[\]:]/.test(trigger)) return 'Do not use [, ] or : because links and the type separator use them.';
	return null;
}

/** Used for the log trigger when the stored one and the default both overlap the entity trigger. */
const FALLBACK_LOG_TRIGGER = '&&';

/** True when typing one trigger could also be read as the other: equal, or one starts the other. */
export function triggersOverlap(a: string, b: string): boolean {
	return a.startsWith(b) || b.startsWith(a);
}

/** Returns why `trigger` cannot start an inline log line, or null. It must be valid and not overlap the entity trigger. */
export function logTriggerProblem(trigger: string, entityTrigger: string): string | null {
	const problem = inlineTriggerProblem(trigger);
	if (problem !== null) return problem;
	return triggersOverlap(trigger, entityTrigger)
		? `It must differ from the inline trigger ${entityTrigger} and not start with it or be started by it.`
		: null;
}

/** Returns why `trigger` cannot be the entity trigger next to `logTrigger`, or null. */
export function inlineTriggerClash(trigger: string, logTrigger: string): string | null {
	return triggersOverlap(trigger, logTrigger)
		? `It must differ from the log trigger ${logTrigger} and not start with it or be started by it.`
		: null;
}

function trigger(value: unknown): string {
	return typeof value === 'string' && inlineTriggerProblem(value) === null
		? value
		: DEFAULT_SETTINGS.inlineTrigger;
}

function logTrigger(value: unknown, entityTrigger: string): string {
	if (typeof value === 'string' && logTriggerProblem(value, entityTrigger) === null) return value;
	return logTriggerProblem(DEFAULT_SETTINGS.logTrigger, entityTrigger) === null
		? DEFAULT_SETTINGS.logTrigger
		: FALLBACK_LOG_TRIGGER;
}

function root(value: unknown): string {
	return typeof value === 'string' && entitiesRootProblem(value) === null ? normalizeEntitiesRoot(value) : '';
}

function typeIds(value: unknown): readonly string[] {
	if (!Array.isArray(value)) return [];
	const ids = value.filter((id): id is string => typeof id === 'string' && id.trim() !== '');
	return [...new Set(ids)];
}

const POLICIES: readonly RemovedPropertyPolicy[] = ['ask', 'keep', 'delete'];
const ENGINES: readonly TemplateEngine[] = ['auto', 'templater', 'builtin'];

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
	const inlineTrigger = trigger(data.inlineTrigger);
	return {
		settingsVersion,
		entityTypeKey:
			typeof key === 'string' && key.trim() !== '' ? key.trim() : DEFAULT_SETTINGS.entityTypeKey,
		removedPropertyPolicy: pick(
			data.removedPropertyPolicy,
			POLICIES,
			DEFAULT_SETTINGS.removedPropertyPolicy,
		),
		syncTemplatesOnChange: flag(data.syncTemplatesOnChange, DEFAULT_SETTINGS.syncTemplatesOnChange),
		regenerateBasesOnChange: flag(data.regenerateBasesOnChange, DEFAULT_SETTINGS.regenerateBasesOnChange),
		allowUriMutations: flag(data.allowUriMutations, DEFAULT_SETTINGS.allowUriMutations),
		confirmUriMutations: flag(data.confirmUriMutations, DEFAULT_SETTINGS.confirmUriMutations),
		inlineTrigger,
		logTrigger: logTrigger(data.logTrigger, inlineTrigger),
		entitiesRoot: root(data.entitiesRoot),
		typeCommandIds: typeIds(data.typeCommandIds),
		templateEngine: pick(data.templateEngine, ENGINES, DEFAULT_SETTINGS.templateEngine),
		migrationBatchSize:
			typeof batch === 'number' && Number.isInteger(batch) && batch > 0
				? batch
				: DEFAULT_SETTINGS.migrationBatchSize,
	};
}
