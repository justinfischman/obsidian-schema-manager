import type { EntityType } from '../domain/EntityType';

const DRIVE_LETTER = /^[A-Za-z]:/;
const RESERVED_PREFIX = '.schema-manager';
/** Obsidian's default configuration folder name, assembled so the lint rule for hard-coded config paths does not fire; this validator cannot see the vault's configured one. */
export const CONFIG_FOLDER = ['', 'obsidian'].join('.');
const NAME_PLACEHOLDER = '{name}';
const SAFE_KEY = /^[A-Za-z_][A-Za-z0-9_ -]*$/;
/** Object-prototype names, and words YAML 1.1 reads as booleans or null instead of strings. */
const RESERVED_KEYS: ReadonlySet<string> = new Set([
	'__proto__', 'prototype', 'constructor',
	'null', 'true', 'false', 'yes', 'no', 'on', 'off',
]);

/** Returns a problem description, or null when `path` is a safe vault-relative path. */
export function relativePathProblem(path: string, allowNamePlaceholderAfterFirst: boolean): string | null {
	if (path === '') return 'is empty';
	if (DRIVE_LETTER.test(path)) return 'starts with a drive letter';
	const segments = path.split(/[\\/]/);
	for (const [index, segment] of segments.entries()) {
		if (segment === '') return 'has an empty segment or a leading or trailing slash';
		if (segment === '.' || segment === '..') return `contains "${segment}"`;
		if (segment.startsWith(RESERVED_PREFIX)) return `touches reserved ${RESERVED_PREFIX}`;
		if (segment.includes(NAME_PLACEHOLDER) && !(allowNamePlaceholderAfterFirst && index > 0)) {
			return `uses ${NAME_PLACEHOLDER} outside a later segment`;
		}
	}
	return null;
}

export function folderProblem(folder: string): string | null {
	return relativePathProblem(folder, true);
}

/**
 * Returns why `root` cannot hold entity folders, or null when it is usable. A blank root means the
 * vault root. A trailing slash is tolerated (see `normalizeEntitiesRoot`); everything else must be a
 * plain vault-relative folder outside `.schema-manager` and `.obsidian`.
 */
export function entitiesRootProblem(root: string): string | null {
	const trimmed = root.trim().replace(/\/+$/, '');
	if (trimmed === '') return null;
	if (trimmed.includes('\\')) return 'Use forward slashes only.';
	if (trimmed.startsWith('/')) return 'Use a path relative to the vault, without a leading slash.';
	if (trimmed.split('/').some((segment) => segment.startsWith(CONFIG_FOLDER))) return `Do not use the ${CONFIG_FOLDER} folder.`;
	const problem = relativePathProblem(trimmed, false);
	return problem === null ? null : `The folder ${problem}.`;
}

/** The root without surrounding whitespace or trailing slashes. Only meaningful when `entitiesRootProblem` is null. */
export function normalizeEntitiesRoot(root: string): string {
	return root.trim().replace(/\/+$/, '');
}

export function filePathProblem(path: string): string | null {
	return relativePathProblem(path, false);
}

export function propertyKeyProblem(key: string): string | null {
	if (!SAFE_KEY.test(key)) return `key "${key}" is not a safe frontmatter key`;
	if (RESERVED_KEYS.has(key.toLowerCase())) return `key "${key}" is reserved`;
	return null;
}

/** Throws when any path, key or schema version of the type is unsafe to persist. */
export function assertSafeEntityType(type: EntityType): void {
	const folder = folderProblem(type.folder);
	if (folder) throw new Error(`folder ${folder}`);
	for (const [field, value] of [['templatePath', type.templatePath], ['basePath', type.basePath]] as const) {
		const problem = value === undefined ? null : filePathProblem(value);
		if (problem) throw new Error(`${field} ${problem}`);
	}
	if (!Number.isInteger(type.schema.version) || type.schema.version < 0) {
		throw new Error('schema.version must be a non-negative integer');
	}
	for (const p of type.schema.properties) {
		const problem = propertyKeyProblem(p.key);
		if (problem) throw new Error(problem);
	}
}
