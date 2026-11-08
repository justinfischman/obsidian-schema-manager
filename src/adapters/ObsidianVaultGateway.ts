import type { FrontmatterValue } from '../domain/PropertyDefinition';
import type { FileReader } from '../ports/FileReader';
import type { FileWriter } from '../ports/FileWriter';
import type { Frontmatter, FrontmatterEditor } from '../ports/FrontmatterEditor';
import type { HiddenFileStore } from '../ports/HiddenFileStore';

/*
 * Narrow views of the Obsidian API. Obsidian's real `App` satisfies `VaultHost`
 * structurally, so tests can hand in a hand-built fake. Members use method syntax
 * so that Obsidian's more specific parameter types (TFile) still match.
 */
export interface VaultEntry {
	readonly path: string;
}
export interface VaultFile extends VaultEntry {
	readonly extension: string;
}
export interface VaultFolder extends VaultEntry {
	readonly children: readonly VaultEntry[];
}
export interface VaultApi {
	getAbstractFileByPath(path: string): VaultEntry | null;
	getRoot(): VaultFolder;
	read(file: VaultFile): Promise<string>;
	create(path: string, data: string): Promise<unknown>;
	modify(file: VaultFile, data: string): Promise<void>;
	createFolder(path: string): Promise<unknown>;
	readonly adapter: HiddenAdapter;
}
export interface HiddenAdapter {
	exists(path: string): Promise<boolean>;
	read(path: string): Promise<string>;
	write(path: string, data: string): Promise<void>;
	remove(path: string): Promise<void>;
	rmdir(path: string, recursive: boolean): Promise<void>;
	list(path: string): Promise<{ files: string[]; folders: string[] }>;
	mkdir(path: string): Promise<void>;
}
export interface FileManagerApi {
	renameFile(file: VaultEntry, newPath: string): Promise<void>;
	processFrontMatter(file: VaultFile, fn: (frontmatter: Record<string, unknown>) => void): Promise<void>;
}
/** Parses a YAML document; Obsidian's `parseYaml` fits. */
export type YamlParser = (text: string) => unknown;
export interface VaultHost {
	readonly vault: VaultApi;
	readonly fileManager: FileManagerApi;
}

const MARKDOWN = 'md';
const DRIVE_LETTER = /^[A-Za-z]:/;

function isFile(entry: VaultEntry): entry is VaultFile {
	return 'extension' in entry && typeof entry.extension === 'string';
}

function isFolder(entry: VaultEntry): entry is VaultFolder {
	return 'children' in entry && Array.isArray(entry.children);
}

/** Returns a clean vault-relative path; rejects absolute paths and `..` segments. */
function cleanPath(path: string, allowRoot = false): string {
	if (path.includes('\\')) {
		throw new Error(`Path must not contain backslashes: ${path}`);
	}
	const unified = path;
	if (unified.startsWith('/') || DRIVE_LETTER.test(unified)) {
		throw new Error(`Path must be vault-relative: ${path}`);
	}
	const segments = unified.split('/').filter((s) => s !== '' && s !== '.');
	if (segments.includes('..')) {
		throw new Error(`Path must not contain "..": ${path}`);
	}
	if (segments.length === 0 && !allowRoot) {
		throw new Error('Path is empty');
	}
	return segments.join('/');
}

function parentOf(path: string): string {
	return path.slice(0, Math.max(path.lastIndexOf('/'), 0));
}

/** Keeps the values a note property can hold; drops objects and other YAML shapes. */
function toFrontmatterValue(value: unknown): FrontmatterValue | undefined {
	if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
		return value;
	}
	if (Array.isArray(value)) {
		const items: FrontmatterValue[] = [];
		for (const item of value as unknown[]) {
			const converted = toFrontmatterValue(item);
			if (converted !== undefined) items.push(converted);
		}
		return items;
	}
	return undefined;
}

function toFrontmatter(raw: Readonly<Record<string, unknown>>): Frontmatter {
	const result: Frontmatter = {};
	for (const [key, value] of Object.entries(raw)) {
		if (key === 'position') continue;
		const converted = toFrontmatterValue(value);
		if (converted !== undefined) result[key] = converted;
	}
	return result;
}

const FRONTMATTER_BLOCK = /^\uFEFF?---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** The YAML text between the leading `---` fences, or null when the note has none. */
function extractFrontmatterBlock(text: string): string | null {
	const match = FRONTMATTER_BLOCK.exec(text);
	return match ? (match[1] ?? '') : null;
}

function deepEqual(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (Array.isArray(a) && Array.isArray(b)) {
		return a.length === b.length && a.every((item, i) => deepEqual(item, b[i]));
	}
	return false;
}

/** Every file port backed by Obsidian's vault, exposed as facets like the in-memory fake. */
export class ObsidianVaultGateway {
	constructor(
		private readonly host: VaultHost,
		private readonly parseYaml: YamlParser,
	) {}

	get reader(): FileReader {
		return {
			exists: async (path) => this.exists(path),
			read: async (path) => this.host.vault.read(this.requireFile(cleanPath(path))),
			listNotes: async (folder) => this.listNotes(cleanPath(folder, true)),
		};
	}

	get writer(): FileWriter {
		return {
			create: async (path, content) => this.create(cleanPath(path), content),
			write: async (path, content) => this.host.vault.modify(this.requireFile(cleanPath(path)), content),
			rename: async (from, to) => this.rename(cleanPath(from), cleanPath(to)),
			ensureFolder: async (path) => this.ensureFolder(cleanPath(path)),
		};
	}

	get frontmatter(): FrontmatterEditor {
		return {
			read: async (path) => this.readFrontmatter(cleanPath(path)),
			update: async (path, mutate) => this.updateFrontmatter(cleanPath(path), mutate),
		};
	}

	get hiddenStore(): HiddenFileStore {
		const adapter = this.host.vault.adapter;
		return {
			exists: async (path) => adapter.exists(cleanPath(path)),
			read: async (path) => adapter.read(cleanPath(path)),
			write: async (path, content) => {
				const clean = cleanPath(path);
				await this.ensureHiddenFolder(parentOf(clean));
				await adapter.write(clean, content);
			},
			remove: async (path) => adapter.remove(cleanPath(path)),
			removeFolder: async (path) => {
				const clean = cleanPath(path);
				if (await adapter.exists(clean)) await adapter.rmdir(clean, true);
			},
			list: async (folder) => {
				const clean = cleanPath(folder);
				if (!(await adapter.exists(clean))) return [];
				return (await adapter.list(clean)).files.slice().sort();
			},
		};
	}

	private requireFile(path: string): VaultFile {
		const entry = this.host.vault.getAbstractFileByPath(path);
		if (entry === null) throw new Error(`File not found: ${path}`);
		if (!isFile(entry)) throw new Error(`Not a file: ${path}`);
		return entry;
	}

	private requireNote(path: string): VaultFile {
		const file = this.requireFile(path);
		if (file.extension !== MARKDOWN) throw new Error(`Not a markdown note: ${path}`);
		return file;
	}

	private listNotes(folder: string): string[] {
		const entry = folder === '' ? this.host.vault.getRoot() : this.host.vault.getAbstractFileByPath(folder);
		if (entry === null || !isFolder(entry)) return [];
		const found: string[] = [];
		const stack: VaultFolder[] = [entry];
		for (let current = stack.pop(); current !== undefined; current = stack.pop()) {
			for (const child of current.children) {
				if (isFolder(child)) stack.push(child);
				else if (isFile(child) && child.extension === MARKDOWN) found.push(child.path);
			}
		}
		return found.sort();
	}

	private async create(path: string, content: string): Promise<void> {
		if (this.host.vault.getAbstractFileByPath(path) !== null) {
			throw new Error(`File already exists: ${path}`);
		}
		await this.ensureFolder(parentOf(path), true);
		await this.host.vault.create(path, content);
	}

	private exists(path: string): boolean {
		if (path.trim() === '') return false;
		return this.host.vault.getAbstractFileByPath(cleanPath(path)) !== null;
	}

	private async rename(from: string, to: string): Promise<void> {
		const source = this.requireNote(from);
		if (this.host.vault.getAbstractFileByPath(to) !== null) {
			throw new Error(`File already exists: ${to}`);
		}
		await this.ensureFolder(parentOf(to), true);
		await this.host.fileManager.renameFile(source, to);
	}

	/** Creates `path` and missing parents; a file in the way is an error. */
	private async ensureFolder(path: string, allowRoot = false): Promise<void> {
		if (path === '' && allowRoot) return;
		const segments = path.split('/');
		for (let i = 1; i <= segments.length; i++) {
			const prefix = segments.slice(0, i).join('/');
			await this.ensureSingleFolder(prefix);
		}
	}

	private async ensureSingleFolder(path: string): Promise<void> {
		const existing = this.host.vault.getAbstractFileByPath(path);
		if (existing !== null) {
			if (!isFolder(existing)) throw new Error(`A file is in the way of folder: ${path}`);
			return;
		}
		try {
			await this.host.vault.createFolder(path);
		} catch (error) {
			// A concurrent caller may have created it first.
			const raced = this.host.vault.getAbstractFileByPath(path);
			if (raced === null || !isFolder(raced)) throw error;
		}
	}

	private async ensureHiddenFolder(path: string): Promise<void> {
		if (path === '') return;
		const segments = path.split('/');
		for (let i = 1; i <= segments.length; i++) {
			const prefix = segments.slice(0, i).join('/');
			await this.ensureHiddenSegment(prefix);
		}
	}

	private async ensureHiddenSegment(path: string): Promise<void> {
		const adapter = this.host.vault.adapter;
		if (await adapter.exists(path)) {
			await this.requireHiddenFolder(path);
			return;
		}
		try {
			await adapter.mkdir(path);
		} catch (error) {
			if (!(await adapter.exists(path))) throw error;
			await this.requireHiddenFolder(path);
		}
	}

	/** `list` fails on a file, which is how a file in the way is told from a folder. */
	private async requireHiddenFolder(path: string): Promise<void> {
		try {
			await this.host.vault.adapter.list(path);
		} catch {
			throw new Error(`A file is in the way of folder: ${path}`);
		}
	}

	private async readFrontmatter(path: string): Promise<Frontmatter> {
		const file = this.requireNote(path);
		const block = extractFrontmatterBlock(await this.host.vault.read(file));
		if (block === null) return {};
		let parsed: unknown;
		try {
			parsed = this.parseYaml(block);
		} catch {
			return {};
		}
		if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
		return toFrontmatter(parsed as Record<string, unknown>);
	}

	private async updateFrontmatter(path: string, mutate: (frontmatter: Frontmatter) => void): Promise<void> {
		const file = this.requireNote(path);
		await this.host.fileManager.processFrontMatter(file, (raw) => {
			const before = toFrontmatter(raw);
			const draft: Frontmatter = { ...before };
			mutate(draft);
			for (const key of Object.keys(before)) {
				if (!(key in draft)) delete raw[key];
			}
			for (const [key, value] of Object.entries(draft)) {
				if (!(key in before) || !deepEqual(before[key], value)) raw[key] = value;
			}
		});
	}
}
