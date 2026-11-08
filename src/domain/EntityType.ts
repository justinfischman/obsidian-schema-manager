import type { Schema } from './Schema';
import { sanitizeFileName } from './safeFileName';
import { filePathProblem } from '../services/safePaths';

export interface EntityTypeInit {
	readonly id: string;
	readonly name: string;
	readonly icon?: string;
	readonly folder: string;
	readonly schema: Schema;
	readonly templatePath?: string;
	readonly basePath?: string;
}

const NAME_PLACEHOLDER = '{name}';
const ILLEGAL_PATH_CHARS = /[\\/:*?"<>|]/g;

/** Immutable description of a kind of entity: where its notes live and which schema they follow. */
export class EntityType {
	readonly id: string;
	readonly name: string;
	readonly icon?: string;
	readonly folder: string;
	readonly schema: Schema;
	readonly templatePath?: string;
	readonly basePath?: string;

	constructor(init: EntityTypeInit) {
		this.id = init.id;
		this.name = init.name;
		this.icon = init.icon;
		this.folder = init.folder;
		this.schema = init.schema;
		this.templatePath = init.templatePath;
		this.basePath = init.basePath;
		Object.freeze(this);
	}

	/** The stored base path, else `<folder>/<name>.base` when that is a safe path; otherwise undefined. */
	get effectiveBasePath(): string | undefined {
		return this.basePath ?? derivedBasePath(this.folder, this.name);
	}

	/** Folder for a new entity. A `{name}` placeholder is replaced by the sanitised name. */
	folderFor(name: string): string {
		const clean = name.replace(ILLEGAL_PATH_CHARS, '-').trim();
		if (clean === '') throw new Error('Entity name must not be empty');
		return this.folder.split(NAME_PLACEHOLDER).join(clean);
	}

	/** True when the frontmatter names this type or the path lies inside its folder. */
	owns(path: string, frontmatter: Record<string, unknown>, entityTypeKey = 'entityType'): boolean {
		if (frontmatter[entityTypeKey] === this.id) return true;
		const base = this.staticFolderPrefix();
		return base !== '' && normalize(path).startsWith(`${base}/`);
	}

	/** Folder portion before the first segment containing the placeholder. */
	private staticFolderPrefix(): string {
		const segments = normalize(this.folder).split('/');
		const end = segments.findIndex((s) => s.includes(NAME_PLACEHOLDER));
		return (end === -1 ? segments : segments.slice(0, end)).join('/');
	}
}

/** The default base path for a type with this folder and name, or undefined when it would be unsafe. */
export function derivedBasePath(folder: string, name: string): string | undefined {
	let file: string;
	try {
		file = `${sanitizeFileName(name)}.base`;
	} catch {
		return undefined;
	}
	const trimmed = normalize(folder);
	const path = trimmed === '' ? file : `${trimmed}/${file}`;
	return filePathProblem(path) === null ? path : undefined;
}

function normalize(path: string): string {
	return path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
}
