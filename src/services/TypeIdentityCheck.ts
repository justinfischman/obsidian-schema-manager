import type { EntityType } from '../domain/EntityType';

const SAFE_ID = /^[A-Za-z0-9_-]+$/;

function folderBase(folder: string): string {
	const literal = folder.includes('{') ? folder.slice(0, folder.indexOf('{')) : folder;
	return literal.replace(/\\/g, '/').replace(/\/+$/, '').trim().toLowerCase();
}

function overlaps(a: string, b: string): boolean {
	return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
}

/** Returns a message when `folder` is empty or overlaps the folder of one of `others`. */
export function folderOverlapProblem(
	folder: string,
	others: readonly { readonly name: string; readonly folder: string }[],
): string | undefined {
	const base = folderBase(folder);
	if (base === '') return 'The entity type needs a folder';
	for (const other of others) {
		if (overlaps(base, folderBase(other.folder))) return `The folder ${folder} overlaps the folder of ${other.name}`;
	}
	return undefined;
}

/**
 * Checks id, name and folder of a type from the schema editor against the other registered types.
 * Returns a message for the first problem, or undefined when the identity is acceptable.
 */
export function identityProblem(candidate: EntityType, others: readonly EntityType[]): string | undefined {
	if (!SAFE_ID.test(candidate.id)) return 'The entity type needs an id of letters, digits, hyphens or underscores';
	const name = candidate.name.trim();
	if (name === '') return 'The entity type needs a name';
	if (/[{}]/.test(name)) return 'The entity type name must not contain { or }';
	if (candidate.folder.trim() === '') return 'The entity type needs a folder';
	const folder = folderBase(candidate.folder);
	for (const other of others) {
		if (other.id.toLowerCase() === candidate.id.toLowerCase()) return `An entity type with id ${candidate.id} already exists`;
		if (other.name.trim().toLowerCase() === name.toLowerCase()) return `An entity type named ${name} already exists`;
		if (folder === '' || overlaps(folder, folderBase(other.folder))) {
			return `The folder ${candidate.folder} overlaps the folder of ${other.name}`;
		}
	}
	return undefined;
}
