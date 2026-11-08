import { beforeEach, describe, expect, it } from 'vitest';
import { EntityType } from '../../src/domain/EntityType';
import type { PropertyDefinition } from '../../src/domain/PropertyDefinition';
import { Schema } from '../../src/domain/Schema';
import { BaseGenerator } from '../../src/services/BaseGenerator';
import { BASES_RECORD_PATH } from '../../src/services/bases/BaseHashStore';
import { contentHash } from '../../src/services/bases/fnv1a';
import { InMemoryVault } from '../fakes/InMemoryVault';

const BASE = 'Library/Books.base';
const SIBLING = 'Library/Books.generated.base';

function prop(key: string, label: string): PropertyDefinition {
	return { id: `id-${key}`, key, label, typeId: 'text', required: false, options: {} };
}

function makeType(basePath: string | null = BASE, properties = [prop('author', 'Author'), prop('status', 'Status')]): EntityType {
	return new EntityType({ id: 'book', name: 'Books', folder: 'Library', schema: new Schema(1, properties), basePath: basePath ?? undefined });
}

const EXPECTED = `filters:
  and:
    - 'entityType == "book"'
    - 'file.inFolder("Library")'
properties:
  note.author:
    displayName: "Author"
  note.status:
    displayName: "Status"
views:
  - type: table
    name: "Books"
    order:
      - file.name
      - note.author
      - note.status
`;

describe('BaseGenerator', () => {
	let vault: InMemoryVault;
	let generator: BaseGenerator;

	beforeEach(() => {
		vault = new InMemoryVault();
		generator = new BaseGenerator(vault.reader, vault.writer, vault.hiddenStore);
	});

	const recorded = async (): Promise<unknown> => JSON.parse(await vault.hiddenRead(BASES_RECORD_PATH));

	it('renders deterministic output (snapshot, no sort key)', () => {
		expect(generator.render(makeType())).toBe(EXPECTED);
		expect(generator.render(makeType())).toBe(generator.render(makeType()));
		expect(EXPECTED).not.toContain('sort');
	});

	it('quotes awkward names and uses a custom type key', () => {
		const custom = new BaseGenerator(vault.reader, vault.writer, vault.hiddenStore, 'kind-of');
		const out = custom.render(makeType(BASE, [prop('my prop', 'It\'s "x"')]));
		expect(out).toContain(`- 'note["kind-of"] == "book"'`);
		expect(out).toContain('"note.my prop":');
		expect(out).toContain('displayName: "It\'s \\"x\\""');
	});

	it('creates the file and records its hash', async () => {
		const result = await generator.generate(makeType());
		expect(result).toEqual({ status: 'created', path: BASE, hashRecorded: true });
		expect(await vault.readNote(BASE)).toBe(EXPECTED);
		expect(await recorded()).toEqual({ formatVersion: 1, hashes: { [BASE]: contentHash(EXPECTED) } });
	});

	it('overwrites an unedited file and updates the hash', async () => {
		await generator.generate(makeType());
		const changed = makeType(BASE, [prop('author', 'Author')]);
		const result = await generator.generate(changed);
		expect(result.status).toBe('updated');
		const content = generator.render(changed);
		expect(await vault.readNote(BASE)).toBe(content);
		expect(await recorded()).toEqual({ formatVersion: 1, hashes: { [BASE]: contentHash(content) } });
		expect(await vault.exists(SIBLING)).toBe(false);
	});

	it('does not overwrite an edited file; writes a sibling and replaces it next time', async () => {
		await generator.generate(makeType());
		await vault.write(BASE, `${EXPECTED}# mine\n`);
		const result = await generator.generate(makeType());
		expect(result).toEqual({ status: 'sibling-written', path: SIBLING, hashRecorded: true });
		expect(await vault.readNote(BASE)).toBe(`${EXPECTED}# mine\n`);
		expect(await vault.readNote(SIBLING)).toBe(EXPECTED);
		expect(await recorded()).toEqual({
			formatVersion: 1,
			hashes: { [BASE]: contentHash(EXPECTED), [SIBLING]: contentHash(EXPECTED) },
		});

		const newer = makeType(BASE, [prop('author', 'Author')]);
		await generator.generate(newer);
		expect(await vault.readNote(SIBLING)).toBe(generator.render(newer));
	});

	it('does not overwrite an edited sibling', async () => {
		await generator.generate(makeType());
		await vault.write(BASE, 'mine\n');
		await generator.generate(makeType());
		await vault.write(SIBLING, 'sibling mine\n');
		const result = await generator.generate(makeType(BASE, [prop('author', 'Author')]));
		expect(result).toEqual({ status: 'sibling-edited', path: SIBLING, hashRecorded: false });
		expect(await vault.readNote(SIBLING)).toBe('sibling mine\n');
		expect(await vault.readNote(BASE)).toBe('mine\n');
	});

	it('does not overwrite an existing sibling that has no stored hash', async () => {
		vault.seedNote(BASE, {}, 'a\n');
		vault.seedNote(SIBLING, {}, 'b\n');
		expect((await generator.generate(makeType())).status).toBe('sibling-edited');
		expect(await vault.readNote(SIBLING)).toBe('b\n');
	});

	it('returns unchanged and records the hash when content already matches, without a sibling', async () => {
		vault.seedNote(BASE, {}, EXPECTED);
		const result = await generator.generate(makeType());
		expect(result).toEqual({ status: 'unchanged', path: BASE, hashRecorded: true });
		expect(await vault.exists(SIBLING)).toBe(false);
		expect(await recorded()).toEqual({ formatVersion: 1, hashes: { [BASE]: contentHash(EXPECTED) } });
	});

	it('treats a file without a stored hash as edited', async () => {
		vault.seedNote(BASE, {}, 'filters: x\n');
		const result = await generator.generate(makeType());
		expect(result.status).toBe('sibling-written');
		expect(await vault.readNote(BASE)).toBe('filters: x\n');
		expect(await vault.readNote(SIBLING)).toBe(EXPECTED);
	});

	it.each([
		['corrupt', '{not json'],
		['newer', JSON.stringify({ formatVersion: 2, hashes: {} })],
		['wrong shape', JSON.stringify({ formatVersion: 1, hashes: { [BASE]: 5 } })],
	])('leaves a %s hash file untouched', async (_name, text) => {
		await vault.hiddenWrite(BASES_RECORD_PATH, text);
		const first = await generator.generate(makeType());
		expect(first).toEqual({ status: 'created', path: BASE, hashRecorded: false });
		expect(await generator.generate(makeType())).toEqual({ status: 'unchanged', path: BASE, hashRecorded: false });
		const third = await generator.generate(makeType(BASE, [prop('author', 'Author')]));
		expect(third.status).toBe('sibling-written');
		expect(await vault.hiddenRead(BASES_RECORD_PATH)).toBe(text);
	});

	it.each(['../Books.base', '/Books.base', 'C:/Books.base', '.schema-manager/x.base', 'a//b.base', '{name}.base'])(
		'refuses unsafe basePath %s',
		async (path) => {
			await expect(generator.generate(makeType(path))).rejects.toThrow(/basePath/);
			expect(await vault.hiddenExists(BASES_RECORD_PATH)).toBe(false);
		},
	);

	it('writes the derived default path when no basePath is stored', async () => {
		const result = await generator.generate(makeType(null));
		expect(result.path).toBe('Library/Books.base');
	});

	it('refuses a type with no usable base path', async () => {
		const type = new EntityType({ id: 'x', name: '...', folder: 'Library', schema: new Schema(1, []) });
		await expect(generator.generate(type)).rejects.toThrow(/no usable base path/);
	});

	it('is idempotent when regenerated unchanged', async () => {
		await generator.generate(makeType());
		const again = await generator.generate(makeType());
		expect(again).toEqual({ status: 'unchanged', path: BASE, hashRecorded: true });
		expect(await vault.readNote(BASE)).toBe(EXPECTED);
		expect(await vault.exists(SIBLING)).toBe(false);
	});
});
