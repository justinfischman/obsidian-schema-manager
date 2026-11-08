import type { FileReader } from '../../src/ports/FileReader';
import type { FileWriter } from '../../src/ports/FileWriter';
import type { Frontmatter, FrontmatterEditor } from '../../src/ports/FrontmatterEditor';
import type { HiddenFileStore } from '../../src/ports/HiddenFileStore';

export type VaultOperation =
	| 'read'
	| 'create'
	| 'write'
	| 'rename'
	| 'updateFrontmatter'
	| 'hiddenWrite'
	| 'hiddenRemove';

interface Note {
	frontmatter: Frontmatter;
	body: string;
}

const FENCE = '---';

/**
 * In-memory vault behind every file port. The ports share method names
 * (`read`, `exists`), so each is exposed as a facet: `reader`, `writer`,
 * `frontmatter` and `hiddenStore`. Notes are stored as frontmatter
 * plus body, serialized with JSON values (valid YAML flow style) so a body is
 * never altered by a frontmatter update.
 */
export class InMemoryVault {
	private readonly notes = new Map<string, Note>();
	private readonly hidden = new Map<string, string>();
	private readonly folders = new Set<string>();
	private readonly failures: { operation: VaultOperation; remaining: number; skip: number }[] = [];

	/** Adds or replaces a note directly, bypassing failure injection. */
	seedNote(path: string, frontmatter: Frontmatter = {}, body = ''): void {
		this.notes.set(path, { frontmatter: { ...frontmatter }, body });
		this.addParents(path);
	}

	/** Makes the next operation of this kind after `skip` successes throw, `times` times. */
	failOn(operation: VaultOperation, options: { skip?: number; times?: number } = {}): void {
		this.failures.push({ operation, skip: options.skip ?? 0, remaining: options.times ?? 1 });
	}

	clearFailures(): void {
		this.failures.length = 0;
	}

	bodyOf(path: string): string {
		return this.requireNote(path).body;
	}

	hasFolder(path: string): boolean {
		return this.folders.has(path);
	}

	get reader(): FileReader {
		return {
			exists: (path) => this.exists(path),
			read: (path) => this.readNote(path),
			listNotes: (folder) => this.listNotes(folder),
		};
	}

	get writer(): FileWriter {
		return {
			create: (path, content) => this.create(path, content),
			write: (path, content) => this.write(path, content),
			rename: (from, to) => this.rename(from, to),
			ensureFolder: (path) => this.ensureFolder(path),
		};
	}

	get frontmatter(): FrontmatterEditor {
		return {
			read: (path) => this.readFrontmatter(path),
			update: (path, mutate) => this.update(path, mutate),
		};
	}

	get hiddenStore(): HiddenFileStore {
		return {
			exists: (path) => this.hiddenExists(path),
			read: (path) => this.hiddenRead(path),
			write: (path, content) => this.hiddenWrite(path, content),
			remove: (path) => this.hiddenRemove(path),
			removeFolder: (path) => this.hiddenRemoveFolder(path),
			list: (folder) => this.hiddenList(folder),
		};
	}

	async exists(path: string): Promise<boolean> {
		return this.notes.has(path) || this.folders.has(path);
	}

	async readNote(path: string): Promise<string> {
		this.maybeFail('read', path);
		return serialize(this.requireNote(path));
	}

	async listNotes(folder: string): Promise<string[]> {
		const prefix = folder === '' ? '' : `${folder}/`;
		return [...this.notes.keys()].filter((p) => p.startsWith(prefix)).sort();
	}

	async create(path: string, content: string): Promise<void> {
		this.maybeFail('create', path);
		if (this.notes.has(path)) {
			throw new Error(`File already exists: ${path}`);
		}
		this.notes.set(path, parse(content));
		this.addParents(path);
	}

	async write(path: string, content: string): Promise<void> {
		this.maybeFail('write', path);
		this.requireNote(path);
		this.notes.set(path, parse(content));
	}

	async rename(from: string, to: string): Promise<void> {
		this.maybeFail('rename', from);
		const note = this.requireNote(from);
		if (this.notes.has(to)) {
			throw new Error(`File already exists: ${to}`);
		}
		this.notes.delete(from);
		this.notes.set(to, note);
		this.addParents(to);
	}

	async ensureFolder(path: string): Promise<void> {
		this.addParents(`${path}/x`);
	}

	async readFrontmatter(path: string): Promise<Frontmatter> {
		return { ...this.requireNote(path).frontmatter };
	}

	async update(path: string, mutate: (frontmatter: Frontmatter) => void): Promise<void> {
		this.maybeFail('updateFrontmatter', path);
		const note = this.requireNote(path);
		const draft: Frontmatter = { ...note.frontmatter };
		mutate(draft);
		note.frontmatter = draft;
	}

	async hiddenExists(path: string): Promise<boolean> {
		return this.hidden.has(path);
	}

	async hiddenRead(path: string): Promise<string> {
		const content = this.hidden.get(path);
		if (content === undefined) {
			throw new Error(`Hidden file not found: ${path}`);
		}
		return content;
	}

	async hiddenWrite(path: string, content: string): Promise<void> {
		this.maybeFail('hiddenWrite', path);
		this.hidden.set(path, content);
	}

	async hiddenRemove(path: string): Promise<void> {
		this.maybeFail('hiddenRemove', path);
		this.hidden.delete(path);
	}

	async hiddenRemoveFolder(folder: string): Promise<void> {
		this.maybeFail('hiddenRemove', folder);
		for (const key of [...this.hidden.keys()]) if (key.startsWith(`${folder}/`)) this.hidden.delete(key);
	}

	async hiddenList(folder: string): Promise<string[]> {
		const prefix = `${folder}/`;
		return [...this.hidden.keys()]
			.filter((p) => p.startsWith(prefix) && !p.slice(prefix.length).includes('/'))
			.sort();
	}

	private requireNote(path: string): Note {
		const note = this.notes.get(path);
		if (!note) {
			throw new Error(`File not found: ${path}`);
		}
		return note;
	}

	private addParents(path: string): void {
		const parts = path.split('/').slice(0, -1);
		for (let i = 1; i <= parts.length; i++) {
			this.folders.add(parts.slice(0, i).join('/'));
		}
	}

	private maybeFail(operation: VaultOperation, path: string): void {
		for (const failure of this.failures) {
			if (failure.operation !== operation || failure.remaining === 0) {
				continue;
			}
			if (failure.skip > 0) {
				failure.skip--;
				continue;
			}
			failure.remaining--;
			throw new Error(`Injected ${operation} failure: ${path}`);
		}
	}
}

function serialize(note: Note): string {
	const keys = Object.keys(note.frontmatter);
	if (keys.length === 0) {
		return note.body;
	}
	const lines = keys.map((key) => `${key}: ${JSON.stringify(note.frontmatter[key])}`);
	return [FENCE, ...lines, FENCE, note.body].join('\n');
}

function parse(content: string): Note {
	if (!content.startsWith(`${FENCE}\n`)) {
		return { frontmatter: {}, body: content };
	}
	const end = content.indexOf(`\n${FENCE}\n`, FENCE.length);
	if (end === -1) {
		return { frontmatter: {}, body: content };
	}
	const frontmatter: Frontmatter = {};
	for (const line of content.slice(FENCE.length + 1, end).split('\n')) {
		const split = line.indexOf(': ');
		if (split > 0) {
			frontmatter[line.slice(0, split)] = JSON.parse(line.slice(split + 2)) as Frontmatter[string];
		}
	}
	return { frontmatter, body: content.slice(end + FENCE.length + 2) };
}
