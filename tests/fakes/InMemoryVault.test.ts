import { describe, expect, it } from 'vitest';
import type { FileReader } from '../../src/ports/FileReader';
import type { FileWriter } from '../../src/ports/FileWriter';
import type { FrontmatterEditor } from '../../src/ports/FrontmatterEditor';
import type { HiddenFileStore } from '../../src/ports/HiddenFileStore';
import { InMemoryVault } from './InMemoryVault';

describe('InMemoryVault', () => {
	it('satisfies every file port', () => {
		const vault = new InMemoryVault();
		const reader: FileReader = vault.reader;
		const writer: FileWriter = vault.writer;
		const editor: FrontmatterEditor = vault.frontmatter;
		const store: HiddenFileStore = vault.hiddenStore;
		expect([reader, writer, editor, store]).toHaveLength(4);
	});

	it('round-trips a note through create and read', async () => {
		const vault = new InMemoryVault();
		const content = '---\nentityType: "person"\ntags: ["a","b"]\n---\nBody text\n';
		await vault.writer.create('People/Ann.md', content);
		expect(await vault.reader.read('People/Ann.md')).toBe(content);
		expect(await vault.reader.listNotes('People')).toEqual(['People/Ann.md']);
	});

	it('updates frontmatter without touching the body', async () => {
		const vault = new InMemoryVault();
		vault.seedNote('People/Ann.md', { entityType: 'person' }, 'Keep me\n');
		await vault.frontmatter.update('People/Ann.md', (fm) => {
			fm.age = 30;
		});
		expect(await vault.frontmatter.read('People/Ann.md')).toEqual({ entityType: 'person', age: 30 });
		expect(vault.bodyOf('People/Ann.md')).toBe('Keep me\n');
	});

	it('injects a failure after a number of successes, then recovers', async () => {
		const vault = new InMemoryVault();
		vault.seedNote('a.md', {}, '');
		vault.seedNote('b.md', {}, '');
		vault.seedNote('c.md', {}, '');
		vault.failOn('updateFrontmatter', { skip: 1 });
		const touch = (path: string) => vault.frontmatter.update(path, (fm) => { fm.x = 1; });
		await touch('a.md');
		await expect(touch('b.md')).rejects.toThrow('Injected');
		await touch('c.md');
		expect(await vault.frontmatter.read('b.md')).toEqual({});
	});

	it('renames notes and refuses to overwrite', async () => {
		const vault = new InMemoryVault();
		vault.seedNote('a.md');
		vault.seedNote('b.md');
		await expect(vault.writer.rename('a.md', 'b.md')).rejects.toThrow('already exists');
		await vault.writer.rename('a.md', 'Sub/c.md');
		expect(await vault.reader.exists('a.md')).toBe(false);
		expect(await vault.reader.exists('Sub/c.md')).toBe(true);
	});

	it('stores hidden files and lists only direct children', async () => {
		const vault = new InMemoryVault();
		const store = vault.hiddenStore;
		await store.write('.schema-manager/schemas/person.json', '{}');
		await store.write('.schema-manager/schemas/deep/x.json', '{}');
		expect(await store.list('.schema-manager/schemas')).toEqual(['.schema-manager/schemas/person.json']);
		await store.remove('.schema-manager/schemas/person.json');
		expect(await store.exists('.schema-manager/schemas/person.json')).toBe(false);
	});
});
