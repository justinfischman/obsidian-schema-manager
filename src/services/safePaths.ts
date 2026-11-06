import type { EntityType } from '../domain/EntityType';

const DRIVE_LETTER = /^[A-Za-z]:/;
const RESERVED_PREFIX = '.schema-manager';
const NAME_PLACEHOLDER = '{name}';
const SAFE_KEY = /^[A-Za-z_][A-Za-z0-9_ -]*$/;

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

export function filePathProblem(path: string): string | null {
	return relativePathProblem(path, false);
}

export function propertyKeyProblem(key: string): string | null {
	return SAFE_KEY.test(key) ? null : `key "${key}" is not a safe frontmatter key`;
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
