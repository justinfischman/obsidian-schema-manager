import type { App } from 'obsidian';
import { describe, expect, it } from 'vitest';
import {
	ObsidianVaultGateway,
	type HiddenAdapter,
	type VaultEntry,
	type VaultFile,
	type VaultFolder,
	type VaultHost,
} from '../../src/adapters/ObsidianVaultGateway';

/** Compile-time proof that Obsidian's real App satisfies the narrow host interface. */
export function appAsHost(app: App): VaultHost {
	return app;
}

class FakeAdapter implements HiddenAdapter {
	readonly files = new Map<string, string>();
	readonly folders = new Set<string>();
	async exists(path: string): Promise<boolean> {
		return this.files.has(path) || this.folders.has(path);
	}
	async read(path: string): Promise<string> {
		const content = this.files.get(path);
		if (content === undefined) throw new Error(`ENOENT ${path}`);
		return content;
	}
	async write(path: string, data: string): Promise<void> {
		const parent = path.split('/').slice(0, -1).join('/');
		if (parent !== '' && !this.folders.has(parent)) throw new Error(`ENOENT parent ${parent}`);
		this.files.set(path, data);
	}
	async remove(path: string): Promise<void> {
		this.files.delete(path);
	}
	async rmdir(path: string): Promise<void> {
		for (const key of [...this.files.keys()]) if (key.startsWith(`${path}/`)) this.files.delete(key);
		this.folders.delete(path);
	}
	async list(path: string): Promise<{ files: string[]; folders: string[] }> {
		if (!this.folders.has(path)) throw new Error(`ENOENT ${path}`);
		const direct = (p: string): boolean => p.startsWith(`${path}/`) && !p.slice(path.length + 1).includes('/');
		return { files: [...this.files.keys()].filter(direct), folders: [...this.folders].filter(direct) };
	}
	async mkdir(path: string): Promise<void> {
		this.folders.add(path);
	}
}

class FakeHost implements VaultHost {
	readonly files = new Map<string, string>();
	readonly folders = new Set<string>();
	readonly frontmatterCache = new Map<string, Record<string, unknown>>();
	readonly parsed = new Map<string, unknown>();
	readonly renames: [string, string][] = [];
	readonly adapter = new FakeAdapter();

	readonly vault = {
		getAbstractFileByPath: (path: string): VaultEntry | null => this.entry(path),
		getRoot: (): VaultFolder => this.folder(''),
		read: async (file: VaultFile): Promise<string> => this.files.get(file.path) ?? '',
		create: async (path: string, data: string): Promise<void> => {
			if (!this.folders.has(path.split('/').slice(0, -1).join('/')) && path.includes('/')) {
				throw new Error('parent missing');
			}
			this.files.set(path, data);
		},
		modify: async (file: VaultFile, data: string): Promise<void> => {
			this.files.set(file.path, data);
		},
		createFolder: async (path: string): Promise<void> => {
			if (this.folders.has(path)) throw new Error('Folder already exists.');
			this.folders.add(path);
		},
		adapter: this.adapter,
	};

	readonly fileManager = {
		renameFile: async (file: VaultEntry, newPath: string): Promise<void> => {
			this.renames.push([file.path, newPath]);
			this.files.set(newPath, this.files.get(file.path) ?? '');
			this.files.delete(file.path);
		},
		processFrontMatter: async (file: VaultFile, fn: (fm: Record<string, unknown>) => void): Promise<void> => {
			const fm = this.frontmatterCache.get(file.path) ?? {};
			fn(fm);
			this.frontmatterCache.set(file.path, fm);
		},
	};

	private entry(path: string): VaultEntry | null {
		if (this.files.has(path)) return { path, extension: path.split('.').pop() ?? '' } as VaultFile;
		return this.folders.has(path) ? this.folder(path) : null;
	}

	private folder(path: string): VaultFolder {
		const prefix = path === '' ? '' : `${path}/`;
		const direct = (p: string): boolean => p.startsWith(prefix) && p !== path && !p.slice(prefix.length).includes('/');
		const children = [...this.folders].filter(direct).map((p) => this.folder(p));
		const files = [...this.files.keys()].filter(direct).map((p) => this.entry(p) as VaultFile);
		return { path, children: [...children, ...files] };
	}
}

/** Stand-in for Obsidian's parseYaml: the "YAML" in these tests is a key into the host's parsed table. */
function fakeParseYaml(host: FakeHost): (text: string) => unknown {
	return (text) => {
		if (text.trim() === 'THROW') throw new Error('bad yaml');
		return host.parsed.get(text.trim());
	};
}

function setup(): { host: FakeHost; gateway: ObsidianVaultGateway } {
	const host = new FakeHost();
	return { host, gateway: new ObsidianVaultGateway(host, fakeParseYaml(host)) };
}

describe('ObsidianVaultGateway reader and writer', () => {
	it('creates a file with missing parents and reads it back', async () => {
		const { gateway } = setup();
		await gateway.writer.create('a/b/note.md', 'hello');
		expect(await gateway.reader.exists('a/b/note.md')).toBe(true);
		expect(await gateway.reader.exists('a/b')).toBe(true);
		expect(await gateway.reader.read('a/b/note.md')).toBe('hello');
	});

	it('rejects create when the file exists', async () => {
		const { gateway } = setup();
		await gateway.writer.create('n.md', 'x');
		await expect(gateway.writer.create('n.md', 'y')).rejects.toThrow('already exists');
	});

	it('writes to an existing file and rejects a missing one', async () => {
		const { gateway } = setup();
		await gateway.writer.create('n.md', 'x');
		await gateway.writer.write('n.md', 'y');
		expect(await gateway.reader.read('n.md')).toBe('y');
		await expect(gateway.writer.write('nope.md', 'y')).rejects.toThrow('not found');
	});

	it('renames through the file manager and creates the target folder', async () => {
		const { host, gateway } = setup();
		await gateway.writer.create('old/n.md', 'x');
		await gateway.writer.rename('old/n.md', 'new/dir/n.md');
		expect(host.renames).toEqual([['old/n.md', 'new/dir/n.md']]);
		expect(await gateway.reader.exists('old/n.md')).toBe(false);
		expect(await gateway.reader.read('new/dir/n.md')).toBe('x');
	});

	it('rejects rename onto an existing file', async () => {
		const { gateway } = setup();
		await gateway.writer.create('a.md', '1');
		await gateway.writer.create('b.md', '2');
		await expect(gateway.writer.rename('a.md', 'b.md')).rejects.toThrow('already exists');
	});

	it('ensureFolder is idempotent and errors when a file is in the way', async () => {
		const { gateway } = setup();
		await gateway.writer.ensureFolder('x/y');
		await gateway.writer.ensureFolder('x/y');
		expect(await gateway.reader.exists('x/y')).toBe(true);
		await gateway.writer.create('x/file', 'f');
		await expect(gateway.writer.ensureFolder('x/file/z')).rejects.toThrow('in the way');
	});

	it('listNotes returns markdown files at any depth and skips others', async () => {
		const { gateway } = setup();
		await gateway.writer.create('P/a.md', '');
		await gateway.writer.create('P/deep/er/b.md', '');
		await gateway.writer.create('P/img.png', '');
		await gateway.writer.create('Q/c.md', '');
		expect(await gateway.reader.listNotes('P')).toEqual(['P/a.md', 'P/deep/er/b.md']);
		expect(await gateway.reader.listNotes('missing')).toEqual([]);
		expect(await gateway.reader.listNotes('')).toEqual(['P/a.md', 'P/deep/er/b.md', 'Q/c.md']);
	});
});

describe('ObsidianVaultGateway frontmatter', () => {
	it('reads the leading block (BOM, CRLF), strips position and returns a copy', async () => {
		const { host, gateway } = setup();
		const data = { title: 'T', tags: ['a', 1], position: { start: 0 }, nested: { a: 1 } };
		host.parsed.set('k', data);
		await gateway.writer.create('n.md', '\uFEFF---\r\nk\r\n---\r\nbody');
		const read = await gateway.frontmatter.read('n.md');
		expect(read).toEqual({ title: 'T', tags: ['a', 1] });
		read['title'] = 'changed';
		expect(data.title).toBe('T');
	});

	it('returns {} without a block, for non-object YAML or on a parse error', async () => {
		const { host, gateway } = setup();
		host.parsed.set('list', ['a']);
		await gateway.writer.create('none.md', 'just text');
		await gateway.writer.create('list.md', '---\nlist\n---\n');
		await gateway.writer.create('bad.md', '---\nTHROW\n---\n');
		await gateway.writer.create('late.md', 'x\n---\nlist\n---\n');
		for (const p of ['none.md', 'list.md', 'bad.md', 'late.md']) {
			expect(await gateway.frontmatter.read(p)).toEqual({});
		}
	});

	it('sees content written after creation (no stale cache)', async () => {
		const { host, gateway } = setup();
		host.parsed.set('a', { v: 1 });
		host.parsed.set('b', { v: 2 });
		await gateway.writer.create('n.md', '---\na\n---\n');
		await gateway.writer.write('n.md', '---\nb\n---\n');
		expect(await gateway.frontmatter.read('n.md')).toEqual({ v: 2 });
	});

	it('leaves object-bearing lists untouched by an unrelated update', async () => {
		const { host, gateway } = setup();
		await gateway.writer.create('n.md', '');
		const mixed = [{ a: 1 }, 'x'];
		const objects = [{ a: 1 }, { b: 2 }];
		host.frontmatterCache.set('n.md', { links: mixed, all: objects, t: 'old' });
		await gateway.frontmatter.update('n.md', (fm) => {
			fm['t'] = 'new';
		});
		const after = host.frontmatterCache.get('n.md');
		expect(after).toEqual({ links: [{ a: 1 }, 'x'], all: [{ a: 1 }, { b: 2 }], t: 'new' });
		expect(after?.['links']).toBe(mixed);
		expect(after?.['all']).toBe(objects);
	});

	it('persists mutations, removals and leaves unrepresentable keys alone', async () => {
		const { host, gateway } = setup();
		await gateway.writer.create('n.md', '');
		host.frontmatterCache.set('n.md', { a: 1, b: 2, nested: { keep: true } });
		await gateway.frontmatter.update('n.md', (fm) => {
			fm['a'] = 'new';
			delete fm['b'];
			fm['c'] = true;
		});
		expect(host.frontmatterCache.get('n.md')).toEqual({ a: 'new', c: true, nested: { keep: true } });
	});

	it('rejects non-markdown and missing paths', async () => {
		const { gateway } = setup();
		await gateway.writer.create('img.png', '');
		await expect(gateway.frontmatter.read('img.png')).rejects.toThrow('markdown');
		await expect(gateway.frontmatter.update('img.png', () => undefined)).rejects.toThrow('markdown');
		await expect(gateway.writer.rename('img.png', 'x.png')).rejects.toThrow('markdown');
		await expect(gateway.frontmatter.read('missing.md')).rejects.toThrow('not found');
	});
});

describe('ObsidianVaultGateway hidden store', () => {
	it('creates parents on write and survives a new gateway over the same adapter', async () => {
		const { host, gateway } = setup();
		await gateway.hiddenStore.write('.schema-manager/state/a.json', '{"a":1}');
		const restarted = new ObsidianVaultGateway(host, fakeParseYaml(host));
		expect(await restarted.hiddenStore.exists('.schema-manager/state/a.json')).toBe(true);
		expect(await restarted.hiddenStore.read('.schema-manager/state/a.json')).toBe('{"a":1}');
	});

	it('lists files directly inside a folder and returns [] for a missing one', async () => {
		const { gateway } = setup();
		await gateway.hiddenStore.write('.schema-manager/a.json', '1');
		await gateway.hiddenStore.write('.schema-manager/sub/b.json', '2');
		expect(await gateway.hiddenStore.list('.schema-manager')).toEqual(['.schema-manager/a.json']);
		expect(await gateway.hiddenStore.list('.nothing')).toEqual([]);
	});

	it('removes files', async () => {
		const { gateway } = setup();
		await gateway.hiddenStore.write('.schema-manager/a.json', '1');
		await gateway.hiddenStore.remove('.schema-manager/a.json');
		expect(await gateway.hiddenStore.exists('.schema-manager/a.json')).toBe(false);
	});
});

describe('ObsidianVaultGateway hidden folder races', () => {
	it('recovers when mkdir loses a race and reports a file in the way', async () => {
		const { host, gateway } = setup();
		host.adapter.mkdir = async (path: string): Promise<void> => {
			host.adapter.folders.add(path);
			throw new Error('exists');
		};
		await gateway.hiddenStore.write('.sm/a.json', '1');
		expect(await gateway.hiddenStore.read('.sm/a.json')).toBe('1');
		host.adapter.files.set('.blocked', 'f');
		await expect(gateway.hiddenStore.write('.blocked/x.json', '1')).rejects.toThrow('in the way');
	});

	it('reader.exists returns false for an empty path without throwing', async () => {
		const { gateway } = setup();
		expect(await gateway.reader.exists('')).toBe(false);
	});
});

describe('ObsidianVaultGateway path safety', () => {
	it('rejects traversal and absolute paths on every facet', async () => {
		const { gateway } = setup();
		await expect(gateway.hiddenStore.write('.schema-manager/../x', '')).rejects.toThrow('..');
		await expect(gateway.hiddenStore.read('/etc/passwd')).rejects.toThrow('vault-relative');
		await expect(gateway.writer.create('../out.md', '')).rejects.toThrow('..');
		await expect(gateway.reader.read('C:/x.md')).rejects.toThrow('vault-relative');
		await expect(gateway.frontmatter.read('a\\..\\b.md')).rejects.toThrow('backslash');
		await expect(gateway.reader.listNotes('../x')).rejects.toThrow('..');
	});
});
