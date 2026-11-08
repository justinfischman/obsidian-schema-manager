import { beforeEach, describe, expect, it } from 'vitest';
import { EntityType } from '../../src/domain/EntityType';
import type { FrontmatterValue, PropertyDefinition } from '../../src/domain/PropertyDefinition';
import { Schema } from '../../src/domain/Schema';
import type { FileReader } from '../../src/ports/FileReader';
import type { FileWriter } from '../../src/ports/FileWriter';
import type { TemplateEngine } from '../../src/ports/TemplateEngine';
import { BLOCK_END, BLOCK_START, TemplateSync } from '../../src/services/TemplateSync';

/** Raw-text vault: keeps comments and bytes exactly, which InMemoryVault's parsed notes do not. */
class RawVault implements FileReader, FileWriter {
	readonly files = new Map<string, string>();
	writes: string[] = [];
	async exists(path: string): Promise<boolean> {
		return this.files.has(path);
	}
	async read(path: string): Promise<string> {
		const content = this.files.get(path);
		if (content === undefined) throw new Error(`missing ${path}`);
		return content;
	}
	async listNotes(): Promise<string[]> {
		return [...this.files.keys()];
	}
	async create(path: string, content: string): Promise<void> {
		if (this.files.has(path)) throw new Error('exists');
		this.writes.push(path);
		this.files.set(path, content);
	}
	async write(path: string, content: string): Promise<void> {
		this.writes.push(path);
		this.files.set(path, content);
	}
	async rename(): Promise<void> {}
	async ensureFolder(): Promise<void> {}
}

class RecordingEngine implements TemplateEngine {
	calls: { name: string; template: string }[] = [];
	async render(_type: EntityType, name: string, template: string): Promise<string> {
		this.calls.push({ name, template });
		return template.split('{{title}}').join(name);
	}
}

const PATH = 'Templates/person.md';

function prop(key: string, defaultValue?: FrontmatterValue): PropertyDefinition {
	return { id: `id-${key}`, key, label: key, typeId: 'text', required: false, defaultValue, options: {} };
}

function makeType(props: PropertyDefinition[], templatePath: string | null = PATH): EntityType {
	return new EntityType({
		id: 'person',
		name: 'Person',
		folder: 'People',
		schema: new Schema(1, props),
		templatePath: templatePath ?? undefined,
	});
}

const BODY = '\n# {{title}}\n\nNotes with  trailing spaces  \n<% tp.file.title %>\n';
const USER_FM = 'title: "<% tp.file.title %>"\n';

function template(block: string, eol = '\n'): string {
	return `---\n${USER_FM}${block}\n---\n${BODY}`.replace(/\n/g, eol);
}

describe('TemplateSync', () => {
	let vault: RawVault;
	let engine: RecordingEngine;
	let sync: TemplateSync;

	beforeEach(() => {
		vault = new RawVault();
		engine = new RecordingEngine();
		sync = new TemplateSync(vault, vault, engine);
	});

	it('creates a missing template containing the managed block', async () => {
		const result = await sync.sync(makeType([prop('name', 'x'), prop('age')]));
		expect(result).toEqual({ status: 'created', path: PATH });
		expect(vault.files.get(PATH)).toBe(`---\n${BLOCK_START}\nname: "x"\nage: null\n${BLOCK_END}\n---\n`);
	});

	it('rewrites the block and keeps everything else byte for byte', async () => {
		vault.files.set(PATH, template(`${BLOCK_START}\nold: 1\n${BLOCK_END}`));
		const result = await sync.sync(makeType([prop('name', 'x')]));
		expect(result.status).toBe('updated');
		expect(vault.files.get(PATH)).toBe(template(`${BLOCK_START}\nname: "x"\n${BLOCK_END}`));
	});

	it('is idempotent: the second run writes nothing', async () => {
		vault.files.set(PATH, template(`${BLOCK_START}\nold: 1\n${BLOCK_END}`));
		const type = makeType([prop('name', 'x'), prop('tags', ['a', 'b'])]);
		await sync.sync(type);
		vault.writes = [];
		const second = await sync.sync(type);
		expect(second.status).toBe('unchanged');
		expect(vault.writes).toEqual([]);
	});

	it('a schema change rewrites only the block', async () => {
		await sync.sync(makeType([prop('a', 1)]));
		vault.files.set(PATH, vault.files.get(PATH)!.replace('\n---\n', `\nextra: 1\n---\n${BODY}`));
		const before = vault.files.get(PATH)!;
		await sync.sync(makeType([prop('a', 1), prop('b', true)]));
		const after = vault.files.get(PATH)!;
		expect(after).toBe(before.replace(`a: 1\n${BLOCK_END}`, `a: 1\nb: true\n${BLOCK_END}`));
		expect(after.endsWith(BODY)).toBe(true);
	});

	it('inserts the block into existing frontmatter without markers', async () => {
		vault.files.set(PATH, `---\n${USER_FM}---\n${BODY}`);
		await sync.sync(makeType([prop('name')]));
		expect(vault.files.get(PATH)).toBe(template(`${BLOCK_START}\nname: null\n${BLOCK_END}`).replace('\n---\n\n#', '\n---\n\n#'));
	});

	it('adds frontmatter to a template that has none, keeping the body', async () => {
		vault.files.set(PATH, 'plain body\n');
		await sync.sync(makeType([prop('name')]));
		expect(vault.files.get(PATH)).toBe(`---\n${BLOCK_START}\nname: null\n${BLOCK_END}\n---\nplain body\n`);
	});

	it('preserves CRLF line endings', async () => {
		vault.files.set(PATH, template(`${BLOCK_START}\nold: 1\n${BLOCK_END}`, '\r\n'));
		await sync.sync(makeType([prop('name', 'x')]));
		expect(vault.files.get(PATH)).toBe(template(`${BLOCK_START}\nname: "x"\n${BLOCK_END}`, '\r\n'));
	});

	it.each([
		['duplicate start', `${BLOCK_START}\n${BLOCK_START}\na: 1\n${BLOCK_END}`],
		['duplicate block', `${BLOCK_START}\na: 1\n${BLOCK_END}\n${BLOCK_START}\nb: 1\n${BLOCK_END}`],
		['missing end', `${BLOCK_START}\na: 1`],
		['missing start', `a: 1\n${BLOCK_END}`],
		['reversed', `${BLOCK_END}\na: 1\n${BLOCK_START}`],
	])('does not write when markers are damaged (%s)', async (_label, block) => {
		const original = template(block);
		vault.files.set(PATH, original);
		const result = await sync.sync(makeType([prop('name')]));
		expect(result.status).toBe('damaged');
		expect(result.problem).toBeTruthy();
		expect(vault.files.get(PATH)).toBe(original);
		expect(vault.writes).toEqual([]);
	});

	it('treats markers in the body as damaged and leaves the file alone', async () => {
		const original = `---\n${USER_FM}---\n${BLOCK_START}\n${BLOCK_END}\n`;
		vault.files.set(PATH, original);
		expect((await sync.sync(makeType([prop('name')]))).status).toBe('damaged');
		expect(vault.files.get(PATH)).toBe(original);
	});

	it('does not write when the frontmatter is not closed', async () => {
		vault.files.set(PATH, '---\ntitle: x\nno close\n');
		expect((await sync.sync(makeType([prop('name')]))).status).toBe('damaged');
		expect(vault.writes).toEqual([]);
	});

	it.each(['../x.md', '/abs.md', 'a//b.md', '.schema-manager/t.md', 'C:/t.md', ''])(
		'refuses unsafe template path %j without writing',
		async (path) => {
			const result = await sync.sync(makeType([prop('name')], path));
			expect(result.status).toBe('refused');
			expect(result.problem).toBeTruthy();
			expect(vault.writes).toEqual([]);
			await expect(sync.renderNew(makeType([prop('name')], path), 'Bob')).rejects.toThrow(/templatePath/);
		},
	);

	it('refuses a type without a templatePath and an unsafe property key', async () => {
		expect((await sync.sync(makeType([prop('name')], null))).status).toBe('refused');
		const bad = await sync.sync(makeType([prop('bad: key\ninjected')]));
		expect(bad.status).toBe('refused');
		expect(bad.problem).toContain('not a safe frontmatter key');
		expect(vault.writes).toEqual([]);
	});

	it('renders a new note through the engine with the template content', async () => {
		vault.files.set(PATH, 'Hello {{title}}');
		const type = makeType([prop('name')]);
		await expect(sync.renderNew(type, 'Bob')).resolves.toBe('Hello Bob');
		expect(engine.calls).toEqual([{ name: 'Bob', template: 'Hello {{title}}' }]);
	});

	it('renderFrom renders an explicit template instead of the type template', async () => {
		vault.files.set('Templates/other.md', 'Hi {{title}}');
		await expect(sync.renderFrom(makeType([prop('name')]), 'Bob', 'Templates/other.md')).resolves.toBe('Hi Bob');
	});

	it('renderFrom rejects traversal, reserved prefix and missing templates without reading', async () => {
		const type = makeType([prop('name')]);
		for (const path of ['../secret.md', 'Templates/../x.md', '.schema-manager/migrations/a.md', '/abs.md', 'C:x.md']) {
			await expect(sync.renderFrom(type, 'Bob', path)).rejects.toThrow(/templatePath/);
		}
		await expect(sync.renderFrom(type, 'Bob', 'Templates/none.md')).rejects.toThrow(/not found/);
		expect(engine.calls).toEqual([]);
	});

	it('renderNew rejects when the template does not exist', async () => {
		await expect(sync.renderNew(makeType([prop('name')]), 'Bob')).rejects.toThrow(/not found/);
	});

	it.each([
		['plain', 'name: Bob\n'],
		['quoted', '"name": Bob\n'],
		['alongside a marked block', `${BLOCK_START}\nold: 1\n${BLOCK_END}\nname: Bob\n`],
		['empty value', 'name:\n'],
	])('reports a conflict when a schema key already exists outside the block (%s)', async (_l, fm) => {
		const original = `---\n${fm}---\n${BODY}`;
		vault.files.set(PATH, original);
		const result = await sync.sync(makeType([prop('name', 'x')]));
		expect(result.status).toBe('damaged');
		expect(result.problem).toContain('"name"');
		expect(vault.files.get(PATH)).toBe(original);
		expect(vault.writes).toEqual([]);
	});

	it('does not treat keys inside the block, nested keys or body text as conflicts', async () => {
		vault.files.set(PATH, `---\nparent:\n  name: nested\n${BLOCK_START}\nname: "old"\n${BLOCK_END}\n---\nname: in body\n`);
		expect((await sync.sync(makeType([prop('name', 'x')]))).status).toBe('updated');
	});

	it('preserves a leading BOM and edits the existing frontmatter', async () => {
		const bom = '\uFEFF';
		vault.files.set(PATH, bom + template(`${BLOCK_START}\nold: 1\n${BLOCK_END}`));
		await sync.sync(makeType([prop('name', 'x')]));
		expect(vault.files.get(PATH)).toBe(bom + template(`${BLOCK_START}\nname: "x"\n${BLOCK_END}`));
		vault.writes = [];
		expect((await sync.sync(makeType([prop('name', 'x')]))).status).toBe('unchanged');
		expect(vault.writes).toEqual([]);
	});

	it('inserts into BOM-prefixed frontmatter and keeps the BOM first when adding frontmatter', async () => {
		const bom = '\uFEFF';
		vault.files.set(PATH, `${bom}---\n${USER_FM}---\n${BODY}`);
		await sync.sync(makeType([prop('name')]));
		expect(vault.files.get(PATH)).toBe(bom + template(`${BLOCK_START}\nname: null\n${BLOCK_END}`));
		vault.files.set(PATH, `${bom}plain\n`);
		await sync.sync(makeType([prop('name')]));
		expect(vault.files.get(PATH)).toBe(`${bom}---\n${BLOCK_START}\nname: null\n${BLOCK_END}\n---\nplain\n`);
	});
});
