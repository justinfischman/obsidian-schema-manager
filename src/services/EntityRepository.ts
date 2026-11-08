import { EntityRef } from '../domain/EntityRef';
import type { EntityType } from '../domain/EntityType';
import type { PropertyTypeRegistry } from '../domain/properties/PropertyTypeRegistry';
import type { FileReader } from '../ports/FileReader';
import type { FileWriter } from '../ports/FileWriter';
import type { Frontmatter, FrontmatterEditor } from '../ports/FrontmatterEditor';
import type { SchemaRegistry } from './SchemaRegistry';

const NAME_PLACEHOLDER = '{name}';
const ILLEGAL_NAME_CHARS = /[\\/:*?"<>|#^[\]]/g;
export const ENTITY_TYPE_KEY = 'entityType';
const FENCE = '---';
const SAFE_KEY = /^[A-Za-z_][A-Za-z0-9_ -]*$/;
// eslint-disable-next-line no-control-regex -- control characters are exactly what this strips
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g;
const RESERVED_DEVICE_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const MAX_NAME_LENGTH = 120;

export class UnknownEntityTypeError extends Error {
	constructor(readonly typeId: string) {
		super(`Unknown entity type "${typeId}"`);
		this.name = 'UnknownEntityTypeError';
	}
}

/** Lower rank is a better match. */
enum MatchRank {
	ExactName = 0,
	ExactAlias = 1,
	Substring = 2,
	Subsequence = 3,
}

/** Lists, finds and creates the notes of an entity type. Only ever lists the type's own folder. */
export class EntityRepository {
	constructor(
		private readonly reader: FileReader,
		private readonly writer: FileWriter,
		private readonly frontmatter: FrontmatterEditor,
		private readonly schemas: SchemaRegistry,
		private readonly propertyTypes: PropertyTypeRegistry,
	) {}

	/** Entities at any depth under the type folder, sorted by name. */
	async list(typeId: string): Promise<EntityRef[]> {
		const type = this.requireType(typeId);
		const paths = await this.reader.listNotes(this.rootOf(type));
		return paths
			.map((path) => new EntityRef(type.id, path, baseName(path)))
			.sort((a, b) => a.name.localeCompare(b.name));
	}

	/** Entities matching the query: exact name, then alias, then fuzzy. Ties sort by name. */
	async find(typeId: string, query: string): Promise<EntityRef[]> {
		const needle = query.trim().toLowerCase();
		const refs = await this.list(typeId);
		if (needle === '') return refs;
		const ranked: { ref: EntityRef; rank: MatchRank }[] = [];
		for (const ref of refs) {
			const aliases = await this.aliasesOf(ref.path);
			const rank = bestRank(needle, ref.name.toLowerCase(), aliases);
			if (rank !== undefined) ranked.push({ ref, rank });
		}
		ranked.sort((a, b) => a.rank - b.rank || a.ref.name.localeCompare(b.ref.name));
		return ranked.map((r) => r.ref);
	}

	/** The entity whose name or alias equals `name`, ignoring case. A name match wins over an alias. */
	async findExact(typeId: string, name: string): Promise<EntityRef | undefined> {
		const needle = name.trim().toLowerCase();
		if (needle === '') return undefined;
		const refs = await this.list(typeId);
		const byName = refs.find((ref) => ref.name.toLowerCase() === needle);
		if (byName) return byName;
		for (const ref of refs) {
			if ((await this.aliasesOf(ref.path)).includes(needle)) return ref;
		}
		return undefined;
	}

	/** Creates a note in the type folder, with `content` instead of the generated frontmatter when given. A taken name gets " 2", " 3" and so on; the real ref is returned. */
	async create(typeId: string, name: string, content?: string): Promise<EntityRef> {
		const type = this.requireType(typeId);
		const clean = sanitizeName(name);
		const body = content ?? this.initialContent(type);
		const taken = new Set((await this.list(typeId)).map((ref) => ref.name.toLowerCase()));
		let unique = clean;
		for (let n = 2; ; n++) {
			const path = `${normalize(type.folderFor(unique))}/${unique}.md`;
			if (!taken.has(unique.toLowerCase()) && !(await this.reader.exists(path))) break;
			unique = `${clean} ${n}`;
		}
		const folder = normalize(type.folderFor(unique));
		const path = `${folder}/${unique}.md`;
		await this.writer.ensureFolder(folder);
		await this.writer.create(path, body);
		return new EntityRef(type.id, path, unique);
	}

	/**
	 * Notes under the type folder whose frontmatter names the type but whose folder differs from
	 * `type.folderFor(name)`. Reported only; nothing is moved. Notes outside the type folder are
	 * not visible because the vault is never scanned.
	 */
	async misplaced(typeId: string): Promise<EntityRef[]> {
		const type = this.requireType(typeId);
		const result: EntityRef[] = [];
		for (const ref of await this.list(typeId)) {
			const frontmatter = await this.frontmatter.read(ref.path);
			if (frontmatter[ENTITY_TYPE_KEY] !== type.id) continue;
			if (!this.isExpectedFolder(type, ref)) result.push(ref);
		}
		return result;
	}

	private isExpectedFolder(type: EntityType, ref: EntityRef): boolean {
		if (!type.folder.includes(NAME_PLACEHOLDER)) return true;
		return dirName(ref.path) === normalize(type.folderFor(ref.name));
	}

	private initialContent(type: EntityType): string {
		for (const property of type.schema.properties) {
			if (!SAFE_KEY.test(property.key)) {
				throw new Error(`Unsafe property key "${property.key}" in entity type "${type.id}"`);
			}
		}
		const { values } = type.schema.validate({}, this.propertyTypes);
		const initial: Frontmatter = { [ENTITY_TYPE_KEY]: type.id, ...values };
		initial[ENTITY_TYPE_KEY] = type.id;
		const lines = Object.keys(initial).map((key) => `${key}: ${JSON.stringify(initial[key])}`);
		return [FENCE, ...lines, FENCE, ''].join('\n');
	}

	private async aliasesOf(path: string): Promise<string[]> {
		const aliases = (await this.frontmatter.read(path)).aliases;
		if (!Array.isArray(aliases)) return [];
		return aliases.filter((a): a is string => typeof a === 'string').map((a) => a.trim().toLowerCase());
	}

	private requireType(typeId: string): EntityType {
		const type = this.schemas.get(typeId);
		if (!type) throw new UnknownEntityTypeError(typeId);
		return type;
	}

	/** Folder to list: the type folder up to the first segment containing the placeholder. */
	private rootOf(type: EntityType): string {
		const segments = normalize(type.folder).split('/');
		const end = segments.findIndex((s) => s.includes(NAME_PLACEHOLDER));
		const root = (end === -1 ? segments : segments.slice(0, end)).join('/');
		if (root === '') {
			throw new Error(`Entity type "${type.id}" has no fixed folder; refusing to scan the vault`);
		}
		return root;
	}
}

function bestRank(needle: string, name: string, aliases: readonly string[]): MatchRank | undefined {
	if (name === needle) return MatchRank.ExactName;
	if (aliases.includes(needle)) return MatchRank.ExactAlias;
	const candidates = [name, ...aliases];
	if (candidates.some((c) => c.includes(needle))) return MatchRank.Substring;
	if (candidates.some((c) => isSubsequence(needle, c))) return MatchRank.Subsequence;
	return undefined;
}

function isSubsequence(needle: string, haystack: string): boolean {
	let i = 0;
	for (const ch of haystack) {
		if (ch === needle[i]) i++;
		if (i === needle.length) return true;
	}
	return needle.length === 0;
}

function sanitizeName(name: string): string {
	const trim = (value: string): string => value.replace(/^[.\s]+/, '').replace(/[.\s]+$/, '');
	let clean = trim(
		name.replace(CONTROL_CHARS, '').replace(ILLEGAL_NAME_CHARS, '-').replace(/\s+/g, ' '),
	);
	clean = trim(clean.slice(0, MAX_NAME_LENGTH));
	if (clean === '') throw new Error('Entity name must not be empty');
	return RESERVED_DEVICE_NAME.test(clean) ? `${clean}-` : clean;
}

function baseName(path: string): string {
	const file = path.slice(path.lastIndexOf('/') + 1);
	return file.toLowerCase().endsWith('.md') ? file.slice(0, -3) : file;
}

function dirName(path: string): string {
	const slash = path.lastIndexOf('/');
	return slash === -1 ? '' : normalize(path.slice(0, slash));
}

function normalize(path: string): string {
	return path.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
}
